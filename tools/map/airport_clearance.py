"""Fit the landside walls and deck supports to mapped airport approaches."""

from shapely import Polygon, STRtree, box, union_all

from sample import components, packed_polygon


TERMINAL_ROOF_DEPTH = 2.7
VEHICLE_HEADROOM = 4.5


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
