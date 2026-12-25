# Decisions, risks and honest limitations — WattPeak P53

- Short title: **WattPeak P53**. Full academic title: Household
  Electricity Load Forecasting and Peak Detection (P53).
- Primary target is hourly mean Global_active_power (kW); horizons are
  next 1 hour and next 24 hours. Minute-level forecasting is not the main
  claim because single-household minute load is dominated by appliance
  switching noise.
- Peak = hour at/above the 95th percentile of training-period hourly
  load. Threshold is learned from training data only.
- Same-time sub-metering, voltage and intensity are excluded from
  forecast features (leakage). Only lagged values are used.
- Chronological split: train to end-2008, validation 2009, test 2010.
  Test data is never used for tuning.
- LSTM/GRU: literature shows hybrids can help, but also that XGBoost is
  competitive at far lower compute on this dataset. A deep model is added
  only if it beats XGBoost under the identical protocol; until then no
  deep-learning result is claimed. This is a recorded limitation, not a
  hidden gap.
- SARIMA on 34k hourly points with 24h seasonality is computationally
  heavy and fragile with long missing runs; classical comparison is
  provided by persistence, seasonal-naive (24h/168h) and Ridge under
  identical test conditions. Recorded as a limitation.
- Scalability data are replicated copies of the same household. They
  measure throughput/resources only.
- One French household (2006-2010), no weather/occupancy/tariff data:
  results do not generalise to Pakistan or modern households.
- Missing runs reach about 5 days; hourly targets require >=30 valid
  minutes and incomplete hours are flagged, never silently filled for
  the target.
