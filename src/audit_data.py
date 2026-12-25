"""Phase 2 data-quality audit for WattPeak P53.

Reads the raw UCI file, verifies structure, timestamps, missing values,
duplicates and ranges, and writes results/data_audit.json.
No modelling happens here.
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw" / "household_power_consumption.txt"
ZIP = ROOT / "data" / "raw" / "individual_household_electric_power_consumption.zip"
OUT = ROOT / "results" / "data_audit.json"
NUMERIC = [
    "Global_active_power", "Global_reactive_power", "Voltage",
    "Global_intensity", "Sub_metering_1", "Sub_metering_2", "Sub_metering_3",
]


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def load_raw(path: Path = RAW) -> pd.DataFrame:
    df = pd.read_csv(path, sep=";", na_values=["?", ""], low_memory=False)
    df["timestamp"] = pd.to_datetime(
        df["Date"] + " " + df["Time"], format="%d/%m/%Y %H:%M:%S", errors="coerce"
    )
    for col in NUMERIC:
        df[col] = pd.to_numeric(df[col], errors="coerce")
    return df


def audit(df: pd.DataFrame) -> dict:
    ts = df["timestamp"]
    expected = pd.date_range(ts.min(), ts.max(), freq="min")
    missing_ts = len(expected.difference(pd.DatetimeIndex(ts.dropna())))
    gaps = ts.sort_values().diff().dt.total_seconds() / 60
    result = {
        "rows": int(len(df)),
        "columns": list(df.columns),
        "start": str(ts.min()),
        "end": str(ts.max()),
        "unparseable_timestamps": int(ts.isna().sum()),
        "duplicate_timestamps": int(ts.duplicated().sum()),
        "missing_calendar_minutes": int(missing_ts),
        "max_gap_minutes": float(gaps.max()),
        "rows_with_any_missing_measurement": int(df[NUMERIC].isna().any(axis=1).sum()),
        "rows_with_any_missing_measurement_pct": round(
            float(df[NUMERIC].isna().any(axis=1).mean() * 100), 4
        ),
        "missing_by_column": {c: int(df[c].isna().sum()) for c in NUMERIC},
        "negative_values_by_column": {c: int((df[c] < 0).sum()) for c in NUMERIC},
        "summary": {
            c: {
                "min": float(df[c].min()), "max": float(df[c].max()),
                "mean": round(float(df[c].mean()), 4),
                "median": float(df[c].median()),
                "p95": float(df[c].quantile(0.95)),
                "p99": float(df[c].quantile(0.99)),
            }
            for c in NUMERIC
        },
    }
    # Longest consecutive missing run in the target column.
    is_missing = df["Global_active_power"].isna().to_numpy()
    longest = current = 0
    for value in is_missing:
        current = current + 1 if value else 0
        longest = max(longest, current)
    result["longest_missing_run_minutes_global_active_power"] = int(longest)
    # Unmetered energy check from the UCI documentation formula (Wh per minute).
    unmetered = (
        df["Global_active_power"] * 1000 / 60
        - df["Sub_metering_1"] - df["Sub_metering_2"] - df["Sub_metering_3"]
    )
    result["unmetered_wh_per_minute"] = {
        "mean": round(float(unmetered.mean()), 4),
        "negative_share_pct": round(float((unmetered < -0.5).mean() * 100), 4),
    }
    return result


def main() -> None:
    df = load_raw()
    result = audit(df)
    result["raw_file_bytes"] = RAW.stat().st_size
    result["raw_file_sha256"] = sha256(RAW)
    if ZIP.exists():
        result["zip_bytes"] = ZIP.stat().st_size
        result["zip_sha256"] = sha256(ZIP)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
