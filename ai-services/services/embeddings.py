import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer


class MiniLM:
    def __init__(self, directory):
        self.tokenizer = Tokenizer.from_file(str(directory / "tokenizer.json"))
        self.tokenizer.enable_truncation(max_length=128)
        self.tokenizer.enable_padding(pad_id=0, pad_token="[PAD]")
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        options.inter_op_num_threads = 1
        self.inference = ort.InferenceSession(str(directory / "model.onnx"), sess_options=options,
                                             providers=["CPUExecutionProvider"])
        self.inputs = {entry.name for entry in self.inference.get_inputs()}

    def encode(self, texts):
        outputs = []
        for start in range(0, len(texts), 16):
            encoded = self.tokenizer.encode_batch(texts[start:start + 16])
            mask = np.asarray([row.attention_mask for row in encoded], dtype=np.int64)
            candidates = {
                "input_ids": np.asarray([row.ids for row in encoded], dtype=np.int64),
                "attention_mask": mask,
                "token_type_ids": np.asarray([row.type_ids for row in encoded], dtype=np.int64),
            }
            tokens = self.inference.run(None, {name: candidates[name] for name in self.inputs})[0]
            vector = np.sum(tokens * mask[:, :, None], axis=1) / np.maximum(mask.sum(axis=1, keepdims=True), 1)
            outputs.append(vector / np.maximum(np.linalg.norm(vector, axis=1, keepdims=True), 1e-12))
        return np.vstack(outputs)
