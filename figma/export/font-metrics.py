#!/usr/bin/env python3
"""font-metrics.py — извлечение advance-метрик Inter (400/500/600/700)
из вариативных woff2 приложения (latin + cyrillic). Выход: inter-metrics.json."""
import json, os
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = os.path.join(HERE, "..", "..", "src", "assets", "fonts")
SUBSETS = ["inter-normal-latin.woff2", "inter-normal-cyrillic.woff2", "inter-normal-cyrillic-ext.woff2"]
WEIGHTS = [400, 500, 600, 700]

result = {"upm": 2048, "weights": {}}
for w in WEIGHTS:
    adv = {}
    vm = None
    for sub in SUBSETS:
        f = TTFont(os.path.join(FONTS, sub))
        inst = instancer.instantiateVariableFont(f, {"wght": w, "opsz": 14}, inplace=False, updateFontNames=False)
        cmap = inst.getBestCmap()
        hmtx = inst["hmtx"]
        for cp, gname in cmap.items():
            if cp not in adv:
                adv[cp] = hmtx[gname][0]
        if vm is None:
            h = inst["hhea"]
            vm = {"ascent": h.ascent, "descent": h.descent, "lineGap": h.lineGap}
    result["weights"][str(w)] = {"vm": vm, "adv": {str(k): v for k, v in adv.items()}}
    print(f"wght {w}: {len(adv)} codepoints")

with open(os.path.join(HERE, "inter-metrics.json"), "w") as fp:
    json.dump(result, fp)
print("saved inter-metrics.json")
