import unittest

from shapely import LineString, Point, box

from coastline import ocean_polygons


class CoastlineTests(unittest.TestCase):
    def test_direction_and_island_hole(self):
        shore = [
            LineString([(5, 0), (5, 10)]),
            LineString([(7, 4), (8, 4), (8, 6), (7, 6), (7, 4)]),
            LineString([(2, 3), (2, 4)]),  # Unclosed inland fragment.
        ]
        ocean, report = ocean_polygons(shore, box(0, 0, 10, 10))
        self.assertEqual(len(ocean), 1)
        self.assertEqual(ocean[0].area, 48)
        self.assertTrue(ocean[0].covers(Point(9, 5)))
        self.assertFalse(ocean[0].covers(Point(7.5, 5)))
        self.assertEqual(report["incompleteParts"], 1)

    def test_incomplete_coastline_cannot_paint_the_whole_extent(self):
        with self.assertRaisesRegex(ValueError, "No ocean face"):
            ocean_polygons([LineString([(5, 0), (5, 8)])], box(0, 0, 10, 10))
