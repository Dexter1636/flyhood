import unittest
import xml.etree.ElementTree as ET

from sample import building_height, feature_polygon, local_xy, ORIGIN, PROJECT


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

    def test_axes_use_east_and_south(self):
        self.assertEqual(local_xy(121.5, 31.236), (0, 0))
        lon, lat = PROJECT.transform(ORIGIN[0] + 100, ORIGIN[1] - 200, direction="INVERSE")
        x, z = local_xy(lon, lat)
        self.assertAlmostEqual(x, 100, places=6)
        self.assertAlmostEqual(z, 200, places=6)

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
