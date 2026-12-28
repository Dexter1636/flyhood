import unittest

from shapely import Polygon

from airport_clearance import apply_airport_clearance, road_pier_clearance


class AirportClearanceTests(unittest.TestCase):
    def setUp(self):
        self.rings = [[(0, 0), (100, 0), (100, 30), (0, 30)]]
        self.deck = ((-10, 10, 10), (110, 10, 10), (110, 10, 20), (-10, 10, 20))

    def test_terminal_keeps_roof_and_opens_walls_on_both_sides(self):
        terminal = {"rings": self.rings, "height": 20, "terminal": 0, "airportClearanceId": "terminal"}
        tiles = {(0, 0): {"buildings": [terminal]}}
        apply_airport_clearance(tiles, {"terminal": {"mode": "canopy", "ways": ["road"]}},
                                {"road": [(self.deck, 1.5)]}, lambda _: 0)
        self.assertEqual(terminal["rings"], self.rings)
        self.assertEqual(len(terminal["terminalWalls"]), 2)
        drive = Polygon([(x, z) for x, _, z in self.deck])
        for outer, *holes in terminal["terminalWalls"]:
            self.assertFalse(Polygon(outer, holes).intersects(drive))

    def test_parking_keeps_a_lower_floor_below_the_approach(self):
        parking = {"rings": self.rings, "height": 19, "airportClearanceId": "garage"}
        tile = {"buildings": [parking]}
        apply_airport_clearance({(0, 0): tile}, {"garage": {"mode": "parking", "ways": ["road"]}},
                                {"road": [(self.deck, 1.5)]}, lambda _: 0)
        self.assertEqual(len(tile["buildings"]), 3)
        self.assertEqual(parking["rings"], self.rings)
        self.assertLess(parking["height"], 8.5)
        self.assertTrue(all(upper["baseDm"] + upper["height"] * 10 == 190 for upper in tile["buildings"][1:]))

    def test_entire_footing_must_clear_the_railway(self):
        clear = road_pier_clearance({(0, 0): {"buildings": [], "railway": [self.rings]}})
        self.assertFalse(clear(100.5, 15, 1))
        self.assertTrue(clear(102, 15, 1))
