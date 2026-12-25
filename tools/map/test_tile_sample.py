import unittest

from shapely import Polygon, unary_union

from tile_sample import partition


class PartitionTests(unittest.TestCase):
    def test_water_with_hole_and_wide_road_cross_boundaries(self):
        water = [
            [(900, -100), (1100, -100), (1100, 100), (900, 100)],
            [(980, -20), (1020, -20), (1020, 20), (980, 20)],
        ]
        sample = {
            "buildings": [], "landmarks": {}, "water": [water], "green": [],
            "roads": [{"line": [(950, 0), (1050, 0)], "width": 20, "bridge": False}],
        }
        tiles = partition(sample)
        self.assertEqual(set(tiles), {(0, -1), (0, 0), (1, -1), (1, 0)})
        for layer, expected_area in (("water", 38_400), ("roads", 2_000)):
            parts = [Polygon(outer, holes) for tile in tiles.values() for outer, *holes in tile[layer]]
            self.assertAlmostEqual(unary_union(parts).area, expected_area)
            self.assertAlmostEqual(sum(part.area for part in parts), expected_area)
        self.assertTrue(all(tile["roads"] for tile in tiles.values()))

    def test_buildings_and_landmarks_have_single_owner(self):
        building = {"rings": [[(950, 0), (1030, 0), (1030, 50), (950, 50)]], "height": 27}
        sample = {
            "buildings": [building], "landmarks": {"example": [1000, -1]},
            "water": [], "roads": [], "green": [],
        }
        tiles = partition(sample)
        self.assertEqual(tiles[(0, 0)]["buildings"], [{**building, "tone": 0}])
        self.assertFalse(tiles[(1, -1)]["buildings"])
        self.assertEqual(tiles[(1, -1)]["landmarks"], {"example": [1000, -1]})
