"""Buat ulang fixture dari backend, supaya test memakai JSON yang sebenarnya.

Jalankan dari folder backend/:
    .venv\\Scripts\\python ..\\frontend\\src\\test\\fixtures\\generate.py
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path.cwd()))

from app.miners.alpha import mine_alpha  # noqa: E402
from app.miners.heuristic import mine_heuristic  # noqa: E402

L1 = [(tuple("abcd"), 3), (tuple("acbd"), 2), (tuple("aed"), 1)]
XOR = [(tuple("abd"), 10), (tuple("acd"), 30)]

for name, result in {"alpha-l1": mine_alpha(L1), "heuristic-xor": mine_heuristic(XOR)}.items():
    result.stats["execution_time_ms"] = 1.0
    path = Path(__file__).with_name(f"{name}.json")
    path.write_text(result.model_dump_json(indent=2) + "\n", encoding="utf-8", newline="\n")
