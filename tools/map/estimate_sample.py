"""Estimate map payloads from two frozen samples and explicit area scenarios."""

import argparse
import gzip
import json
from math import ceil
from pathlib import Path

from areas import NEIGHBORHOOD
from sample import extract, fingerprint, write_json
from tile_sample import partition, tile_bounds, tile_payload


def size(payload):
    raw = tile_payload(payload)
    return len(raw), len(gzip.compress(raw, compresslevel=9, mtime=0))


def tile_area(index, bounds):
    west, north, east, south = bounds
    x1, z1, x2, z2 = tile_bounds(index)
    return max(0, min(east, x2) - max(west, x1)) * max(0, min(south, z2) - max(north, z1)) / 1e6


def density(tiles, area):
    sizes = [size(tile) for tile in tiles]
    return [round(sum(row[column] for row in sizes) / area) for column in range(2)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("core", type=Path)
    parser.add_argument("neighborhood", type=Path)
    parser.add_argument("report", type=Path)
    args = parser.parse_args()
    core = json.loads(args.core.read_text(encoding="utf-8"))
    tiles = partition(core)
    candidates = [
        (index, size(tile)[0], tile_area(index, core["bounds"]))
        for index, tile in tiles.items()
        if tile_area(index, core["bounds"]) >= 0.8
    ]
    dense = sorted(candidates, key=lambda row: row[1] / row[2], reverse=True)[:4]
    dense_density = density([tiles[index] for index, _, _ in dense], sum(area for _, _, area in dense))

    ordinary, report, landmarks = extract([args.neighborhood], NEIGHBORHOOD, include_surface=True)
    ordinary_tiles = partition({**ordinary, "landmarks": landmarks})
    ordinary_area = sum(tile_area(index, report["boundsLocalMetres"]) for index in ordinary_tiles)
    ordinary_density = density(ordinary_tiles.values(), ordinary_area)

    # Surface-only proxy from a full tile with the largest water-ring payload.
    water_index = max((index for index, _, _ in candidates), key=lambda index: size(tiles[index]["water"])[0])
    water = {**tiles[water_index], "buildings": [], "landmarks": {}, "roads": [], "bridges": []}
    water_density = density([water], tile_area(water_index, core["bounds"]))

    scenarios = []
    for name, areas, airport_factor, open_factor in (
        ("compact", [45, 240, 30, 285], 0.20, 0.50),
        ("reference", [90, 450, 40, 320], 0.35, 1.00),
        ("broad", [160, 660, 50, 330], 0.60, 2.00),
    ):
        categories = []
        for label, area, rates in zip(
            ("dense", "ordinary", "airports", "waterOrOpen"),
            areas,
            (dense_density, ordinary_density,
             [round(rate * airport_factor) for rate in ordinary_density],
             [round(rate * open_factor) for rate in water_density]),
            strict=True,
        ):
            categories.append({"category": label, "km2": area, "densityBytesPerKm2": rates,
                               "estimatedBytes": [rate * area for rate in rates], "files": ceil(area)})
        scenarios.append({
            "name": name,
            "categories": categories,
            "km2": sum(areas),
            "tileFiles": sum(row["files"] for row in categories),
            "estimatedTileBytes": [sum(row["estimatedBytes"][i] for row in categories) for i in range(2)],
        })

    core_sizes = [size(tile) for tile in tiles.values()]
    write_json(args.report, {
        "columns": ["storedJson", "storedGzipLevel9"],
        "inputs": {"core": fingerprint(args.core), "neighborhood": fingerprint(args.neighborhood)},
        "core": {
            "tileFiles": len(tiles),
            "tileBytes": [sum(row[i] for row in core_sizes) for i in range(2)],
            "largestTileBytes": [max(row[i] for row in core_sizes) for i in range(2)],
        },
        "denseAnchors": dense,
        "ordinarySampleKm2": round(ordinary_area, 4),
        "ordinaryTileFiles": len(ordinary_tiles),
        "ordinaryFeatures": {name: len(layer) for name, layer in ordinary.items()},
        "surfaceProxyTile": water_index,
        "scenarios": scenarios,
        "excludes": ["index", "detailed airport assets", "landmark models", "terrain and collision", "site shell"],
    }, pretty=True)


if __name__ == "__main__":
    main()
