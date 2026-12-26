import unittest

from elevated import build_elevated


class ElevatedRoadTests(unittest.TestCase):
    def test_two_ways_meet_at_same_three_dimensional_edge_across_tiles(self):
        roads = {
            "1": {"line": [(940, 20), (1000, 20)], "nodes": ["10", "11"]},
            "2": {"line": [(1090, 40), (1000, 20)], "nodes": ["12", "11"]},
        }
        visuals = {
            "deckJunctions": {"10": None, "11": 20, "12": 16},
            "elevatedWays": {"1": [12, 2], "2": [16, 2]},
            "cableBridges": {},
        }
        tiles = build_elevated(roads, visuals, lambda x, z: 20)
        west = tiles[0, 0]["decks"][-1][0]
        east = tiles[1, 0]["decks"][-1][0]
        self.assertEqual(west[1:3], [
            [round(x + 1000, 2), y, z] for x, y, z in reversed(east[1:3])
        ])
        self.assertEqual({point[1] for point in west[1:3]}, {20})
        self.assertEqual(tiles[0, 0]["decks"][0][0][0][1], 7)

    def test_lower_and_upper_roads_keep_independent_grade_at_crossing(self):
        roads = {
            "1": {"line": [(480, 500), (520, 500)], "nodes": ["10", "11"]},
            "2": {"line": [(500, 480), (500, 520)], "nodes": ["12", "13"]},
        }
        visuals = {
            "deckJunctions": {"10": 13, "11": 13, "12": 25, "13": 25},
            "elevatedWays": {"1": [12, 2], "2": [12, 2]},
            "cableBridges": {},
        }
        levels = build_elevated(roads, visuals, lambda x, z: 0)[0, 0]
        self.assertEqual([[point[1] for point in deck] for deck, _ in levels["decks"]], [[13] * 4, [25] * 4])
        self.assertEqual([pier[1] for pier in levels["piers"]], [11, 23])


if __name__ == "__main__":
    unittest.main()
