import unittest

import numpy as np
from shapely import Polygon, box

from build import building_base
from site_grading import grade_building_sites, grade_landmark_sites
from terrain import STEP, triangle_height


class LandmarkGradeTests(unittest.TestCase):
    def test_pad_levels_all_triangles_across_a_tile_edge_and_blends_into_ground(self):
        grid = np.full((33, 65), 280, dtype=np.int32)
        grid[16, 28] = 21
        bounds = (0, 0, 2000, 1000)
        landmarks = {"hotel": (995, 500)}
        grades = {"hotel": {"heightDm": 54, "extentM": [92, 68], "yaw": 0.26}}

        report = grade_landmark_sites(grid, bounds, landmarks, grades)

        for x in np.linspace(956, 1034, 21):
            for z in np.linspace(480, 520, 21):
                self.assertAlmostEqual(triangle_height(grid, x / STEP, z / STEP), 54)
        self.assertEqual(report["hotel"]["anchorBeforeDm"], 280)
        self.assertEqual(report["hotel"]["gradeDm"], 54)
        self.assertGreater(int(grid[16, 29]), 54)
        self.assertLess(int(grid[16, 29]), 280)
        self.assertEqual(int(grid[16, 28]), 21)
        self.assertEqual(int(grid[16, 20]), 280)

    def test_ordinary_building_uses_graded_ground_for_every_exterior_wall(self):
        grid = np.full((33, 65), 105, dtype=np.int32)
        bounds = (-19000, 2000, -17000, 3000)
        grid[16, 27] = 34
        shell = [(-18050, 2460), (-17955, 2460), (-17955, 2480), (-18020, 2480),
                 (-18020, 2530), (-18050, 2530)]
        routeside = box(-17964, 2490, -17930, 2516)
        report = grade_building_sites(
            grid, bounds, {"way/1": Polygon(shell), "way/2": routeside},
            {"way/1": 42, "way/2": 42},
        )

        def height_at(x, z):
            return triangle_height(grid, (x - bounds[0]) / STEP, (z - bounds[1]) / STEP)

        self.assertEqual(report["way/1"]["footprintGridBeforeDm"], [105, 105])
        self.assertEqual(building_base([shell], height_at), 42)
        exterior = Polygon(shell).exterior
        for offset in np.linspace(0, exterior.length, 101):
            point = exterior.interpolate(offset)
            self.assertAlmostEqual(height_at(point.x, point.y), 42)
        self.assertAlmostEqual(height_at(-18000, 2495), 42)
        self.assertEqual(grid[16, 27], 34)
        self.assertEqual(grid[16, 22], 105)


if __name__ == "__main__":
    unittest.main()
