"""Fit the landside walls and deck supports to mapped airport approaches."""

from math import cos, sin

from shapely import Polygon, STRtree, box, union_all

from sample import components, packed_polygon


TERMINAL_ROOF_DEPTH = 2.7
VEHICLE_HEADROOM = 4.5
PLATFORM_ROAD_SETBACK = 2


def road_pier_clearance(tiles):
    occupied = []
    for tile in tiles.values():
        for rings in [*(building["rings"] for building in tile["buildings"]), *tile.get("railway", ())]:
            outer, *holes = rings
            occupied.append(Polygon(outer, holes))
    tree = STRtree(occupied)

    def is_clear(x, z, radius):
        return not tree.query(box(x - radius, z - radius, x + radius, z + radius), predicate="intersects").size

    return is_clear


def lower_deck_clearance(decks):
    """Test a support against the same sloped deck triangles used for rendering."""
    shapes, planes = [], []
    for a, b, c, d in decks:
        for (x, y, z), (bx, by, bz), (cx, cy, cz) in ((a, b, c), (a, c, d)):
            shape = Polygon([(x, z), (bx, bz), (cx, cz)])
            if shape.area == 0:
                continue
            dx, dz = bx - x, bz - z
            ex, ez = cx - x, cz - z
            determinant = dx * ez - dz * ex
            rise_x = ((by - y) * ez - (cy - y) * dz) / determinant
            rise_z = (dx * (cy - y) - ex * (by - y)) / determinant
            shapes.append(shape)
            planes.append((x, y, z, rise_x, rise_z))
    tree = STRtree(shapes)

    def is_clear(x, z, radius, top):
        footing = box(x - radius, z - radius, x + radius, z + radius)
        for index in tree.query(footing, predicate="intersects"):
            overlap = shapes[index].intersection(footing)
            if overlap.area < 0.01:
                continue
            ox, oy, oz, rise_x, rise_z = planes[index]
            lowest = min(oy + (px - ox) * rise_x + (pz - oz) * rise_z for px, pz in overlap.exterior.coords)
            if lowest < top - 0.05:
                return False
        return True

    return is_clear


def set_back_platform_roofs(definitions, layouts, landmarks, decks):
    """Place continuous platform eaves outside the mapped open-air approach."""
    report = {}
    for name, definition in definitions.items():
        layout = layouts[name]
        outer, *holes = layout["rings"]
        roof = Polygon(outer, holes)
        ax, az = landmarks[name]
        c, s = cos(layout["yaw"]), sin(layout["yaw"])
        approach = []
        for way in definition["ways"]:
            for corners, _ in decks[way]:
                shape = Polygon([((x - ax) * c - (z - az) * s, (x - ax) * s + (z - az) * c)
                                 for x, _, z in corners])
                if shape.distance(roof) < PLATFORM_ROAD_SETBACK:
                    approach.append(shape.buffer(PLATFORM_ROAD_SETBACK))
        envelope = roof.intersection(union_all(approach))
        if envelope.is_empty:
            raise ValueError(f"No mapped approach at platform roof {name}")
        left, near, right, far = roof.bounds
        side = definition["keep"]
        if side == "minZ":
            far = envelope.bounds[1]
        elif side == "maxZ":
            near = envelope.bounds[3]
        else:
            raise ValueError(f"Unknown platform roof setback side: {side}")
        usable = roof.intersection(box(left, near, right, far))
        if usable.geom_type != "Polygon" or usable.is_empty:
            raise ValueError(f"No continuous platform roof remains at {name}")
        layout["rings"] = packed_polygon(usable.normalize())
        report[name] = {"areaRemovedM2": round(roof.area - usable.area, 1),
                        "designSetbackM": PLATFORM_ROAD_SETBACK}
    return report


def apply_airport_clearance(tiles, definitions, decks, base_height):
    """Keep covered terminal roofs and open the actual swept road surface below."""
    found = set()
    report = {}
    for tile in tiles.values():
        buildings = tile["buildings"]
        for building in buildings.copy():
            key = building.pop("airportClearanceId", None)
            if key is None:
                continue
            found.add(key)
            definition = definitions[key]
            outer, *holes = building["rings"]
            footprint = Polygon(outer, holes)
            crossings = []
            for way in definition["ways"]:
                for corners, thickness in decks[way]:
                    shape = Polygon([(x, z) for x, _, z in corners])
                    if not shape.is_valid:
                        shape = shape.buffer(0)
                    if shape.intersection(footprint).area > 0.01:
                        crossings.append((shape, min(p[1] for p in corners) - thickness, max(p[1] for p in corners)))
            if not crossings:
                raise ValueError(f"No mapped approach crosses {key}")
            road_envelope = union_all([shape for shape, _, _ in crossings]).buffer(0.8, join_style="bevel")
            remaining = footprint.difference(road_envelope)
            walls = [packed_polygon(p.normalize()) for p in components(remaining, "Polygon") if p.area >= 2]
            if not walls:
                raise ValueError(f"The mapped approach entirely covers {key}")
            base = base_height(building["rings"]) / 10
            mode = definition["mode"]
            if mode == "canopy":
                clearance = base + building["height"] - TERMINAL_ROOF_DEPTH - max(top for _, _, top in crossings)
                if clearance < VEHICLE_HEADROOM:
                    raise ValueError(f"Insufficient roof clearance at {key}: {clearance:.2f} m")
                building["terminalWalls"] = walls
            elif mode == "parking":
                # Keep the lower garage across the footprint. Upper parking floors
                # stop at the drive-through, keeping both parallel lanes continuous.
                soffit = min(bottom for _, bottom, _ in crossings)
                lower_height = round(soffit - base - 0.4, 2)
                if not 2 < lower_height < building["height"]:
                    raise ValueError(f"Approach cannot be fitted over the lower parking floors of {key}")
                upper_base = round((base + lower_height) * 10)
                buildings.extend({**building, "rings": rings, "baseDm": upper_base,
                                  "height": round(building["height"] + base - upper_base / 10, 2)} for rings in walls)
                building["height"] = lower_height
            elif mode == "edge":
                # The frozen road is outside the building centre. Only the edge of
                # its approximate visual width runs into the footprint.
                if remaining.area < footprint.area * 0.7:
                    raise ValueError(f"Approach would remove too much of {key}")
                buildings.remove(building)
                buildings.extend({**building, "rings": rings} for rings in walls)
            else:
                raise ValueError(f"Unknown approach clearance mode: {mode}")
            report[key] = {"mode": mode, "wallAreaRemovedM2": round(footprint.area - remaining.area, 1)}
    if missing := definitions.keys() - found:
        raise ValueError(f"Missing airport clearance buildings: {', '.join(sorted(missing))}")
    return report
