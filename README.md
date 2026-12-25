# WattPeak P53

## Household Electricity Load Forecasting and Peak Detection

**Student:** Waqas Zahoor · **Registration:** 2023-UAM-4658  
**Domain:** Data Science / Machine Learning / Energy  
**Dataset:** [UCI Individual Household Electric Power Consumption](https://archive.ics.uci.edu/dataset/235/individual+household+electric+power+consumption)

WattPeak P53 forecasts household electricity consumption, detects peak
demand with a separate peak-event classifier, and benchmarks accuracy,
reliability and scalability (1× / 2× / 5× / 10×) under a leakage-safe,
chronological evaluation protocol. Every number in the dashboard and
report comes from logged experiments in `results/` — no invented
accuracy, references or novelty.

## What is inside

| Path | Purpose |
|---|---|
| `index.html`, `app.js`, `styles.css`, `results.json` | Vercel dashboard (actual logged results) |
| `app_streamlit.py` | Local Streamlit dashboard |
| `src/audit_data.py` | Phase 2 data-quality audit |
| `src/eda.py` | Exploratory analysis + charts |
| `src/features.py` | Hourly aggregation + leakage-safe features |
| `src/train_models.py` | Baselines, Ridge, Random Forest, XGBoost, peak classifiers |
| `src/benchmark_scalability.py` | 1×/2×/5×/10× resource benchmark |
| `src/metrics.py` | MAE, RMSE, WAPE, peak precision/recall/F1 |
| `tests/test_pipeline.py` | Leakage, split, metric and aggregation tests |
| `docs/REFERENCES.md` | Verified references only |
| `docs/DECISIONS.md` | Decisions, risks, honest limitations |
| `reports/REPORT.md` | Academic report with actual results |
| `reports/PHASE_LOG.md` | Phase-by-phase evidence log |

## Run it yourself

```bash
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt

# 1. Download the UCI dataset into data/raw/ and unzip it, then:
cd src
python audit_data.py             # data-quality audit
python eda.py                    # exploratory analysis
python train_models.py           # forecasting + peak detection
python benchmark_scalability.py  # 1x/2x/5x/10x benchmark
python build_dashboard_data.py   # refresh dashboard results.json
cd ..
pytest -q                        # tests
streamlit run app_streamlit.py   # local dashboard
```

Raw data is not committed to Git; download it from UCI (CC BY 4.0) and
cite Hebrail & Berard, DOI 10.24432/C58K54.

## Method in brief

- Target: hourly mean `Global_active_power` (kW); horizons: next 1 hour
  and next 24 hours. Hours need ≥30 valid minute readings.
- Chronological split: train to end-2008, validation 2009, test 2010.
  Test data is never used for tuning.
- Leakage control: same-time sub-metering, voltage and intensity are
  excluded; only lagged values and known-future calendar features enter.
- Peak: hour at/above the 95th percentile of training-period hourly
  load. A separate classifier predicts peak events; its probability
  threshold is chosen on validation data only.
- Scalability: replicated copies of the same household measure
  throughput and resources only — never independent observations.

## Honest limitations

One French household (2006–2010), no weather/occupancy/tariff data, and
missing runs of about five days. Results prove method and scalability;
they do not generalise to Pakistan or modern households without new
data. See `docs/DECISIONS.md` for the full audit, including why
LSTM/GRU and SARIMA results are not claimed without beating the
baselines under the identical protocol.

## Normal user mode (live dashboard)

The live dashboard is designed for a normal home user, in Roman Urdu or English:

1. Choose country (Pakistan or any other) and per-unit rate.
2. Add monthly units or bill amount, and big appliances (AC, fridge, geyser, motor…) with watt, hours and start time — or upload meter readings CSV (`timestamp,kw`).
3. Press **Mera forecast banao**. The system trains in the browser on that home's own pattern and answers in simple words: tomorrow's units, estimated cost, monthly bill estimate, peak time, and saving tips (question chips included).

User data stays in the browser (localStorage), nothing is uploaded. Bill-only input gives an estimate; real meter readings give a stronger forecast. Research results (RMSE etc.) remain below on the page for teacher/examiner, explained in simple words.
