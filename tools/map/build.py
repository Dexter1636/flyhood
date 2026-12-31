"""Build a versioned city package from local OSM XML or PBF and an elevation raster."""

import argparse
import gzip
from importlib.metadata import version
from itertools import product
import json
from math import ceil, floor, isfinite
from pathlib import Path
import platform
import re
from tempfile import TemporaryDirectory
import zlib

import numpy as np
from pyproj import Transformer, __version__ as pyproj_version
import rasterio
import shapely
from shapely import Polygon, box
from shapely.ops import unary_union

from airport_clearance import apply_airport_clearance, road_pier_clearance, set_back_platform_roofs
from airport_details import add_approach_lights
from airports import grade_airports
from elevated import build_elevated
from overview import build_overview
from sample import components, extract, fingerprint, packed_polygon, write_json
from site_grading import grade_building_sites, grade_landmark_sites
from terrain import SEGMENTS, STEP, read_heights, terrain_fragments, terrain_openings, triangle_height
from tile_sample import TILE_METRES, clip_surface, partition, tile_bounds, tile_index, tile_payload

LAYERS = ("water", "green", "roads", "bridges")


def empty_tile():
    return {key: [] for key in (*LAYERS, "buildings")} | {"landmarks": {}}


def local_rings(rings, west, north):
    return [[[round(x - west, 2), round(z - north, 2)] for x, z in ring] for ring in rings]


def building_base(rings, height_at):
    outer, *holes = rings
    anchor = Polygon(outer, holes).representative_point()
    return round(min(height_at(anchor.x, anchor.y), *(height_at(x, z) for x, z in outer)))


def tile_with_terrain(parts, bounds, grid, world, airport_area=None):
    west, north, _, _ = bounds
    grid_west, grid_north, _, _ = world
    col, row = round((west - grid_west) / STEP), round((north - grid_north) / STEP)
    heights = grid[row:row + SEGMENTS + 1, col:col + SEGMENTS + 1]
    flat = heights.min() == heights.max()
    tile = {"terrainDm": heights.ravel().tolist(), "buildings": [], "landmarks": {}}
    layers = (*LAYERS, *(layer for layer in ("pavement", "railway") if layer in parts))
    if airport_area is not None and "pavement" in parts and airport_area.intersects(box(*bounds)):
        pavement = parts["pavement"]
        parts = parts.copy()
        parts["pavement"], parts["airportPavement"] = [], []
        for shell, *holes in pavement:
            polygon = Polygon(shell, holes)
            if not polygon.is_valid:
                polygon = polygon.buffer(0)
            for layer, area in (("airportPavement", polygon.intersection(airport_area)),
                                ("pavement", polygon.difference(airport_area))):
                parts[layer].extend(packed_polygon(part.normalize()) for part in components(area, "Polygon"))
        layers = (*layers, "airportPavement")
    for layer in layers:
        local = [local_rings(rings, west, north) for rings in parts[layer]]
        tile[layer] = local if flat else [fragment for rings in local for fragment in terrain_fragments(rings)]
    for name, (x, z) in parts["landmarks"].items():
        tile["landmarks"][name] = [round(x - west, 2), round(z - north, 2)]
    if deck := parts.get("waterfrontDecks"):
        tile["waterfrontDecks"] = {
            style: [fragment for rings in polygons for fragment in terrain_fragments(local_rings(rings, west, north))]
            for style, polygons in deck.items()
        }
    if shore := parts.get("waterfrontShores"):
        tile["waterfrontShores"] = {
            style: [local_rings([line], west, north)[0] for line in lines] for style, lines in shore.items()
        }
    if links := parts.get("waterfrontLinks"):
        tile["waterfrontLinks"] = [[local_rings([line], west, north)[0], width, style]
                                    for line, width, style in links]
    if supports := parts.get("waterfrontSupports"):
        tile["waterfrontSupports"] = local_rings([supports], west, north)[0]
    if trees := parts.get("trees"):
        tile["trees"] = [[round(x - west, 2), round(z - north, 2), height, radius]
                         for x, z, height, radius in trees]
    if openings := parts.get("terrainOpenings"):
        local = [{**entry, "outline": local_rings([entry["outline"]], west, north)[0]} for entry in openings]
        tile["terrainPatch"] = terrain_openings(local)

    def height_at(x, z):
        return triangle_height(grid, (x - grid_west) / STEP, (z - grid_north) / STEP)

    for building in parts["buildings"]:
        local = {
            **building,
            "baseDm": building["baseDm"] if "baseDm" in building else building_base(building["rings"], height_at),
            "rings": local_rings(building["rings"], west, north),
        }
        if walls := building.get("terminalWalls"):
            local["terminalWalls"] = [local_rings(rings, west, north) for rings in walls]
        tile["buildings"].append(local)
    return tile


def load_visuals(path, inputs):
    visuals = json.loads(path.read_text(encoding="utf-8"))
    for name in visuals.pop("districtDetails", []):
        detail_path = path.with_name(name)
        inputs.append(detail_path)
        detail = json.loads(detail_path.read_text(encoding="utf-8"))
        for section, entries in detail.items():
            target = visuals.setdefault(section, {})
            if not isinstance(entries, dict) or not isinstance(target, dict):
                raise ValueError(f"Expected keyed visual entries in {name}: {section}")
            if duplicates := target.keys() & entries.keys():
                raise ValueError(f"Duplicate {section} entries in {name}: {', '.join(sorted(duplicates))}")
            target.update(entries)
    return visuals


def build(config_path, osm_paths, dem, output, report_path, visuals_path=None):
    if output.exists():
        raise ValueError("Output must be a new directory")
    inputs = [config_path, *osm_paths, dem]
    visuals = None
    if visuals_path:
        inputs.append(visuals_path)
        visuals = load_visuals(visuals_path, inputs)
    report_location = report_path.resolve()
    if report_location in {path.resolve() for path in inputs}:
        raise ValueError("The build report cannot replace an input")
    if report_location.is_relative_to(output.resolve()):
        raise ValueError("Keep the build report outside the served directory")
    if len({path.name for path in inputs}) != len(inputs):
        raise ValueError("Input file names must be unique for provenance")
    config = json.loads(config_path.read_text(encoding="utf-8"))
    city, crs = config["city"], config["projection"]
    if visuals and visuals["city"] != city:
        raise ValueError("The visual configuration belongs to another city")
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", city):
        raise ValueError("Expected a lowercase city ID")
    if not re.fullmatch(r"EPSG:32[67](0[1-9]|[1-5][0-9]|60)", crs):
        raise ValueError("Expected a WGS84 UTM CRS in metres")
    west, south, east, north = config["boundsWGS84"]
    if not (-180 <= west < east <= 180 and -80 <= south < north <= 84):
        raise ValueError("Invalid WGS84 bounds for a UTM city")
    lon, lat = config["originLonLat"]
    if not west <= lon <= east or not south <= lat <= north:
        raise ValueError("Projection origin must lie inside the city bounds")
    datum = config["verticalDatum"]
    if not isinstance(datum, str) or not datum.strip():
        raise ValueError("Specify the raster's vertical datum")
    projection = Transformer.from_crs("EPSG:4326", crs, always_xy=True)
    origin = projection.transform(lon, lat)
    if not all(isfinite(value) for value in origin):
        raise ValueError("Invalid projected origin")

    def project(lon, lat):
        east, north = projection.transform(lon, lat)
        return east - origin[0], origin[1] - north

    landmark_ways = {int(key): name for key, name in config.get("landmarkWays", {}).items()}
    sites = visuals.get("landmarkSites", {}) if visuals else {}
    selected_ways = {int(key) for key in visuals["elevatedWays"]} if visuals else set()
    if visuals:
        selected_ways.update(map(int, visuals.get("airportGuideways", ())))
        selected_ways.update(map(int, visuals.get("localRoadWidths", ())))
        for promenade in visuals.get("waterfronts", {}).values():
            if shore := promenade.get("shore"):
                selected_ways.add(shore["way"])
            selected_ways.update(map(int, (*promenade.get("walks", ()), *promenade.get("areas", ()),
                                           *promenade.get("groves", ()), *promenade.get("links", ()),
                                           *promenade.get("boulevards", ()))))
    selected_ways.update(int(key[4:]) for key in sites if key.startswith("way/"))
    building_parts = visuals.get("buildingParts", ()) if visuals else ()
    selected_ways.update(int(key[4:]) for key in building_parts if key.startswith("way/"))
    selected_nodes = {int(key[5:]) for key in sites if key.startswith("node/")}
    airport_configs = config.get("airports", {})
    selected_nodes.update(item["details"]["tower"] for item in airport_configs.values() if item.get("details", {}).get("tower"))
    airport_boundaries = {item["boundary"][1] for item in airport_configs.values()
                          if item["boundary"][0] == "relation"}
    selected_relations = airport_boundaries | {int(key[9:]) for key in building_parts if key.startswith("relation/")}
    snapshots = {}
    with TemporaryDirectory(prefix="flyhood-osm-") as temporary:
        xml_paths = []
        for source in osm_paths:
            if source.suffix == ".pbf":
                from pbf import to_xml
                xml = Path(temporary) / (source.name + ".osm")
                snapshots[source.name] = to_xml(
                    source, xml, config.get("riverWay"), selected_ways, selected_nodes,
                    selected_relations=selected_relations,
                    include_airport_details=any(item.get("details") for item in airport_configs.values()),
                    include_railway=bool(visuals and (visuals.get("railwayWindow") or visuals.get("railwayWindows"))),
                    include_road_links=bool(visuals and visuals.get("airportRoadWindows")),
                )
                xml_paths.append(xml)
            else:
                xml_paths.append(source)
        features, statistics, landmarks = extract(
            xml_paths, config["boundsWGS84"], include_surface=True, project=project,
            landmark_ways=landmark_ways, river_way=config.get("riverWay"),
            include_aeroways=config.get("includeAeroways", False),
            include_coastline=config.get("includeCoastline", False),
            visuals=visuals, airports=airport_configs,
        )
    expected_landmarks = set(landmark_ways.values())
    expected_landmarks.update(sites.values())
    if visuals:
        expected_landmarks.update(name for name in visuals["buildingReplacements"].values() if name)
    if missing := expected_landmarks - landmarks.keys():
        raise ValueError(f"Missing landmark footprint: {', '.join(sorted(missing))}")
    if not any(features.values()) and not landmarks:
        raise ValueError("No mapped features in the selected extent")
    tiles = partition({**features, "landmarks": landmarks})
    for style, outline in features.get("waterfrontDecks", {}).items():
        for polygon in components(outline.normalize(), "Polygon"):
            for index, rings in clip_surface(polygon):
                tiles.setdefault(index, empty_tile()).setdefault("waterfrontDecks", {}).setdefault(style, []).append(rings)
    for style, shoreline in features.get("waterfrontShores", {}).items():
        if shoreline.is_empty:
            continue
        west, north, east, south = shoreline.bounds
        for index in product(range(floor(west / TILE_METRES), ceil(east / TILE_METRES)),
                             range(floor(north / TILE_METRES), ceil(south / TILE_METRES))):
            for part in components(shoreline.intersection(box(*tile_bounds(index))).normalize(), "LineString"):
                if part.length > 0.05:
                    line = list(part.segmentize(8).coords)
                    tiles.setdefault(index, empty_tile()).setdefault("waterfrontShores", {}).setdefault(style, []).append(line)
    for line, width, style in features.get("waterfrontLinks", ()):
        # Each connector stays owned by the tile with its ring entrance.
        tiles.setdefault(tile_index(*line[0]), empty_tile()).setdefault("waterfrontLinks", []).append((line, width, style))
    for point in features.get("waterfrontSupports", ()):
        tiles.setdefault(tile_index(*point), empty_tile()).setdefault("waterfrontSupports", []).append(point)
    for tree in features.get("waterfrontTrees", ()):
        tiles.setdefault(tile_index(*tree[:2]), empty_tile()).setdefault("trees", []).append(tree)
    left, top, right, bottom = statistics["boundsLocalMetres"]
    tree_groups = visuals.get("sceneryTrees", {}) if visuals else {}
    for site, trees in tree_groups.items():
        for x, z, height, radius in trees:
            if not (left <= x < right and top <= z < bottom and 0 < height <= 40 and 0 < radius <= 15):
                raise ValueError(f"Invalid tree in {site}: {(x, z, height, radius)}")
            tiles.setdefault(tile_index(x, z), empty_tile()).setdefault("trees", []).append((x, z, height, radius))
    for name, entry in (visuals or {}).get("terrainOpenings", {}).items():
        opening = Polygon(entry["outline"])
        if opening.is_empty or not opening.is_valid or type(entry["floorDm"]) is not int:
            raise ValueError(f"Invalid terrain opening: {name}")
        anchor = opening.representative_point()
        index = tile_index(anchor.x, anchor.y)
        if not box(*tile_bounds(index)).contains_properly(opening) or index not in tiles:
            raise ValueError(f"Terrain opening must fit inside one occupied tile: {name}")
        parts = tiles[index]
        for layer in ("roads", "bridges", "water", "green", "pavement", "railway"):
            for outer, *holes in parts.get(layer, []):
                if Polygon(outer, holes).intersects(opening):
                    raise ValueError(f"Terrain opening overlaps {layer}: {name}")
        parts.setdefault("terrainOpenings", []).append({"name": name, **entry})
    first_x, first_z = tile_index(left, top)
    last_x, last_z = tile_index(right, bottom)
    first_x = min(first_x, *(x for x, _ in tiles))
    first_z = min(first_z, *(z for _, z in tiles))
    last_x = max(last_x, *(x for x, _ in tiles))
    last_z = max(last_z, *(z for _, z in tiles))
    world = (*tile_bounds((first_x, first_z))[:2], *tile_bounds((last_x, last_z))[2:])
    grid = read_heights(dem, crs, origin, world)
    airports = features.get("airportLayouts", {})
    airport_grades = grade_airports(grid, world, airports, tiles, features.get("aeroways", ()))
    airport_area = unary_union([item["boundary"] for item in airports.values()]) if airports else None
    landmark_footprints = features.get("landmarkFootprints", {})
    elevated = {}
    graded_sites = {}
    building_grades = {}
    airport_clearance_report = {}
    airport_grade_report = {}
    platform_roof_report = {}
    def height_at(x, z):
        return triangle_height(grid, (x - world[0]) / STEP, (z - world[1]) / STEP)

    if visuals:
        graded_sites = grade_landmark_sites(
            grid, world, landmarks, visuals.get("landmarkGrades", {}), landmark_footprints,
        )
        building_grades = grade_building_sites(
            grid, world, features.get("buildingGradeFootprints", {}), visuals.get("buildingGradesDm", {}),
        )

        roads = features.get("elevatedRoads", {})
        clearance = visuals.get("airportBuildingClearance", {})
        roof_setbacks = visuals.get("airportPlatformRoofSetbacks", {})
        clearance_decks = {way: [] for item in (*clearance.values(), *roof_setbacks.values()) for way in item["ways"]}
        if missing := clearance_decks.keys() - roads.keys():
            raise ValueError(f"Missing airport approach ways: {', '.join(sorted(missing))}")
        elevated = build_elevated(
            roads, visuals, height_at, features.get("elevatedSurfaceNodes", ()),
            clearance_decks=clearance_decks,
            pier_clear=road_pier_clearance(tiles)
            if visuals.get("airportRoadWindows") or visuals.get("pierClearanceWays") else None,
            grade_report=airport_grade_report,
        )
        if clearance:
            airport_clearance_report = apply_airport_clearance(
                tiles, clearance, clearance_decks, lambda rings: building_base(rings, height_at),
            )
        if roof_setbacks:
            platform_roof_report = set_back_platform_roofs(roof_setbacks, landmark_footprints, landmarks, clearance_decks)
    for item in airports.values():
        if "detailsData" in item:
            add_approach_lights(item, lambda x, z: height_at(x, z) / 10)

    empty = empty_tile()
    manifest = {
        "version": 2, "city": city, "tileMetres": TILE_METRES, "terrainSegments": SEGMENTS,
        "projection": {
            "crs": crs, "originLonLat": [lon, lat], "originProjectedMetres": origin,
            "verticalDatum": datum,
        },
        "bounds": world, "minimumHeightDm": int(grid.min()), "tiles": [],
    }
    report = {
        "inputs": {path.name: fingerprint(path) for path in inputs},
        "tools": {
            "python": platform.python_version(), "numpy": np.__version__,
            "pyproj": pyproj_version, "shapely": shapely.__version__,
            "rasterio": rasterio.__version__, "gdal": rasterio.__gdal_version__, "zlib": zlib.ZLIB_RUNTIME_VERSION,
        },
        "osm": statistics,
        "terrain": {"samples": int(grid.size), "minDm": int(grid.min()), "maxDm": int(grid.max())},
        "files": {},
    }
    if airports:
        manifest["airports"] = {code: item["layout"] for code, item in airports.items()}
        report["airportGrades"] = airport_grades
    if snapshots:
        report["snapshots"] = snapshots
        report["tools"]["pyosmium"] = version("osmium")
    if visuals:
        report["landmarks"] = landmarks
    if landmark_footprints:
        report["landmarkFootprints"] = landmark_footprints
    if graded_sites:
        report["landmarkGrades"] = graded_sites
    if building_grades:
        report["buildingGrades"] = building_grades
    if airport_clearance_report:
        report["airportBuildingClearance"] = airport_clearance_report
    if airport_grade_report:
        report["airportRoadGradeSeparation"] = airport_grade_report
    if platform_roof_report:
        report["airportPlatformRoofs"] = platform_roof_report
    if elevated:
        ways = features["elevatedRoads"]
        report["elevated"] = {
            "tiles": len(elevated),
            "authoredWays": len(visuals["elevatedWays"]),
            "corridorWays": len(ways.keys() - visuals["elevatedWays"].keys() - set(visuals.get("airportGuideways", ()))),
            **{layer: sum(len(parts.get(layer, [])) for parts in elevated.values())
               for layer in ("decks", "guideways", "piers", "cableTowers", "trussBridges", "archBridges")},
        }
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent, prefix=".map-build-") as temporary:
        staged = Path(temporary) / "city"
        staged.mkdir()
        for x, z in product(range(first_x, last_x + 1), range(first_z, last_z + 1)):
            index = x, z
            identifier = f"{x}_{z}"
            bounds = tile_bounds(index)
            tile = tile_with_terrain(tiles.get(index, empty), bounds, grid, world, airport_area)
            if layouts := {name: landmark_footprints[name]
                           for name in tile["landmarks"] if name in landmark_footprints}:
                tile["landmarkFootprints"] = layouts
            tile.update(elevated.get(index, {}))
            for building in tile["buildings"]:
                if code := building.pop("terminalAirport", None):
                    base = building["baseDm"] / 10
                    rings = local_rings(building["rings"], -bounds[0], -bounds[1])
                    terminal = {"rings": rings, "base": base, "roof": base + building["height"]}
                    if walls := building.get("terminalWalls"):
                        terminal["walls"] = [local_rings(footprint, -bounds[0], -bounds[1]) for footprint in walls]
                    manifest["airports"][code]["terminals"].append(terminal)
            name = f"{identifier}.tile"
            file = staged / name
            file.write_bytes(gzip.compress(tile_payload(tile), compresslevel=9, mtime=0))
            manifest["tiles"].append({"id": identifier, "bounds": bounds})
            report["files"][name] = fingerprint(file)
        write_json(staged / "index.json", manifest)
        report["files"]["index.json"] = fingerprint(staged / "index.json")
        overview = build_overview(staged)
        report["files"][overview.name] = fingerprint(overview)
        report["packageBytes"] = sum(item["bytes"] for item in report["files"].values())
        staged.rename(output)
    write_json(report_path, report, pretty=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("config", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--dem", type=Path, required=True)
    parser.add_argument("--osm", type=Path, nargs="+", required=True)
    parser.add_argument("--visuals", type=Path)
    args = parser.parse_args()
    build(args.config, args.osm, args.dem, args.output, args.report, args.visuals)


if __name__ == "__main__":
    main()
