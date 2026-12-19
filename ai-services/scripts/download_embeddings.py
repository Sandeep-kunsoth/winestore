from urllib.request import Request, urlopen
from hashlib import sha256

from config import MODELS

REVISION = "d83dd37"
BASE = f"https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/{REVISION}/"
FILES = {"tokenizer.json": ("tokenizer.json", 2_000_000),
         "model.onnx": ("onnx/model_quint8_avx2.onnx", 30_000_000)}
HASHES = {"tokenizer.json": "be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037",
          "model.onnx": "b941bf19f1f1283680f449fa6a7336bb5600bdcd5f84d10ddc5cd72218a0fd21"}


def main():
    directory = MODELS / "embeddings"
    directory.mkdir(parents=True, exist_ok=True)
    for name, (remote, maximum) in FILES.items():
        target = directory / name
        if not target.exists():
            with urlopen(Request(BASE + remote, headers={"User-Agent": "Winestore model evaluation"}), timeout=45) as stream:
                data = stream.read(maximum + 1)
            if len(data) > maximum or sha256(data).hexdigest() != HASHES[name]:
                raise ValueError("Model download size or checksum mismatch.")
            temporary = target.with_suffix(".temp")
            temporary.write_bytes(data)
            temporary.replace(target)
        if target.stat().st_size > maximum or sha256(target.read_bytes()).hexdigest() != HASHES[name]:
            raise ValueError("Existing embedding artifact checksum mismatch.")
        print(name, target.stat().st_size)


if __name__ == "__main__":
    main()
