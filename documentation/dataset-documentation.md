# Winestore datasets

| File | Rows | Source and scope |
| --- | ---: | --- |
| `products.csv` | 198 | Public product projection from the [fictional catalog](../backend/data/demo-catalog.csv), excluding archived records. |
| `inventory_history.csv` | 47,520 | Synthetic daily records for the 198 exported SKUs, spanning 240 days from January 1 through August 28, 2025. Every row has `synthetic=True`. |
| `reviews.csv` | 336 | Authored synthetic English review text, grouped into 84 phrase families. The dataset has 192 training, 72 validation and 72 test examples with balanced classes. Every row has `synthetic=True`. |
| `search_queries.csv` | 43 | Queries generated from 28 subcategories, two classification and origin cases, and 13 product names with SKU labels. |
| `support_knowledge.json` | 11 articles | Curated public help about existing Winestore workflows. Sources point to published FAQ, policy, and feature routes. |

The fictional catalog and synthetic datasets are project-authored. The root license file is empty, so dataset redistribution terms are unspecified. The pretrained benchmark model is distributed separately by its authors under Apache 2.0. [MiniLM model card](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2)

Inventory data uses a fixed seed and a stable per-SKU hash. Each row contains date, SKU, category, available units at the beginning of the day, synthetic replenishment, fictional demand, day of week, month, weekend status, season, and two cyclical month features. A simulated refill rule determines stock balances. Forecast input excludes inventory, replenishments, and demand. Calendar date and SKU pairs are unique. The same exported catalog and seed reproduce the data.

Synthetic review contexts are variations within an authored phrase family. Data validation rejects duplicate normalized text, invalid labels, empty evaluations, and phrase families appearing in multiple splits. Training examples use synthetic websites and generic product feedback. There are no customer reviews or authentication records in the model training files. The held-out review families stay whole when estimating quality.

The training CSVs contain fictional and synthetic content. They omit email, account details, sessions, order and payment history, and private user information. The catalog is small, its labels are workshop-scale, and the forecast simulator models a simplified weekly and seasonal demand pattern. The test samples therefore describe performance within the demonstration domain.

The release packages the exact forecast and sentiment artifacts and the approved help corpus. Hosted TF-IDF rebuilds from the authorized catalog projection. The optional pretrained model weights stay in ignored local cache storage.

[Dataset generation and retraining commands](ai-ml-documentation.md#training-and-model-files)
