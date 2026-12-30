"""Build one shared grid of decimetre elevations for terrain tiles."""

from math import ceil, floor

import numpy as np
import rasterio
from rasterio import Affine
from rasterio.enums import Resampling
from rasterio.warp import reproject
from shapely import Polygon, union_all

from sample import components, packed_polygon
from tile_sample import TILE_METRES

SEGMENTS = 32
STEP = TILE_METRES / SEGMENTS


def read_heights(path, crs, origin, bounds):
    west, north, east, south = bounds
    size = (round((south - north) / STEP) + 1, round((east - west) / STEP) + 1)
    heights = np.empty(size, dtype=np.float32)
    # Pixels are centred on the common grid vertices, including its outer edges.
    grid = Affine(STEP, 0, origin[0] + west - STEP / 2,
                  0, -STEP, origin[1] - north + STEP / 2)
    with rasterio.open(path) as source:
        if source.crs is None:
            raise ValueError("Terrain source has no horizontal CRS")
        reproject(
            rasterio.band(source, 1), heights, dst_crs=crs, dst_transform=grid,
            dst_nodata=np.nan, resampling=Resampling.average,
        )
    missing = int(np.count_nonzero(~np.isfinite(heights)))
    if missing:
        raise ValueError(f"Terrain source does not cover {missing} of {heights.size} grid nodes")
    # Reject isolated surface spikes without claiming to reconstruct bare ground.
    padded = np.pad(heights, 1, mode="edge")
    windows = np.lib.stride_tricks.sliding_window_view(padded, (3, 3))
    return np.rint(np.median(windows, axis=(-2, -1)) * 10).astype(np.int32)


def triangle_height(heights, x, z):
    col = min(max(floor(x), 0), heights.shape[1] - 2)
    row = min(max(floor(z), 0), heights.shape[0] - 2)
    u, v = min(max(x - col, 0), 1), min(max(z - row, 0), 1)
    nw, ne = map(int, heights[row, col:col + 2])
    sw, se = map(int, heights[row + 1, col:col + 2])
    return (nw * (1 - u - v) + ne * u + sw * v if u + v <= 1
            else se * (u + v - 1) + ne * (1 - v) + sw * (1 - u))


def terrain_fragments(rings):
    """Cut a tile-local polygon so every fragment fits one terrain triangle."""
    polygon = Polygon(rings[0], rings[1:])
    if not polygon.is_valid:
        polygon = polygon.buffer(0)
    if polygon.is_empty:
        return
    west, north, east, south = polygon.bounds
    for row in range(max(0, floor(north / STEP)), min(SEGMENTS, ceil(south / STEP))):
        for col in range(max(0, floor(west / STEP)), min(SEGMENTS, ceil(east / STEP))):
            x, z = col * STEP, row * STEP
            for triangle in cell_triangles(x, z):
                clipped = polygon.intersection(triangle)
                for part in components(clipped, "Polygon"):
                    if part.area < 0.0001:
                        continue
                    packed = packed_polygon(part.normalize())
                    if len(set(map(tuple, packed[0]))) >= 3:
                        yield packed


def cell_triangles(x, z):
    nw, ne = (x, z), (x + STEP, z)
    sw, se = (x, z + STEP), (x + STEP, z + STEP)
    return Polygon([nw, ne, sw]), Polygon([se, sw, ne])


def terrain_openings(openings):
    """Replace only the cells cut by openings, retaining their original surface planes."""
    polygons = [Polygon(opening["outline"]) for opening in openings]
    cut = union_all(polygons)
    west, north, east, south = cut.bounds
    cells = []
    surfaces = []
    for row in range(floor(north / STEP), ceil(south / STEP)):
        for col in range(floor(west / STEP), ceil(east / STEP)):
            triangles = cell_triangles(col * STEP, row * STEP)
            if not any(cut.intersection(triangle).area > 0 for triangle in triangles):
                continue
            cells.append(row * SEGMENTS + col)
            for triangle in triangles:
                for part in components(triangle.difference(cut).normalize(), "Polygon"):
                    if part.area > 0.0001:
                        surfaces.append(packed_polygon(part))
    return {"cells": cells, "surfaces": surfaces, "openings": openings}
