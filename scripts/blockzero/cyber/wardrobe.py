"""Source pairs (uniform, portrait) and UV rectangles on the 2K master."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3] / "public/blockzero"
OPERATORS = {
    8: ("Female_Adult_04", "Female_Adult_04"),
    9: ("Male_Adult_10", "Male_Adult_10"),
    10: ("Female_Adult_07", "Female_Adult_08"),
    11: ("Police_Male_02", "Military_Male_03"),
    12: ("Military_Male_01", "Male_Adult_15"),
    13: ("Military_Female_02", "Military_Female_02"),
}
VANGUARD = {
    14: ("Female_Adult_05", "Female_Adult_02"),
    15: ("Police_Male_01", "Male_Adult_09"),
    16: ("Military_Male_02", "Male_Adult_19"),
    17: ("Medical_Female_03", "Medical_Female_03"),
    18: ("Male_Adult_04", "Male_Adult_12"),
    19: ("Security_Female_01", "Female_Adult_14"),
}
PEOPLE = ["Male_Adult_07", "Female_Adult_07", "Male_Adult_17"]
RECT = {
    "head": (0, 0, 1152, 1152),
    "body": (1152, 0, 896, 896),
    "equipment": (1152, 896, 896, 448),
    "scarf": (0, 1152, 640, 640),
    "tatreez": (0, 1792, 640, 256),
    "strap": (640, 1152, 192, 896),
    "leather": (1152, 1344, 448, 448),
    "plate": (1600, 1344, 448, 448),
}
for i, key in enumerate(("rubber", "steel", "vent", "optic", "seam", "led", "paint")):
    RECT[key] = (1152 + 128 * i, 1792, 128, 256)
