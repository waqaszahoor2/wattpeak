# WattPeak P53 — presentation outline

1. Title: WattPeak P53 — Household Electricity Load Forecasting and
   Peak Detection. Waqas Zahoor, 2023-UAM-4658.
2. Problem: forecast consumption, detect peaks, prove scalability.
3. Dataset: 2,075,259 minute readings, one household,
   1.2518% missing, honest limits.
4. Method: hourly target, chronological split, leakage-safe lags.
5. Baselines first: persistence and seasonal-naive on identical test data.
6. Results 1h: best random_forest,
   RMSE 0.4836 kW vs
   persistence 0.6215 kW.
7. Results 24h: best random_forest,
   RMSE 0.6224 kW.
8. Peak detection: separate classifier, precision/recall/F1, false alarms.
9. Scalability: 1x-10x replicated benchmark, time/RAM, honest labelling.
10. Dashboard demo: horizon toggle, actual vs predicted, peak table.
11. Limitations: one household, no weather/occupancy, peak difficulty.
12. Conclusion + questions.

Demonstration guide: open the Vercel dashboard, switch 1h/24h, show the
best-model row, the peak classifier rows, then the scalability table.
If asked for code, show src/features.py (leakage rule) and run pytest -q.
