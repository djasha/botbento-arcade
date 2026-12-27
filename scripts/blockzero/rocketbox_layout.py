# Coordinates in a 2048 square, repeated once per operator.
TILES = dict(
    head=(0, 0, 1024, 1024),
    body=(1024, 0, 1024, 1024),
    equipment=(0, 1024, 1024, 512),
    opacity=(1024, 1024, 1024, 1024),
    helmet=(1024, 1024, 768, 768),
    scarf=(0, 1536, 512, 512),
    trim=(512, 1536, 512, 512),
    combat_knife=(1792, 1024, 256, 256),
    pistol=(1024, 1024, 512, 512),
)
CAST = [
    ("Military_Female_01", "Female_Adult_15"),
    ("Military_Female_02", "Female_Adult_08"),
    ("Military_Male_01", "Male_Adult_15"),
    ("Military_Male_03", "Male_Adult_17"),
]
