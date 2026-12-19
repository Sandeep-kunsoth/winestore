"""Rebuild offline search benchmarks and synthetic demand for a verified replacement."""
import csv
import json
import shutil
from tempfile import TemporaryDirectory
from pathlib import Path

import pandas as pd

from config import DATA, MODELS
from scripts.evaluate_search import evaluate
from scripts.generate_datasets import inventory_rows
from services.inventory_forecasting import train
from services.semantic_search import CatalogRows


def labeled_queries(products):
    # Labels come from catalog metadata, independent of the ranking model.
    for value in sorted({p.subcategory for p in products}):
        yield f"Show me {value} options", "subcategory", value
    if any(p.classification == "non-alcoholic" for p in products):
        yield "Something without alcohol", "classification", "non-alcoholic"
    if any(p.countryOfOrigin == "IN" for p in products):
        yield "Products from India", "countryOfOrigin", "IN"
    for product in products[::max(1, len(products) // 12)]:
        yield f"Find {product.name}", "sku", product.sku


def stage(source, directory):
    rows = sorted(CatalogRows.validate_python(source), key=lambda p: p.sku)
    if not rows or len({p.id for p in rows}) != len(rows) or len({p.sku for p in rows}) != len(rows):
        raise ValueError("Expected a nonempty catalog with unique product identifiers and SKUs.")
    if not all(p.sku.startswith("WS-") for p in rows):
        raise ValueError("Unexpected legacy catalog entry in replacement snapshot.")
    with (directory / "products.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=[*type(rows[0]).model_fields, "source"])
        writer.writeheader()
        for row in rows:
            writer.writerow({**row.model_dump(), "source": "published_academic_catalog"})
    with (directory / "search_queries.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["query", "field", "values"])
        writer.writerows(labeled_queries(rows))
    pd.DataFrame(inventory_rows(rows)).to_csv(directory / "inventory_history.csv", index=False)


def main():
    source = json.loads((DATA / "catalog-index.json").read_text(encoding="utf-8"))
    with TemporaryDirectory(dir=DATA) as work:
        temporary = Path(work)
        stage(source, temporary)
        results = evaluate(directory=temporary, data=temporary, assets=MODELS / "embeddings")
        _, forecast = train(temporary / "inventory_history.csv", directory=temporary)
        # Keep the previous datasets and model if training or the benchmark fails.
        for output in temporary.iterdir():
            destination = (DATA if output.suffix == ".csv" else MODELS) / output.name
            if destination.exists():
                backup = destination.parent / "backups"
                backup.mkdir(exist_ok=True)
                try:
                    shutil.copy2(destination, backup / destination.name)
                except OSError:
                    pass
            output.replace(destination)
        print(json.dumps({"search": results, "forecast": forecast["test"]}, indent=2))


if __name__ == "__main__":
    main()
