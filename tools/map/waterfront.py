"""Build pedestrian surfaces on the mapped banks, with separate styles for stone and park paths."""

from collections import defaultdict

from shapely import LineString, Point, Polygon, get_parts, unary_union
from shapely.ops import substring


def shore_arc(points, start, end):
    """Select the contiguous bank between two mapped vertices, independent of way direction."""
    indices = [min(range(len(points)), key=lambda i: Point(points[i]).distance(Point(anchor)))
               for anchor in (start, end)]
    if any(Point(points[i]).distance(Point(anchor)) > 2 for i, anchor in zip(indices, (start, end))):
        raise ValueError("Waterfront anchor has moved off the mapped shore")
    first, last = sorted(indices)
    if first == last:
        raise ValueError("Waterfront bank requires two distinct anchors")
    return LineString(points[first:last + 1]).simplify(0.28)


def waterfront_surfaces(config, get_way, water, buildings, roads, caps=()):
    decks = defaultdict(list)
    shorelines = defaultdict(list)
    trees = []
    supports = []
    links = []
    extent = unary_union([get_way(int(key)) for item in config.values()
                          for kind in ("walks", "areas", "boulevards") for key in item.get(kind, {})]).buffer(55)
    river = unary_union([polygon for polygon in water if polygon.intersects(extent)])
    solids = unary_union([polygon for polygon in buildings if polygon.intersects(extent)])
    streets = unary_union([
        LineString(road["line"]).buffer(road["width"] / 2 + 0.6, cap_style="flat")
        for road in roads if not road["bridge"] and extent.intersects(LineString(road["line"]))
    ])
    carriageways = []
    lane_marks = []
    for item in config.values():
        for key, (width, lanes) in item.get("boulevards", {}).items():
            if not 0 < width <= 30 or not isinstance(lanes, int) or not 1 <= lanes <= 6:
                raise ValueError(f"Invalid boulevard width or lane count: {key}")
            line = get_way(int(key)).simplify(0.25)
            carriageways.append(line.buffer(width / 2, cap_style="flat", join_style="mitre"))
            # Keep short junction and merge segments clear. Match the way's mapped lane count.
            for lane in range(1, lanes):
                offset = line.offset_curve(width * (lane / lanes - 0.5), join_style="mitre")
                for axis in get_parts(offset):
                    for start in range(7, int(axis.length) - 10, 12):
                        lane_marks.append(substring(axis, start, start + 4.5).buffer(0.12, cap_style="flat"))
    boulevard = unary_union(carriageways).difference(solids.union(river))
    decks["boulevard"].append(boulevard)
    decks["lane-mark"].append(unary_union(lane_marks).intersection(boulevard))
    obstructions = solids.buffer(0.4).union(streets).union(boulevard)
    dry = river.union(obstructions)
    fixtures = unary_union([Point(point).buffer(radius) for point, radius in caps])
    terraces = [Polygon(item["terrace"]) for item in config.values() if "terrace" in item]
    if any(not terrace.is_valid or terrace.is_empty for terrace in terraces):
        raise ValueError("Invalid waterfront terrace")
    terrace = unary_union(terraces).difference(dry)
    decks["gallery"].append(terrace)
    tree_clearance = dry.union(fixtures).union(terrace)
    for item in config.values():
        if shore := item.get("shore"):
            line = shore_arc(get_way(shore["way"]).coords[:], shore["start"], shore["end"])
            shoreline = line.difference(obstructions.union(fixtures))
            shorelines[shore["style"]].append(shoreline)
            outer = line.buffer(shore["width"], cap_style="flat").difference(dry)
            inner = line.buffer(shore["width"] * 0.50, cap_style="flat").difference(dry)
            decks[shore["style"]].append(outer.difference(inner))
            decks[f'{shore["style"]}-edge'].append(inner)
            # Place street trees on the inland side of the upper walk with room for each crown.
            for distance in range(18, int(line.length) - 12, shore["treeSpacing"]):
                centre = line.interpolate(distance)
                a, b = line.interpolate(distance - 1), line.interpolate(distance + 1)
                normal = (-(b.y - a.y) / a.distance(b), (b.x - a.x) / a.distance(b))
                for side in (-1, 1):
                    reach = shore["width"] + 4
                    tree = Point(centre.x + normal[0] * side * reach, centre.y + normal[1] * side * reach)
                    if tree_clearance.intersects(tree.buffer(3)):
                        continue
                    trees.append((tree.x, tree.y, 6.8 + distance % 13 * 0.12, 2.9))
                    if shore["style"] == "east":
                        companion = Point(tree.x + normal[0] * side * 7, tree.y + normal[1] * side * 7)
                        if not tree_clearance.intersects(companion.buffer(3.5)):
                            trees.append((companion.x, companion.y, 7.7, 3.4))
                    break
        for key, (style, width) in item.get("walks", {}).items():
            line = get_way(int(key))
            mask = solids if style == "pier" else dry
            decks[style].append(line.buffer(width / 2, cap_style="flat").difference(mask))
        for key, (style, width) in item.get("areas", {}).items():
            area = Polygon(get_way(int(key)).coords)
            if not area.is_valid or area.is_empty:
                raise ValueError(f"Invalid waterfront area: {key}")
            if style == "walkway":
                # The OSM roundabout outline is the outer rim of an elevated skywalk.
                opening = area.buffer(-width)
                if opening.is_empty:
                    raise ValueError(f"Elevated walkway has no open centre: {key}")
                bridge = area.difference(opening).difference(solids)
                decks[style].append(bridge)
                shorelines[style].append(bridge.boundary)
                axis = area.buffer(-width / 2).exterior
                for distance in range(0, int(axis.length), 6):
                    point = axis.interpolate(distance)
                    if not obstructions.intersects(point.buffer(1.1)) and all(
                        point.distance(previous) > 16 for previous in supports
                    ):
                        supports.append(point)
            else:
                decks[style].append(area.difference(solids if style == "pier" else dry))
        for key, (style, width) in item.get("links", {}).items():
            path = get_way(int(key))
            # The first node is the junction at the ring and the final node is the street landing.
            if style not in {"stairs", "bridge"} or len(path.coords) < 2 or width <= 0:
                raise ValueError(f"Invalid skywalk connection: {key}")
            links.append((path.coords[:], width, style))
            if style == "bridge":
                for distance in range(16, int(path.length) - 62, 8):
                    point = path.interpolate(distance)
                    if not obstructions.intersects(point.buffer(0.9)) and all(
                        point.distance(previous) > 19 for previous in supports
                    ):
                        supports.append(point)
        for park in item.get("groves", ()):
            area = Polygon(get_way(park).coords).difference(dry)
            paths = unary_union([part for pieces in decks.values() for part in pieces])
            west, north, east, south = area.bounds
            # Keep the middle lawns and water open and cluster trees near the mapped walking paths.
            for x in range(int(west), int(east), 14):
                for z in range(int(north), int(south), 14):
                    dx, dz = ((x + z) % 7) - 3, ((x - z) % 7) - 3
                    point = Point(x + dx, z + dz)
                    if 4 < point.distance(paths) < 15 and area.covers(point.buffer(3.2)):
                        trees.append((point.x, point.y, 5.2 + (x % 5) * 0.35, 2.25 + (z % 4) * 0.22))
    # Resolve adjacent styles and overlaps before clipping so neighbouring tiles agree at every seam.
    result = {}
    occupied = Polygon()
    for style in ("walkway", "pier", "lane-mark", "boulevard", "gallery", "plaza", "cycle", "park",
                  "east-edge", "bund-edge", "east", "bund"):
        area = unary_union(decks[style])
        if style != "walkway":
            area = area.difference(occupied)
            occupied = occupied.union(area)
        if not area.is_empty:
            result[style] = area
    for style in ("bund-edge", "east-edge", "pier"):
        if area := result.get(style):
            shore = unary_union(shorelines[style.split("-")[0]])
            shorelines[style].append(area.boundary.difference(shore.buffer(0.65)))
    return (result, {style: unary_union(lines) for style, lines in shorelines.items()}, trees,
            [point.coords[0] for point in supports], links)
