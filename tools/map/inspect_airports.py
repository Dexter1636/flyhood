"""Compare two public runway samples and inspect matching surface-height windows."""

import argparse
import csv
import json
from pathlib import Path

import rasterio
from pyproj import Geod
from rasterio.windows import from_bounds

from areas import AIRPORTS, CORE
from sample import fingerprint, write_json

GEOD = Geod(ellps="WGS84")


def runway_keys(row):
    return tuple(sorted((row["le_ident"], row["he_ident"])))


def endpoint(row, prefix):
    lon, lat = row[f"{prefix}_longitude_deg"], row[f"{prefix}_latitude_deg"]
    return (float(lon), float(lat)) if lon and lat else None


def separation(first, second):
    return abs(GEOD.inv(*first, *second)[2])


def compare_runways(ourairports_path, osm_path):
    with ourairports_path.open(encoding="utf-8", newline="") as stream:
        rows = [row for row in csv.DictReader(stream) if row["airport_ident"] in AIRPORTS]
    raw_osm = json.loads(osm_path.read_text(encoding="utf-8"))
    if raw_osm.get("remark"):
        raise ValueError(raw_osm["remark"])
    osm = {tuple(sorted(item["tags"]["ref"].split("/"))): item for item in raw_osm["elements"]}
    results = []
    for row in rows:
        keys = runway_keys(row)
        item = osm.get(keys)
        ends = [endpoint(row, prefix) for prefix in ("le", "he")]
        info = {
            "airport": row["airport_ident"],
            "ourairportsRef": [row["le_ident"], row["he_ident"]],
            "ourairportsId": int(row["id"]),
            "ourairportsClosedFlag": row["closed"],
            "ourairportsLengthM": round(int(row["length_ft"]) * 0.3048, 2),
            "ourairportsEndpointElevationFt": [row["le_elevation_ft"], row["he_elevation_ft"]],
            "ourairportsEndpoints": ends,
            "osmWay": item["id"] if item else None,
        }
        if item:
            route = [(p["lon"], p["lat"]) for p in item["geometry"]]
            length = sum(separation(start, end) for start, end in zip(route, route[1:]))
            info["osmWayLengthM"] = round(length, 2)
            if all(end is not None for end in ends):
                forward = [separation(end, osm_end) for end, osm_end in zip(ends, (route[0], route[-1]))]
                reverse = [separation(end, osm_end) for end, osm_end in zip(ends, (route[-1], route[0]))]
                info["ourairportsToClosestOrientedOsmEndpointM"] = [
                    round(value, 2) for value in min((forward, reverse), key=sum)
                ]
        results.append(info)
    matched = {row["osmWay"] for row in results}
    return {
        "osmSnapshot": raw_osm["osm3s"]["timestamp_osm_base"],
        "runways": results,
        "unmatchedOsmWays": [item["id"] for item in osm.values() if item["id"] not in matched],
    }


def inspect_dem(path):
    bounds = {"central-shanghai": CORE, **AIRPORTS}
    airport_east = bounds["ZSPD"]
    # The most easterly OSM runway extends east of the query bbox.
    bounds["ZSPD"] = (*airport_east[:2], 121.855, airport_east[3])
    with rasterio.open(path) as source:
        if source.crs is None or not source.crs.is_geographic:
            raise ValueError("Expected a longitude/latitude DEM")
        windows = {}
        for key, extent in bounds.items():
            window = from_bounds(*extent, transform=source.transform)
            samples = source.read(1, window=window, masked=True)
            valid = samples.compressed()
            windows[key] = {
                "boundsWGS84": extent,
                "size": [samples.shape[1], samples.shape[0]],
                "valid": int(valid.size),
                "minimumM": round(float(valid.min()), 2) if valid.size else None,
                "meanM": round(float(valid.mean()), 2) if valid.size else None,
                "maximumM": round(float(valid.max()), 2) if valid.size else None,
            }
        return {
            "sourceSize": [source.width, source.height],
            "coordinateReference": source.crs.to_string(),
            "resolutionDegrees": list(source.res),
            "windows": windows,
        }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path)
    parser.add_argument("report", type=Path)
    parser.add_argument("--dem", type=Path)
    args = parser.parse_args()
    ourairports = args.inputs / "runways.csv"
    osm = args.inputs / "airports.json"
    result = compare_runways(ourairports, osm)
    result["inputs"] = {path.name: fingerprint(path) for path in (ourairports, osm)}
    if args.dem:
        result["dem"] = inspect_dem(args.dem)
        result["inputs"][args.dem.name] = fingerprint(args.dem)
        result["rasterio"] = rasterio.__version__
    write_json(args.report, result, pretty=True)


if __name__ == "__main__":
    main()
