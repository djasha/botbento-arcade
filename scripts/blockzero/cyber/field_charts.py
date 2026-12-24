"""Combine the 2K outputs of street_paint.py (issue and street passes).
Pass the directory of full-size bakes, keeping the compact releases intact.
"""
from pathlib import Path
import sys
from PIL import Image
from wardrobe import ROOT

source = Path(sys.argv[1])
for i, head in enumerate(("kit0", "kit1", "kit2", "kit0", "kit3", "head5", "head6", "head7")):
    for key, quality in (("diff", 86), ("nor", 78), ("rough", 75)):
        chart = Image.new("RGB", (2048, 2048))
        for j, stem in enumerate((head, f"look{min(6, i)}")):
            with Image.open(source / f"{stem}_{key}.webp") as tile:
                assert tile.size == chart.size
                chart.paste(tile.resize((1024, 2048), Image.Resampling.LANCZOS), (1024*j, 0))
        chart.save(ROOT / "weapons" / f"op{i}_{key}.webp", quality=quality, method=5)
