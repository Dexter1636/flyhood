import unittest

from airport_placement import lane_placement_offset


class AirportPlacementTest(unittest.TestCase):
    def test_yingbin_road_reference_line_at_lane_edge(self):
        tags = {"oneway": "yes", "lanes": "6", "placement": "right_of:2"}
        self.assertAlmostEqual(lane_placement_offset(tags, 3.35), 3.35)

    def test_lane_middle_and_left_edge(self):
        for placement, expected in (("middle_of:3", -3.35), ("left_of:3", -1.675)):
            with self.subTest(placement=placement):
                tags = {"oneway": "yes", "lanes": "3", "placement": placement}
                self.assertAlmostEqual(lane_placement_offset(tags, 3.35), expected)

    def test_reverse_oneway_still_follows_the_osm_way(self):
        tags = {"oneway": "-1", "lanes": "4", "placement": "right_of:1"}
        self.assertAlmostEqual(lane_placement_offset(tags, 3.35), 3.35)

    def test_ambiguous_tags_keep_the_reference_line_centred(self):
        for tags in (
            {"oneway": "no", "lanes": "6", "placement": "right_of:2"},
            {"oneway": "yes", "placement": "right_of:2"},
            {"oneway": "yes", "lanes": "2", "placement": "right_of:3"},
            {"oneway": "yes", "lanes": "2", "placement": "transition"},
        ):
            with self.subTest(tags=tags):
                self.assertEqual(lane_placement_offset(tags, 3.35), 0.0)
