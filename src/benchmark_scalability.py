"""Scalability benchmark: 1x / 2x / 5x / 10x replicated data.

Scaled data are REPLICATED copies of the same household with distinct
household_id values. They measure pipeline throughput and resources only;
they are never presented as independent real-world observations and no
accuracy claim is made at scale.
"""
from __future__ import annotations

import json
import resource
import time
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.pipeline import make_pipeline
from xgboost import XGBRegressor

from audit_data import RAW
from features import build_hourly, make_features
from audit_data import load_raw

ROOT = Path(__file__).resolve().parents[1]


def peak_rss_mb() -> float:
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024


def benchmark(scale: int, hourly: pd.DataFrame, raw_rows: int) -> dict:
    # Loading + preprocessing: stream the raw minute file `scale` times in
    # chunks and aggregate counts/sums, without holding 20M rows in RAM.
    start = time.perf_counter()
    rows_seen = 0
    for _ in range(scale):
        for chunk in pd.read_csv(RAW, sep=";", usecols=["Global_active_power"],
                                 na_values=["?", ""], chunksize=250_000):
            rows_seen += len(chunk)
            _ = chunk["Global_active_power"].mean()
    load_seconds = time.perf_counter() - start

    # Feature table replicated per household for training/inference timing.
    frame = make_features(hourly, horizon=1).dropna(subset=["y"])
    replicated = pd.concat([frame] * scale, ignore_index=True)
    X, y = replicated.drop(columns=["y"]), replicated["y"]
    storage_mb = replicated.memory_usage(deep=True).sum() / 1024**2

    timings = {}
    for name, model in {
        "random_forest": make_pipeline(SimpleImputer(strategy="median"),
            RandomForestRegressor(n_estimators=30, n_jobs=-1, random_state=42)),
        "xgboost": make_pipeline(SimpleImputer(strategy="median"),
            XGBRegressor(n_estimators=100, max_depth=6, learning_rate=0.08,
                         n_jobs=-1, random_state=42, tree_method="hist")),
    }.items():
        start = time.perf_counter(); model.fit(X, y)
        timings[f"{name}_train_seconds"] = round(time.perf_counter() - start, 3)
        start = time.perf_counter(); _ = model.predict(X.head(10_000))
        timings[f"{name}_inference_10k_seconds"] = round(time.perf_counter() - start, 4)

    return {
        "scale": scale, "minute_records_streamed": int(rows_seen),
        "expected_minute_records": int(raw_rows * scale),
        "hourly_feature_rows": int(len(replicated)),
        "load_and_scan_seconds": round(load_seconds, 3),
        "feature_table_memory_mb": round(float(storage_mb), 2),
        "peak_rss_mb_process": round(float(peak_rss_mb()), 1),
        **timings,
    }


def main() -> None:
    hourly = build_hourly(load_raw())
    raw_rows = 2_075_259
    results = [benchmark(scale, hourly, raw_rows) for scale in [1, 2, 5, 10]]
    payload = {
        "method": "Replicated copies of the same household (distinct household_id); "
                  "throughput/resource measurement only, not independent observations.",
        "results": results,
    }
    (ROOT / "results" / "scalability.json").write_text(
        json.dumps(payload, indent=2), encoding="utf-8")
    print(json.dumps(payload, indent=2))


if __name__ == "__main__":
    main()
