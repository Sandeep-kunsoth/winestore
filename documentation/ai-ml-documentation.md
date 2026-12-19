# Winestore AI and machine learning

Angular calls Express, which owns catalog visibility, authorization, simulated order ownership, and review moderation. FastAPI receives bounded inference inputs through a private service token shared only by Express and Python. The Python service has no MongoDB credentials. The site defaults to `AI_ENABLED=false`. Keyword search and ordinary website workflows continue if Python is unavailable.

## Product search

The Python service pulls a safe catalog projection from Express and refreshes on a 20-second default interval. The projection contains identifiers, SKU, name, description, classification, origin, and taxonomy and brand names. TF-IDF uses words and word pairs, with a small normalization dictionary for catalog terminology. Cosine scores rank the visible candidates. Queries explicitly requesting a zero-alcohol beverage restrict Python ranking to the existing non-alcoholic classification. The service returns IDs and scores. Express rechecks publication, active taxonomy, price, stock, and available filters before responding. Angular offers semantic search alongside keyword search and indicates when a requested semantic search falls back. The current index is in memory and rebuilds when the catalog projection changes.

## Website help

The chatbot retrieves a fixed answer and source link from an approved help corpus using TF-IDF matching. There is no generative model, tool interface, or write path. Missing or disallowed questions link to website help. Messages are limited to 500 characters and their history stays in Angular memory for the current conversation. Express handles a request for a specific simulated order only after authenticating a customer and enforcing ownership. The private order identifier and data stay in Express. The ordinary chatbot can explain how to open My Orders and create a ticket through the existing website.

## Inventory forecast and sentiment

The forecast returns daily estimates and 7-, 14-, and 30-day totals from a calendar-only linear model. It uses 240 days of synthetic demand per represented SKU and no stock balances or order data as predictors. The per-day bands are empirical holdout error quantiles. The catalog aggregate represents the SKUs in the training snapshot. Retrain after a catalog scope change. Newly added SKUs receive an explicit missing-history response.

Sentiment uses a word and character TF-IDF pipeline with a three-class logistic regression classifier. Express analyzes published, non-withdrawn review text on demand and strips common email and phone patterns. It sends no reviewer identity or order details. It classifies up to 200 recent published reviews for the summary and exposes a paginated review-level view. Empty reviews have no text classification. Confidence is omitted. Both administrator features are advisory and leave inventory, prices, user access and review moderation in the existing management workflows.

## Training and model files

After a successful local catalog replacement, run `.\.venv\Scripts\python.exe -m scripts.refresh_catalog` from `ai-services` with the optional MiniLM assets installed. This uses `datasets/catalog-index.json` to regenerate the public product export, labeled queries and synthetic history, compare both search models and refit the forecast. It keeps previous versions in ignored backup directories and leaves sentiment unchanged.

From `ai-services`, use the project Python environment to run:

```powershell
.\.venv\Scripts\python.exe -m scripts.generate_datasets
.\.venv\Scripts\python.exe -m scripts.train_models
.\.venv\Scripts\python.exe -m pytest -q
```

To refresh the catalog training snapshot, enable the local Express AI integration and run `python -m scripts.export_catalog` with the same service token. Keep the labeled search cases compatible with the catalog before benchmarking. To repeat the MiniLM comparison, install `requirements-embeddings.txt`, run `python -m scripts.download_embeddings` and `python -m scripts.evaluate_search`. The optional benchmark uses pinned, checksum-verified pretrained MiniLM ONNX weights on CPU. Normal startup uses the selected TF-IDF model and the base requirements.

Versioned manifests accompany `models/forecast.joblib` and `models/sentiment.joblib`. They include training time, dataset fingerprint, model parameters, split metrics and artifact checksums. The loaders check the expected scikit-learn version and checksum. Install Joblib artifacts only from a trusted build, because deserialization executes trusted Python object loading. Keep manifests and binaries from the same build. Hosted `/ready` validates the service token and required local components independently of the live catalog. `/health` reports the current state of the search index and other capabilities.

## Run the notebooks in Google Colab

Upload a copy of the `ai-services` directory with its source, requirements, and approved datasets to a private Colab session or mounted Drive folder. Start from that directory with `%cd /content/ai-services` and run `%pip install -r requirements.txt` in a setup cell. If the Colab runtime changes Python compatibility, select a compatible Python 3.12 runtime. Open either notebook and run cells in order. They inspect the data, fit and compare models, save the artifacts, and show inference examples. Use the supplied public and synthetic datasets. Local MongoDB and application credentials are unnecessary for notebook training.

[Dataset sources](dataset-documentation.md) · [Measured evaluation](model-evaluation.md) · [API reference](api-documentation.md)
