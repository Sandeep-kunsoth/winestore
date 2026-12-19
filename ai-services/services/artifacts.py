import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import sklearn

from config import MODELS


def digest(path: Path) -> str:
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def persist(name, model, metadata, directory=MODELS):
    directory.mkdir(parents=True, exist_ok=True)
    artifact = directory / f"{name}.joblib"
    joblib.dump(model, artifact.with_suffix(".temp"), compress=3)
    artifact.with_suffix(".temp").replace(artifact)
    manifest = {
        **metadata, "artifactSha256": digest(artifact), "scikitLearn": sklearn.__version__,
        "trainedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    manifest_file = directory / f"{name}.json"
    manifest_file.with_suffix(".temp").write_text(json.dumps(manifest, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    manifest_file.with_suffix(".temp").replace(manifest_file)
    return manifest


def load_artifact(name, directory=MODELS):
    if name not in {"forecast", "sentiment"}:
        raise ValueError("Unknown model.")
    artifact = directory / f"{name}.joblib"
    manifest = json.loads((directory / f"{name}.json").read_text(encoding="utf-8"))
    if manifest["scikitLearn"] != sklearn.__version__ or manifest["artifactSha256"] != digest(artifact):
        raise ValueError("Model artifact version or checksum mismatch.")
    # Files must be supplied by the trusted build. A checksum beside a pickle
    # detects mismatches, but cannot authenticate an untrusted artifact source.
    return joblib.load(artifact), manifest


def public_model(manifest):
    return {key: manifest[key] for key in ("version", "datasetVersion", "dataset", "algorithm", "trainedAt", "test", "limitations")}
