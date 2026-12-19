from datetime import date, datetime, timedelta, timezone

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder

from config import DATA, MODELS
from scripts.generate_datasets import DATASET_VERSION, SEED, calendar
from services.artifacts import digest, persist, public_model

TARGET = "fictional_demand_quantity"
CATEGORIES = ["product_id", "category"]
NUMERIC = ["weekend", "month_sin", "month_cos"]
FEATURES = CATEGORIES + NUMERIC
HORIZONS = (7, 14, 30)
LIMITATIONS = ["Experimental forecasts use synthetic demand, seasonal assumptions, and known calendar features.",
               "They do not model actual sales, stock constraints, or future demand shocks.",
               "Error bands are empirical daily holdout errors and are not calibrated future intervals."]


def read_history(path):
    rows = pd.read_csv(path, parse_dates=["date"])
    required = {*FEATURES, TARGET, "date", "synthetic", "available_inventory", "restocked_quantity",
                "day_of_week", "month", "season"}
    if set(rows) != required or rows.empty or rows.isna().any().any() or not rows.synthetic.eq(True).all():
        raise ValueError("Invalid synthetic inventory schema.")
    integers = rows[[TARGET, "available_inventory", "restocked_quantity"]].to_numpy()
    if ((integers < 0).any() or not np.equal(integers, np.floor(integers)).all()
            or rows.duplicated(["product_id", "date"]).any()):
        raise ValueError("Inventory rows require unique product dates and nonnegative integer units.")
    dates = sorted(rows.date.unique())
    if len(dates) < 90 or rows.groupby("product_id").date.nunique().nunique() != 1:
        raise ValueError("Inventory history needs aligned product timelines of at least 90 days.")
    return rows.sort_values(["date", "product_id"])


def chronological_split(rows):
    dates = sorted(rows.date.unique())
    train_end, val_end = dates[int(len(dates) * .60)], dates[int(len(dates) * .80)]
    return rows[rows.date < train_end], rows[(rows.date >= train_end) & (rows.date < val_end)], rows[rows.date >= val_end]


def metrics(actual, predicted):
    actual, predicted = np.asarray(actual), np.asarray(predicted)
    nonzero = actual > 0
    return {"mae": round(float(mean_absolute_error(actual, predicted)), 5),
            "rmse": round(float(root_mean_squared_error(actual, predicted)), 5),
            "r2": round(float(r2_score(actual, predicted)), 5) if np.ptp(actual) else None,
            "mapeNonzeroPercent": round(float(np.mean(np.abs((actual[nonzero] - predicted[nonzero]) / actual[nonzero])) * 100), 5)
            if nonzero.any() else None, "mapeNonzeroRows": int(nonzero.sum())}


def candidates():
    transformations = lambda: ColumnTransformer([
        ("category", OneHotEncoder(handle_unknown="ignore"), CATEGORIES),
        ("calendar", "passthrough", NUMERIC),
    ])
    return {
        "Linear Regression": make_pipeline(transformations(), LinearRegression()),
        "Random Forest": make_pipeline(transformations(), RandomForestRegressor(
            n_estimators=45, min_samples_leaf=8, max_depth=16, n_jobs=2, random_state=SEED)),
        "Gradient Boosting": make_pipeline(transformations(), GradientBoostingRegressor(
            n_estimators=95, max_depth=3, learning_rate=.11, random_state=SEED)),
    }


def fit(name, rows, pipeline=None):
    if name == "Historical product mean":
        return {"means": rows.groupby("product_id")[TARGET].mean().to_dict(), "global": float(rows[TARGET].mean())}
    return pipeline.fit(rows[FEATURES], rows[TARGET])


def predict(model, rows):
    if isinstance(model, dict):
        values = rows.product_id.map(model["means"]).fillna(model["global"])
    else:
        values = model.predict(rows[FEATURES])
    return np.maximum(0, np.asarray(values))


def train(path=DATA / "inventory_history.csv", directory=MODELS, dataset_version=DATASET_VERSION):
    rows = read_history(path)
    train_rows, validation, test = chronological_split(rows)
    models = {"Historical product mean": None, **candidates()}
    comparison = {}
    for name, pipeline in models.items():
        fitted = fit(name, train_rows, pipeline)
        comparison[name] = {"validation": metrics(validation[TARGET], predict(fitted, validation))}
    selected = min(comparison, key=lambda name: comparison[name]["validation"]["mae"])
    historical = pd.concat([train_rows, validation])
    for name, pipeline in models.items():
        fitted = fit(name, historical, pipeline)
        predictions = predict(fitted, test)
        comparison[name]["test"] = metrics(test[TARGET], predictions)
        if name == selected:
            chosen = fitted
            errors = (test[TARGET].to_numpy() - predictions)
            bands = [round(float(q), 3) for q in np.quantile(errors, [.10, .90])]
    product_categories = rows.drop_duplicates("product_id").set_index("product_id").category.to_dict()
    parameters = models[selected][-1].get_params() if models[selected] is not None else {"by": "product_id"}
    bundle = {"estimator": chosen, "products": product_categories, "dailyResidualQuantiles": bands}
    dataset = {"name": path.name, "rows": len(rows), "products": len(product_categories), "synthetic": True,
               "sha256": digest(path), "splits": {
                   name: {"first": str(frame.date.min().date()), "last": str(frame.date.max().date()), "rows": len(frame)}
                   for name, frame in zip(("train", "validation", "test"), (train_rows, validation, test), strict=True)}}
    manifest = persist("forecast", bundle, {"version": "forecast-1.0", "datasetVersion": dataset_version,
        "dataset": dataset, "algorithm": selected, "parameters": parameters, "features": FEATURES,
        "seed": SEED, "comparison": comparison, "test": comparison[selected]["test"], "limitations": LIMITATIONS}, directory)
    return bundle, manifest


def forecast(bundle, metadata, product=None, as_of=None):
    start = as_of or datetime.now(timezone.utc).date()
    if product is not None and product not in bundle["products"]:
        raise KeyError(product)
    represented = [product] if product else sorted(bundle["products"])
    dates = [start + timedelta(days=offset) for offset in range(1, max(HORIZONS) + 1)]
    features = pd.DataFrame({"product_id": sku, "category": bundle["products"][sku], **calendar(day)}
                            for day in dates for sku in represented)
    values = predict(bundle["estimator"], features).reshape(len(dates), len(represented)).sum(axis=1)
    daily = [{"date": day.isoformat(), "units": round(float(units), 2)} for day, units in zip(dates, values, strict=True)]
    uncertainty = {"kind": "daily_holdout_residual_quantiles", "quantiles": [0.1, 0.9], "units": bundle["dailyResidualQuantiles"],
                   "scope": "single product-day"}
    if product:
        for entry in daily:
            low, high = bundle["dailyResidualQuantiles"]
            entry["lowerUnits"] = round(max(0., entry["units"] + low), 2)
            entry["upperUnits"] = round(max(0., entry["units"] + high), 2)
    return {"productSku": product, "predictionDate": start.isoformat(), "productsRepresented": len(represented),
            "horizons": {str(days): round(float(values[:days].sum()), 2) for days in HORIZONS},
            "daily": daily, "uncertainty": uncertainty, "model": public_model(metadata)}
