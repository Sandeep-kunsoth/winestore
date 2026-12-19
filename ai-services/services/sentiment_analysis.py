import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix, precision_recall_fscore_support
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import make_pipeline, FeatureUnion
from sklearn.svm import LinearSVC

from config import DATA, MODELS
from scripts.generate_datasets import REVIEW_DATASET_VERSION, SEED
from services.artifacts import digest, persist

LABELS = ["positive", "neutral", "negative"]
LIMITATIONS = ["Training and evaluation use synthetic English feedback.",
               "Short, sarcastic, multilingual, and mixed reviews can be misclassified.",
               "Predictions support manual review and have no moderation effects."]


def read_reviews(path):
    rows = pd.read_csv(path)
    if set(rows) != {"family", "text", "label", "split", "synthetic"} or rows.empty or rows.isna().any().any():
        raise ValueError("Invalid review dataset schema.")
    if not rows.synthetic.eq(True).all() or set(rows.label) != set(LABELS) or set(rows.split) != {"train", "validation", "test"}:
        raise ValueError("Use labeled synthetic training, validation and test rows.")
    normalized = rows.text.str.replace(r"\W+", " ", regex=True).str.casefold().str.strip()
    if (normalized.eq("").any() or (rows.text.str.len() > 2200).any() or normalized.duplicated().any()
            or rows.groupby("family").split.nunique().gt(1).any() or rows.groupby("family").label.nunique().gt(1).any()):
        raise ValueError("Review text must be unique and every family must remain in a single split.")
    if not rows.groupby("split").label.nunique().eq(3).all():
        raise ValueError("Every review split must contain all three classes.")
    return rows


def measure(actual, predicted):
    p, r, f1, support = precision_recall_fscore_support(actual, predicted, labels=LABELS, zero_division=0)
    return {"accuracy": round(float(accuracy_score(actual, predicted)), 5),
            "precisionMacro": round(float(p.mean()), 5), "recallMacro": round(float(r.mean()), 5),
            "f1Macro": round(float(f1.mean()), 5),
            "perClass": {label: {"precision": round(float(p[i]), 5), "recall": round(float(r[i]), 5),
                                 "f1": round(float(f1[i]), 5), "support": int(support[i])}
                         for i, label in enumerate(LABELS)},
            "confusionMatrix": {"labels": LABELS, "rows": confusion_matrix(actual, predicted, labels=LABELS).tolist()}}


def train(path=DATA / "reviews.csv", directory=MODELS):
    rows = read_reviews(path)
    training = rows[rows.split == "train"]
    validation = rows[rows.split == "validation"]
    test = rows[rows.split == "test"]
    estimators = {"Logistic Regression": LogisticRegression(C=3, max_iter=800, random_state=SEED),
                  "Multinomial Naive Bayes": MultinomialNB(alpha=.5),
                  "Linear SVM": LinearSVC(C=1, random_state=SEED)}
    pipelines = {name: make_pipeline(FeatureUnion([
        ("words", TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True)),
        ("subwords", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True, min_df=2)),
    ]), estimator) for name, estimator in estimators.items()}
    comparison = {}
    for name, model in pipelines.items():
        model.fit(training.text, training.label)
        comparison[name] = {"validation": measure(validation.label, model.predict(validation.text))}
    selected = max(comparison, key=lambda name: (comparison[name]["validation"]["f1Macro"],
                                                  comparison[name]["validation"]["accuracy"]))
    final_train = pd.concat([training, validation])
    for name, model in pipelines.items():
        model.fit(final_train.text, final_train.label)
        comparison[name]["test"] = measure(test.label, model.predict(test.text))
    best = pipelines[selected]
    dataset = {"name": path.name, "sha256": digest(path), "rows": len(rows), "synthetic": True,
               "families": int(rows.family.nunique()), "splits": {str(key): int(value) for key, value in rows.split.value_counts().items()}}
    manifest = persist("sentiment", best, {"version": "sentiment-1.1", "datasetVersion": REVIEW_DATASET_VERSION,
        "algorithm": selected, "dataset": dataset, "parameters": estimators[selected].get_params(),
        "preprocessing": {"wordNgramRange": [1, 2], "characterNgramRange": [3, 5], "sublinearTf": True}, "seed": SEED,
        "comparison": comparison, "test": comparison[selected]["test"], "limitations": LIMITATIONS}, directory)
    return best, manifest
