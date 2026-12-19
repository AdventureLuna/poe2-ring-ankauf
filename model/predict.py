"""Use the published V6 Python bundle without any desktop tracker dependencies."""
from datetime import datetime, timezone
from functools import lru_cache
import argparse
import json
from pathlib import Path

import joblib

from .english_features import DEFAULT_LEAGUE_START, FEATURE_COLUMNS, ring_features


MODEL_VERSION = 'V6'
MODEL_FILE = Path(__file__).with_name(f'ring_price_model_{MODEL_VERSION.lower()}.joblib')


@lru_cache(maxsize=1)
def load_model():
    bundle = joblib.load(MODEL_FILE)
    if tuple(bundle['feature_columns']) != FEATURE_COLUMNS or bundle['model_version'] != MODEL_VERSION:
        raise ValueError('Incompatible model bundle')
    return bundle['model']


def predict_micromirrors(features, now=None):
    """Return the full estimated price for a mapping of raw modifier values."""
    unknown = set(features) - set(FEATURE_COLUMNS)
    if unknown:
        raise ValueError(f'Unknown input features: {sorted(unknown)}')
    age = ((now or datetime.now(timezone.utc)) - DEFAULT_LEAGUE_START).total_seconds() / 86400
    inputs = dict(features)
    inputs.setdefault('league_age_days', age if age >= 0 else None)
    vector = [inputs.get(key, 0) for key in FEATURE_COLUMNS]
    return float(load_model().predict([vector])[0])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--features', type=Path, help='JSON object with raw feature values')
    source.add_argument('--english-ring', type=Path, help='UTF-8 English Ctrl+C item text')
    parser.add_argument('--at', type=datetime.fromisoformat, help='ISO-8601 prediction time, including timezone')
    args = parser.parse_args()
    if args.at is not None and args.at.tzinfo is None:
        parser.error('--at requires a timezone')
    features = (json.loads(args.features.read_text(encoding='utf-8-sig')) if args.features
                else ring_features(args.english_ring.read_text(encoding='utf-8-sig')))
    print(json.dumps({'model_version': MODEL_VERSION, 'price_micromirrors': predict_micromirrors(features, args.at)}))


if __name__ == '__main__':
    main()
