"""Fit landmark geometry to the facade axis of a frozen OSM footprint."""

from math import atan2, hypot


def layout_for_frontage(polygon, start, end):
    """The directed frontage runs from local left to right, with +Z outward."""
    dx, dz = end[0] - start[0], end[1] - start[1]
    width = hypot(dx, dz)
    if width < 1:
        raise ValueError("Landmark frontage is too short")
    x, z = (start[0] + end[0]) / 2, (start[1] + end[1]) / 2
    right_x, right_z = dx / width, dz / width

    def local(px, pz):
        east, south = px - x, pz - z
        return [round(east * right_x + south * right_z, 2),
                round(south * right_x - east * right_z, 2)]

    return [round(x, 2), round(z, 2)], {
        "yaw": round(atan2(-dz, dx), 6),
        "facadeWidth": round(width, 2),
        "rings": [[local(*point) for point in ring.coords[:-1]]
                  for ring in (polygon.exterior, *polygon.interiors)],
    }, local
