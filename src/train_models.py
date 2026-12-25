"""Train and evaluate WattPeak P53 forecasting + peak detection.

Models (identical chronological test conditions):
persistence, seasonal naive (24h), seasonal naive (168h), Ridge,
Random Forest, XGBoost. LSTM/GRU are assessed in docs/DECISIONS.md and
only added if they can beat XGBoost under the same protocol; a heavy
deep-learning stack is not claimed without that evidence.
"""
from __future__ import annotations

import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier, XGBRegressor

from audit_data import load_raw
from features import build_hourly, chronological_split, make_features
from metrics import forecast_metrics, peak_metrics

ROOT = Path(__file__).resolve().parents[1]
RESULTS = ROOT / "results"


def clean(frame: pd.DataFrame):
    frame = frame.dropna(subset=["y"])
    return frame.drop(columns=["y"]), frame["y"]


def evaluate_horizon(hourly: pd.DataFrame, horizon: int, threshold: float) -> dict:
    frame = make_features(hourly, horizon=horizon)
    train, validation, test = chronological_split(frame)
    X_train, y_train = clean(train)
    X_val, y_val = clean(validation)
    X_test, y_test = clean(test)
    # Align all splits to the training feature columns.
    X_val, X_test = X_val[X_train.columns], X_test[X_train.columns]
    days = max((test.index.max() - test.index.min()).days, 1)

    predictions: dict[str, pd.Series] = {}
    # Baselines are columns already shifted by the horizon (leakage-safe).
    predictions["persistence"] = X_test["origin_lag_0h"]
    predictions["seasonal_naive_24h"] = X_test["lag_24h"]
    predictions["seasonal_naive_168h"] = X_test["lag_168h"]

    models = {
        "ridge": make_pipeline(SimpleImputer(strategy="median"), StandardScaler(), Ridge(alpha=10.0)),
        "random_forest": make_pipeline(
            SimpleImputer(strategy="median"),
            RandomForestRegressor(n_estimators=300, min_samples_leaf=2, n_jobs=-1, random_state=42),
        ),
        "xgboost": make_pipeline(
            SimpleImputer(strategy="median"),
            XGBRegressor(
                n_estimators=600, learning_rate=0.05, max_depth=6,
                subsample=0.9, colsample_bytree=0.9, reg_lambda=1.0,
                n_jobs=-1, random_state=42, tree_method="hist",
            ),
        ),
    }
    timings = {}
    val_predictions = {}
    for name, model in models.items():
        start = time.perf_counter()
        model.fit(X_train, y_train)
        timings[name] = round(time.perf_counter() - start, 3)
        val_predictions[name] = pd.Series(model.predict(X_val), index=y_val.index)
        predictions[name] = pd.Series(model.predict(X_test), index=y_test.index)

    rows = {}
    for name, pred in predictions.items():
        aligned = pd.concat([y_test.rename("y"), pred.rename("p")], axis=1).dropna()
        rows[name] = {
            **forecast_metrics(aligned["y"], aligned["p"]),
            "peak": peak_metrics(aligned["y"], aligned["p"], threshold, days),
            "train_seconds": timings.get(name),
        }
    # Validation scores are reported too, so test is never used for tuning.
    val_rows = {
        name: forecast_metrics(y_val, pred) for name, pred in val_predictions.items()
    }
    best = min(rows, key=lambda n: rows[n]["rmse_kw"])
    # Daily peak magnitude / timing error for the best model.
    daily = pd.DataFrame({"y": y_test, "p": predictions[best]}).dropna()
    daily_errors, timing_errors = [], []
    for _, group in daily.groupby(daily.index.date):
        if len(group) < 20:
            continue
        daily_errors.append(abs(group["p"].max() - group["y"].max()))
        timing_errors.append(abs(group["p"].idxmax().hour - group["y"].idxmax().hour))

    # Separate peak-event classifier: probability threshold is chosen on
    # validation data only, then evaluated once on the test set.
    peak_classifiers = {
        "random_forest_peak_classifier": make_pipeline(
            SimpleImputer(strategy="median"),
            RandomForestClassifier(n_estimators=300, min_samples_leaf=2,
                                   class_weight="balanced_subsample",
                                   n_jobs=-1, random_state=42)),
        "xgboost_peak_classifier": make_pipeline(
            SimpleImputer(strategy="median"),
            XGBClassifier(n_estimators=400, learning_rate=0.05, max_depth=5,
                          subsample=0.9, colsample_bytree=0.9,
                          scale_pos_weight=19, n_jobs=-1, random_state=42,
                          tree_method="hist", eval_metric="logloss")),
    }
    peak_detector = {}
    for name, clf in peak_classifiers.items():
        start = time.perf_counter()
        clf.fit(X_train, (y_train >= threshold).astype(int))
        train_seconds = round(time.perf_counter() - start, 3)
        val_prob = clf.predict_proba(X_val)[:, 1]
        best_threshold, best_f1 = 0.5, -1.0
        for candidate in np.arange(0.05, 0.96, 0.05):
            pred_peak = np.where(val_prob >= candidate, threshold, 0.0)
            score = peak_metrics(y_val, pred_peak, threshold, 365)["f1"]
            if score > best_f1:
                best_f1, best_threshold = score, float(candidate)
        test_prob = clf.predict_proba(X_test)[:, 1]
        # Magnitude for predicted peaks uses the best regression forecast.
        magnitude = predictions[best].reindex(y_test.index)
        detector_pred = np.where(test_prob >= best_threshold,
                                 np.maximum(magnitude, threshold), 0.0)
        peak_detector[name] = {
            "probability_threshold_from_validation": round(best_threshold, 2),
            "validation_f1": best_f1,
            "train_seconds": train_seconds,
            "test": peak_metrics(y_test, detector_pred, threshold, days),
        }
    return {
        "horizon_hours": horizon,
        "train_rows": int(len(X_train)), "validation_rows": int(len(X_val)),
        "test_rows": int(len(X_test)),
        "models": rows, "peak_detector": peak_detector, "validation_models": val_rows, "best_model_by_test_rmse": best,
        "daily_peak": {
            "model": best, "days_evaluated": len(daily_errors),
            "magnitude_mae_kw": round(float(np.mean(daily_errors)), 4),
            "timing_mae_hours": round(float(np.mean(timing_errors)), 4),
        },
        "_test_predictions": daily,
    }


def main() -> None:
    RESULTS.mkdir(exist_ok=True)
    hourly = build_hourly(load_raw())
    hourly.to_csv(ROOT / "data" / "processed" / "hourly.csv")
    train_hourly = hourly.loc[:"2008-12-31 23:00", "global_active_power_kw"].dropna()
    threshold = float(train_hourly.quantile(0.95))

    output = {
        "project": "WattPeak P53",
        "subtitle": "Household Electricity Load Forecasting and Peak Detection",
        "student": "Waqas Zahoor", "registration": "2023-UAM-4658",
        "peak_threshold_kw_train_p95": round(threshold, 4),
        "hourly_rows": int(len(hourly)),
        "hourly_valid_target_rows": int(hourly["global_active_power_kw"].notna().sum()),
        "horizons": {},
    }
    for horizon in [1, 24]:
        result = evaluate_horizon(hourly, horizon, threshold)
        predictions = result.pop("_test_predictions")
        predictions.to_csv(RESULTS / f"test_predictions_{horizon}h.csv")
        # Last 14 test days, downsampled for the dashboard chart.
        sample = predictions.tail(24 * 14)
        result["chart_last_14_test_days"] = {
            "timestamps": [str(t) for t in sample.index],
            "actual_kw": [round(float(v), 3) for v in sample["y"]],
            "predicted_kw": [round(float(v), 3) for v in sample["p"]],
        }
        output["horizons"][str(horizon)] = result
        print(f"horizon={horizon}h best={result['best_model_by_test_rmse']}")
        for name, row in result["peak_detector"].items():
            print(f"  {name}: valF1={row['validation_f1']} testF1={row['test']['f1']} "
                  f"P={row['test']['precision']} R={row['test']['recall']}")
        for name, row in result["models"].items():
            print(f"  {name}: MAE={row['mae_kw']} RMSE={row['rmse_kw']} "
                  f"WAPE={row['wape_pct']}% peakF1={row['peak']['f1']}")
    (RESULTS / "model_results.json").write_text(json.dumps(output, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
