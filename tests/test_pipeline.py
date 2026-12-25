import sys
from pathlib import Path
import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from features import build_hourly, chronological_split, make_features
from metrics import forecast_metrics, peak_metrics


def sample_hourly():
    idx = pd.date_range("2008-01-01", periods=24 * 400, freq="h")
    return pd.DataFrame({"global_active_power_kw": np.arange(len(idx), dtype=float),
                         "valid_minutes": 60, "voltage_mean": 240.0,
                         "sub_metering_1_wh": 1.0, "sub_metering_2_wh": 2.0,
                         "sub_metering_3_wh": 3.0, "energy_kwh": 1.0}, index=idx)


def test_no_leakage_lag_features_are_strictly_past():
    hourly = sample_hourly()
    for horizon in (1, 24):
        frame = make_features(hourly, horizon=horizon)
        # lag_1h must equal the value horizon hours before the target.
        expected = hourly["global_active_power_kw"].shift(horizon)
        pd.testing.assert_series_equal(frame["origin_lag_0h"], expected, check_names=False)
        assert (frame["origin_lag_0h"].dropna() < frame.loc[frame["origin_lag_0h"].notna(), "y"]).all()
        # Seasonal lag is the same hour yesterday, known at the origin.
        pd.testing.assert_series_equal(
            frame["lag_24h"], hourly["global_active_power_kw"].shift(24), check_names=False)


def test_chronological_split_order():
    frame = make_features(sample_hourly())
    train, validation, test = chronological_split(frame)
    if len(train) and len(validation):
        assert train.index.max() < validation.index.min()
    if len(validation) and len(test):
        assert validation.index.max() < test.index.min()


def test_metrics_known_values():
    m = forecast_metrics([1, 2, 3], [1, 2, 5])
    assert m["mae_kw"] == round(2 / 3, 4)
    p = peak_metrics([1, 5, 5, 1], [1, 5, 1, 5], threshold=4, days=1)
    assert (p["tp"], p["fp"], p["fn"]) == (1, 1, 1)
    assert p["precision"] == p["recall"] == p["f1"] == 0.5


def test_hourly_requires_30_valid_minutes():
    idx = pd.date_range("2020-01-01", periods=120, freq="min")
    df = pd.DataFrame({"timestamp": idx, "Global_active_power": 1.0, "Voltage": 240.0,
                       "Sub_metering_1": 0.0, "Sub_metering_2": 0.0, "Sub_metering_3": 0.0})
    df.loc[df.index[:50], "Global_active_power"] = np.nan
    hourly = build_hourly(df)
    assert np.isnan(hourly["global_active_power_kw"].iloc[0])
    assert hourly["global_active_power_kw"].iloc[1] == 1.0
