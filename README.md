# PoE 2 Ringankauf / V7 price model

The [German ring purchase calculator](https://adventureluna.github.io/poe2-ring-ankauf/) is a static GitHub Pages application. It runs the V7 network locally in the browser to estimate the full price of a ring, then displays a rounded 70% purchase offer. This repository contains the complete fitted model in both portable JSON and native Python formats.

## Repository map

| File | Purpose |
|---|---|
| [modell-v7.json](modell-v7.json) | Complete fitted V7 model, feature order, imputation, scaler, network weights and biases, fixed site rates and league start |
| [rechner.mjs](rechner.mjs) | German item-text parser, feature aggregation, network inference and purchase price conversion |
| [model/ring_price_model_v7.joblib](model/ring_price_model_v7.joblib) | Original scikit-learn V7 model bundle, identical to the model exported for the website |
| [model/predict.py](model/predict.py) | Standalone Python API and CLI for full-price inference |
| [model/english_features.py](model/english_features.py) | English item parser copied from the original dataset exporter |
| [model/requirements.txt](model/requirements.txt) | Python inference dependency versions |
| [model/example-features.json](model/example-features.json) | Synthetic example for model inference |
| index.html, seite.mjs, stil.css | Existing German website presentation and interaction |

## Run the model in JavaScript

No dependencies are necessary. Run the following in Node.js from the repository root, using `node --input-type=module` or an ES module file. In a browser, load the JSON with `fetch`.

```js
import {readFileSync} from 'node:fs'
import {parseRing, predict, buyPrice} from './rechner.mjs'

const model = JSON.parse(readFileSync('modell-v7.json', 'utf8'))
const germanItemText = readFileSync('ring.txt', 'utf8')
const ring = parseRing(germanItemText)
const divines = predict(model, ring.stats)
const offer = buyPrice(model, divines)
console.log({divines, offer})
```

`parseRing` returns the ring name, the raw summed feature map, a set of recognized feature keys and the copied affix lines. `predict(model, stats, now)` accepts a raw feature map and an optional Unix timestamp in milliseconds (default is the current time). For this JavaScript function, supply zero for every absent modifier and use the timestamp argument for the league age. `buyPrice` returns an integer `amount` and a currency of `div` or `ex`.

## Run the original Python model

The model was saved with Python 3.13.3. Install its dependencies in a virtual environment and run the standalone helper from the repository root.

```sh
python -m pip install -r model/requirements.txt
python -m model.predict --features model/example-features.json
python -m model.predict --english-ring ring.txt
python -m model.predict --features model/example-features.json --at 2026-12-18T19:00:00+00:00
```

In Python, the fitted artifact is a dictionary with keys `model`, `feature_columns`, `model_version`, `training_rows` and `skipped_earliest`. To use it directly, call the pipeline with raw features in the exact saved order:

```python
import joblib
from model.english_features import ring_features
from model.predict import predict_divines

features = ring_features(open("ring.txt", encoding="utf-8").read())
price = predict_divines(features)

bundle = joblib.load("model/ring_price_model_v7.joblib")
# An explicitly fixed league age makes predictions reproducible.
features["league_age_days"] = 7.0
row = [features[key] for key in bundle["feature_columns"]]
price_at_day_7 = bundle["model"].predict([row])[0]
```

Both interfaces return the full predicted price in Divine Orbs. The Python helper accepts partial feature mappings, fills absent modifiers with zero, and computes league age from the current time unless you provide it explicitly. Pass `None` for an unknown feature to request the fitted median imputation. Load the joblib file from a trusted source, since joblib uses Python pickle serialization.

The bundled example feature map fixes league age at 7 days and should produce 9.001147731757 divine orbs and a website purchase offer of 6 divine orbs.

## Input contract

There are 27 input columns in the following exact order. All modifier values are raw numeric rolls, with zero used for absent item modifiers.

| Index | Input | Unit or meaning |
|---:|---|---|
| 0 | added_phys | Mean of minimum and maximum additional physical damage to attacks |
| 1 | added_lightning | Mean of additional lightning damage to attacks |
| 2 | added_fire | Mean of additional fire damage to attacks |
| 3 | added_cold | Mean of additional cold damage to attacks |
| 4 | inc_fire | Increased fire damage, percentage points |
| 5 | inc_cold | Increased cold damage, percentage points |
| 6 | inc_lightning | Increased lightning damage, percentage points |
| 7 | inc_chaos | Increased chaos damage, percentage points |
| 8 | life | Flat maximum life |
| 9 | mana | Flat maximum mana |
| 10 | rarity | Increased item rarity, percentage points |
| 11 | evasion | Flat evasion rating |
| 12 | accuracy | Flat accuracy rating |
| 13 | life_regen | Flat life regeneration per second |
| 14 | mana_regen | Increased mana regeneration rate, percentage points |
| 15 | life_leech | Physical attack damage leeched as life, percentage points |
| 16 | mana_leech | Physical attack damage leeched as mana, percentage points |
| 17 | life_on_kill | Flat life gained per kill |
| 18 | mana_on_kill | Flat mana gained per kill |
| 19 | strength | Flat strength |
| 20 | intelligence | Flat intelligence |
| 21 | dexterity | Flat dexterity |
| 22 | fire_res | Total fire resistance, percentage points |
| 23 | lightning_res | Total lightning resistance, percentage points |
| 24 | cold_res | Total cold resistance, percentage points |
| 25 | chaos_res | Total chaos resistance, percentage points |
| 26 | league_age_days | Fractional days since league start |

There are 26 modifiers and one additional time input, for 27 model inputs in total. Add together matching implicit and explicit modifiers, including hybrid modifiers. For instance, 20 fire resistance implicit, 10 all resistance, 30 fire resistance and 15 hybrid fire/chaos resistance yield 75 fire resistance. All elemental resistance contributes to fire, cold and lightning. All resistance also contributes to chaos. All attributes contributes to strength, intelligence and dexterity. Extra damage uses the mean of minimum and maximum separately for each affix. Percentages use their displayed value (e.g. 25% becomes 25). Actual rolled values are used when the copied text also displays possible roll ranges.

The league started on 2026-12-11 at 20:00 Germany time (19:00 UTC). Training used league age at listing time. Inference uses the age at evaluation time. Fractional days preserve sub-day precision.

## Model architecture and JSON format

V7 is the validated V6.5 Divines feed-forward MLP regression network, promoted without retraining.

- Input: 27 numeric features.
- Preprocessing: fitted median imputation followed by standardization with `(x - mean) / scale`.
- Hidden layers: 24 and 24 neurons, ReLU activation.
- Output: one linear neuron predicting natural-log divine price. Apply `exp` to obtain Divine Orbs.
- Training: initialization using scikit-learn MLP regression with L-BFGS, followed by direct optimization of symmetric multiplicative error with L-BFGS-B, L2 regularization `alpha=64`, and random seed 123. Symmetric error optimization converged.

The JSON contains `targetUnit: "divines"`, `activation: "relu"`, `features` (ordered names), `imputation`, `mean`, `scale` (arrays following that order), and `layers` (ordered arrays of `weights` and `biases`). Weight matrices have shapes 27?24, 24?24 and 24?1. Each output column is computed as its bias plus the dot product of the preceding layer with that column. Apply ReLU after the first two layers, then exp after the final linear layer.

## Price and currency

The published website uses fixed conversion rates of 305 exalted orbs per divine orb and 1,350 divine orbs per mirror. V7 directly predicts the full price in Divine Orbs.

For the full model estimate `p` in divines:

- Full value in exalted orbs = `p * 305`.
- Website purchase offer in divine units = `p * 0.70`.
- If the offer is at least 1 div, round it down to a whole divine orb. Otherwise convert the offer to exalted orbs and round down to a whole exalted orb.
- Equivalent micromirrors, when needed for comparison with older models, = `p * 1000000 / 1350`.

The mirror rate has no effect on a V7 purchase offer.

## V7 training and evaluation

The dataset contained 766 recorded sales. The earliest 100 by sale time were excluded. The model was fitted on 599 rows, with 67 held out for validation. The split retained the previous 64 validation rows and randomly allocated three of the newer sales to validation.

For historical prices, direct Div sales retain their amount. Ex prices are divided by the volume-weighted daily Ex/Div ratio for the UTC sale date, calculated from [poe2base exchange history](https://poe2base.com/currency/conquerors-of-wraeclast/divine/exalted):

| UTC date | Ex per Div |
|---|---:|
| 2026-12-14 | 140.775 |
| 2026-12-15 | 170.446 |
| 2026-12-16 | 208.910 |
| 2026-12-17 | 226.856 |
| 2026-12-18 | 265.441 |
| 2026-12-19 | 287.092 |

Time to sell measures from the most recent recorded price change or the initial listing confirmation to detected sale. For sales below one hour, the training target was adjusted by multiplying by `1.10 + 0.10 * (1 - seconds / 3600)`. For longer sales and missing durations the original price was used.

Symmetric error factor = `max(predicted / actual, actual / predicted)`. A 2? error receives the same penalty in either direction. Model parameters were selected using four shuffled grouped development folds without using the held-out rows. The final optimizer converged.

| Held-out validation metric | Value |
|---|---:|
| Mean symmetric error factor | 1.694? |
| Median symmetric error factor | 1.473? |
| Worst 10% mean factor | 3.165? |
| Predictions within a factor of 1.2 | 19.40% |
| Predictions under target | 62.69% |

Original sale rows are stored in the separate local tracker and are not included in this repository. For future training, an equivalent dataset needs the numeric input columns above plus `sell_price_divines`, `time_to_sell_seconds`, `sold_at`, and a stable ring ID. The saved model bundle includes the training and validation ring IDs and tuning metadata.

The browser and original Python model were verified to agree on all 766 exported feature rows, with a maximum numerical difference of approximately 2.4e-14 Divine Orbs.

Model artifact SHA-256:

- `model/ring_price_model_v7.joblib`: `9bdf60c6862ccf3e9a3aba7d7b4fff1f9aa155f676b0fadbf9d2d48783036f6d`
- `modell-v7.json`: `f52f9d8dc8ae35bd2a22b296337332da27a5771fa36cc2d4032a3f316a6ca9e2`

Previous models remain available as [V6 JSON](modell-v6.json), [V6 Python model](model/ring_price_model_v6.joblib), [V5 JSON](modell-v5.json) and [V5 Python model](model/ring_price_model_v5.joblib).

## Historical trading dataset

[Download the SQLite snapshot and read its schema documentation](history/README.md). It contains sold and active rings, event histories, saved currency values, and materialized price and survival training rows.

