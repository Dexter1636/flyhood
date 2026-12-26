import unittest
from math import cos, hypot, radians, sin

from shapely import Polygon

from landmark_layout import layout_for_frontage


class LandmarkLayoutTests(unittest.TestCase):
    def test_keeps_oblique_facade_direction_and_courtyard(self):
        yaw = radians(101)

        def world(x, z):
            return (435 + x * cos(yaw) + z * sin(yaw), -207 - x * sin(yaw) + z * cos(yaw))

        exterior = [(-20, 0), (20, 0), (18, -30), (-18, -36)]
        courtyard = [(-8, -9), (-7, -17), (3, -17), (3, -9)]
        footprint = Polygon([world(*point) for point in exterior], [[world(*point) for point in courtyard]])

        anchor, layout, local = layout_for_frontage(footprint, world(-20, 0), world(20, 0))

        self.assertEqual(anchor, [435, -207])
        self.assertAlmostEqual(layout["yaw"], yaw, places=6)
        self.assertEqual(layout["facadeWidth"], 40)
        self.assertEqual(layout["rings"], [[list(point) for point in ring] for ring in (exterior, courtyard)])
        self.assertLess(hypot(*local(*world(0, 0))), 0.01)


if __name__ == "__main__":
    unittest.main()
