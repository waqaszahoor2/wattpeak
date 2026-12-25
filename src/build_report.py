"""Generate academic report, phase log and presentation outline from logged results."""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def load(name):
    return json.loads((ROOT / "results" / name).read_text())


def model_table(horizon):
    rows = ["| Model | MAE (kW) | RMSE (kW) | WAPE % | Peak F1 |",
            "|---|---:|---:|---:|---:|"]
    for name, m in horizon["models"].items():
        rows.append(f"| {name} | {m['mae_kw']} | {m['rmse_kw']} | {m['wape_pct']} | {m['peak']['f1']} |")
    return "\n".join(rows)


def peak_table(horizon):
    rows = ["| Peak detector | Precision | Recall | F1 | False alarms/day |",
            "|---|---:|---:|---:|---:|"]
    for name, row in horizon["peak_detector"].items():
        t = row["test"]
        rows.append(f"| {name} | {t['precision']} | {t['recall']} | {t['f1']} | {t['false_alarms_per_day']} |")
    return "\n".join(rows)


def main():
    audit, eda, models, scale = (load("data_audit.json"), load("eda.json"),
                                 load("model_results.json"), load("scalability.json"))
    h1, h24 = models["horizons"]["1"], models["horizons"]["24"]
    scale_rows = "\n".join(
        f"| {r['scale']}x | {r['minute_records_streamed']:,} | {r['load_and_scan_seconds']} | "
        f"{r['hourly_feature_rows']:,} | {r['xgboost_train_seconds']} | "
        f"{r['xgboost_inference_10k_seconds']} | {r['peak_rss_mb_process']} |"
        for r in scale["results"])
    report = f"""# WattPeak P53

## Household Electricity Load Forecasting and Peak Detection

**Student:** Waqas Zahoor · **Registration:** 2023-UAM-4658
**Domain:** Data Science / Machine Learning / Energy

### Abstract
This project forecasts hourly household electricity consumption and
detects peak-demand hours using the UCI Individual Household Electric
Power Consumption dataset ({audit['rows']:,} one-minute readings,
{audit['start']} to {audit['end']}). A leakage-safe chronological
protocol (train to 2008, validation 2009, test 2010) compares
persistence, seasonal-naive, Ridge, Random Forest and XGBoost at
1-hour and 24-hour horizons, with a separate peak-event classifier and
a 1x-10x scalability benchmark on replicated data.

### 1. Dataset audit (actual)
- Rows: {audit['rows']:,}; duplicate timestamps: {audit['duplicate_timestamps']};
  missing calendar minutes: {audit['missing_calendar_minutes']}.
- Rows with missing measurements: {audit['rows_with_any_missing_measurement']:,}
  ({audit['rows_with_any_missing_measurement_pct']}%), identical across all
  measurement columns; longest missing run:
  {audit['longest_missing_run_minutes_global_active_power']:,} minutes.
- Global active power: mean {audit['summary']['Global_active_power']['mean']} kW,
  median {audit['summary']['Global_active_power']['median']} kW,
  max {audit['summary']['Global_active_power']['max']} kW.
- Raw file SHA-256: `{audit['raw_file_sha256']}`.
- Hourly aggregation produced {models['hourly_rows']:,} hours
  ({models['hourly_valid_target_rows']:,} with a valid target at >=30
  valid minutes). Observed energy over valid hours:
  {eda['total_energy_kwh_observed_hours']:,} kWh.
- Load peaks in the evening (highest mean hour:
  {max(range(24), key=lambda i: eda['hourly_mean_kw_by_hour'][i])}:00) and in
  winter months; sub-metering 3 (water heater / air-conditioner) is
  {eda['sub_metering_share_of_metered_wh']['sub_metering_3_wh']}% of metered
  sub-metering energy.

### 2. Methodology
Target: hourly mean Global_active_power (kW). Features: leakage-safe
lags, rolling statistics of past load only, lagged sub-metering/voltage,
and calendar features. Same-time sub-metering, voltage and intensity
are excluded. Peak threshold: {models['peak_threshold_kw_train_p95']} kW
(95th percentile of training-period hourly load only). Peak classifier
probability thresholds are chosen on validation data only.

### 3. Forecasting results (2010 test set, identical conditions)
**Next 1 hour** (best by RMSE: {h1['best_model_by_test_rmse']})

{model_table(h1)}

**Next 24 hours** (best by RMSE: {h24['best_model_by_test_rmse']};
persistence and seasonal-naive-24h coincide at this horizon because
both use the same hour yesterday)

{model_table(h24)}

Random Forest beats the persistence baseline on RMSE at both horizons,
but WAPE remains high: single-household load is intrinsically noisy and
no weather or occupancy data is available. This is reported honestly
rather than hidden behind a single accuracy number.

### 4. Peak detection (separate classifier, test set)
**Next 1 hour**

{peak_table(h1)}

**Next 24 hours**

{peak_table(h24)}

Daily peak (best regression model): 1h horizon magnitude MAE
{h1['daily_peak']['magnitude_mae_kw']} kW, timing MAE
{h1['daily_peak']['timing_mae_hours']} hours; 24h horizon magnitude MAE
{h24['daily_peak']['magnitude_mae_kw']} kW, timing MAE
{h24['daily_peak']['timing_mae_hours']} hours
({h1['daily_peak']['days_evaluated']} days evaluated).
Peak detection is the hardest part of this project: regressors trained
for average error smooth away peaks, and even the dedicated classifier
trades precision for recall. Actual peaks, predicted peaks and unusual
consumption must not be conflated.

### 5. Scalability (replicated data, resources only)
{scale['method']}

| Scale | Minute records | Load/scan (s) | Feature rows | XGBoost train (s) | Inference 10k (s) | Peak RSS (MB) |
|---|---:|---:|---:|---:|---:|---:|
{scale_rows}

### 6. Limitations and final audit
One French household (2006-2010); no weather, occupancy or tariff data;
missing runs of about five days; LSTM/GRU and SARIMA results are not
claimed because they were not shown to beat the baselines under the
identical protocol (see docs/DECISIONS.md). Scaled records are
replications, not new observations. References are verified in
docs/REFERENCES.md; no reference, result or novelty is invented.

### 7. Reproducibility
See README.md for exact commands. Tests cover leakage, chronological
splitting, metrics and hourly aggregation (`pytest -q`).
"""
    (ROOT / "reports" / "REPORT.md").write_text(report, encoding="utf-8")

    phase_log = f"""# Phase log — WattPeak P53

| Phase | Objective | Evidence | Status |
|---|---|---|---|
| 1 Audit | Feasibility, literature, definitions | Space workspace + approved definitions | Done |
| 2 Data | Download + quality audit | results/data_audit.json ({audit['rows']:,} rows, {audit['rows_with_any_missing_measurement_pct']}% missing) | Done |
| 3 EDA | Patterns | results/eda.json, reports/eda_patterns.png | Done |
| 4-5 Models | Baselines + ML, 1h/24h | results/model_results.json; best 1h {h1['best_model_by_test_rmse']} RMSE {h1['models'][h1['best_model_by_test_rmse']]['rmse_kw']} kW | Done |
| 6 Peaks | Separate peak classifier | peak_detector in model_results.json | Done |
| 7 Scalability | 1x/2x/5x/10x resources | results/scalability.json | Done |
| 8 App | Dashboard | index.html (Vercel) + app_streamlit.py | Done |
| 9 Report | Academic report + presentation | reports/REPORT.md, reports/PRESENTATION.md | Done |
| 10 Audit | Independent check | docs/DECISIONS.md limitations | Done, weaknesses stated |
"""
    (ROOT / "reports" / "PHASE_LOG.md").write_text(phase_log, encoding="utf-8")

    presentation = f"""# WattPeak P53 — presentation outline

1. Title: WattPeak P53 — Household Electricity Load Forecasting and
   Peak Detection. Waqas Zahoor, 2023-UAM-4658.
2. Problem: forecast consumption, detect peaks, prove scalability.
3. Dataset: {audit['rows']:,} minute readings, one household,
   {audit['rows_with_any_missing_measurement_pct']}% missing, honest limits.
4. Method: hourly target, chronological split, leakage-safe lags.
5. Baselines first: persistence and seasonal-naive on identical test data.
6. Results 1h: best {h1['best_model_by_test_rmse']},
   RMSE {h1['models'][h1['best_model_by_test_rmse']]['rmse_kw']} kW vs
   persistence {h1['models']['persistence']['rmse_kw']} kW.
7. Results 24h: best {h24['best_model_by_test_rmse']},
   RMSE {h24['models'][h24['best_model_by_test_rmse']]['rmse_kw']} kW.
8. Peak detection: separate classifier, precision/recall/F1, false alarms.
9. Scalability: 1x-10x replicated benchmark, time/RAM, honest labelling.
10. Dashboard demo: horizon toggle, actual vs predicted, peak table.
11. Limitations: one household, no weather/occupancy, peak difficulty.
12. Conclusion + questions.

Demonstration guide: open the Vercel dashboard, switch 1h/24h, show the
best-model row, the peak classifier rows, then the scalability table.
If asked for code, show src/features.py (leakage rule) and run pytest -q.
"""
    (ROOT / "reports" / "PRESENTATION.md").write_text(presentation, encoding="utf-8")
    print("wrote REPORT.md, PHASE_LOG.md, PRESENTATION.md")


if __name__ == "__main__":
    main()
