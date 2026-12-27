"""Partition the frozen Phase 01A render sample into one-kilometre tiles."""

import argparse
import gzip
from collections import defaultdict
from itertools import pairwise, product
import json
from math import ceil, floor, hypot
from pathlib import Path

from shapely import LineString, Polygon, box, unary_union

from sample import components, packed_polygon, write_json

TILE_METRES = 1000


def tile_index(x, z):
    return floor(x / TILE_METRES), floor(z / TILE_METRES)


def tile_bounds(index):
    x, z = (axis * TILE_METRES for axis in index)
    return x, z, x + TILE_METRES, z + TILE_METRES


def clip_surface(polygon):
    west, north, east, south = polygon.bounds
    xs = range(floor(west / TILE_METRES), ceil(east / TILE_METRES))
    zs = range(floor(north / TILE_METRES), ceil(south / TILE_METRES))
    for index in product(xs, zs):
        clipped = polygon.intersection(box(*tile_bounds(index)))
        for part in components(clipped, "Polygon"):
            if part.area > 0:
                yield index, packed_polygon(part)


def road_surfaces(road):
    for (x, z), (end_x, end_z) in pairwise(road["line"]):
        dx, dz = end_x - x, end_z - z
        length = hypot(dx, dz)
        if length == 0:
            continue
        half_width = road["width"] / (2 * length)
        ox, oz = -dz * half_width, dx * half_width
        yield Polygon([
            (x + ox, z + oz), (end_x + ox, end_z + oz),
            (end_x - ox, end_z - oz), (x - ox, z - oz),
        ])


def partition(sample):
    tiles = defaultdict(lambda: {
        "buildings": [], "landmarks": {}, "water": [], "green": [], "roads": [], "bridges": [],
    })
    for number, building in enumerate(sample["buildings"]):
        if building.get("replaced"):
            continue
        outer, *holes = building["rings"]
        anchor = Polygon(outer, holes).representative_point()
        tiles[tile_index(anchor.x, anchor.y)]["buildings"].append({**building, "tone": number % 4})

    for name, point in sample["landmarks"].items():
        tiles[tile_index(*point)]["landmarks"][name] = point

    for layer in ("water", "green", "railway"):
        for outer, *holes in sample.get(layer, []):
            for index, rings in clip_surface(Polygon(outer, holes)):
                tiles[index].setdefault(layer, []).append(rings)

    for road in sample["roads"]:
        layer = "bridges" if road["bridge"] else "roads"
        for surface in road_surfaces(road):
            for index, rings in clip_surface(surface):
                tiles[index][layer].append(rings)

    pavement = [Polygon(outer, holes) for outer, *holes in sample.get("pavement", [])]
    pavement.extend(
        LineString(aeroway["line"]).buffer(aeroway["width"] / 2, quad_segs=4, cap_style="flat")
        for aeroway in sample.get("aeroways", [])
    )
    if pavement:
        # Join curves and overlapping apron/centreline surfaces before triangulation.
        joined = unary_union([polygon if polygon.is_valid else polygon.buffer(0) for polygon in pavement])
        for surface in components(joined.normalize(), "Polygon"):
            for index, rings in clip_surface(surface):
                tiles[index].setdefault("pavement", []).append(rings)

    return dict(sorted(tiles.items()))


def tile_payload(value):
    return (json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":")) + "\n").encode()


def write_tiles(sample, output):
    tiles = partition(sample)
    entries = [
        {"id": f"{x}_{z}", "bounds": tile_bounds((x, z))}
        for x, z in tiles
    ]
    # Catch old outputs so every file in the served directory belongs to this build.
    expected = {"index.json", *(f"{entry['id']}.tile" for entry in entries)}
    previous = {path.name for pattern in ("*.json", "*.json.gz", "*.tile") for path in output.glob(pattern)}
    stale = previous - expected
    if stale:
        raise ValueError(f"Use an empty output directory; obsolete tile IDs: {', '.join(sorted(stale))}")
    output.mkdir(parents=True, exist_ok=True)
    for entry, tile in zip(entries, tiles.values(), strict=True):
        path = output / f"{entry['id']}.tile"
        path.write_bytes(gzip.compress(tile_payload(tile), compresslevel=9, mtime=0))
    write_json(output / "index.json", {"version": 1, "tileMetres": TILE_METRES, "tiles": entries})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sample", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    write_tiles(json.loads(args.sample.read_text(encoding="utf-8")), args.output)


if __name__ == "__main__":
    main()
