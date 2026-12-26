"""Build visual road decks from selected OSM ways and authored junction heights."""

from collections import defaultdict
from itertools import accumulate, pairwise
from math import ceil, hypot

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


def interpolate(a, b, fraction):
    return tuple(start + (end - start) * fraction for start, end in zip(a, b, strict=True))


def build_elevated(roads, visuals, height_at):
    if missing := visuals["elevatedWays"].keys() - roads.keys():
        raise ValueError(f"Missing elevated road ways: {', '.join(sorted(missing))}")

    junctions = defaultdict(list)
    layers = defaultdict(lambda: {"decks": [], "piers": [], "cableTowers": []})

    def add(layer, point, geometry):
        tile = tile_index(*point)
        west, north, *_ = tile_bounds(tile)
        if layer == "decks":
            corners, thickness = geometry
            geometry = [
                [[round(x - west, 2), round(y, 2), round(z - north, 2)] for x, y, z in corners],
                thickness,
            ]
        else:
            x, y, z, *parameters = geometry
            geometry = [round(x - west, 2), round(y, 2), round(z - north, 2), *parameters]
        layers[tile][layer].append(geometry)

    def elevation(node, point):
        level = visuals["deckJunctions"][node]
        return level if level is not None else round(height_at(*point) / 10 + 5, 2)

    for key, road in roads.items():
        coordinates, nodes = road["line"], road["nodes"]
        width, _ = visuals["elevatedWays"][key][:2]
        for i, adjacent in [(0, 1), (-1, -2)]:
            junctions[nodes[i]].append((key, width, direction(coordinates[i], coordinates[adjacent])))

    def entrance(key, node, outbound, width):
        # On a straight-through pair both ways receive the same edge at the node.
        others = junctions[node]
        neighbor = next((value for value in others if value[0] != key), None)
        if len(others) == 2 and neighbor:
            _, next_width, next_direction = neighbor
            nx, nz = next_direction
            if outbound[0] * nx + outbound[1] * nz < -0.4:
                return offsets((-nx, -nz), outbound, (width + next_width) / 2)
        return offsets(outbound, outbound, width)

    for key, road in roads.items():
        coordinates, nodes = road["line"], road["nodes"]
        width, thickness, *bridge_id = visuals["elevatedWays"][key]
        bridge = visuals["cableBridges"][bridge_id[0]] if bridge_id else None
        lengths = [hypot(b[0] - a[0], b[1] - a[1]) for a, b in pairwise(coordinates)]
        directions = [direction(a, b) for a, b in pairwise(coordinates)]
        stations = [0, *accumulate(lengths)]
        controls = [
            (i, elevation(node, coordinates[i]))
            for i, node in enumerate(nodes) if node in visuals["deckJunctions"]
        ]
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
        cross_sections = [entrance(key, nodes[0], directions[0], width)]
        cross_sections.extend(offsets(a, b, width) for a, b in pairwise(directions))
        last = entrance(key, nodes[-1], tuple(-d for d in directions[-1]), width)
        cross_sections.append(tuple(-axis for axis in last))
        along = 0
        # Set the first support half a bay from the join and avoid short final bays.
        bay = total / max(1, round(total / (58 if bridge else 37)))
        next_pier = bay / 2
        for i, (a, b) in enumerate(pairwise(coordinates)):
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
                add("decks", interpolate(a_pos, b_pos, 0.5),
                    ((left, next_left, next_right, right), thickness))
            while next_pier <= along + length:
                fraction = (next_pier - along) / length
                x, z = interpolate(a, b, fraction)
                y = heights[i] + (heights[i + 1] - heights[i]) * fraction - thickness
                if not bridge or not in_bridge_span(x, z, bridge):
                    add("piers", (x, z), (x, y, z, max(2.2, width * 0.23)))
                next_pier += bay
            along += length

    for bridge in visuals["cableBridges"].values():
        (ax, az), (bx, bz) = bridge["towers"]
        dx, dz = direction((ax, az), (bx, bz))
        length = hypot(bx - ax, bz - az)
        for x, z, sign in [(ax, az, 1), (bx, bz, -1)]:
            add("cableTowers", (x, z), (
                x, bridge["deckY"], z, dx * sign, dz * sign, length,
                bridge["towerTopY"], bridge["deckWidth"], bridge["taper"],
            ))
    return {index: {name: values for name, values in parts.items() if values} for index, parts in layers.items()}


def in_bridge_span(x, z, bridge):
    (ax, az), (bx, bz) = bridge["towers"]
    dx, dz = direction((ax, az), (bx, bz))
    station = (x - ax) * dx + (z - az) * dz
    return -12 < station < hypot(bx - ax, bz - az) + 12
