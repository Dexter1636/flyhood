"""Build the Phase 01A map from frozen, locally held OSM extracts."""

import argparse
from collections import Counter
from hashlib import file_digest
import json
import math
from pathlib import Path
import platform
import re
import xml.etree.ElementTree as ET

from pyproj import Geod, Transformer, __version__ as proj_version
import shapely
from shapely import LineString, Polygon, box, transform, unary_union
from shapely.ops import polygonize_full

from airport_placement import lane_placement_offset
from areas import CORE, CORE_FILES, CRS, LANDMARK_WAYS, NEIGHBORHOOD
from landmark_layout import layout_for_frontage

PROJECT = Transformer.from_crs("EPSG:4326", CRS, always_xy=True)
ORIGIN = PROJECT.transform(121.5, 31.236)
GEOD = Geod(ellps="WGS84")
MAX_BUILDING_LEVELS = 500


def local_xy(lon, lat):
    east, north = PROJECT.transform(lon, lat)
    return east - ORIGIN[0], ORIGIN[1] - north


def tags(element):
    return {tag.attrib["k"]: tag.attrib["v"] for tag in element.findall("tag")}


def read_osm(paths):
    elements = {kind: {} for kind in ("node", "way", "relation")}
    counts = Counter()
    for path in paths:
        # Keep only the winning version of each element as XML streams in.
        parser = ET.iterparse(path, events=("start", "end"))
        _, root = next(parser)
        if root.tag != "osm":
            raise ValueError(f"{path} is not an OSM extract")
        depth = 0
        for event, element in parser:
            if event == "start":
                depth += 1
                continue
            if depth == 1:
                if element.tag in elements:
                    key = int(element.attrib["id"])
                    counts[element.tag] += 1
                    existing = elements[element.tag].get(key)
                    if existing is None or int(element.get("version", "0")) > int(existing.get("version", "0")):
                        elements[element.tag][key] = element
                root.clear()
            depth -= 1
    return elements, counts


def way_line(way, nodes):
    if way is None:
        return None
    points = [nodes.get(int(node.attrib["ref"])) for node in way.findall("nd")]
    if len(points) < 2 or any(point is None for point in points):
        return None
    return LineString([(float(p.attrib["lon"]), float(p.attrib["lat"])) for p in points])


def rings(lines):
    if not lines:
        return []
    polygons, cuts, dangling, invalid = polygonize_full(lines)
    if not cuts.is_empty or not dangling.is_empty or not invalid.is_empty:
        return None
    return list(polygons.geoms)


def feature_polygon(element, elements):
    if element.tag == "way":
        line = way_line(element, elements["node"])
        return Polygon(line) if line is not None and line.is_ring else None

    members = {"outer": [], "inner": []}
    for member in element.findall("member"):
        role = member.attrib.get("role") or "outer"
        if role not in members:
            continue
        if member.attrib["type"] != "way":
            return None
        line = way_line(elements["way"].get(int(member.attrib["ref"])), elements["node"])
        if line is None:
            return None
        members[role].append(line)
    outer = rings(members["outer"])
    inner = rings(members["inner"])
    if not outer or inner is None:
        return None
    return unary_union(outer).difference(unary_union(inner))


def components(geometry, kind):
    if geometry.is_empty:
        return
    if geometry.geom_type == kind:
        yield geometry
    elif hasattr(geometry, "geoms"):
        for child in geometry.geoms:
            yield from components(child, kind)


def points(coordinates):
    return [[round(x, 2), round(z, 2)] for x, z in coordinates]


def packed_polygon(polygon):
    return [points(ring.coords[:-1]) for ring in (polygon.exterior, *polygon.interiors)]


def positive_number(value, metres=False):
    if not value:
        return None
    pattern = r"([0-9]+(?:\.[0-9]+)?)\s*(m|ft)?" if metres else r"([0-9]+(?:\.[0-9]+)?)"
    match = re.fullmatch(pattern, value.strip(), re.IGNORECASE)
    if not match:
        return None
    result = float(match[1])
    if metres and (match[2] or "").lower() == "ft":
        result *= 0.3048
    return result if math.isfinite(result) and result > 0 else None


def building_height(properties, area):
    measured = positive_number(properties.get("height"), metres=True)
    if measured is not None:
        return measured, "tag"
    floors = positive_number(properties.get("building:levels"))
    if floors is not None and floors <= MAX_BUILDING_LEVELS:
        return max(2, floors * 3.2), "levels"
    kind = properties.get("building")
    if kind in {"garage", "shed", "service", "hut", "toilets", "entrance"}:
        return 3.2, "estimated"
    if kind in {"house", "detached", "terrace", "bungalow"}:
        return 7, "estimated"
    return (6 if area < 100 else 12 if area < 500 else 19), "estimated"


def layers_for(properties):
    if properties.get("building") not in (None, "no"):
        yield "buildings"
    if properties.get("natural") == "water" or properties.get("waterway") == "riverbank":
        yield "water"
    if properties.get("leisure") == "park" or properties.get("landuse") in {"grass", "recreation_ground"}:
        yield "green"


def road_width(properties, *, include_links=False):
    highway = properties.get("highway")
    if properties.get("tunnel", "no") != "no":
        return None
    if highway in {"motorway", "trunk", "primary"}:
        return 14
    if highway in {"secondary", "tertiary", "residential"}:
        return 7
    if include_links and highway in {"motorway_link", "trunk_link", "primary_link"}:
        return 7
    return None


def aeroway_width(properties):
    kind = properties.get("aeroway")
    default = {"runway": 45, "taxiway": 22}.get(kind)
    if default is None:
        return None
    tagged = positive_number(properties.get("width"), metres=True)
    return tagged if tagged is not None and 5 <= tagged <= 120 else default


def landmark_footprint(name, parts, placement, elements, project):
    if len(parts) != 1:
        raise ValueError(f"Expected one footprint for landmark {name}")
    polygon = parts[0]
    nodes = (elements["node"][node_id] for node_id in placement["nodes"])
    start, end = [project(float(node.attrib["lon"]), float(node.attrib["lat"])) for node in nodes]
    if any(polygon.exterior.distance(shapely.Point(point)) > 0.02 for point in (start, end)):
        raise ValueError(f"Landmark frontage does not align with the footprint: {name}")
    anchor, layout, local = layout_for_frontage(polygon, start, end)
    if tower_way := placement.get("towerWay"):
        tower = feature_polygon(elements["way"][tower_way], elements)
        if tower is None or not tower.is_valid:
            raise ValueError(f"Invalid tower footprint for landmark {name}")
        layout["tower"] = local(*project(*tower.centroid.coords[0]))
    return anchor, layout


def landmark_sites(elements, sites, bounds, project):
    result = {}
    for ref, name in sites.items():
        kind, key = ref.split("/")
        element = elements[kind][int(key)]
        if kind == "node":
            point = shapely.Point(float(element.attrib["lon"]), float(element.attrib["lat"]))
        else:
            outline = feature_polygon(element, elements)
            if outline is None or not outline.is_valid or outline.is_empty:
                raise ValueError(f"Invalid site for landmark {name}")
            point = outline.centroid
        if not bounds.covers(point):
            raise ValueError(f"Landmark site is outside the map: {name}")
        result[name] = points([project(*point.coords[0])])[0]
    return result


def guideway_to_station(key, line, nodes, entry, elements):
    station = feature_polygon(elements["way"][entry["station"]], elements)
    node = entry["approachNode"]
    coordinates = list(line.coords)
    start = coordinates[nodes.index(node)]
    approach = next((part for part in components(line.difference(station), "LineString")
                     if start in (part.coords[0], part.coords[-1])), None)
    if approach is None or not station.intersects(line):
        raise ValueError(f"Guideway {key} no longer approaches its station")
    coordinates_to_nodes = dict(zip(coordinates, nodes, strict=True))
    return approach, [coordinates_to_nodes.get(point, f"{key}:station") for point in approach.coords]


def extract(paths, bounds, include_surface, *, project=local_xy, landmark_ways=LANDMARK_WAYS,
            river_way=47088277, include_aeroways=False, include_coastline=False, visuals=None, airports=None):
    from elevated import AIRPORT_ROADS, LANE_WIDTH, corridor_style

    elements, raw_counts = read_osm(paths)
    area = box(*bounds)
    terminals = {key: (code, value) for code, airport in (airports or {}).items()
                 for key, value in airport.get("terminals", {}).items()}
    found_terminals = set()
    buildings = Counter({
        "tagged_nodes_without_footprint": 0, "candidates": 0, "valid_unique": 0,
        "invalid_or_missing": 0, "duplicate_geometry": 0, "outside_or_zero_area": 0,
        "tag": 0, "levels": 0, "estimated": 0, "unresolved_height": 0,
    })
    layers = {"buildings": [], "water": [], "green": [], "roads": []}
    replacements = visuals["buildingReplacements"] if visuals else {}
    building_heights = visuals.get("buildingHeightOverrides", {}) if visuals else {}
    building_footprints = visuals.get("buildingFootprintOverrides", {}) if visuals else {}
    building_grades = visuals.get("buildingGradesDm", {}) if visuals else {}
    grade_footprints = {}
    building_parts = visuals.get("buildingParts", {}) if visuals else {}
    building_finishes = visuals.get("buildingFinishes", {}) if visuals else {}
    skyline_districts = [(Polygon(item["outline"]), item["minHeight"])
                         for item in (visuals or {}).get("skylineDistricts", {}).values()]
    waterfront = (visuals or {}).get("waterfronts", {})
    waterfront_footprints = []
    waterfront_window = box(-2000, -1600, 1600, 1250) if waterfront else None
    found_finishes = set()
    found_footprints = set()
    podium_cuts = {}
    for part_id, podium_id in building_parts.items():
        kind, key = part_id.split("/")
        part = elements[kind].get(int(key))
        footprint = feature_polygon(part, elements) if part is not None else None
        if footprint is None or not footprint.is_valid or tags(part).get("building:part") in (None, "no"):
            raise ValueError(f"Invalid configured building part: {part_id}")
        if podium_id is not None:
            podium_cuts.setdefault(podium_id, []).append(footprint)
    podium_cuts = {key: shapely.union_all(cuts) for key, cuts in podium_cuts.items()}
    tower_buildings = []
    found_parts = set()
    found_podiums = set()
    guideways = visuals.get("airportGuideways", {}) if visuals else {}
    elevated_ways = visuals["elevatedWays"].keys() | guideways.keys() if visuals else set()
    airport_road_windows = [box(*window) for window in visuals.get("airportRoadWindows", {}).values()] if visuals else []
    placed_airport_ways = set(visuals.get("airportLanePlacementWays", ())) if visuals else set()
    airport_clearance = visuals.get("airportBuildingClearance", {}) if visuals else {}
    corridors = set(visuals.get("elevatedCorridors", ())) if visuals else set()
    layer_overrides = visuals.get("elevatedLayerOverrides", {}) if visuals else {}
    frontages = visuals.get("landmarkFrontages", {}) if visuals else {}
    railway_bounds = visuals.get("railwayWindow") if visuals else None
    railway_windows = list(visuals.get("railwayWindows", {}).values()) if visuals else []
    if railway_bounds:
        railway_windows.append(railway_bounds)
    railway_area = unary_union([box(*window) for window in railway_windows]).intersection(area)
    local_road_widths = visuals.get("localRoadWidths", {}) if visuals else {}
    found_local_roads = set()
    if frontages:
        layers["landmarkFootprints"] = {}
    if elevated_ways or corridors or airport_road_windows:
        layers["elevatedRoads"] = {}
    surface_nodes = set()
    if include_aeroways:
        layers.update(pavement=[], aeroways=[])
    if include_surface and not railway_area.is_empty:
        layers.setdefault("pavement", [])
        layers["railway"] = []
    rejected = Counter()
    buildings["tagged_nodes_without_footprint"] = sum(
        "buildings" in layers_for(tags(node))
        and area.covers(shapely.Point(float(node.attrib["lon"]), float(node.attrib["lat"])))
        for node in elements["node"].values()
    )
    # Relations take precedence over duplicate standalone outer ways.
    member_boundaries = set()
    seen = set()
    landmarks = landmark_sites(elements, visuals.get("landmarkSites", {}), area, project) if visuals else {}
    for kind in ("relation", "way"):
        for key, element in sorted(elements[kind].items()):
            properties = tags(element)
            feature_id = f"{kind}/{key}"
            feature_layers = list(layers_for(properties))
            if feature_id in building_parts and "buildings" not in feature_layers:
                feature_layers.append("buildings")
            aeroway_area = properties.get("aeroway") == "apron" or (
                properties.get("area") == "yes" and aeroway_width(properties) is not None
            )
            if include_aeroways and aeroway_area:
                feature_layers.append("pavement")
            for layer in feature_layers:
                if layer != "buildings" and not include_surface:
                    continue
                is_building = layer == "buildings"
                if is_building:
                    buildings["candidates"] += 1
                    if kind == "way" and key in member_boundaries:
                        buildings["duplicate_geometry"] += 1
                        continue
                polygon = feature_polygon(element, elements)
                if polygon is None or not polygon.is_valid or polygon.is_empty:
                    rejected[layer] += 1
                    if is_building:
                        buildings["invalid_or_missing"] += 1
                    continue
                clipped = polygon.intersection(area)
                projected = transform(clipped, project, interleaved=False).normalize()
                parts = list(components(projected, "Polygon"))
                if not parts:
                    if is_building:
                        buildings["outside_or_zero_area"] += 1
                    continue
                fingerprint = (layer, projected.wkb)
                if fingerprint in seen:
                    if is_building:
                        buildings["duplicate_geometry"] += 1
                    continue
                seen.add(fingerprint)
                if is_building:
                    if kind == "relation":
                        member_boundaries.update(
                            int(member.attrib["ref"]) for member in element.findall("member")
                            if member.attrib["type"] == "way" and member.get("role") in ("outer", "", None)
                        )
                    if waterfront_window is not None and waterfront_window.intersects(projected):
                        waterfront_footprints.append(projected)
                    if feature_id in building_parts:
                        found_parts.add(feature_id)
                    height, source = building_height(properties, projected.area)
                    terminal = terminals.get(feature_id)
                    if terminal:
                        found_terminals.add(feature_id)
                        height, source = terminal[1]["height"], "estimated"
                    if feature_id in building_heights:
                        height, source = building_heights[feature_id], "estimated"
                    buildings["valid_unique"] += 1
                    buildings[source] += 1
                    landmark_id = landmark_ways.get(key) if include_surface and kind == "way" else None
                    if landmark_id:
                        landmarks[landmark_id] = points([projected.centroid.coords[0]])[0]
                        if feature_id in building_grades:
                            grade_footprints[feature_id] = projected
                        continue
                    cut = podium_cuts.get(feature_id)
                    if cut is not None:
                        if polygon.intersection(cut).area < cut.area * 0.99:
                            raise ValueError(f"A building part extends beyond podium {feature_id}")
                        found_podiums.add(feature_id)
                        remaining = transform(clipped.difference(cut), project, interleaved=False).normalize()
                        podium_parts = list(components(remaining, "Polygon"))
                    if feature_id in replacements:
                        if replacement := replacements[feature_id]:
                            if replacement in frontages:
                                anchor, layout = landmark_footprint(
                                    replacement, parts, frontages[replacement], elements, project,
                                )
                                landmarks[replacement] = anchor
                                layers["landmarkFootprints"][replacement] = layout
                            else:
                                landmarks[replacement] = points([projected.centroid.coords[0]])[0]
                        # Preserve the palette sequence of the surrounding buildings.
                        target = tower_buildings if feature_id in building_parts else layers[layer]
                        target.extend({"replaced": True} for _ in parts)
                        if cut is not None:
                            tower_buildings.extend({"replaced": True} for _ in podium_parts)
                        continue
                    if feature_id in building_footprints:
                        outline = Polygon(building_footprints[feature_id])
                        if not outline.is_valid or outline.is_empty or not projected.covers(outline):
                            raise ValueError(f"Invalid inset building footprint: {feature_id}")
                        parts = [outline.normalize()]
                        found_footprints.add(feature_id)
                    attributes = {"height": round(height, 2), "source": source}
                    if finish := building_finishes.get(feature_id):
                        attributes["finish"] = finish
                        found_finishes.add(feature_id)
                    elif not terminal and any(height >= limit and extent.covers(projected.representative_point())
                                              for extent, limit in skyline_districts):
                        attributes["finish"] = {
                            "apartments": "sky-home", "residential": "sky-home", "hotel": "sky-hotel",
                        }.get(properties.get("building"), "sky-glass")
                    if terminal:
                        attributes.update(terminal=terminal[1]["tone"], terminalAirport=terminal[0])
                    if feature_id in airport_clearance:
                        attributes["airportClearanceId"] = feature_id
                    if cut is not None:
                        tone = len(layers[layer]) % 4
                        if feature_id in building_grades:
                            # Pad the whole site so the podium and the towers cut from it share one datum.
                            grade_footprints[feature_id] = projected
                        tower_buildings.extend({"rings": packed_polygon(part), "tone": tone, **attributes}
                                               for part in podium_parts)
                        # Reserve the original palette slots even if the cut splits the podium.
                        layers[layer].extend({"replaced": True} for _ in parts)
                    else:
                        if feature_id in building_grades:
                            grade_footprints[feature_id] = shapely.union_all(parts)
                        target = tower_buildings if feature_id in building_parts else layers[layer]
                        target.extend({"rings": packed_polygon(part), **attributes} for part in parts)
                else:
                    layers[layer].extend(packed_polygon(part) for part in parts)

            if include_surface and kind == "way":
                if "railway" in layers and properties.get("tunnel", "no") == "no":
                    railway = properties.get("railway")
                    if railway == "rail":
                        line = way_line(element, elements["node"])
                        if line is not None and line.intersects(railway_area):
                            local = transform(line.intersection(railway_area), project, interleaved=False)
                            for route in components(local, "LineString"):
                                if route.length > 1:
                                    layers["railway"].append(packed_polygon(route.buffer(1.35, cap_style="flat")))
                    if railway == "platform":
                        platform = feature_polygon(element, elements)
                        if platform is not None and platform.is_valid and railway_area.covers(platform):
                            layers["pavement"].append(packed_polygon(transform(platform, project, interleaved=False)))
                near_airport = False
                line = None
                if airport_road_windows and properties.get("highway") in AIRPORT_ROADS:
                    line = way_line(element, elements["node"])
                    near_airport = line is not None and any(line.intersects(window) for window in airport_road_windows)
                style = corridor_style(properties, corridors, layer_overrides.get(str(key)), near_airport=near_airport)
                if str(key) in elevated_ways or style:
                    if line is None:
                        line = way_line(element, elements["node"])
                    if line is not None and area.covers(line):
                        nodes = [child.attrib["ref"] for child in element.findall("nd")]
                        if entry := guideways.get(str(key)):
                            line, nodes = guideway_to_station(key, line, nodes, entry, elements)
                        layers["elevatedRoads"][str(key)] = {
                            "line": points(transform(line, project, interleaved=False).coords),
                            "nodes": nodes,
                        }
                        if style:
                            layers["elevatedRoads"][str(key)]["corridor"] = style
                        if near_airport or str(key) in guideways:
                            layers["elevatedRoads"][str(key)]["airport"] = True
                        if str(key) in placed_airport_ways:
                            shift = lane_placement_offset(properties, LANE_WIDTH)
                            if not near_airport or shift == 0:
                                raise ValueError(f"Missing lateral placement for airport way {key}")
                            layers["elevatedRoads"][str(key)]["centerOffset"] = shift
                        continue
                    if str(key) in elevated_ways:
                        raise ValueError(f"Elevated way {key} needs a complete centreline inside the map")
                width = road_width(properties, include_links=near_airport)
                local_road = str(key) in local_road_widths
                if local_road:
                    width = local_road_widths[str(key)]
                    if not (0 < width <= 40 and properties.get("highway") and properties.get("tunnel", "no") == "no"):
                        raise ValueError(f"Invalid local road or width: {key}")
                layer = "roads"
                if width is None and include_aeroways and not aeroway_area:
                    width = aeroway_width(properties)
                    layer = "aeroways"
                if width is None:
                    continue
                if line is None:
                    line = way_line(element, elements["node"])
                if line is None:
                    rejected[layer] += 1
                    continue
                bridge = layer == "roads" and properties.get("bridge", "no") != "no"
                if layer == "roads" and not bridge and (near_airport or properties.get("name") in corridors):
                    surface_nodes.update(child.attrib["ref"] for child in element.findall("nd"))
                route = transform(line.intersection(area), project, interleaved=False).simplify(0.6)
                segments = [part for part in components(route, "LineString") if part.length > 1]
                if local_road and segments:
                    found_local_roads.add(str(key))
                layers[layer].extend(
                    {"line": points(part.coords), "width": width, "bridge": bridge}
                    | ({"kind": properties["aeroway"]} if layer == "aeroways" else {})
                    for part in segments
                )
    if missing := placed_airport_ways - layers.get("elevatedRoads", {}).keys():
        raise ValueError(f"Missing airport lane placement ways: {', '.join(sorted(missing))}")
    if missing := local_road_widths.keys() - found_local_roads:
        raise ValueError(f"Missing local roads: {', '.join(sorted(missing))}")
    if missing := building_finishes.keys() - found_finishes:
        raise ValueError(f"Missing buildings for finishes: {', '.join(sorted(missing))}")
    if missing := building_footprints.keys() - found_footprints:
        raise ValueError(f"Missing buildings for footprint overrides: {', '.join(sorted(missing))}")
    if missing := building_grades.keys() - grade_footprints.keys():
        raise ValueError(f"Missing buildings for grade overrides: {', '.join(sorted(missing))}")
    if grade_footprints:
        layers["buildingGradeFootprints"] = grade_footprints
    if missing := building_parts.keys() - found_parts:
        raise ValueError(f"Missing configured building parts: {', '.join(sorted(missing))}")
    if missing := podium_cuts.keys() - found_podiums:
        raise ValueError(f"Missing configured podiums: {', '.join(sorted(missing))}")
    layers["buildings"].extend(tower_buildings)
    if found_terminals != terminals.keys():
        raise ValueError(f"Missing airport terminals: {terminals.keys() - found_terminals}")
    if airports:
        from airports import extract_airports
        layers["airportLayouts"] = extract_airports(airports, elements, project)
    if surface_nodes:
        layers["elevatedSurfaceNodes"] = surface_nodes
    coast = {}
    if include_coastline:
        from coastline import ocean_polygons
        shorelines = []
        for way in elements["way"].values():
            if tags(way).get("natural") != "coastline":
                continue
            line = way_line(way, elements["node"])
            if line is not None:
                shorelines.extend(components(line.intersection(area), "LineString"))
        ocean, coast = ocean_polygons(shorelines, area)
        layers["water"].extend(
            packed_polygon(part)
            for polygon in ocean
            for part in components(transform(polygon, project, interleaved=False), "Polygon")
        )
    local_extent = transform(area.segmentize(0.01), project, interleaved=False).bounds
    river = {}
    if include_surface:
        centerline = way_line(elements["way"].get(river_way), elements["node"])
        water = unary_union([Polygon(rings[0], rings[1:]) for rings in layers["water"]])
        if waterfront:
            from waterfront import waterfront_surfaces

            def waterfront_way(key):
                line = way_line(elements["way"].get(key), elements["node"])
                if line is None:
                    raise ValueError(f"Missing waterfront way: {key}")
                return transform(line, project, interleaved=False)

            decks, shores, trees, supports, links = waterfront_surfaces(
                waterfront, waterfront_way, components(water, "Polygon"), waterfront_footprints, layers["roads"],
                [(landmarks["peoples-heroes-monument"], 22)] if "peoples-heroes-monument" in landmarks else (),
            )
            layers.update(waterfrontDecks=decks, waterfrontShores=shores,
                          waterfrontTrees=trees, waterfrontSupports=supports, waterfrontLinks=links)
        if centerline is not None:
            clipped = transform(centerline.intersection(area), project, interleaved=False)
            river = {
                "centerlineOsmWay": river_way,
                "windowLengthM": round(clipped.length, 2),
                "coveredByMappedWaterM": round(clipped.intersection(water).length, 2),
            }
        river["bridgeSegmentsOverMappedWater"] = sum(
            road["bridge"] and LineString(road["line"]).intersection(water).length > 1
            for road in layers["roads"]
        )
    return layers, {
        "boundsWGS84": bounds,
        "boundsLocalMetres": [round(value, 2) for value in local_extent],
        "rawElements": raw_counts,
        "uniqueElements": {kind: len(values) for kind, values in elements.items()},
        "lastElementEdit": max((element.get("timestamp", "") for group in elements.values() for element in group.values()), default=""),
        "buildings": buildings,
        "renderedParts": {
            name: sum(not part.get("replaced") for part in features) if name == "buildings" else len(features)
            for name, features in layers.items()
        },
        "invalidOrIncomplete": rejected,
        "bridgeSegments": sum(road["bridge"] for road in layers["roads"]),
        "largestWaterPartM2": round(max((Polygon(rings[0], rings[1:]).area for rings in layers["water"]), default=0)),
        "waterCheck": river,
        **({"coastline": coast} if include_coastline else {}),
    }, landmarks


def distance_check(first, second):
    local = math.dist(local_xy(*first), local_xy(*second))
    geodesic = GEOD.inv(*first, *second)[2]
    return {"projectedM": round(local, 2), "geodesicM": round(geodesic, 2), "deltaM": round(local - geodesic, 2)}


def write_json(path, value, pretty=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    options = {"indent": 2} if pretty else {"separators": (",", ":")}
    path.write_text(json.dumps(value, sort_keys=True, ensure_ascii=False, **options) + "\n", encoding="utf-8")


def fingerprint(path):
    with path.open("rb") as stream:
        return {"bytes": path.stat().st_size, "sha256": file_digest(stream, "sha256").hexdigest()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path)
    parser.add_argument("scene", type=Path)
    parser.add_argument("report", type=Path)
    args = parser.parse_args()
    core_paths = [args.inputs / name for name in CORE_FILES if (args.inputs / name).exists()]
    if core_paths[:2] != [args.inputs / name for name in CORE_FILES[:2]]:
        parser.error("both core XML extracts are required")
    neighborhood_path = args.inputs / "neighborhood.osm"
    layers, core, landmarks = extract(core_paths, CORE, include_surface=True)
    _, neighborhood, _ = extract([neighborhood_path], NEIGHBORHOOD, include_surface=False)
    if missing := set(LANDMARK_WAYS.values()) - landmarks.keys():
        parser.error(f"missing landmark footprints: {', '.join(sorted(missing))}")
    if not layers["water"]:
        parser.error("a mapped water surface is required")
    scene = {"bounds": core["boundsLocalMetres"], "landmarks": landmarks, **layers}
    write_json(args.scene, scene)
    write_json(args.report, {
        "inputs": {path.name: fingerprint(path) for path in (*core_paths, neighborhood_path)},
        "tools": {"python": platform.python_version(), "pyproj": proj_version, "shapely": shapely.__version__},
        "projection": CRS,
        "originLonLat": [121.5, 31.236],
        "originUTM": ORIGIN,
        "landmarks": {
            name: {"osmWay": way, "localMetres": landmarks[name]}
            for way, name in LANDMARK_WAYS.items()
        },
        "core": core,
        "neighborhood": neighborhood,
        "scene": fingerprint(args.scene),
        "distances": {
            "hongqiao-pudong-reference": distance_check((121.3363, 31.1979), (121.8050, 31.1434)),
            "oriental-pearl-bund-reference": distance_check((121.4953, 31.2418), (121.4904, 31.2395)),
            "huangpu-reach-reference": distance_check((121.5025, 31.2258), (121.4907, 31.245)),
        },
    }, pretty=True)


if __name__ == "__main__":
    main()
