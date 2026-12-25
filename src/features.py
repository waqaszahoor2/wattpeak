"""Hourly aggregation and leakage-safe feature engineering for WattPeak P53."""
from __future__ import annotations

import numpy as np
import pandas as pd

TARGET = "global_active_power_kw"


def build_hourly(df: pd.DataFrame) -> pd.DataFrame:
    """Aggregate minute readings to hourly mean power.

    An hour is kept only when at least 30 valid minute readings exist;
    completeness is retained so partial hours are never hidden.
    """
    work = df.set_index("timestamp").sort_index()
    hourly = pd.DataFrame(index=work.index.floor("h").unique())
    grouped = work.groupby(work.index.floor("h"))
    hourly[TARGET] = grouped["Global_active_power"].mean()
    hourly["valid_minutes"] = grouped["Global_active_power"].count()
    hourly["voltage_mean"] = grouped["Voltage"].mean()
    hourly["sub_metering_1_wh"] = grouped["Sub_metering_1"].sum(min_count=1)
    hourly["sub_metering_2_wh"] = grouped["Sub_metering_2"].sum(min_count=1)
    hourly["sub_metering_3_wh"] = grouped["Sub_metering_3"].sum(min_count=1)
    hourly = hourly.reindex(pd.date_range(hourly.index.min(), hourly.index.max(), freq="h"))
    hourly["valid_minutes"] = hourly["valid_minutes"].fillna(0)
    hourly.loc[hourly["valid_minutes"] < 30, TARGET] = np.nan
    hourly["energy_kwh"] = hourly[TARGET]  # mean kW over 1 hour == kWh
    hourly.index.name = "timestamp"
    return hourly


def make_features(hourly: pd.DataFrame, horizon: int = 1) -> pd.DataFrame:
    """Features to predict TARGET at time t, `horizon` hours ahead.

    Every load-derived feature is shifted by at least `horizon`, so no
    information from the target hour (or later) can leak into training.
    Same-time sub-metering, voltage and intensity are never used; only
    their lagged values are allowed.
    """
    if horizon < 1:
        raise ValueError("horizon must be >= 1")
    y = hourly[TARGET]
    out = pd.DataFrame(index=hourly.index)
    out["y"] = y
    # Recent values available at the forecast origin (t - horizon).
    for back in [0, 1, 2, 5, 11, 23]:
        out[f"origin_lag_{back}h"] = y.shift(horizon + back)
    # Absolute seasonal lags from the target hour. These are only used
    # when the lag is at least the horizon, so they are known at origin.
    for lag in [24, 48, 72, 168, 336]:
        if lag >= horizon:
            out[f"lag_{lag}h"] = y.shift(lag)
    past = y.shift(horizon)
    for window in [6, 24, 72, 168]:
        out[f"rolling_mean_{window}h"] = past.rolling(window).mean()
        out[f"rolling_std_{window}h"] = past.rolling(window).std()
        out[f"rolling_max_{window}h"] = past.rolling(window).max()
    for col in ["sub_metering_1_wh", "sub_metering_2_wh", "sub_metering_3_wh", "voltage_mean"]:
        out[f"{col}_lag"] = hourly[col].shift(horizon)
    idx = hourly.index
    out["hour"] = idx.hour
    out["day_of_week"] = idx.day_of_week
    out["month"] = idx.month
    out["is_weekend"] = (idx.day_of_week >= 5).astype(int)
    out["hour_sin"] = np.sin(2 * np.pi * idx.hour / 24)
    out["hour_cos"] = np.cos(2 * np.pi * idx.hour / 24)
    out["doy_sin"] = np.sin(2 * np.pi * idx.day_of_year / 365.25)
    out["doy_cos"] = np.cos(2 * np.pi * idx.day_of_year / 365.25)
    return out


def chronological_split(frame: pd.DataFrame):
    """Approved split: train to end-2008, validation 2009, test 2010."""
    train = frame.loc[:"2008-12-31 23:00"]
    validation = frame.loc["2009-01-01":"2009-12-31 23:00"]
    test = frame.loc["2010-01-01":]
    return train, validation, test
