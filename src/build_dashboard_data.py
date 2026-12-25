"""Combine logged experiment JSON files into root results.json for Vercel."""
import json
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
payload = {
    "audit": json.loads((ROOT / "results/data_audit.json").read_text()),
    "eda": json.loads((ROOT / "results/eda.json").read_text()),
    "models": json.loads((ROOT / "results/model_results.json").read_text()),
    "scalability": json.loads((ROOT / "results/scalability.json").read_text()),
}
(ROOT / "results.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")
print("wrote results.json")
