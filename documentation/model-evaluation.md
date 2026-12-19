# Model evaluation

On 13 December 2026 the local search and forecast benchmarks were rerun for 198 public fictional products. The search benchmark uses 43 labeled queries. Inventory and review metrics come from synthetic holdouts. The catalog change did not affect the review data or sentiment model.

## Catalog search

Precision@5 counts relevant products per five possible results. Recall@5 divides hits by the number of labeled relevant products. Mean reciprocal rank measures the first relevant rank. Latency measures warm ranking on the same local CPU across four passes over all 43 queries. It excludes network overhead and catalog refresh. Both approaches use the same catalog text, normalization and eligibility rule.

| Approach | Precision@5 | Recall@5 | MRR | Median | p95 | Index build | Model asset size |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| TF-IDF and cosine | 0.60465 | 0.80370 | **0.98837** | 0.597 ms | 0.991 ms | 0.032 s | 0 B |
| Quantized MiniLM ONNX and cosine | 0.52093 | 0.70765 | 0.93798 | 2.916 ms | 3.640 ms | 1.592 s | 23,513,036 B |

TF-IDF led on quality, warm latency, and model asset size. Its sparse index stored 91,648 bytes of numeric arrays, compared with 608,256 bytes for the dense index. The measured advantage is specific to the short, taxonomy-heavy catalog and English labels. The optional pretrained model is `sentence-transformers/all-MiniLM-L6-v2`, quantized for CPU inference. [Model card and license](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) · [Raw search evaluation](../ai-services/models/search-evaluation.json)

## Forecasting

The first 144 calendar days were used for training, the next 48 for validation, and the final 48 for testing. Model selection minimizes validation MAE. Each fitted candidate was refit on the first two splits before the final test. The feature set uses only SKU, category, weekend, and cyclical month variables. Available inventory, restock amounts, and demand are excluded from inference inputs.

| Approach | Validation MAE | Test MAE | Test RMSE | Test R² | Test MAPE on nonzero demand |
| --- | ---: | ---: | ---: | ---: | ---: |
| Historical product mean | 2.84758 | 3.05876 | 3.73087 | -0.09966 | 93.00% |
| Linear regression | **2.25293** | **2.04180** | **2.60839** | **0.46249** | **53.33%** |
| Random forest | 3.00086 | 2.52802 | 3.10791 | 0.23691 | 80.80% |
| Gradient boosting | 2.94001 | 2.55611 | 3.09362 | 0.24392 | 85.25% |

Linear regression had the lowest validation MAE. The test contains 9,504 product-days, of which 9,239 have nonzero demand and contribute to MAPE. The larger percentage error reflects small day-level quantities. Day-level holdout error describes performance on this simulator. It does not establish real forecast accuracy or calibration of the displayed error bands. [Forecast manifest](../ai-services/models/forecast.json)

## Sentiment

The final dataset has 84 independently grouped phrase families. The training split has 48 families. Validation and test each have 18 families distinct from training and from each other. Each family contributes four synthetic text variants. Candidate pipelines use word and character TF-IDF. The final holdouts use newly authored families after an earlier word-only pilot exposed sensitivity to unseen wording. This benchmark still includes recognizable sentiment vocabulary and correlated variants, which limits its effective sample size.

| Approach | Validation macro F1 | Test accuracy | Test macro precision | Test macro recall | Test macro F1 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Logistic Regression | 0.94406 | 0.94444 | 0.95238 | 0.94444 | 0.94406 |
| Multinomial Naive Bayes | 0.94406 | 0.94444 | 0.95238 | 0.94444 | 0.94406 |
| Linear SVM | 0.94406 | 0.94444 | 0.95238 | 0.94444 | 0.94406 |

The candidates tied on validation macro F1 and validation accuracy. The deterministic tie-break selected Logistic Regression. The three classifiers also tied on the final synthetic test.

| Actual class | Predicted positive | Predicted neutral | Predicted negative | Per-class precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Positive | 24 | 0 | 0 | 1.00000 | 1.00000 | 1.00000 |
| Neutral | 0 | 24 | 0 | 0.85714 | 1.00000 | 0.92308 |
| Negative | 0 | 4 | 20 | 1.00000 | 0.83333 | 0.90909 |

The test only evaluates synthetic English feedback. It gives no estimate for real review quality or sentiment confidence. [Sentiment manifest](../ai-services/models/sentiment.json)

The [Phase 11 release verification](testing-report.md#phase-11-release-verification) records earlier end-to-end timings on the previous catalog.
