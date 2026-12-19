import csv
from config import DATA, Settings
from services.semantic_search import CatalogRow, CatalogRows, LiveCatalog


def main():
    catalog = CatalogRows.validate_python(LiveCatalog(Settings.from_environment()).fetch_catalog())
    if not catalog or len({row.sku for row in catalog}) != len(catalog):
        raise ValueError("No unique, published catalog available for export.")
    with (DATA / "products.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=[*CatalogRow.model_fields, "source"])
        writer.writeheader()
        for row in sorted(catalog, key=lambda item: item.sku):
            writer.writerow({**row.model_dump(), "source": "published_academic_catalog"})
    print(f"Exported {len(catalog)} published catalog products")


if __name__ == "__main__":
    main()
