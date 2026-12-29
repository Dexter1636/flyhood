import unittest

from elevated import build_elevated, corridor_style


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

    def test_corridor_uses_one_height_at_a_layer_change_and_meets_surface(self):
        tags = {"name": "Viaduct", "highway": "trunk", "bridge": "yes", "layer": "2", "lanes": "4"}
        width_and_thickness, layer = corridor_style(tags, {"Viaduct"})
        self.assertAlmostEqual(width_and_thickness[0], 15.15)
        self.assertIsNone(corridor_style(tags | {"tunnel": "yes"}, {"Viaduct"}))
        self.assertIsNone(corridor_style(tags | {"highway": "trunk_link"}, {"Viaduct"}))
        self.assertIsNone(corridor_style(tags | {"layer": "11"}, {"Viaduct"}))
        self.assertEqual(corridor_style(tags | {"layer": "11"}, {"Viaduct"}, 2)[1], 2)
        roads = {
            "1": {"line": [(400, 20), (480, 20)], "nodes": ["10", "11"],
                  "corridor": (width_and_thickness, layer)},
            "2": {"line": [(480, 20), (560, 20)], "nodes": ["11", "12"],
                  "corridor": (width_and_thickness, 1)},
        }
        visuals = {"deckJunctions": {}, "elevatedWays": {}, "cableBridges": {}}
        decks = build_elevated(roads, visuals, lambda *_: 50, {"10"})[0, 0]["decks"]
        self.assertEqual(decks[0][0][0][1], 5.45)
        self.assertEqual(decks[1][0][1:3], list(reversed([decks[2][0][3], decks[2][0][0]])))
        self.assertEqual(decks[1][0][1][1], 15.5)

    def test_level_truss_keeps_one_pier_between_its_two_spans(self):
        roads = {"1": {"line": [(950, 20), (1058, 20)], "nodes": ["10", "11"]}}
        visuals = {
            "deckJunctions": {"10": 7.2, "11": 7.2},
            "elevatedWays": {"1": [18.4, 1.1]},
            "cableBridges": {},
            "trussWays": {"1": 7.8},
        }
        tiles = build_elevated(roads, visuals, lambda *_: 9)
        self.assertEqual(sum(len(tile.get("piers", ())) for tile in tiles.values()), 1)
        self.assertEqual(tiles[1, 0]["trussBridges"], [[4, 7.2, 20, 1, 0, 108, 18.4, 7.8]])
        self.assertEqual(tiles[1, 0]["piers"][0][:3], [4, 6.1, 20])

    def test_arch_crosses_tile_edge_without_river_piers(self):
        roads = {"1": {"line": [(640, 20), (1360, 20)], "nodes": ["10", "11"]}}
        visuals = {
            "deckJunctions": {"10": 53, "11": 53},
            "elevatedWays": {"1": [12, 3, "bridge"]},
            "cableBridges": {},
            "archBridges": {"bridge": {
                "springings": [(725, 20), (1275, 20)],
                "springY": 7, "deckY": 53, "width": 25, "rise": 105,
            }},
        }
        tiles = build_elevated(roads, visuals, lambda *_: 9)
        self.assertEqual(tiles[1, 0]["archBridges"], [[0, 7, 20, 1, 0, 550, 25, 105, 53]])
        piers = [x + col * 1000 for (col, _), tile in tiles.items()
                 for x, _, _, _ in tile.get("piers", ())]
        self.assertTrue(any(x < 725 for x in piers) and any(x > 1275 for x in piers))
        self.assertFalse(any(725 < x < 1275 for x in piers))

    def test_airport_ramp_joins_the_inside_of_a_main_road_and_returns_to_ground(self):
        ramp_tags = {"highway": "motorway_link", "bridge": "yes", "layer": "2", "lanes": "1"}
        ramp = corridor_style(ramp_tags, set(), near_airport=True)
        self.assertAlmostEqual(ramp[0][0], 5.1)
        self.assertIsNone(corridor_style(ramp_tags, set()))
        self.assertIsNone(corridor_style(ramp_tags | {"tunnel": "yes"}, set(), near_airport=True))
        roads = {
            "main": {"line": [(40, 100), (80, 100), (120, 100)], "nodes": ["1", "2", "3"],
                     "corridor": ([11.8, 1.65], 1)},
            "ramp": {"line": [(80, 100), (80, 140)], "nodes": ["2", "4"], "corridor": ramp},
        }
        visuals = {"deckJunctions": {}, "elevatedWays": {}, "cableBridges": {}}
        decks = build_elevated(roads, visuals, lambda *_: 40, {"4"})[0, 0]["decks"]
        self.assertEqual([deck[0][0][1] for deck in decks], [13, 15.5, 15.5])
        self.assertEqual(decks[-1][0][1][1], 4.45)

    def test_airport_crossing_leaves_space_below_the_upper_deck(self):
        roads = {
            "lower": {"line": [(100, 200), (300, 200)], "nodes": ["1", "2"],
                      "corridor": ([8, 1.65], 1), "airport": True},
            "upper": {"line": [(200, 100), (200, 300)], "nodes": ["3", "4"],
                      "corridor": ([8, 1.65], 2), "airport": True},
        }
        visuals = {"deckJunctions": {}, "elevatedWays": {}, "cableBridges": {}}
        decks = {key: [] for key in roads}
        report = {}
        build_elevated(roads, visuals, lambda *_: 0, clearance_decks=decks, grade_report=report)
        self.assertEqual(report["atLeast4_5m"], 1)
        self.assertEqual(report["overlapping"], 0)
        self.assertEqual(report["minimumGapM"], 4.5)

    def test_airport_pier_moves_along_its_road_to_clear_a_lower_deck(self):
        roads = {
            "lower": {"line": [(150, 125), (250, 125)], "nodes": ["1", "2"],
                      "corridor": ([8, 1.65], 1), "airport": True},
            "upper": {"line": [(200, 100), (200, 200)], "nodes": ["3", "4"],
                      "corridor": ([8, 1.65], 2), "airport": True},
        }
        visuals = {"deckJunctions": {}, "elevatedWays": {}, "cableBridges": {}}
        tile = build_elevated(roads, visuals, lambda *_: 0, pier_clear=lambda *_: True)[0, 0]
        lower_piers = [x for x, _, z, _ in tile["piers"] if z == 125]
        upper_piers = [z for x, _, z, _ in tile["piers"] if x == 200]
        self.assertEqual(lower_piers, [175, 225])
        self.assertEqual(upper_piers, [119, 175])

    def test_shifted_airport_decks_join_even_if_ways_run_in_opposite_directions(self):
        roads = {
            "one": {"line": [(20, 20), (80, 20)], "nodes": ["1", "2"],
                    "corridor": ([10, 1.65], 1), "centerOffset": 3.35, "airport": True},
            "two": {"line": [(140, 20), (80, 20)], "nodes": ["3", "2"],
                    "corridor": ([10, 1.65], 1), "centerOffset": -1.65, "airport": True},
        }
        visuals = {"deckJunctions": {}, "elevatedWays": {}, "cableBridges": {}}
        decks = build_elevated(roads, visuals, lambda *_: 0, {"3"})[0, 0]["decks"]
        self.assertEqual(sorted(point[2] for point in decks[1][0] if point[0] == 80), [17.5, 27.5])
        self.assertEqual(sorted(point[2] for point in decks[3][0] if point[0] == 80), [17.5, 27.5])
        self.assertEqual(sorted(point[2] for point in decks[2][0] if point[0] == 140), [15, 25])

    def test_short_approach_descends_across_way_boundary(self):
        roads = {
            "deck": {"line": [(10, 100), (190, 100)], "nodes": ["1", "2"],
                     "corridor": ([8, 1.65], 1), "airport": True},
            "ramp": {"line": [(190, 100), (200, 100)], "nodes": ["2", "3"],
                     "corridor": ([8, 1.65], 1), "airport": True},
        }
        visuals = {"deckJunctions": {}, "elevatedWays": {}, "cableBridges": {}}
        decks = {key: [] for key in roads}
        build_elevated(roads, visuals, lambda *_: 40, {"3"}, clearance_decks=decks)
        first, last, *_ = decks["ramp"][0][0]
        self.assertAlmostEqual(first[1], 5.2)
        self.assertAlmostEqual(last[1], 4.45)
        self.assertAlmostEqual(decks["deck"][-1][0][1][1], first[1])


if __name__ == "__main__":
    unittest.main()
