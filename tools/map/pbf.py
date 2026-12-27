"""Select renderable OSM features and keep their geometry references."""

import osmium

from sample import aeroway_width, layers_for, road_width


def to_xml(source, output, river_way, selected_ways=(), selected_nodes=(), include_railway=False,
           selected_relations=(), include_airport_details=False, include_road_links=False):
    reader = osmium.FileProcessor(source)
    metadata = {
        name: reader.header.get(name)
        for name in ("osmosis_replication_timestamp", "osmosis_replication_sequence_number")
    }
    with osmium.BackReferenceWriter(output, ref_src=source, relation_depth=1) as writer:
        for entity in reader:
            tags = entity.tags
            if include_airport_details and tags.get("aeroway") in ("parking_position", "holding_position", "gate"):
                writer.add(entity)
            elif any(layers_for(tags)) or tags.get("aeroway") == "apron":
                writer.add(entity)
            elif entity.is_way() and (
                road_width(tags, include_links=include_road_links) is not None or aeroway_width(tags) is not None
                or entity.id == river_way or entity.id in selected_ways or tags.get("natural") == "coastline"
                or (include_railway and tags.get("railway") in ("rail", "platform"))
            ):
                writer.add(entity)
            elif entity.is_relation() and entity.id in selected_relations:
                writer.add(entity)
            elif entity.is_node() and entity.id in selected_nodes:
                writer.add(entity)
    return metadata
