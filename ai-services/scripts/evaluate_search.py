import csv
import json
from pathlib import Path
from time import perf_counter

import numpy as np

from config import DATA, MODELS
from scripts.generate_datasets import load_products
from services.artifacts import digest
from services.embeddings import MiniLM
from services.semantic_search import SearchIndex

K = 5
RUNS = 4


def benchmark(rows, evaluation, encoder=None):
    start = perf_counter()
    index = SearchIndex(rows, encoder)
    fit_time = perf_counter() - start
    index.rank(evaluation[0][0])
    precision, recall, reciprocal, timings = [], [], [], []
    for query, relevant in evaluation:
        start = perf_counter()
        scores = index.rank(query)
        timings.append((perf_counter() - start) * 1000)
        ranked = [entry["id"] for entry in scores]
        hits = len(relevant.intersection(ranked[:K]))
        precision.append(hits / K)
        recall.append(hits / len(relevant))
        reciprocal.append(next((1 / rank for rank, pid in enumerate(ranked, 1) if pid in relevant), 0))
    for _ in range(RUNS - 1):
        for query, _ in evaluation:
            start = perf_counter()
            index.rank(query)
            timings.append((perf_counter() - start) * 1000)
    size = index.matrix.nbytes if encoder else sum(
        item.nbytes for item in [index.matrix.data, index.matrix.indices, index.matrix.indptr])
    return {"precisionAt5": round(float(np.mean(precision)), 5), "recallAt5": round(float(np.mean(recall)), 5),
            "mrr": round(float(np.mean(reciprocal)), 5), "medianMs": round(float(np.median(timings)), 3),
            "p95Ms": round(float(np.quantile(timings, .95)), 3), "indexBuildSeconds": round(fit_time, 3),
            "indexBytes": int(size), "timedQueries": len(timings)}


def evaluate(directory=MODELS, data=DATA, assets=None):
    rows = load_products(data)
    with (data / "search_queries.csv").open(encoding="utf-8", newline="") as handle:
        tests = list(csv.DictReader(handle))
    evaluation = [(case["query"], {row.id for row in rows if getattr(row, case["field"]) in case["values"].split("|")})
                  for case in tests]
    if not evaluation or any(not relevant for _, relevant in evaluation):
        raise ValueError("Every evaluation query must have at least one labeled relevant product.")
    baseline = benchmark(rows, evaluation)
    assets = assets or directory / "embeddings"
    encoder = MiniLM(assets)
    dense = benchmark(rows, evaluation, encoder)
    extra_bytes = sum((assets / name).stat().st_size for name in ("model.onnx", "tokenizer.json"))
    selected = ("minilm-onnx" if dense["mrr"] >= baseline["mrr"] + .05
                and dense["precisionAt5"] >= baseline["precisionAt5"] - .03
                and dense["p95Ms"] <= 60 and extra_bytes <= 32_000_000 else "tfidf")
    report = {"selected": selected, "catalogSize": len(rows), "queries": len(evaluation),
              "catalogSha256": digest(data / "products.csv"), "labelsSha256": digest(data / "search_queries.csv"),
              "selectionRule": "Prefer TF-IDF unless MiniLM raises MRR by at least .05, loses no more than .03 P@5, is at most 60 ms at p95, and uses at most 32 MB of model files.",
              "tfidf": {"modelAssetBytes": 0, **baseline},
              "minilm-onnx": {"modelAssetBytes": extra_bytes, **dense,
                              "modelSha256": digest(assets / "model.onnx"), "tokenizerSha256": digest(assets / "tokenizer.json")}}
    (directory / "search-evaluation.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return report


if __name__ == "__main__":
    print(json.dumps(evaluate(), indent=2))
