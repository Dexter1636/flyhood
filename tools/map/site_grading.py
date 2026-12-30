"""Repair DSM relief under selected buildings before cutting map tiles."""

from math import ceil, cos, floor, hypot, sin

from shapely import Polygon, transform

from terrain import STEP, triangle_height

FEATHER_CELLS = 2.5


def grade_landmark_sites(grid, world, landmarks, grades, footprints=None):
    west, north, _, _ = world
    sites = {}
    for name, grade in grades.items():
        x, z = landmarks[name]
        column, row = (x - west) / STEP, (z - north) / STEP
        layout = (footprints or {}).get(name)
        if layout:
            perimeter, yaw = layout["rings"][0], layout["yaw"]
        else:
            width, depth = grade["extentM"]
            yaw = grade["yaw"]
            perimeter = [(-width / 2, -depth / 2), (width / 2, -depth / 2),
                         (width / 2, depth / 2), (-width / 2, depth / 2)]
        footprint = Polygon([
            (column + (u * cos(yaw) + v * sin(yaw)) / STEP, row + (-u * sin(yaw) + v * cos(yaw)) / STEP)
            for u, v in perimeter
        ])
        if layout:
            footprint = footprint.buffer(3 / STEP)
        sites[name] = (column, row, footprint, grade["heightDm"])
    return grade_sites(grid, sites)


def grade_building_sites(grid, world, buildings, grades):
    west, north, _, _ = world
    sites = {}
    for name, level in grades.items():
        if type(level) is not int:
            raise ValueError(f"Expected integer decimetres for building grade: {name}")
        footprint = transform(buildings[name], lambda x, z: ((x - west) / STEP, (z - north) / STEP),
                              interleaved=False)
        anchor = footprint.representative_point()
        sites[name] = (anchor.x, anchor.y, footprint.buffer(3 / STEP), level)
    return grade_sites(grid, sites)


def grade_sites(grid, sites):
    rows, columns = grid.shape
    pinned = {}
    softened = {}
    report = {}
    neighbors = range(-floor(FEATHER_CELLS), floor(FEATHER_CELLS) + 1)

    for name, (column, row, footprint, level) in sites.items():
        # Pin every vertex of each triangle under the structure, including across tile edges.
        left, top, right, bottom = footprint.bounds
        vertices = set()
        for j in range(max(0, floor(top)), min(rows - 1, ceil(bottom))):
            for i in range(max(0, floor(left)), min(columns - 1, ceil(right))):
                nw, ne, sw, se = (i, j), (i + 1, j), (i, j + 1), (i + 1, j + 1)
                for triangle in ((nw, ne, sw), (se, sw, ne)):
                    if Polygon(triangle).intersects(footprint):
                        vertices.update((y, x) for x, y in triangle)
        if not vertices:
            raise ValueError(f"Site grade is outside the terrain grid: {name}")

        before = [int(grid[j, i]) for j, i in vertices]
        report[name] = {
            "anchorBeforeDm": round(triangle_height(grid, column, row), 1),
            "footprintGridBeforeDm": [min(before), max(before)],
            "gradeDm": level,
            "supportVertices": len(vertices),
        }
        for j, i in vertices:
            if pinned.setdefault((j, i), level) != level:
                raise ValueError(f"Overlapping site grades disagree at grid vertex {(i, j)}")
            for dj in neighbors:
                for di in neighbors:
                    y, x = j + dj, i + di
                    distance = hypot(di, dj)
                    if not (0 < distance < FEATHER_CELLS and 0 <= y < rows and 0 <= x < columns):
                        continue
                    t = distance / FEATHER_CELLS
                    influence = 1 - t * t * (3 - 2 * t)
                    initial = int(grid[y, x])
                    # Outside the flat pad remove excess DSM relief without raising nearby low ground.
                    proposed = round(initial - max(0, initial - level) * influence)
                    softened[y, x] = min(softened.get((y, x), initial), proposed)

    for vertex, level in softened.items():
        grid[vertex] = level
    for vertex, level in pinned.items():
        grid[vertex] = level
    return report
