from datetime import date
import csv
import hashlib
import math

import numpy as np
import pandas as pd

from config import DATA
from scripts.review_holdout import TEST, VALIDATION
from services.semantic_search import CatalogRows

SEED = 20261209
DATASET_VERSION = "winestore-academic-synthetic-v2"
REVIEW_DATASET_VERSION = "winestore-reviews-v2"
DAYS = 240
START = "2025-01-01"
PHRASES = {
    "positive": [
        "The catalog was easy to explore", "The layout felt polished and clear",
        "The support reply was helpful and friendly", "Finding my saved items was straightforward",
        "The profile update worked smoothly", "Product descriptions were pleasant to read",
        "I liked the navigation and page speed", "The search returned exactly what I wanted",
        "The demonstration was a great learning experience", "I appreciated the clear account instructions",
        "The interface was intuitive on my phone", "The filters made browsing quick",
        "The confirmation screen was reassuring", "The website responded quickly",
        "Everything loaded well and exceeded my expectations", "The design made the information accessible",
    ],
    "neutral": [
        "The catalog opened to the first page", "I used the profile screen once today",
        "The product card showed its category", "I viewed the information on my laptop",
        "There are filters next to the product list", "The account has a page for addresses",
        "I saw the demonstration notice in the footer", "The filter I selected was country of origin",
        "The navigation includes a wishlist link", "I entered the code on the verification page",
        "The review tab shows a date on each entry", "I looked at two categories before signing out",
        "The support form has a subject field", "The price appeared beneath the name",
        "The header contains a search field", "I read the terms before opening the catalog",
    ],
    "negative": [
        "The navigation felt confusing and slow", "I struggled to find the filters on my phone",
        "The support reply was vague and frustrating", "The search suggestions were useless",
        "The page took too long to load", "The form kept failing for me",
        "The layout made important information hard to read", "Logging in was a frustrating experience",
        "I was disappointed with the search results", "The process was tedious and unclear",
        "The profile screen felt difficult to use", "The page froze when I tried to open it",
        "The instructions left me frustrated and confused", "I disliked how cluttered the interface felt",
        "The text contrast was poor and hard to see", "The account navigation was awkward and cumbersome",
    ],
}
CONTEXTS = ["{}", "On the demo website, {}.", "{} while I was browsing.", "During my visit, {}."]


def load_products(directory=DATA):
    with (directory / "products.csv").open(encoding="utf-8", newline="") as handle:
        rows = [{key: value for key, value in row.items() if key != "source"} for row in csv.DictReader(handle)]
    products = CatalogRows.validate_python(rows)
    if not products or len({row.sku for row in products}) != len(products):
        raise ValueError("Catalog snapshot is empty or has duplicate SKUs.")
    return sorted(products, key=lambda row: row.sku)


def calendar(day: date):
    return {"day_of_week": day.weekday(), "month": day.month,
            "month_sin": math.sin(2 * math.pi * (day.month - 1) / 12),
            "month_cos": math.cos(2 * math.pi * (day.month - 1) / 12),
            "weekend": int(day.weekday() >= 5),
            "season": ("winter", "spring", "summer", "autumn")[(day.month % 12) // 3]}


def inventory_rows(products):
    days = pd.date_range(START, periods=DAYS).date
    for product in products:
        key = int.from_bytes(hashlib.sha256(product.sku.encode()).digest()[:8], "little")
        rng = np.random.default_rng(np.random.SeedSequence([SEED, key]))
        base = rng.uniform(1.8, 9.5)
        weekend_factor = rng.uniform(0.28, 0.75)
        phase = rng.uniform(-0.8, 0.8)
        multiplier = 1.23 if product.classification == "non-alcoholic" else 1.0
        stock = 45
        for day in days:
            fields = calendar(day)
            expected = base * multiplier * (1 + 0.32 * math.sin(2 * math.pi * day.month / 12 + phase)
                                            + weekend_factor * fields["weekend"])
            demand = int(rng.poisson(max(0.1, expected)))
            restock = int(rng.integers(30, 72)) if stock < 18 else 0
            yield {"date": day.isoformat(), "product_id": product.sku, "category": product.category,
                   "available_inventory": stock, "restocked_quantity": restock,
                   "fictional_demand_quantity": demand, **fields, "synthetic": True}
            stock = max(0, stock + restock - demand)


def review_rows():
    for split, families in (("train", PHRASES), ("validation", VALIDATION), ("test", TEST)):
        for label, phrases in families.items():
            for pos, phrase in enumerate(phrases):
                for template in CONTEXTS:
                    content = phrase if template.startswith("{}") else phrase[0].lower() + phrase[1:]
                    yield {"family": f"{split}-{label}-{pos + 1}", "text": template.format(content),
                           "label": label, "split": split, "synthetic": True}


def generate(directory=DATA):
    inventories = pd.DataFrame(inventory_rows(load_products(directory)))
    reviews = pd.DataFrame(review_rows())
    inventories.to_csv(directory / "inventory_history.csv", index=False)
    reviews.to_csv(directory / "reviews.csv", index=False)
    return len(inventories), len(reviews)


if __name__ == "__main__":
    print("Synthetic inventory and review rows:", generate())
