"""Inputs and study bounds, with longitudes before latitudes."""

CORE = (121.480, 31.224, 121.520, 31.248)
NEIGHBORHOOD = (121.435, 31.226, 121.444, 31.231)
AIRPORTS = {
    "ZSSS": (121.320, 31.175, 121.360, 31.215),
    "ZSPD": (121.775, 31.105, 121.840, 31.184),
}
CORE_FILES = ("core-west.osm", "core-east.osm", "core-water.osm")
LANDMARK_WAYS = {
    40778038: "oriental-pearl",
    10691100: "world-financial-center",
    165792123: "shanghai-tower",
    376075961: "jin-mao",
}
# The sample uses a flat rendering surface. No vertical datum is implied.
CRS = "EPSG:32651"
