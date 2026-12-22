# Ring Tracker historical dataset

[`ring_history.sqlite3`](ring_history.sqlite3) is a consistent, read-only research snapshot of the local PoE 2 Ring Tracker V2 database. It includes the migrated V1 history and subsequently collected V2 events. The live tracker continues to accumulate new observations after this export. The GitHub Pages calculator continues to use its existing V7 model and does not load this database.

## Snapshot summary

- Snapshot completed: **2026-12-22 08:32:38 UTC** (09:32:38 Europe/Berlin).
- League: Conquerors of Wraeclast. League start: December 11, 2026 at 20:00 Europe/Berlin (19:00 UTC).
- 1,582 distinct tracked rings: 624 active listings and 958 recorded sales.
- 3,588 price changes, 22,281 events (including 16,068 positive presence observations), and 212 V2 scan actions.
- 495 sales in Divine Orbs and 463 in Exalted Orbs. Native proceeds: 1,927 Div and 33,536 Ex. Saved converted proceeds: 2,097.42 Div.
- 958 point-price data rows and 5,162 eligible survival intervals, including 950 detected-sale intervals and 4,212 non-sale/right-censored intervals.
- Eight sale records have no known original listing timestamp or usable elapsed time. They remain valid accounting records.
- SHA-256: `8475652216ce4987a0fa346520444e1733afac6f8d371dc5b37687bcd04f7751`.

The database was created using SQLite's consistent backup interface while the tracker was running, then copied into a fresh database using a table whitelist. Integrity checks passed. Calibration screenshots, machine-specific paths, undo snapshots and unrelated application settings are excluded. Ring clipboard text, event lineage, native prices, observed timestamps and forecast records are retained.

## Tables

| Table | Rows | Purpose |
|---|---:|---|
| `rings` | 1,582 | Current state of each uniquely tracked ring, including original clipboard text, tab/slot, native asking/final price, listing and sale-discovery timestamps, and saved converted sale values. |
| `item_revisions` | 1,582 | Ring item text and parsed modifier values for each recorded revision; linked by `ring_id` and `revision_id`. |
| `ring_events` | 22,281 | Append-only observed history of listing, presence, repricing, sales, pending registrations and corrections. |
| `ring_price_changes` | 3,588 | Recorded price edits, with previous price, new price and observed change time. |
| `exchange_rates` | 9 | Historical UTC daily Ex-per-Div ratios, sample counts and source provenance. |
| `scan_actions` | 212 | V2 scan identifiers and observation times. New automatic sale batches link through `ring_events.payload.scan_id`. |
| `ring_sales` | 958 | Materialized V7-compatible sold-ring dataset, including all 27 model inputs and actual saved proceeds. |
| `price_intervals` | 5,162 | Materialized interval-censored survival training dataset, derived from the event history at the export cutoff. |
| `forecasts`, `decisions` | 1,125 each | Frozen V2 forecast and recommendation records with model versions, actual prices, horizon and decision inputs. These are historical forecasts, not realised outcomes. |
| `unresolved` | 0 | Disappearances awaiting review at the snapshot cutoff. |
| `model_runs` | 0 | Retained tracker model-run registry table; the deployed model's metadata is also in `export_metadata`. |
| `settings` | 4 | Whitelisted current non-secret valuation and inventory settings. |
| `export_metadata` | — | Snapshot timestamp, league, feature order, active model artifact/hash and training cutoff. Values are JSON encoded. |

## Time and observation semantics

The stable key is `rings.id`, joined as `ring_id` in the other tables. A tab and slot represent a location, not the identity of a ring. Historical location changes belong to `ring_events`. `item_revisions.raw_item_text` preserves original line breaks. `features_json` stores the aggregated modifier values. The exported `rings.details` is the latest tracked item text.

Timestamps are ISO 8601 strings with UTC offsets. V1 `listed_at` is the placement confirmation and `sold_at` is the scan that discovered a sale. V1 did not record zero-sale checks or per-ring positive observations. V2 appends a `present` event for each tracked occupied slot in the scanned tab. The same scan can record multiple sale discoveries. `observed_at` records when the tracker learned something; `effective_at` is populated only where a specific effective time is known. A `sold_detected` event does not establish an exact sale time. Its evidence is that the item disappeared between the last confirmed presence and the discovery. Occupied-slot identity is assumed from the tracker location unless a move or correction supplies more information. Sale mistakes can be corrected; the current `rings.state` and `corrected` event payloads retain the result and original record.

For time-travel or chronological validation, reconstruct each ring's state using events with `observed_at` at or before the evaluation cutoff. `price_intervals` is a convenience table derived from all evidence observed through this snapshot; it must not be used to leak later sale outcomes into earlier training folds.

## Currency conventions

- Native prices use strings such as `22 ex` or `3 div`. The value is Exalted or Divine Orbs as indicated.
- `rings.sell_price_divines` (stored as text to preserve precision) and `ring_sales.sell_price_divines` (numeric) are the saved converted sale amounts, in Divines. Historical V1 Ex sales were either converted by the previous daily backfill or at the tracker's exchange rate on discovery. The exact original provenance for some V1 saved conversions is coarse. V2 events retain `ex_per_div`, `rate_at` and `rate_source` when available.
- `sell_price_micromirrors` is a legacy unit equal to one millionth of a Mirror. V7 and Survival V1 use Divines as their price unit.
- `exchange_rates.rate` is Ex per Div, estimated from hourly market history using total volume traded in Ex divided by implied Div volume. Historical interval exposure conversions use a previously completed UTC day rate, subject to availability. No current exchange ratio has been applied retroactively to historical prices.
- The current `settings.exchange_ratio` is only the tracker setting at the export. For accurate historical modelling use saved original prices and the rate provenance in events/intervals.

## Point price model (V7)

`ring_sales` is a convenient training table with the exact input order of the existing V7 model (see [the repository model contract](../README.md#input-contract)). It has 26 rolled modifier values and `league_age_days`. Explicit and implicit contributions to the same modifier are summed; hybrid resistances contribute to both elements, and added attack damage is the mean of the low and high roll. Absent modifiers are zero. The league age is fractional days at original listing confirmation. Missing listing age stays NULL.

The outcome columns are `sell_price_divines` (the realised converted proceeds), `sell_price_micromirrors` (legacy), `original_price` (native amount and currency), `sold_at` and `time_to_sell_seconds`. The elapsed value is the time between the last recorded price change (or first confirmed listing) and discovery, **not an exact sale duration**. V7 used a quick-sale training target adjustment of 10–20% for discovery within one hour, decreasing linearly from 20% at zero seconds to 10% at one hour. No adjustment has been applied to the amounts stored here. The exact V7 model bundle in `../model/` was trained on an earlier subset with 599 rows; these 958 rows are a later export.

```sql
SELECT ring_id, life, rarity, fire_res, lightning_res, cold_res, chaos_res,
       league_age_days, sell_price_divines, time_to_sell_seconds, sold_at
FROM ring_sales
ORDER BY sold_at;
```

## Survival V1 / future survival models

`price_intervals` contains one row per uninterrupted native asking price and item state, derived from the original evidence. Its integer `interval_id` is an export-local row identifier; `ring_id` and `revision_id` are the stable joins for ring identity and item state. An earlier repriced interval can contribute confirmed unsold exposure without being a sale. Repeated presence checks extend the last-confirmed bound rather than creating duplicate exposure rows.

| Field | Meaning |
|---|---|
| `interval_start`, `first_listing` | Start of this observed interval and original listing, UTC. |
| `native_price`, `price_div`, `ex_per_div`, `rate_source` | Original asking price, Div equivalent used at interval start, conversion rate and provenance. |
| `lower_hours` | Confirmed interval survival through this many hours. |
| `upper_hours` | If present, sale was discovered by this many hours. A sale contributes likelihood over `(lower_hours, upper_hours]`; NULL denotes right-censoring. |
| `end_reason`, `end_observed` | Why the interval ended, or last recorded confirmation for active exposure, and the observation time. |
| `training_eligible` | 1 when the pipeline has a positive defensible price and nonzero confirmed exposure or a valid sale window. Confidence is still observational. |
| Model input columns | Same 26 raw modifier values and `league_age_days` (at interval start), plus `listing_age_hours` and `prior_changes` at interval start. Proposed asking price enters the survival model separately as log Div price. |

Survival V1 uses a regularized piecewise exponential rate model, with three time bands: 0–12h, 12–24h, 24h+. It models interval-censored discoveries and right-censored unsold exposures. Price enters the log hazard with a constrained negative coefficient. The deployed Survival V1 refit used 4,500 intervals, an older data cutoff than this export. Active artifact filename/hash and chronological validation boundaries are saved in `export_metadata`; the V2 survival artifact is local and is not part of this repository's deployed V7 browser model.

```sql
SELECT ring_id, revision_id, interval_start, price_div, lower_hours, upper_hours,
       listing_age_hours, prior_changes, life, fire_res, lightning_res, cold_res
FROM price_intervals
WHERE training_eligible = 1
ORDER BY interval_start, ring_id;
```

Split evaluation chronologically and group by ring ID. Do not assign a false exact sale time at `upper_hours`, count repricing as a sale, or assume missing historical observations imply non-sales. Half-day repricing and the short historical period limit calibration at long horizons, and the owner's prior price choices are observational rather than randomized. Historical V1 record reconstruction cannot establish the demand at a price that was never tried.

## Inspect or load in Python

The database is standard SQLite. No third-party library is necessary to read it.

```python
import sqlite3
from pathlib import Path

path = Path('history/ring_history.sqlite3').resolve()
with sqlite3.connect(path.as_uri() + '?mode=ro', uri=True) as db:
    db.row_factory = sqlite3.Row
    print(dict(db.execute('SELECT state, COUNT(*) FROM rings GROUP BY state')))
    example = db.execute('SELECT * FROM ring_sales LIMIT 1').fetchone()
    print(dict(example))
    timeline = db.execute(
        'SELECT * FROM ring_events WHERE ring_id = ? ORDER BY observed_at, event_id',
        (example['ring_id'],),
    ).fetchall()
    for event in timeline:
        print(dict(event))
```

The snapshot is a research artifact, not a live tracker restore file. The original source has additional Windows screenshot-calibration and UI state tables, which are deliberately excluded from this export. The site assets, V7 model and purchase-offer calculation are unchanged.
