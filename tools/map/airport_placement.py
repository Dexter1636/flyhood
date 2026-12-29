"""Interpret the mapped reference line for a one-way airport carriageway."""

from collections.abc import Mapping


def lane_placement_offset(tags: Mapping[str, str], lane_width: float) -> float:
    """Return the deck-centre offset in metres, positive right of the OSM way."""
    oneway = tags.get("oneway")
    if oneway not in {"yes", "-1"}:
        return 0.0
    position, _, lane_number = tags.get("placement", "").partition(":")
    edge = {"left_of": 0.0, "middle_of": 0.5, "right_of": 1.0}.get(position)
    lane_count = tags.get("lanes", "")
    if edge is None or not lane_count.isdecimal() or not lane_number.isdecimal():
        return 0.0
    lanes, lane = int(lane_count), int(lane_number)
    if not 1 <= lane <= lanes:
        return 0.0
    # The unsuffixed placement tag numbers lanes in OSM way direction,
    # including when traffic uses the carriageway in reverse.
    return (lanes / 2 - (lane - 1 + edge)) * lane_width
