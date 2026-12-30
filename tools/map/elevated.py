"""Build visual road decks from OSM centrelines and relative grade estimates."""

from bisect import bisect_left
from collections import defaultdict
from itertools import accumulate, pairwise
from math import ceil, hypot
from statistics import mean

from airport_clearance import lower_deck_clearance
from airport_grades import fit_airport_grades, split_at_airport_crossings, stations_for
from tile_sample import tile_index, tile_bounds


def direction(a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    length = hypot(dx, dz)
    if length == 0:
        raise ValueError(f"Identical consecutive elevated-road coordinates: {a}")
    return dx / length, dz / length


def offsets(before, after, width):
    tangent = before[0] + after[0], before[1] + after[1]
    dx, dz = direction((0, 0), tangent) if hypot(*tangent) > 0.01 else after
    scale = width / 2 / max(0.65, dx * after[0] + dz * after[1])
    return -dz * scale, dx * scale


def cross_section(before, after, width, center_offset):
    edge = offsets(before, after, width)
    shift = tuple(axis * 2 * center_offset / width for axis in edge)
    return edge, shift


def interpolate(a, b, fraction):
    return tuple(start + (end - start) * fraction for start, end in zip(a, b, strict=True))


AIRPORT_ROADS = {"motorway", "trunk", "primary", "motorway_link", "trunk_link", "primary_link"}
LANE_WIDTH = 3.35


def corridor_style(tags, corridors, layer_override=None, *, near_airport=False):
    highway = tags.get("highway")
    named_corridor = tags.get("name") in corridors and highway in {"trunk", "motorway"}
    if not (named_corridor or near_airport and highway in AIRPORT_ROADS):
        return None
    if tags.get("bridge") not in {"yes", "viaduct"} or tags.get("tunnel", "no") != "no":
        return None
    layer = str(layer_override) if layer_override is not None else tags.get("layer", "1")
    if layer not in {"1", "2", "3", "4", "5"}:
        return None
    lanes = tags.get("lanes", "")
    if named_corridor:
        lanes = int(lanes) if lanes in {"2", "3", "4", "5", "6"} else 3
    else:
        default_lanes = 1 if highway.endswith("_link") else 2 if highway == "primary" else 3
        lanes = int(lanes) if lanes in {"1", "2", "3", "4", "5", "6"} else default_lanes
    return [lanes * LANE_WIDTH + 1.75, 1.65], int(layer)


def build_elevated(roads, visuals, height_at, surface_nodes=(), *, clearance_decks=None, pier_clear=None,
                   grade_report=None):
    guideways = set(visuals.get("airportGuideways", ()))
    authored_styles = visuals["elevatedWays"] | dict.fromkeys(guideways, [2.8, 1.25])
    if missing := authored_styles.keys() - roads.keys():
        raise ValueError(f"Missing elevated road ways: {', '.join(sorted(missing))}")
    clearance_ways = visuals.get("pierClearanceWays", {}).keys()
    if missing := clearance_ways - roads.keys():
        raise ValueError(f"Missing ways for pier clearance: {', '.join(sorted(missing))}")
    roads, crossings = split_at_airport_crossings(roads, authored_styles)

    styles = dict(authored_styles)
    arches = visuals.get("archBridges", {})
    bridge_spans = {name: bridge["towers"] for name, bridge in visuals["cableBridges"].items()}
    bridge_spans.update({name: bridge["springings"] for name, bridge in arches.items()})
    node_levels = defaultdict(list)
    junctions = defaultdict(list)
    interior_nodes = set()
    layers = defaultdict(lambda: defaultdict(list))
    deck_sections = []
    checked_piers = []

    def add(layer, point, geometry):
        tile = tile_index(*point)
        west, north, *_ = tile_bounds(tile)
        if layer in {"decks", "guideways"}:
            corners, thickness = geometry
            if pier_clear is not None:
                deck_sections.append(corners)
            geometry = [
                [[round(x - west, 2), round(y, 2), round(z - north, 2)] for x, y, z in corners],
                thickness,
            ]
        else:
            x, y, z, *parameters = geometry
            geometry = [round(x - west, 2), round(y, 2), round(z - north, 2), *parameters]
        layers[tile][layer].append(geometry)

    for key, road in roads.items():
        coordinates, nodes = road["line"], road["nodes"]
        if key not in styles:
            styles[key], layer = road["corridor"]
            # OSM layers describe relative order. These heights use a flat urban
            # reference and a storey of clearance per layer, both visual estimates.
            for node in nodes:
                node_levels[node].append(13 + 5 * (layer - 1))
        width, _ = styles[key][:2]
        center_offset = road.get("centerOffset", 0)
        interior_nodes.update(nodes[1:-1])
        for i, adjacent, sign in [(0, 1, 1), (-1, -2, -1)]:
            junctions[nodes[i]].append((key, width, direction(coordinates[i], coordinates[adjacent]),
                                        center_offset * sign))

    authored = visuals["deckJunctions"]
    grounded = {node for node in junctions if node in surface_nodes and node not in interior_nodes
                and len(junctions[node]) == 1}

    def elevation(node, point):
        if node in authored:
            level = authored[node]
            return level if level is not None else round(height_at(*point) / 10 + 5, 2)
        level = mean(node_levels[node])
        if node in grounded:
            return min(level, height_at(*point) / 10 + 0.45)
        return level

    def controls_for(road):
        crossings = road.get("crossingNodes", ())
        return [(i, node) for i, node in enumerate(road["nodes"])
                if node in authored or node in crossings or (node in junctions and node in node_levels)]

    airport_levels = {}
    airport_links = defaultdict(list)
    for key, road in roads.items():
        if not road.get("airport") or key in authored_styles:
            continue
        coordinates = road["line"]
        distances = stations_for(coordinates)
        controls = controls_for(road)
        for i, node in controls:
            airport_levels[node] = elevation(node, coordinates[i])
        for (i, a), (j, b) in pairwise(controls):
            distance = distances[j] - distances[i]
            airport_links[a].append((b, distance))
            airport_links[b].append((a, distance))
    crossing_gaps = fit_airport_grades(airport_levels, airport_links, grounded | authored.keys(), crossings)
    if grade_report is not None and crossing_gaps:
        grade_report.update({
            "crossings": len(crossing_gaps),
            "atLeast4_5m": sum(gap >= 4.5 - 1e-6 for gap in crossing_gaps),
            "overlapping": sum(gap < 0 for gap in crossing_gaps),
            "minimumGapM": round(min(crossing_gaps), 2),
        })

    def entrance(key, node, outbound, width, center_offset):
        # On a straight-through pair both ways receive the same edge at the node.
        others = junctions[node]
        neighbor = next((value for value in others if value[0] != key), None)
        if len(others) == 2 and neighbor:
            _, next_width, next_direction, next_offset = neighbor
            nx, nz = next_direction
            if outbound[0] * nx + outbound[1] * nz < -0.4:
                return cross_section((-nx, -nz), outbound, (width + next_width) / 2,
                                     (center_offset - next_offset) / 2)
        if node in surface_nodes or node in interior_nodes or len(others) != 1:
            center_offset = 0
        return cross_section(outbound, outbound, width, center_offset)

    for key, road in roads.items():
        coordinates, nodes = road["line"], road["nodes"]
        width, thickness, *bridge_id = styles[key]
        center_offset = road.get("centerOffset", 0)
        bridge_span = bridge_spans[bridge_id[0]] if bridge_id else None
        truss = visuals.get("trussWays", {}).get(key)
        lengths = [hypot(b[0] - a[0], b[1] - a[1]) for a, b in pairwise(coordinates)]
        directions = [direction(a, b) for a, b in pairwise(coordinates)]
        stations = [0, *accumulate(lengths)]
        controls = [(i, airport_levels[node] if node in airport_levels else elevation(node, coordinates[i]))
                    for i, node in controls_for(road)]
        if not controls or controls[0][0] != 0 or controls[-1][0] != len(nodes) - 1:
            raise ValueError(f"Elevated way {key} is missing its endpoint elevation")
        heights = []
        for (left, start), (right, end) in pairwise(controls):
            span = stations[right] - stations[left]
            heights.extend(
                start + (end - start) * (stations[i] - stations[left]) / span for i in range(left, right)
            )
        heights.append(controls[-1][1])
        total = sum(lengths)
        profiles = [entrance(key, nodes[0], directions[0], width, center_offset)]
        profiles.extend(cross_section(a, b, width, center_offset) for a, b in pairwise(directions))
        last, last_shift = entrance(key, nodes[-1], tuple(-d for d in directions[-1]), width, -center_offset)
        profiles.append((tuple(-axis for axis in last), last_shift))
        cross_sections = [edge for edge, _ in profiles]
        centers = [(x + dx, z + dz) for (x, z), (_, (dx, dz)) in zip(coordinates, profiles, strict=True)]
        along = 0
        # Set the first support half a bay from the join and avoid short final bays.
        bay = total / max(1, round(total / (58 if bridge_span else 37 if key in authored_styles else 47)))
        next_pier = total / 2 if truss else bay / 2
        check_piers = pier_clear is not None and (road.get("airport") or key in clearance_ways)
        pier_width = max(2.2, width * 0.23)
        for i, (a, b) in enumerate(pairwise(centers)):
            length = lengths[i]
            sections = []
            subdivisions = ceil(length / 40)
            for subdivision in range(subdivisions + 1):
                fraction = subdivision / subdivisions
                x, z = interpolate(a, b, fraction)
                ox, oz = interpolate(cross_sections[i], cross_sections[i + 1], fraction)
                y = heights[i] + (heights[i + 1] - heights[i]) * fraction
                sections.append(((x, z), (x + ox, y, z + oz), (x - ox, y, z - oz)))
            for (a_pos, left, right), (b_pos, next_left, next_right) in pairwise(sections):
                corners = (left, next_left, next_right, right)
                add("guideways" if key in guideways else "decks", interpolate(a_pos, b_pos, 0.5), (corners, thickness))
                if clearance_decks is not None and key in clearance_decks:
                    clearance_decks[key].append((corners, thickness))
            while next_pier <= along + length:
                if check_piers:
                    checked_piers.append((centers, heights, stations, next_pier, bay, pier_width, thickness, bridge_span))
                else:
                    fraction = (next_pier - along) / length
                    x, z = interpolate(a, b, fraction)
                    y = heights[i] + (heights[i + 1] - heights[i]) * fraction - thickness
                    if not bridge_span or not in_bridge_span(x, z, bridge_span):
                        add("piers", (x, z), (x, y, z, pier_width))
                next_pier += total if truss else bay
            along += length
        if truss:
            if len(coordinates) != 2 or heights[0] != heights[-1]:
                raise ValueError(f"Truss way {key} requires a straight, level deck")
            x, z = interpolate(coordinates[0], coordinates[-1], 0.5)
            dx, dz = directions[0]
            add("trussBridges", (x, z), (x, heights[0], z, dx, dz, total, width, truss))

    if checked_piers:
        deck_clear = lower_deck_clearance(deck_sections)
        for points, heights, stations, desired, bay, width, thickness, bridge_span in checked_piers:
            # Shift along the centreline within the bay before omitting a
            # support. Consecutive bays still have room between their piers.
            shift = min(12, bay / 4)
            for offset in (0, -shift / 2, shift / 2, -shift, shift):
                station = desired + offset
                i = bisect_left(stations, station) - 1
                fraction = (station - stations[i]) / (stations[i + 1] - stations[i])
                x, z = interpolate(points[i], points[i + 1], fraction)
                y = heights[i] + (heights[i + 1] - heights[i]) * fraction - thickness
                if bridge_span and in_bridge_span(x, z, bridge_span):
                    break
                radius = width * 0.75
                if pier_clear(x, z, radius) and deck_clear(x, z, radius, y):
                    add("piers", (x, z), (x, y, z, width))
                    break

    for bridge in visuals["cableBridges"].values():
        (ax, az), (bx, bz) = bridge["towers"]
        dx, dz = direction((ax, az), (bx, bz))
        length = hypot(bx - ax, bz - az)
        shape = [bridge["towerShape"]] if "towerShape" in bridge else []
        for x, z, sign in [(ax, az, 1), (bx, bz, -1)]:
            add("cableTowers", (x, z), (
                x, bridge["deckY"], z, dx * sign, dz * sign, length,
                bridge["towerTopY"], bridge["deckWidth"], bridge["taper"], *shape,
            ))
    for bridge in arches.values():
        a, b = bridge["springings"]
        x, z = interpolate(a, b, 0.5)
        dx, dz = direction(a, b)
        add("archBridges", (x, z), (
            x, bridge["springY"], z, dx, dz, hypot(b[0] - a[0], b[1] - a[1]),
            bridge["width"], bridge["rise"], bridge["deckY"],
        ))
    return {index: {name: values for name, values in parts.items() if values} for index, parts in layers.items()}


def in_bridge_span(x, z, springings):
    (ax, az), (bx, bz) = springings
    dx, dz = direction((ax, az), (bx, bz))
    station = (x - ax) * dx + (z - az) * dz
    return -12 < station < hypot(bx - ax, bz - az) + 12
