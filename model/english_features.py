"""English item parser from the original V5 training dataset exporter."""
from datetime import datetime
import re

MODIFIER_COLUMNS = (
    'added_phys', 'added_lightning', 'added_fire', 'added_cold',
    'inc_fire', 'inc_cold', 'inc_lightning', 'inc_chaos',
    'life', 'mana', 'rarity', 'evasion', 'accuracy',
    'life_regen', 'mana_regen', 'life_leech', 'mana_leech',
    'life_on_kill', 'mana_on_kill', 'strength', 'intelligence', 'dexterity',
    'fire_res', 'lightning_res', 'cold_res', 'chaos_res',
)
FEATURE_COLUMNS = (*MODIFIER_COLUMNS, 'league_age_days')
DEFAULT_LEAGUE_START = datetime.fromisoformat('2026-12-11T20:00:00+01:00')

NUMBER = r'[+-]?\d+(?:\.\d+)?'
ROLL_RANGE = re.compile(rf'(?<=\d)\s*\({NUMBER}\s*[-–]\s*{NUMBER}\)')
MOD_TAG = re.compile(
    r'\s+\((?:implicit|explicit|crafted|fractured|enchant(?:ed)?|rune|bonded|corrupted|desecrated)\)$'
)
ADDED_DAMAGE = re.compile(
    rf'adds ({NUMBER}) to ({NUMBER}) (physical|lightning|fire|cold) damage to attacks'
)
RESISTANCE = re.compile(
    rf'({NUMBER})% to (all elemental|all|(?:fire|lightning|cold|chaos)'
    r'(?:(?:,\s*(?:and\s+)?|\s+and\s+)(?:fire|lightning|cold|chaos))*) resistances?'
)
ATTRIBUTE = re.compile(
    rf'({NUMBER}) to (all attributes|(?:strength|intelligence|dexterity)'
    r'(?:(?:,\s*(?:and\s+)?|\s+and\s+)(?:strength|intelligence|dexterity))*)'
)
ELEMENTS = ('fire', 'lightning', 'cold')
ATTRIBUTES = ('strength', 'intelligence', 'dexterity')
SINGLE_STATS = {
    'inc_fire': rf'({NUMBER})% increased fire damage',
    'inc_cold': rf'({NUMBER})% increased cold damage',
    'inc_lightning': rf'({NUMBER})% increased lightning damage',
    'inc_chaos': rf'({NUMBER})% increased chaos damage',
    'life': rf'({NUMBER}) to maximum life',
    'mana': rf'({NUMBER}) to maximum mana',
    'rarity': rf'({NUMBER})% increased rarity of items found',
    'evasion': rf'({NUMBER}) to evasion rating',
    'accuracy': rf'({NUMBER}) to accuracy rating',
    'life_regen': rf'(?:regenerate ({NUMBER}) life per second|({NUMBER}) life regeneration per second)',
    'mana_regen': rf'({NUMBER})% increased mana regeneration rate',
    'life_leech': rf'(?:leech ({NUMBER})% of physical attack damage as life|'
                  rf'({NUMBER})% of physical attack damage leeched as life)',
    'mana_leech': rf'(?:leech ({NUMBER})% of physical attack damage as mana|'
                  rf'({NUMBER})% of physical attack damage leeched as mana)',
    'life_on_kill': rf'gain ({NUMBER}) life (?:per enemy killed|on kill)',
    'mana_on_kill': rf'gain ({NUMBER}) mana (?:per enemy killed|on kill)',
}
SINGLE_STAT_PATTERNS = {column: re.compile(pattern) for column, pattern in SINGLE_STATS.items()}
SECONDS_PER_DAY = 86_400


def ring_features(details: str) -> dict[str, float]:
    totals = dict.fromkeys(MODIFIER_COLUMNS, 0.0)
    for raw_line in details.partition('--------')[2].splitlines():
        line = ' '.join(raw_line.lower().split())
        line = MOD_TAG.sub('', ROLL_RANGE.sub('', line))

        if match := ADDED_DAMAGE.fullmatch(line):
            low, high, damage_type = match.groups()
            column = 'added_phys' if damage_type == 'physical' else f'added_{damage_type}'
            totals[column] += (float(low) + float(high)) / 2
            continue

        if match := RESISTANCE.fullmatch(line):
            amount, types = match.groups()
            if types == 'all':
                damage_types = (*ELEMENTS, 'chaos')
            elif types == 'all elemental':
                damage_types = ELEMENTS
            else:
                damage_types = re.split(r',\s*(?:and\s+)?|\s+and\s+', types)
            for damage_type in damage_types:
                totals[f'{damage_type}_res'] += float(amount)
            continue

        if match := ATTRIBUTE.fullmatch(line):
            amount, types = match.groups()
            attributes = ATTRIBUTES if types == 'all attributes' else re.split(r',\s*(?:and\s+)?|\s+and\s+', types)
            for attribute in attributes:
                totals[attribute] += float(amount)
            continue

        for column, pattern in SINGLE_STAT_PATTERNS.items():
            if match := pattern.fullmatch(line):
                totals[column] += float(match[match.lastindex])
                break

    return totals
