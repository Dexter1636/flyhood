"""Extract surveyed-in-plan airport layouts and smooth the DSM over movement areas."""

from math import atan2, ceil, degrees, floor, hypot

import numpy as np
from shapely import LineString, Point, Polygon, intersects_xy, transform
from shapely.ops import unary_union


def extract_airports(configs, elements, project):
    from airport_details import extract_airport_details
    from sample import aeroway_width, feature_polygon, points, tags, way_line

    result = {}
    for code, config in configs.items():
        kind, identifier = config["boundary"]
        boundary = elements[kind][identifier]
        if tags(boundary).get("icao") != code:
            raise ValueError(f"{code}: unexpected airport boundary")
        outline = feature_polygon(boundary, elements)
        if outline is None or not outline.is_valid:
            raise ValueError(f"{code}: invalid airport boundary")
        outline_bounds = outline.bounds
        boundary = transform(outline, project, interleaved=False)
        runways, strips = [], []
        for identifier, refs in config["runways"].items():
            way = elements["way"][int(identifier)]
            properties = tags(way)
            line = transform(way_line(way, elements["node"]), project, interleaved=False)
            ends = list(line.coords)
            if properties["ref"].split("/") != refs or len(refs) != 2:
                raise ValueError(f"{code}: runway {identifier} designations changed")
            # The digits are magnetic designations. Use them only to resolve the
            # direction of the OSM way, and use projected geometry thereafter.
            dx, dz = ends[-1][0] - ends[0][0], ends[-1][1] - ends[0][1]
            heading = degrees(atan2(dx, -dz))
            expected = int(refs[0][:2]) * 10
            if abs((heading - expected + 180) % 360 - 180) > 90:
                ends.reverse()
            start, end = ends[0], ends[-1]
            width = aeroway_width(properties)
            axis = LineString([start, end])
            if properties.get("aeroway") != "runway" or width is None or not boundary.buffer(30).covers(axis):
                raise ValueError(f"{code}: invalid runway {identifier}")
            strips.append(axis.buffer(width / 2 + 22, cap_style="square"))
            runways.append({
                "ends": [[round(value, 2) for value in point] for point in (start, end)],
                "refs": refs, "width": width, "osmWay": int(identifier),
                **config.get("details", {}).get("runwayStandards", {}).get(identifier, {}),
            })
        way_id, fraction = config["taxiStart"]
        way = elements["way"][way_id]
        taxi_line = transform(way_line(way, elements["node"]), project, interleaved=False)
        if tags(way).get("aeroway") != "taxiway" or not boundary.covers(taxi_line) or not 0 < fraction < 0.9:
            raise ValueError(f"{code}: invalid taxi spawn")
        taxi = points([taxi_line.interpolate(fraction, normalized=True).coords[0],
                       taxi_line.interpolate(fraction * taxi_line.length + 6).coords[0]])
        result[code] = {
            "layout": {"name": config["name"], "elevation": config["gradeDm"] / 10, "runways": runways,
                       "taxi": taxi, "terminals": []},
            "boundary": boundary, "strips": unary_union(strips),
        }
        if config.get("details"):
            result[code]["detailsData"] = extract_airport_details(elements, outline_bounds, project, config)
    return result


def grade_airports(grid, world, airports, tiles, aeroways):
    from airport_details import finish_airport_details
    from sample import components, points
    from terrain import STEP
    from tile_sample import tile_bounds

    west, north, _, _ = world
    report = {}
    for code, airport in airports.items():
        boundary = airport["boundary"]
        # Use the mapped movement surfaces. Preserve relief outside the airside,
        # including the neighboring railway station and landside approaches.
        pavement = []
        for index, parts in tiles.items():
            if "pavement" not in parts:
                continue
            left, top, right, bottom = tile_bounds(index)
            bw, bn, be, bs = boundary.bounds
            if right < bw or left > be or bottom < bn or top > bs:
                continue
            pavement.extend(Polygon(shell, holes) for shell, *holes in parts["pavement"])
        airside = unary_union(pavement).intersection(boundary)
        target = airside.union(airport["strips"])
        taxi_inside = boundary.difference(airport["strips"].buffer(-21))
        taxiways = [way for way in aeroways if way.get("kind") == "taxiway"]
        lines = [LineString(way["line"]) for way in taxiways]
        airport["layout"]["taxiLines"] = [
            points(part.coords) for line in lines if taxi_inside.intersects(line)
            for part in components(line.intersection(taxi_inside).simplify(0.55), "LineString") if part.length >= 2
        ]
        if "detailsData" in airport:
            finish_airport_details(airport, airside, taxiways)
        spawn = airport["layout"]["taxi"][0]
        if not airside.covers(Point(spawn)):
            raise ValueError(f"{code}: taxi spawn is outside the movement surfaces")
        level = round(airport["layout"]["elevation"] * 10)
        # Pin every vertex usable by a triangle beneath the pavement.
        flat = target.buffer(hypot(STEP, STEP))
        radius = 2 * STEP
        left, top, right, bottom = flat.buffer(radius).bounds
        i = slice(max(0, floor((left - west) / STEP)), ceil((right - west) / STEP) + 1)
        j = slice(max(0, floor((top - north) / STEP)), ceil((bottom - north) / STEP) + 1)
        window = grid[j, i]
        x = west + (i.start + np.arange(window.shape[1])) * STEP
        z = north + (j.start + np.arange(window.shape[0])) * STEP
        mask = intersects_xy(flat, x[None, :], z[:, None])
        if not mask.any():
            raise ValueError(f"{code}: no terrain vertices under the airport")
        before = window[mask]
        original = window.copy()
        for band in (2, 1):
            weight = (3 - band) / 3
            feather = intersects_xy(flat.buffer(radius * band / 2), x[None, :], z[:, None]) & ~mask
            window[feather] = np.rint(original[feather] * (1 - weight) + level * weight)
        window[mask] = level
        report[code] = {"gradeDm": level, "beforeDm": [int(before.min()), int(before.max())],
                        "pinnedVertices": int(mask.sum())}
    return report
