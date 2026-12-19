# PoE 2 Ringankauf / V6 price model

The [German ring purchase calculator](https://adventureluna.github.io/poe2-ring-ankauf/) is a static GitHub Pages application. It runs the V6 network locally in the browser to estimate the full price of a ring, then displays a rounded 70% purchase offer. This repository contains the complete fitted model in both portable JSON and native Python formats.

## Repository map

| File | Purpose |
|---|---|
| [modell-v6.json](modell-v6.json) | Complete fitted V6 model, feature order, imputation, scaler, network weights and biases, fixed site rates and league start |
| [rechner.mjs](rechner.mjs) | German item-text parser, feature aggregation, network inference and purchase price conversion |
| [model/ring_price_model_v6.joblib](model/ring_price_model_v6.joblib) | Original scikit-learn V6 model bundle, identical to the model exported for the website |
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

const model = JSON.parse(readFileSync('modell-v6.json', 'utf8'))
const germanItemText = readFileSync('ring.txt', 'utf8')
const ring = parseRing(germanItemText)
const micromirrors = predict(model, ring.stats)
const offer = buyPrice(model, micromirrors)
console.log({micromirrors, offer})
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
from model.predict import predict_micromirrors

features = ring_features(open("ring.txt", encoding="utf-8").read())
price = predict_micromirrors(features)

bundle = joblib.load("model/ring_price_model_v6.joblib")
# An explicitly fixed league age makes predictions reproducible.
features["league_age_days"] = 7.0
row = [features[key] for key in bundle["feature_columns"]]
price_at_day_7 = bundle["model"].predict([row])[0]
```

Both interfaces return the full predicted price in micromirrors. The Python helper accepts partial feature mappings, fills absent modifiers with zero, and computes league age from the current time unless you provide it explicitly. Pass `None` for an unknown feature to request the fitted median imputation. Load the joblib file from a trusted source, since joblib uses Python pickle serialization.

The bundled example feature map fixes league age at 7 days and should produce 5308.764470615 micromirrors and a website purchase offer of 4 divine orbs.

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

V6 is a feed-forward MLP regression network.

- Input: 27 numeric features.
- Preprocessing: fitted median imputation followed by standardization with `(x - mean) / scale`.
- Hidden layers: 24 and 12 neurons, hyperbolic tangent activation.
- Output: one linear neuron predicting natural-log price. Apply `exp` to obtain micromirrors.
- Training: scikit-learn `MLPRegressor`, L-BFGS solver, L2 regularization `alpha=8`, `max_iter=1500` and `random_state=42`. The fitted pipeline is wrapped in `TransformedTargetRegressor(func=log, inverse_func=exp)`.

The JSON contains `features` (ordered names), `imputation`, `mean`, `scale` (arrays following that order), and `layers` (ordered arrays of `weights` and `biases`). Weight matrices have shapes 27×24, 24×12 and 12×1. Each output column is computed as its bias plus the dot product of the preceding layer with that column. Apply tanh after the first two layers, then exp after the final linear layer.

## Price and currency

One mirror is 1,000,000 micromirrors. The published website has fixed conversion rates of 270 exalted orbs per divine orb and 1,300 divine orbs per mirror.

For the full model estimate `p` in micromirrors:

- Full value in divine orbs = `p * 1300 / 1000000`.
- Full value in exalted orbs = full divine value × 270.
- Website purchase offer in divine units = full divine value × 0.70.
- If the offer is at least 1 div, round it down to a whole divine orb. Otherwise convert the offer to exalted orbs and round down to a whole exalted orb.

The 70% multiplier is applied to the full prediction after inference. It is not part of the neural network.

## V6 training and evaluation

The training snapshot contained 705 recorded sales, of which the earliest 100 by sale time were excluded. V6 was fitted on the remaining 605 sales. Sale prices were stored in micromirrors using the applicable exchange rates at the time of detection. Time to sell measures from the most recent recorded price change or the initial listing confirmation to detected sale. For sales below one hour, the training target was adjusted by multiplying by `1.10 + 0.10 * (1 - seconds / 3600)`. For longer sales and missing durations the original price was used. This applied to 110 training targets.

Validation used five shuffled grouped folds with seed 42. Groups kept identical modifier vectors together despite different ages. The final deployed model was trained on all 605 included rows.

| Validation metric | Value |
|---|---:|
| Mean absolute error | 965.42 micromirrors |
| Median absolute error | 424.37 micromirrors |
| Median absolute percentage error | 33.68% |
| Predictions within 20% of target | 29.92% |
| Predictions above target | 44.79% |
| Predictions below target | 55.21% |
| Median signed percentage error | −7.32% |
| Final model training mean absolute error | 552.33 micromirrors |

Original sale rows are stored in the separate local tracker and are not included in this repository. For future training, an equivalent dataset needs the numeric columns above plus `sell_price_micromirrors`, `time_to_sell_seconds`, `sold_at`, and an ID for stable ordering of tied sale timestamps. Apply the documented preprocessing and parameters, validate on grouped folds, and fit the final pipeline on all included rows.

The browser and original Python model were verified to agree on all 705 exported feature rows, with a maximum numerical difference of approximately 4.4e-11 micromirrors.

Model artifact SHA-256:

- `model/ring_price_model_v6.joblib`: `13fc0ba6a2fbbb61484425292ff49e5676a1862a68d2ecf767932a40a5df37a9`
- `modell-v6.json`: `965698f35eb1f512778a15fdfa50b9af99b5d61820845a5517ae888ffbbc651a`

The previous V5 artifacts are also available as [modell-v5.json](modell-v5.json) and [model/ring_price_model_v5.joblib](model/ring_price_model_v5.joblib).
