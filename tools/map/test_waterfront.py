import unittest

from shapely import LineString, Polygon, box

from waterfront import shore_arc, waterfront_surfaces


class WaterfrontTest(unittest.TestCase):
    def test_anchors_select_same_bank_when_way_is_reversed(self):
        points = [(0, 0), (0, 20), (0, 40), (10, 40), (10, 0)]
        start, end = (0, 0), (0, 40)
        self.assertEqual(shore_arc(points, start, end).length, 40)
        self.assertTrue(shore_arc(points[::-1], start, end).equals(shore_arc(points, start, end)))
        with self.assertRaises(ValueError):
            shore_arc(points, (0, -5), end)

    def test_bank_decks_respect_water_buildings_and_roads(self):
        ways = {
            1: LineString([(0, 0), (0, 40), (15, 40), (15, 0), (0, 0)]),
            2: LineString([(-12, 0), (-12, 40)]),
        }
        water = Polygon(ways[1].coords)
        building = box(-8, 21, -4, 26)
        road = {"line": [(-30, 9), (-2, 9)], "width": 4, "bridge": False}
        settings = {"test": {
            "shore": {"way": 1, "start": (0, 0), "end": (0, 40), "style": "bund", "width": 15, "treeSpacing": 20},
            "walks": {"2": ["park", 4]},
        }}
        decks, edges, _, _, _ = waterfront_surfaces(settings, ways.__getitem__, [water], [building], [road])
        self.assertGreater(decks["bund-edge"].area, 200)
        self.assertEqual(decks["bund-edge"].intersection(water).area, 0)
        self.assertEqual(decks["bund"].intersection(decks["park"]).area, 0)
        self.assertEqual(decks["bund-edge"].intersection(building).area, 0)
        self.assertEqual(decks["bund-edge"].intersection(box(-13, 8, -3, 10)).area, 0)
        self.assertGreater(edges["bund"].length, 30)

    def test_skywalk_has_an_open_centre_and_clear_supports(self):
        outline = box(-20, -20, 20, 20)
        road = {"line": [(-30, 0), (30, 0)], "width": 8, "bridge": False}
        decks, _, _, supports, _ = waterfront_surfaces(
            {"test": {"areas": {"1": ["walkway", 5]}}}, lambda _: outline.exterior,
            [], [], [road],
        )
        self.assertEqual(decks["walkway"].area, 700)
        self.assertFalse(decks["walkway"].intersects(box(-14, -14, 14, 14)))
        self.assertTrue(supports)
        self.assertTrue(all(abs(z) > 5.6 for _, z in supports))

    def test_boulevard_and_lane_marks_do_not_cover_the_walk_or_buildings(self):
        ways = {
            1: LineString([(0, 0), (0, 80)]),
            2: LineString([(-4, 0), (-4, 80)]),
        }
        obstruction = box(-5, 22, -2, 27)
        settings = {"test": {"boulevards": {"1": [10.2, 3]}, "walks": {"2": ["plaza", 5]}}}
        decks, _, _, _, _ = waterfront_surfaces(settings, ways.__getitem__, [], [obstruction], [])
        asphalt, marks, walk = (decks[style] for style in ("boulevard", "lane-mark", "plaza"))
        self.assertGreater(marks.area, 3)
        self.assertEqual(asphalt.intersection(marks).area, 0)
        self.assertEqual(asphalt.union(marks).intersection(walk).area, 0)
        self.assertEqual(asphalt.union(marks).intersection(obstruction).area, 0)
        self.assertGreater(walk.area, 0)


if __name__ == "__main__":
    unittest.main()
