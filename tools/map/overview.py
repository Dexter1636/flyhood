"""Derive the paused flight map's water layer from a built city package."""

import argparse
import gzip
import json
from pathlib import Path

from shapely import Polygon, make_valid, union_all
from shapely.affinity import translate

from sample import components, write_json


def build_overview(package):
    index = json.loads((package / "index.json").read_bytes())
    patches = []
    for tile in index["tiles"]:
        west, north, _, _ = tile["bounds"]
        source = package / (tile["id"] + ".tile")
        rings = json.loads(gzip.decompress(source.read_bytes()))["water"]
        polygons = [Polygon(outer, holes) for outer, *holes in rings]
        if polygons:
            patch = union_all([poly if poly.is_valid else make_valid(poly) for poly in polygons], grid_size=1)
            patches.append(translate(patch, west, north))
    water = union_all(patches, grid_size=1).simplify(18, preserve_topology=True).normalize()
    details = [
        [[[round(x), round(z)] for x, z in list(ring.coords)[:-1]]
         for ring in [polygon.exterior, *polygon.interiors] if len(ring.coords) > 3]
        for polygon in components(water, "Polygon") if polygon.area >= 8_000
    ]
    output = package / "overview.json"
    write_json(output, {"water": details})
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("package", type=Path)
    print(build_overview(parser.parse_args().package))
