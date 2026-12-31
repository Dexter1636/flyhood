import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from tempfile import TemporaryDirectory

from shapely.geometry import Point, Polygon

from sample import building_height, extract, feature_polygon, local_xy, ORIGIN, PROJECT


class SampleTests(unittest.TestCase):
    def test_height_precedence(self):
        self.assertEqual(
            building_height({"building": "yes", "height": "100 ft", "building:levels": "5"}, 600),
            (30.48, "tag"),
        )
        self.assertEqual(
            building_height({"building": "yes", "height": "unknown", "building:levels": "5"}, 600),
            (16, "levels"),
        )
        self.assertEqual(building_height({"building": "house"}, 600), (7, "estimated"))

    def test_height_falls_back_for_out_of_range_levels(self):
        self.assertEqual(
            building_height({"building": "yes", "building:levels": "1235678911121415"}, 1148),
            (19, "estimated"),
        )
        self.assertEqual(
            building_height({"building": "yes", "building:levels": "500"}, 1148),
            (1600, "levels"),
        )
        self.assertEqual(
            building_height({"building": "yes", "building:levels": "501"}, 1148),
            (19, "estimated"),
        )

    def test_configured_tower_uses_its_own_height_and_does_not_duplicate_the_podium(self):
        osm = ET.Element("osm")
        coordinates = [(0, 0), (4, 0), (4, 4), (0, 4), (1, 1), (2, 1), (2, 2), (1, 2)]
        for key, (x, z) in enumerate(coordinates, start=1):
            ET.SubElement(osm, "node", id=str(key), lon=str(x), lat=str(z))
        for key, nodes, properties in [
            ("101", [1, 2, 3, 4, 1], {"building": "commercial", "height": "20"}),
            ("102", [5, 6, 7, 8, 5], {"building:part": "yes", "height": "100"}),
            ("103", [1, 5, 8, 4, 1], {"building": "yes", "height": "5"}),
        ]:
            way = ET.SubElement(osm, "way", id=key)
            for ref in nodes:
                ET.SubElement(way, "nd", ref=str(ref))
            for name, value in properties.items():
                ET.SubElement(way, "tag", k=name, v=value)
        visuals = {"buildingParts": {"way/102": "way/101"}, "buildingGradesDm": {"way/101": 52},
                   "buildingReplacements": {}, "elevatedWays": {}}
        with TemporaryDirectory() as folder:
            source = Path(folder) / "parts.osm"
            ET.ElementTree(osm).write(source)
            layers, _, _ = extract([source], (-1, -1, 5, 5), True, project=lambda x, z: (x, z), visuals=visuals)
            visual_landmark, _, _ = extract(
                [source], (-1, -1, 5, 5), True, project=lambda x, z: (x, z),
                landmark_ways={101: "tower"}, visuals=visuals | {"buildingParts": {}},
            )
            visuals["buildingReplacements"]["way/102"] = "tower"
            remodeled, _, landmarks = extract([source], (-1, -1, 5, 5), True,
                                              project=lambda x, z: (x, z), visuals=visuals)
            visuals["buildingReplacements"]["way/101"] = "podium"
            del visuals["buildingGradesDm"]["way/101"]
            complex_layers, _, complex_landmarks = extract([source], (-1, -1, 5, 5), True,
                                                           project=lambda x, z: (x, z), visuals=visuals)
        neighbor, podium, tower = [building for building in layers["buildings"] if not building.get("replaced")]
        self.assertEqual(neighbor["height"], 5)
        self.assertEqual((podium["height"], tower["height"], tower["source"]), (20, 100, "tag"))
        self.assertEqual(Polygon(podium["rings"][0], podium["rings"][1:]).intersection(Polygon(tower["rings"][0])).area, 0)
        self.assertTrue(layers["buildingGradeFootprints"]["way/101"].equals(Polygon([(0, 0), (4, 0), (4, 4), (0, 4)])))
        self.assertTrue(visual_landmark["buildingGradeFootprints"]["way/101"].equals(layers["buildingGradeFootprints"]["way/101"]))
        self.assertEqual(landmarks["tower"], [1.5, 1.5])
        self.assertEqual(remodeled["buildings"][:-1], layers["buildings"][:-1])
        self.assertEqual(remodeled["buildings"][-1], {"replaced": True})
        self.assertEqual(complex_landmarks, {"tower": [1.5, 1.5], "podium": [2.0, 2.0]})
        self.assertEqual(len(complex_layers["buildings"]), len(remodeled["buildings"]))
        self.assertEqual([building for building in complex_layers["buildings"] if not building.get("replaced")], [neighbor])

    def test_axes_use_east_and_south(self):
        self.assertEqual(local_xy(121.5, 31.236), (0, 0))
        lon, lat = PROJECT.transform(ORIGIN[0] + 100, ORIGIN[1] - 200, direction="INVERSE")
        x, z = local_xy(lon, lat)
        self.assertAlmostEqual(x, 100, places=6)
        self.assertAlmostEqual(z, 200, places=6)

    def test_footprint_override_keeps_courtyard_open(self):
        osm = """<osm>
        <node id="1" lon="0" lat="0"/><node id="2" lon="8" lat="0"/>
        <node id="3" lon="8" lat="8"/><node id="4" lon="0" lat="8"/>
        <way id="10">
          <nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="4"/><nd ref="1"/>
          <tag k="building" v="yes"/><tag k="height" v="12"/>
        </way></osm>"""
        outline = [(1, 1), (7, 1), (7, 3), (3, 3), (3, 7), (1, 7)]
        overrides = {"way/10": outline}
        visuals = {"buildingFootprintOverrides": overrides, "buildingFinishes": {"way/10": "xinhong-library"},
                   "buildingGradesDm": {"way/10": 42},
                   "buildingReplacements": {}, "elevatedWays": {}}
        with TemporaryDirectory() as folder:
            path = Path(folder) / "library.osm"
            path.write_text(osm, encoding="utf-8")
            options = {"project": lambda x, z: (x, z), "visuals": visuals}
            layers, _, _ = extract([path], (-1, -1, 9, 9), True, **options)
            building, = layers["buildings"]
            self.assertEqual((building["height"], building["finish"]), (12, "xinhong-library"))
            footprint = Polygon(*building["rings"])
            self.assertTrue(footprint.equals(Polygon(outline)))
            self.assertTrue(layers["buildingGradeFootprints"]["way/10"].equals(footprint))
            self.assertFalse(footprint.covers(Point(5, 5)))
            overrides["way/10"] = [(-1, 1), (2, 1), (2, 2), (-1, 2)]
            with self.assertRaisesRegex(ValueError, "Invalid inset building footprint: way/10"):
                extract([path], (-1, -1, 9, 9), True, **options)

    def test_relation_joins_split_outer_and_preserves_inner_ring(self):
        coordinates = [(0, 0), (10, 0), (10, 10), (0, 10), (2, 2), (4, 2), (4, 4), (2, 4)]
        nodes = {
            index: ET.Element("node", {"lon": str(x), "lat": str(y)})
            for index, (x, y) in enumerate(coordinates)
        }
        ways = {}
        for key, refs in enumerate(((0, 1, 2), (2, 3, 0), (4, 5, 6, 7, 4))):
            ways[key] = ET.Element("way")
            for ref in refs:
                ET.SubElement(ways[key], "nd", ref=str(ref))
        relation = ET.fromstring(
            '<relation><member type="way" ref="0" role="outer"/>'
            '<member type="way" ref="1" role="outer"/>'
            '<member type="way" ref="2" role="inner"/></relation>'
        )
        self.assertIsNone(feature_polygon(ways[0], {"node": nodes, "way": ways}))
        result = feature_polygon(relation, {"node": nodes, "way": ways})
        self.assertIsNotNone(result)
        self.assertEqual(result.area, 96)
        self.assertEqual(len(result.interiors), 1)
        del ways[1]
        self.assertIsNone(feature_polygon(relation, {"node": nodes, "way": ways}))


if __name__ == "__main__":
    unittest.main()
