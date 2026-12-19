export const STAT_LABELS = {
  added_phys: 'Zusätzlicher physischer Angriffsschaden (Mittelwert)',
  added_lightning: 'Zusätzlicher Blitz-Angriffsschaden (Mittelwert)',
  added_fire: 'Zusätzlicher Feuer-Angriffsschaden (Mittelwert)',
  added_cold: 'Zusätzlicher Kälte-Angriffsschaden (Mittelwert)',
  inc_fire: 'Erhöhter Feuerschaden',
  inc_cold: 'Erhöhter Kälteschaden',
  inc_lightning: 'Erhöhter Blitzschaden',
  inc_chaos: 'Erhöhter Chaosschaden',
  life: 'Maximales Leben',
  mana: 'Maximales Mana',
  rarity: 'Seltenheit gefundener Gegenstände',
  evasion: 'Ausweichwert',
  accuracy: 'Treffgenauigkeit',
  life_regen: 'Leben pro Sekunde',
  mana_regen: 'Erhöhte Manaregenerationsrate',
  life_leech: 'Lebensraub',
  mana_leech: 'Manaraub',
  life_on_kill: 'Leben pro getötetem Gegner',
  mana_on_kill: 'Mana pro getötetem Gegner',
  strength: 'Stärke',
  intelligence: 'Intelligenz',
  dexterity: 'Geschick',
  fire_res: 'Feuerwiderstand',
  lightning_res: 'Blitzwiderstand',
  cold_res: 'Kältewiderstand',
  chaos_res: 'Chaoswiderstand',
}

const number = String.raw`([+-]?\d+(?:[.,]\d+)?)`
const range = /(?<=\d)\s*\([+-]?\d+(?:[.,]\d+)?\s*-\s*[+-]?\d+(?:[.,]\d+)?\)/g
const damage = new RegExp(
  `^fügt angriffen ${number} bis ${number} (physischen schaden|blitzschaden|feuerschaden|kälteschaden) hinzu$`
)
const damageTypes = {
  'physischen schaden': 'added_phys',
  blitzschaden: 'added_lightning',
  feuerschaden: 'added_fire',
  kälteschaden: 'added_cold',
}
const resistanceTypes = {feuer: 'fire_res', blitz: 'lightning_res', kälte: 'cold_res', chaos: 'chaos_res'}
const resistances = new RegExp(
  `^${number}% zu ((?:(?:feuer|blitz|kälte|chaos)-(?:,\\s*| und )|(?:feuer|blitz|kälte|chaos) und )*(?:feuer|blitz|kälte|chaos))widerst(?:and|ände[n]?)$`
)
const allResistances = new RegExp(`^${number}% zu allen (elementar)?widerständen$`)
const attributeTypes = {stärke: 'strength', intelligenz: 'intelligence', geschick: 'dexterity', geschicklichkeit: 'dexterity'}
const attributeName = '(?:stärke|intelligenz|geschick(?:lichkeit)?)'
const attributes = new RegExp(`^${number} zu (allen attributen|${attributeName}(?:(?:, | und )${attributeName})*)$`)
const singleStats = Object.entries({
  inc_fire: `${number}% erhöhter feuerschaden`,
  inc_cold: `${number}% erhöhter kälteschaden`,
  inc_lightning: `${number}% erhöhter blitzschaden`,
  inc_chaos: `${number}% erhöhter chaosschaden`,
  life: `${number} zu maximalem leben`,
  mana: `${number} zu maximalem mana`,
  rarity: `${number}% erhöhte seltenheit gefundener gegenstände`,
  evasion: `${number} zu ausweichwert`,
  accuracy: `${number} zu treffgenauigkeit`,
  life_regen: `regeneriert ${number} leben pro sekunde`,
  mana_regen: `${number}% erhöhte manaregenerations-?rate`,
  life_leech: `${number}% des physischen angriffsschadens (?:werden|wird) als leben geraubt`,
  mana_leech: `${number}% des physischen angriffsschadens (?:werden|wird) als mana geraubt`,
  life_on_kill: `erhaltet ${number} leben pro getötetem gegner`,
  mana_on_kill: `erhaltet ${number} mana pro getötetem gegner`,
}).map(([key, pattern]) => [key, new RegExp(`^${pattern}$`)])

function value(text) {
  return Number(text.replace(',', '.'))
}

function modifierLines(sections) {
  const properties = /^(?:anforderungen?|benötigt|stufe|level|gegenstandsstufe|qualität(?: \([^)]*\))?|fassungen|sockel|anmerkung|notiz|verderbnis|katalysator|ilvl)\s*:/i
  const flags = /^(?:nicht identifiziert|unidentifiziert|gespiegelt|verderbt|verdorben|korrumpiert|entweiht|besudelt|synthetisiert|splitternd)$/i
  return sections.flatMap(section => {
    const lines = section.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    if (/^(?:anforderungen?|benötigt)\s*:/i.test(lines[0] ?? '')) return []
    return lines.filter(line => !properties.test(line) && !flags.test(line))
  })
}

export function parseRing(text) {
  const [header, ...sections] = text.normalize('NFC').trim().split(/^\s*-{8,}[ \t]*$/m)
  const [itemClass, rarity, ...name] = header.trim().split(/\r?\n/).map(line => line.trim())
  if (!/^gegenstandsklasse\s*:\s*ringe?$/i.test(itemClass) || !/^seltenheit\s*:/i.test(rarity ?? '') || !name[0] || !sections.length) {
    throw new Error('Bitte füge den vollständigen Text eines Rings aus dem deutschen Spielclient ein.')
  }
  const stats = Object.fromEntries(Object.keys(STAT_LABELS).map(key => [key, 0]))
  const recognized = new Set()
  function add(key, amount) {
    stats[key] += value(amount)
    recognized.add(key)
  }
  const affixes = modifierLines(sections)
  for (const raw of affixes) {
    const line = raw.trim().toLowerCase().replace(/\s+/g, ' ')
      .replace(/[−–—]/g, '-').replace(range, '').replace(/(?:\s+\([^()]+\))+$/, '')
    let match
    if ((match = damage.exec(line))) {
      const key = damageTypes[match[3]]
      stats[key] += (value(match[1]) + value(match[2])) / 2
      recognized.add(key)
    } else if ((match = allResistances.exec(line))) {
      const keys = match[2] ? ['fire_res', 'cold_res', 'lightning_res'] : Object.values(resistanceTypes)
      keys.forEach(key => add(key, match[1]))
    } else if ((match = resistances.exec(line))) {
      match[2].match(/feuer|blitz|kälte|chaos/g).forEach(kind => add(resistanceTypes[kind], match[1]))
    } else if ((match = attributes.exec(line))) {
      const keys = match[2] === 'allen attributen' ? ['strength', 'intelligence', 'dexterity']
        : match[2].split(/, | und /).map(kind => attributeTypes[kind])
      keys.forEach(key => add(key, match[1]))
    } else {
      for (const [key, pattern] of singleStats) {
        if ((match = pattern.exec(line))) {
          add(key, match[1])
          break
        }
      }
    }
  }
  return {name: name.filter(Boolean).join(' · '), stats, recognized, affixes}
}

export function predict(model, stats, now = Date.now()) {
  const days = (now - Date.parse(model.leagueStart)) / 86_400_000
  const input = {...stats, league_age_days: days >= 0 ? days : undefined}
  let values = model.features.map((key, index) => {
    const value = input[key] ?? model.imputation[index]
    return (value - model.mean[index]) / model.scale[index]
  })
  for (const [index, layer] of model.layers.entries()) {
    const hidden = index < model.layers.length - 1
    values = layer.biases.map((bias, column) => {
      const weighted = values.reduce((total, value, row) => total + value * layer.weights[row][column], bias)
      return hidden ? (model.activation === 'relu' ? Math.max(0, weighted) : Math.tanh(weighted)) : weighted
    })
  }
  return Math.exp(values[0])
}

export function buyPrice(model, prediction) {
  const divines = (model.targetUnit === 'divines' ? prediction : prediction * model.divPerMirror / 1_000_000) * 0.7
  return divines >= 1
    ? {amount: Math.floor(divines), currency: 'div'}
    : {amount: Math.floor(divines * model.exPerDiv), currency: 'ex'}
}
