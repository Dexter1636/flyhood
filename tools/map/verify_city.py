"""Summarize generated city files and verify terrain seams and map scale."""

import argparse
from collections import Counter
import gzip
import json
from pathlib import Path

from pyproj import Geod, Transformer

from sample import fingerprint, write_json

LOCATIONS = {
    "hongqiao": (121.3365, 31.1979),
    "pudong": (121.8083, 31.1459),
    "lujiazui": (121.5015, 31.240),
    "wusongkou": (121.510, 31.395),
}


def verify(package, report_path):
    index = json.loads((package / "index.json").read_bytes())
    tile_metres = index["tileMetres"]
    segments = index["terrainSegments"]
    crs = index["projection"]["crs"]
    origin_east, origin_north = index["projection"]["originProjectedMetres"]
    project = Transformer.from_crs("EPSG:4326", crs, always_xy=True)
    points = {}
    for name, coords in LOCATIONS.items():
        east, north = project.transform(*coords)
        x, z = east - origin_east, origin_north - north
        tile = f"{int(x // tile_metres)}_{int(z // tile_metres)}"
        points[name] = {"x": round(x, 2), "z": round(z, 2), "tile": tile}

    edges = {}
    totals = Counter()
    pavement_tiles = []
    deck_edges = {}
    deck_seams = set()
    for entry in index["tiles"]:
        key = entry["id"]
        x, z = map(int, key.split("_"))
        with gzip.open(package / (key + ".tile"), "rb") as stream:
            tile = json.load(stream)
        heights = tile["terrainDm"]
        side = segments + 1
        if len(heights) != side ** 2:
            raise ValueError(f"Incomplete height grid in {key}")
        edges[x, z] = (heights[:side], heights[-side:], heights[::side], heights[side - 1::side])
        counts = {layer: len(tile.get(layer, []))
                  for layer in ("water", "roads", "bridges", "green", "buildings", "pavement", "landmarks")}
        for layer in ("decks", "guideways", "piers", "cableTowers", "trussBridges", "archBridges", "railway", "airportPavement"):
            if layer in tile:
                counts[layer] = len(tile[layer])
        totals.update(counts)
        for (a, b, c, d), _ in tile.get("decks", []):
            for pair in ((a, d), (b, c)):
                edge = tuple(sorted((round(px + x * tile_metres, 2), py, round(pz + z * tile_metres, 2))
                                    for px, py, pz in pair))
                if deck_edges.setdefault(edge, key) != key:
                    deck_seams.add(edge)
        if counts["pavement"] or counts.get("airportPavement"):
            pavement_tiles.append((x, z))
        for point in points.values():
            if point["tile"] == key:
                point["features"] = counts

    seams = 0
    for (x, z), (_, south, _, east) in edges.items():
        for neighbor, edge, opposing in (((x, z + 1), south, 0), ((x + 1, z), east, 2)):
            if neighbor in edges:
                if edge != edges[neighbor][opposing]:
                    raise ValueError(f"Terrain seam {(x, z)} → {neighbor}")
                seams += 1

    for name in ("hongqiao", "pudong"):
        x, z = map(int, points[name]["tile"].split("_"))
        if not any(abs(x - east) <= 1 and abs(z - south) <= 1 for east, south in pavement_tiles):
            raise ValueError(f"Airport pavement missing near {name}")
    if not points["lujiazui"]["features"]["buildings"] or not points["wusongkou"]["features"]["water"]:
        raise ValueError("Missing centre or estuary features")

    projected_m = ((points["hongqiao"]["x"] - points["pudong"]["x"]) ** 2
                   + (points["hongqiao"]["z"] - points["pudong"]["z"]) ** 2) ** 0.5
    geodesic_m = Geod(ellps="WGS84").inv(*LOCATIONS["hongqiao"], *LOCATIONS["pudong"])[2]
    if abs(projected_m - geodesic_m) / geodesic_m > 0.001:
        raise ValueError("Airport distance differs from WGS84 by more than 0.1%")

    files = {file.name: file.stat().st_size for file in package.iterdir()}
    largest = max(files, key=files.get)
    report = {
        "boundsLocalMetres": index["bounds"], "tiles": len(edges), "seamsChecked": seams,
        "totalTileFeatures": totals, "anchors": points,
        "airportDistanceMetres": {"projected": round(projected_m, 2), "geodesic": round(geodesic_m, 2)},
        "packageBytes": sum(files.values()), "packageFiles": len(files),
        "largestFile": {"name": largest, "bytes": files[largest]},
        "index": fingerprint(package / "index.json"),
    }
    if totals["decks"]:
        if not deck_seams:
            raise ValueError("No elevated deck edges connected across tiles")
        report["connectedCrossTileDeckEdges"] = len(deck_seams)
    write_json(report_path, report, pretty=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("package", type=Path)
    parser.add_argument("report", type=Path)
    args = parser.parse_args()
    verify(args.package, args.report)
