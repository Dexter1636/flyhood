import unittest

import numpy as np
from shapely import Polygon, unary_union

from terrain import STEP, terrain_fragments, triangle_height


class TerrainTests(unittest.TestCase):
    def test_sw_ne_diagonal_matches_runtime_height(self):
        heights = np.array([[0, 100], [200, 500]])
        self.assertEqual(triangle_height(heights, 0.25, 0.25), 75)
        self.assertEqual(triangle_height(heights, 0.75, 0.75), 325)
        self.assertEqual(triangle_height(heights, 1, 1), 500)

    def test_fragments_cover_surface_without_filling_hole(self):
        outer = [(1, 1), (STEP * 2 - 1, 1), (STEP * 2 - 1, STEP - 1), (1, STEP - 1)]
        hole = [(23, 10), (43, 10), (43, 20), (23, 20)]
        parts = [Polygon(rings[0], rings[1:]) for rings in terrain_fragments([outer, hole])]
        expected = Polygon(outer, [hole])
        self.assertEqual(unary_union(parts).symmetric_difference(expected).area, 0)
        self.assertAlmostEqual(sum(part.area for part in parts), expected.area)
        self.assertTrue(all(part.is_valid and part.area <= STEP ** 2 / 2 for part in parts))


if __name__ == "__main__":
    unittest.main()
