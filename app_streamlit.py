"""Local Streamlit dashboard for WattPeak P53 (reads logged results only)."""
import json
from pathlib import Path
import pandas as pd
import streamlit as st

ROOT = Path(__file__).parent
st.set_page_config(page_title="WattPeak P53", layout="wide")
st.title("WattPeak P53")
st.subheader("Household Electricity Load Forecasting and Peak Detection")
st.caption("Waqas Zahoor · 2023-UAM-4658")
data = json.loads((ROOT / "results.json").read_text())
horizon = st.radio("Forecast horizon", ["1", "24"], format_func=lambda h: f"Next {h} hour(s)")
models = data["models"]["horizons"][horizon]["models"]
st.dataframe(pd.DataFrame(models).T.drop(columns=["peak"]))
chart = data["models"]["horizons"][horizon]["chart_last_14_test_days"]
st.line_chart(pd.DataFrame({"actual_kw": chart["actual_kw"],
                            "predicted_kw": chart["predicted_kw"]},
                           index=pd.to_datetime(chart["timestamps"])))
st.subheader("Scalability (replicated data, resources only)")
st.dataframe(pd.DataFrame(data["scalability"]["results"]))
