"""Close OSM coastlines at the build boundary, using their land-left direction."""

from itertools import pairwise
from math import hypot

from shapely import Point, STRtree, get_parts, polygonize_full, unary_union


def ocean_polygons(shorelines, area):
    network = unary_union([area.boundary, *shorelines])
    faces, cuts, dangling, invalid = polygonize_full(get_parts(network))
    polygons = list(faces.geoms)
    index = STRtree(polygons)
    votes = [set() for _ in polygons]
    for line in shorelines:
        for (x, y), (end_x, end_y) in pairwise(line.coords):
            dx, dy = end_x - x, end_y - y
            length = hypot(dx, dy)
            if length == 0:
                continue
            offset = min(0.000001, length / 10)
            sides = []
            for sign in (1, -1):
                point = Point(x + dx / 2 + sign * dy / length * offset,
                              y + dy / 2 - sign * dx / length * offset)
                sides.append(next(iter(index.query(point, predicate="within")), None))
            right, left = sides
            if right is not None and left is not None and right != left:
                votes[right].add(True)
                votes[left].add(False)
    ocean = [polygon for polygon, vote in zip(polygons, votes, strict=True) if vote == {True}]
    if not ocean:
        raise ValueError("No ocean face closed from the selected OSM coastlines")
    return ocean, {
        "shorelineParts": len(shorelines), "oceanFaces": len(ocean),
        "ambiguousFaces": votes.count({True, False}),
        "incompleteParts": sum(len(result.geoms) for result in (cuts, dangling, invalid)),
    }
