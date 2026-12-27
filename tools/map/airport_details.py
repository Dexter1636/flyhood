"""Build airport visual details from mapped airside features and explicit estimates."""

from math import hypot
import re

from shapely import LineString, Point, transform
from shapely.ops import nearest_points


def extract_airport_details(elements, bounds, project, config):
    from sample import feature_polygon, tags, way_line

    features = {"parking_position": [], "holding_position": [], "gate": []}
    for node in elements["node"].values():
        labels = tags(node)
        kind = labels.get("aeroway")
        if kind not in features:
            continue
        lon, lat = float(node.get("lon")), float(node.get("lat"))
        if not (bounds[0] <= lon <= bounds[2] and bounds[1] <= lat <= bounds[3]):
            continue
        ref = labels.get("ref", "")
        if kind == "holding_position" or re.fullmatch(r"[A-Z0-9-]{1,8}", ref):
            features[kind].append((int(node.get("id")), Point(project(lon, lat)), ref))

    details = config["details"]
    parking = []
    numbered_lines = []
    for way in elements["way"].values():
        if tags(way).get("aeroway") != "parking_position":
            continue
        line = way_line(way, elements["node"])
        if line is not None and any(bounds[0] <= x <= bounds[2] and bounds[1] <= y <= bounds[3] for x, y in line.coords):
            local = transform(line, project, interleaved=False)
            parking.append(local)
            ref = tags(way).get("ref", "")
            if details.get("parkingRefsOnWays") and re.fullmatch(r"[A-Z0-9-]{1,8}", ref):
                numbered_lines.append((int(way.get("id")), local, ref))
    terminals = []
    for identifier in config["terminals"]:
        kind, key = identifier.split("/")
        outline = feature_polygon(elements[kind][int(key)], elements)
        terminals.append(transform(outline, project, interleaved=False))
    tower = None
    if tower_id := details.get("tower"):
        node = elements["node"][tower_id]
        tower = project(float(node.get("lon")), float(node.get("lat")))
    return {"features": features, "parking": parking, "numberedLines": numbered_lines,
            "terminals": terminals, "config": details, "tower": tower}


def line_direction(line, point, away_from=None):
    along = line.project(point)
    candidates = [line.interpolate(along - min(along, 8)),
                  line.interpolate(along + min(line.length - along, 8))]
    if away_from is not None:
        candidates.sort(key=lambda p: p.distance(away_from), reverse=True)
    else:
        candidates.sort(key=lambda p: p.distance(point), reverse=True)
    return next((target for target in candidates if point.distance(target) >= 1.5), None)


def finish_airport_details(airport, airside, taxiways):
    from sample import components, points

    data = airport["detailsData"]
    boundary = airport["boundary"]
    strips = airport["strips"]
    safe = airside.difference(strips.buffer(-22))
    linework = [part for line in data["parking"] if safe.intersects(line)
                for part in components(line.intersection(safe).simplify(0.3), "LineString") if part.length >= 3]
    taxiways = [way for way in taxiways if boundary.intersects(LineString(way["line"]))]
    taxi_lines = [(LineString(way["line"]), way["width"]) for way in taxiways]
    details = {"parkingLines": [points(line.coords) for line in linework], "stands": [], "holds": [], "bridges": []}
    stands = {}
    for node_id, stop, ref in data["features"]["parking_position"]:
        if not safe.covers(stop):
            continue
        line = min(linework, key=lambda item: item.distance(stop), default=None)
        if line is None or line.distance(stop) > 12:
            continue
        shell = min(data["terminals"], key=lambda terminal: terminal.distance(stop))
        target = line_direction(line, stop, shell if shell.distance(stop) < 95 else None)
        if target is None:
            continue
        stands[("node", node_id)] = (stop, target, ref)

    # On some aprons the reference is carried by the whole lead-in way.
    # Infer its stopping end only where the terminal resolves the direction.
    for way_id, line, ref in data["numberedLines"]:
        a, b = Point(line.coords[0]), Point(line.coords[-1])
        def terminal_distance(point):
            return min(shell.distance(point) for shell in data["terminals"])

        stop, outer = sorted((a, b), key=terminal_distance)
        distance = terminal_distance(stop)
        if not (12 <= distance <= 68 and terminal_distance(outer) - distance >= 7 and safe.covers(stop)):
            continue
        if any(other_ref == ref and stop.distance(other) < 30 for other, _, other_ref in stands.values()):
            continue
        target = line_direction(line, stop)
        if target is not None and safe.covers(target):
            stands[("way", way_id)] = (stop, target, ref)
    details["stands"] = [{"ref": ref, "axis": points([stop.coords[0], target.coords[0]])}
                          for stop, target, ref in stands.values()]

    for _, point, _ in data["features"]["holding_position"]:
        if not airside.covers(point):
            continue
        line, width = min(taxi_lines, key=lambda item: item[0].distance(point), default=(None, 0))
        if line is None or line.distance(point) > 6:
            continue
        # Guide vectors point away from the nearest runway, solid bars face the taxiing player.
        axis = min((LineString(runway["ends"]) for runway in airport["layout"]["runways"]),
                   key=lambda runway: runway.distance(point))
        target = line_direction(line, point, axis)
        if target is not None:
            details["holds"].append({"axis": points([point.coords[0], target.coords[0]]),
                                     "width": min(24, max(10, round(width * 0.82, 2)))})

    # Passenger gate refs and stand refs can use separate numbering systems.
    # Tie each mapped gate to a paved passenger stand in front of the same terminal.
    gates = data["features"]["gate"]
    used_stands = set()
    apron_margin = airside.buffer(5)
    for _, gate, _ in gates:
        shell = min(data["terminals"], key=lambda terminal: terminal.distance(gate))
        if shell.distance(gate) > 55:
            continue
        root = nearest_points(shell.boundary, gate)[0]
        nearby = [(identifier, stop, target) for identifier, (stop, target, _) in stands.items()
                  if identifier not in used_stands and 20 <= shell.distance(stop) <= 70
                  and gate.distance(stop) <= 43 and root.distance(stop) <= 84
                  and shell.distance(target) >= shell.distance(stop) - 1]
        if not nearby:
            continue
        identifier, stop, target = min(nearby, key=lambda match: gate.distance(match[1]))
        bridge = bridge_axis(root, stop, target, shell, apron_margin)
        if bridge:
            details["bridges"].append(points(bridge))
            used_stands.add(identifier)

    start = data["config"].get("apronStand")
    if isinstance(start, int):
        start = ("node", start)
    elif start is not None:
        start = tuple(start)
    if start is not None:
        if start not in stands:
            raise ValueError("Airport apron spawn has no paved mapped stand")
        stop, target, ref = stands[start]
        # Start behind the stop arrow, facing the terminal along the approach to the stand.
        dx, dz = target.x - stop.x, target.y - stop.y
        length = hypot(dx, dz)
        eye = Point(stop.x + dx * 23 / length, stop.y + dz * 23 / length)
        if not airside.covers(eye):
            raise ValueError("Airport apron spawn is outside the pavement")
        details["apron"] = {"ref": ref, "axis": points([eye.coords[0], stop.coords[0]])}
    airport["layout"]["details"] = details


def bridge_axis(root, stop, target, shell, apron_margin):
    dx, dz = target.x - stop.x, target.y - stop.y
    length = hypot(dx, dz)
    # Stop the corridor outside the parking centreline, on the terminal side.
    side = 1 if (root.x - stop.x) * -dz + (root.y - stop.y) * dx > 0 else -1
    tip = Point(stop.x - side * dz * 6 / length, stop.y + side * dx * 6 / length)
    path = LineString([root, tip])
    if path.length >= 12 and not shell.contains(tip) and apron_margin.covers(path.interpolate(0.78, normalized=True)):
        return [root.coords[0], tip.coords[0]]
    return None


def add_approach_lights(airport, height_at):
    """Place an authored lighting pattern on the same projected axis and terrain."""
    config = airport["detailsData"]["config"]
    details = airport["layout"]["details"]
    details["approaches"] = {}
    if tower := airport["detailsData"]["tower"]:
        x, z = tower
        details["tower"] = [round(x, 2), round(height_at(x, z), 2), round(z, 2)]
    for runway in airport["layout"]["runways"]:
        for index, ref in enumerate(runway["refs"]):
            if ref not in config["approaches"]:
                continue
            (x, z), (end_x, end_z) = runway["ends"][::1 if index == 0 else -1]
            length = hypot(end_x - x, end_z - z)
            dx, dz = (end_x - x) / length, (end_z - z) / length
            plan = config["approaches"][ref]
            inset = runway.get("thresholdInset", 0)

            def mark(distance, offset):
                at_x, at_z = x + dx * (distance + inset) - dz * offset, z + dz * (distance + inset) + dx * offset
                return [round(at_x, 2), round(height_at(at_x, at_z), 2), round(at_z, 2)]

            white = []
            for distance in range(30, plan["length"] + 1, 30):
                crossbar = distance in plan["crossbars"]
                spacing = range(-15, 16, 3) if crossbar else (-1.5, 0, 1.5)
                # Inside the physical runway the displaced approach fixtures are inset.
                white.extend(mark(-distance, side) for side in spacing)
            lights = {"white": white}
            if plan.get("redSideRows"):
                lights["red"] = [mark(-distance, side) for distance in range(30, 271, 30) for side in (-10, 10)]
            if plan.get("papi"):
                side = -1 if plan["papi"] == "left" else 1
                lights["papi"] = [mark(300, side * (runway["width"] / 2 + 14 + number * 9))
                                  for number in range(4)]
            details["approaches"][ref] = lights
