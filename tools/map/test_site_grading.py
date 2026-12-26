import unittest

import numpy as np

from site_grading import grade_landmark_sites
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


if __name__ == "__main__":
    unittest.main()
