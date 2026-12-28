"""Approximate road approaches and grade separation using frozen OSM topology."""

from collections import defaultdict
from heapq import heapify, heappop, heappush
from itertools import accumulate, pairwise
from math import hypot

from shapely import LineString, STRtree


MAX_GRADE = 0.075


def stations_for(coordinates):
    return [0, *accumulate(hypot(b[0] - a[0], b[1] - a[1]) for a, b in pairwise(coordinates))]


def split_at_airport_crossings(roads, authored):
    keys = [key for key, road in roads.items() if road.get("airport") and key not in authored]
    lines = [LineString(roads[key]["line"]) for key in keys]
    tree = STRtree(lines)
    nodes_at = {key: set(roads[key]["nodes"]) for key in keys}
    additions = defaultdict(list)
    crossings = []
    for i, line in enumerate(lines):
        a = keys[i]
        for j in sorted(tree.query(line, predicate="crosses")):
            if i >= j:
                continue
            b = keys[j]
            level_a, level_b = (roads[key]["corridor"][1] for key in (a, b))
            if level_a == level_b or nodes_at[a].intersection(nodes_at[b]):
                continue
            intersection = line.intersection(lines[j])
            if intersection.geom_type != "Point":
                continue
            names = []
            for key, route in [(a, line), (b, lines[j])]:
                station = route.project(intersection)
                node = f"{key}@{station:.4f}"
                additions[key].append((station, node, (intersection.x, intersection.y)))
                names.append(node)
            lower, upper = names if level_a < level_b else names[::-1]
            upper_way = b if level_a < level_b else a
            crossings.append((lower, upper, roads[upper_way]["corridor"][0][1]))

    result = dict(roads)
    aliases = {}
    for key, points in additions.items():
        original = roads[key]
        stations = stations_for(original["line"])
        sections = zip(stations, original["nodes"], original["line"], strict=True)
        combined = sorted([*(part + (False,) for part in sections), *(part + (True,) for part in points)],
                          key=lambda part: (round(part[0], 4), part[3]))
        unique = []
        for station, node, xy, synthetic in combined:
            if unique and abs(station - unique[-1][0]) < 0.0001:
                aliases[node] = unique[-1][1]
            else:
                unique.append((station, node, xy))
        result[key] = {**original, "nodes": [part[1] for part in unique], "line": [part[2] for part in unique],
                       "crossingNodes": {aliases.get(node, node) for _, node, _ in points}}
    return result, [(aliases.get(a, a), aliases.get(b, b), depth) for a, b, depth in crossings]


def fit_airport_grades(profile, links, fixed, crossings):
    """Spread descents, then reserve clearance using bounded local grade changes."""
    queue = [(height, node) for node, height in profile.items()]
    heapify(queue)
    while queue:
        height, node = heappop(queue)
        if height != profile[node]:
            continue
        for other, distance in links[node]:
            maximum = height + distance * MAX_GRADE
            if other not in fixed and maximum < profile[other]:
                profile[other] = maximum
                heappush(queue, (maximum, other))

    limits = {node: (height if node in fixed else height + 13) for node, height in profile.items()}
    constraints = {node: [(other, -distance * MAX_GRADE) for other, distance in links[node]] for node in profile}

    def reserve(lower, upper, gap):
        pending = [(upper, profile[lower] + gap)]
        changed = {}
        while pending:
            node, height = pending.pop()
            if height <= changed.get(node, profile[node]) + 1e-6:
                continue
            if height > limits[node] + 1e-6:
                return False
            changed[node] = height
            pending.extend((neighbor, height + step) for neighbor, step in constraints[node])
        profile.update(changed)
        constraints[lower].append((upper, gap))
        return True

    # Establish separation first. Thirteen metres of adjustment is enough for
    # roughly two additional levels while preventing inconsistent tags from
    # lifting entire roads. Keep proven clearances when improving adjacent ones.
    ordered = sorted(crossings, key=lambda item: (profile[item[1]] - profile[item[0]], *item))
    separated = [(a, b, depth) for a, b, depth in ordered if reserve(a, b, depth + 0.4)]
    for a, b, depth in separated:
        for headroom in (4.5, 3.0, 1.5):
            if reserve(a, b, depth + headroom):
                break
    return [profile[b] - profile[a] - depth for a, b, depth in crossings]
