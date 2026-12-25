"""Forecasting and peak-detection metrics."""
from __future__ import annotations

import numpy as np


def forecast_metrics(y_true, y_pred) -> dict:
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    mask = np.isfinite(y_true) & np.isfinite(y_pred)
    y_true, y_pred = y_true[mask], y_pred[mask]
    error = y_pred - y_true
    return {
        "n": int(mask.sum()),
        "mae_kw": round(float(np.mean(np.abs(error))), 4),
        "rmse_kw": round(float(np.sqrt(np.mean(error**2))), 4),
        "wape_pct": round(float(np.sum(np.abs(error)) / np.sum(np.abs(y_true)) * 100), 3),
        "bias_kw": round(float(np.mean(error)), 4),
    }


def peak_metrics(y_true, y_pred, threshold: float, days: float) -> dict:
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    mask = np.isfinite(y_true) & np.isfinite(y_pred)
    y_true, y_pred = y_true[mask], y_pred[mask]
    actual = y_true >= threshold
    predicted = y_pred >= threshold
    tp = int(np.sum(actual & predicted))
    fp = int(np.sum(~actual & predicted))
    fn = int(np.sum(actual & ~predicted))
    tn = int(np.sum(~actual & ~predicted))
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    peak_mask = actual
    return {
        "threshold_kw": round(float(threshold), 4),
        "actual_peak_hours": int(actual.sum()),
        "predicted_peak_hours": int(predicted.sum()),
        "tp": tp, "fp": fp, "fn": fn, "tn": tn,
        "precision": round(float(precision), 4),
        "recall": round(float(recall), 4),
        "f1": round(float(f1), 4),
        "false_alarms_per_day": round(float(fp / days), 4) if days else None,
        "peak_magnitude_mae_kw": round(
            float(np.mean(np.abs(y_pred[peak_mask] - y_true[peak_mask]))), 4
        ) if peak_mask.any() else None,
    }
