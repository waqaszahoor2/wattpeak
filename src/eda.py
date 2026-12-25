"""Exploratory analysis summaries + charts for WattPeak P53."""
from __future__ import annotations

import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd

from audit_data import load_raw
from features import TARGET, build_hourly

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    hourly = build_hourly(load_raw())
    y = hourly[TARGET]
    eda = {
        "hourly_mean_kw_by_hour": [round(float(v), 4) for v in y.groupby(hourly.index.hour).mean()],
        "hourly_mean_kw_by_day_of_week": [round(float(v), 4) for v in y.groupby(hourly.index.day_of_week).mean()],
        "hourly_mean_kw_by_month": [round(float(v), 4) for v in y.groupby(hourly.index.month).mean()],
        "hourly_mean_kw_by_year": {str(k): round(float(v), 4) for k, v in y.groupby(hourly.index.year).mean().items()},
        "total_energy_kwh_observed_hours": round(float(hourly["energy_kwh"].sum()), 2),
        "sub_metering_share_of_metered_wh": {},
    }
    totals = {c: float(hourly[c].sum()) for c in
              ["sub_metering_1_wh", "sub_metering_2_wh", "sub_metering_3_wh"]}
    total = sum(totals.values())
    eda["sub_metering_share_of_metered_wh"] = {
        k: round(v / total * 100, 2) for k, v in totals.items()
    }
    (ROOT / "results" / "eda.json").write_text(json.dumps(eda, indent=2), encoding="utf-8")

    fig, axes = plt.subplots(1, 3, figsize=(15, 4))
    axes[0].plot(eda["hourly_mean_kw_by_hour"], marker="o"); axes[0].set_title("Mean load by hour (kW)")
    axes[1].bar(range(7), eda["hourly_mean_kw_by_day_of_week"]); axes[1].set_title("Mean load by day of week")
    axes[2].bar(range(1, 13), eda["hourly_mean_kw_by_month"]); axes[2].set_title("Mean load by month")
    fig.tight_layout()
    fig.savefig(ROOT / "reports" / "eda_patterns.png", dpi=150)
    print(json.dumps(eda, indent=2))


if __name__ == "__main__":
    main()
