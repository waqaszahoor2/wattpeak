# WattPeak P53

## Household Electricity Load Forecasting and Peak Detection

**Student:** Waqas Zahoor · **Registration:** 2023-UAM-4658
**Domain:** Data Science / Machine Learning / Energy

### Abstract
This project forecasts hourly household electricity consumption and
detects peak-demand hours using the UCI Individual Household Electric
Power Consumption dataset (2,075,259 one-minute readings,
2006-12-16 17:24:00 to 2010-11-26 21:02:00). A leakage-safe chronological
protocol (train to 2008, validation 2009, test 2010) compares
persistence, seasonal-naive, Ridge, Random Forest and XGBoost at
1-hour and 24-hour horizons, with a separate peak-event classifier and
a 1x-10x scalability benchmark on replicated data.

### 1. Dataset audit (actual)
- Rows: 2,075,259; duplicate timestamps: 0;
  missing calendar minutes: 0.
- Rows with missing measurements: 25,979
  (1.2518%), identical across all
  measurement columns; longest missing run:
  7,226 minutes.
- Global active power: mean 1.0916 kW,
  median 0.602 kW,
  max 11.122 kW.
- Raw file SHA-256: `4259c9d7ece5dbee9ab8d53682baac68d791c864f0f64a52b4043cb3b90894b7`.
- Hourly aggregation produced 34,589 hours
  (34,157 with a valid target at >=30
  valid minutes). Observed energy over valid hours:
  37,287.05 kWh.
- Load peaks in the evening (highest mean hour:
  20:00) and in
  winter months; sub-metering 3 (water heater / air-conditioner) is
  72.74% of metered
  sub-metering energy.

### 2. Methodology
Target: hourly mean Global_active_power (kW). Features: leakage-safe
lags, rolling statistics of past load only, lagged sub-metering/voltage,
and calendar features. Same-time sub-metering, voltage and intensity
are excluded. Peak threshold: 3.0474 kW
(95th percentile of training-period hourly load only). Peak classifier
probability thresholds are chosen on validation data only.

### 3. Forecasting results (2010 test set, identical conditions)
**Next 1 hour** (best by RMSE: random_forest)

| Model | MAE (kW) | RMSE (kW) | WAPE % | Peak F1 |
|---|---:|---:|---:|---:|
| persistence | 0.4098 | 0.6215 | 38.639 | 0.2476 |
| seasonal_naive_24h | 0.5577 | 0.823 | 52.584 | 0.098 |
| seasonal_naive_168h | 0.5744 | 0.8294 | 54.383 | 0.1063 |
| ridge | 0.3672 | 0.52 | 34.605 | 0.1023 |
| random_forest | 0.3373 | 0.4836 | 31.793 | 0.1667 |
| xgboost | 0.345 | 0.4867 | 32.515 | 0.211 |

**Next 24 hours** (best by RMSE: random_forest;
persistence and seasonal-naive-24h coincide at this horizon because
both use the same hour yesterday)

| Model | MAE (kW) | RMSE (kW) | WAPE % | Peak F1 |
|---|---:|---:|---:|---:|
| persistence | 0.5577 | 0.823 | 52.584 | 0.098 |
| seasonal_naive_24h | 0.5577 | 0.823 | 52.584 | 0.098 |
| seasonal_naive_168h | 0.5744 | 0.8294 | 54.383 | 0.1063 |
| ridge | 0.4637 | 0.6326 | 43.705 | 0.0 |
| random_forest | 0.4666 | 0.6224 | 43.98 | 0.0252 |
| xgboost | 0.4639 | 0.6282 | 43.717 | 0.0556 |

Random Forest beats the persistence baseline on RMSE at both horizons,
but WAPE remains high: single-household load is intrinsically noisy and
no weather or occupancy data is available. This is reported honestly
rather than hidden behind a single accuracy number.

### 4. Peak detection (separate classifier, test set)
**Next 1 hour**

| Peak detector | Precision | Recall | F1 | False alarms/day |
|---|---:|---:|---:|---:|
| random_forest_peak_classifier | 0.2 | 0.2662 | 0.2284 | 0.4985 |
| xgboost_peak_classifier | 0.1682 | 0.474 | 0.2483 | 1.0973 |

**Next 24 hours**

| Peak detector | Precision | Recall | F1 | False alarms/day |
|---|---:|---:|---:|---:|
| random_forest_peak_classifier | 0.1236 | 0.2143 | 0.1568 | 0.7112 |
| xgboost_peak_classifier | 0.125 | 0.1558 | 0.1387 | 0.5106 |

Daily peak (best regression model): 1h horizon magnitude MAE
0.4271 kW, timing MAE
3.7437 hours; 24h horizon magnitude MAE
0.7089 kW, timing MAE
5.8101 hours
(316 days evaluated).
Peak detection is the hardest part of this project: regressors trained
for average error smooth away peaks, and even the dedicated classifier
trades precision for recall. Actual peaks, predicted peaks and unusual
consumption must not be conflated.

### 5. Scalability (replicated data, resources only)
Replicated copies of the same household (distinct household_id); throughput/resource measurement only, not independent observations.

| Scale | Minute records | Load/scan (s) | Feature rows | XGBoost train (s) | Inference 10k (s) | Peak RSS (MB) |
|---|---:|---:|---:|---:|---:|---:|
| 1x | 2,075,259 | 0.15 | 34,157 | 1.248 | 0.0068 | 642.2 |
| 2x | 4,150,518 | 0.452 | 68,314 | 1.779 | 0.0703 | 642.2 |
| 5x | 10,376,295 | 0.874 | 170,785 | 3.031 | 0.0061 | 921.7 |
| 10x | 20,752,590 | 1.546 | 341,570 | 6.79 | 0.0091 | 1183.5 |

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
