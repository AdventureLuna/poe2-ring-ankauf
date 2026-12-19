import {buyPrice, parseRing, predict, STAT_LABELS} from './rechner.mjs?v=3'

const form = document.querySelector('#ring-form')
const item = document.querySelector('#item')
const submit = document.querySelector('#submit')
const status = document.querySelector('#status')
const result = document.querySelector('#result')
const format = new Intl.NumberFormat('de-DE', {maximumFractionDigits: 3})

async function loadModel() {
  try {
    const response = await fetch('./modell-v7.json')
    if (!response.ok) throw new Error()
    const model = await response.json()
    document.querySelector('#rates').textContent =
      `Modell ${model.version} · Festkurse: ${format.format(model.exPerDiv)} Ex = 1 Div · ${format.format(model.divPerMirror)} Div = 1 Spiegel`
    status.textContent = ''
    return model
  } catch {
    status.textContent = 'Das Preismodell konnte nicht geladen werden. Bitte lade die Seite erneut.'
    return null
  }
}

function showRing(model, text) {
  try {
    if (text.length > item.maxLength) throw new Error('Der eingefügte Gegenstandstext ist zu lang.')
    const ring = parseRing(text)
    const hasStats = ring.recognized.size > 0
    let price = 'Keine Schätzung verfügbar'
    if (hasStats) {
      const estimate = predict(model, ring.stats)
      if (!Number.isFinite(estimate) || estimate <= 0) {
        throw new Error('Für diesen Ring konnte kein gültiger Preis berechnet werden.')
      }
      const {amount, currency} = buyPrice(model, estimate)
      const units = currency === 'div' ? ['Göttliche Sphäre', 'Göttliche Sphären']
        : ['Erhabene Sphäre', 'Erhabene Sphären']
      price = `${format.format(amount)} ${units[amount === 1 ? 0 : 1]}`
    }
    document.querySelector('#ring-name').textContent = ring.name
    document.querySelector('#price').textContent = price
    document.querySelector('#price-note').hidden = !hasStats
    document.querySelector('#model-details').hidden = !hasStats
    const affixes = ring.affixes.length ? ring.affixes : ['Keine Modifikatoren im kopierten Text.']
    document.querySelector('#affixes').replaceChildren(...affixes.map(line => {
      const entry = document.createElement('li')
      entry.textContent = line
      return entry
    }))
    const descriptions = []
    for (const key of Object.keys(STAT_LABELS)) {
      if (!ring.recognized.has(key)) continue
      const label = document.createElement('dt')
      const value = document.createElement('dd')
      label.textContent = STAT_LABELS[key]
      value.textContent = format.format(ring.stats[key])
      descriptions.push(label, value)
    }
    document.querySelector('#stats').replaceChildren(...descriptions)
    status.textContent = ''
    result.hidden = false
    item.value = ''
    item.focus()
  } catch (error) {
    result.hidden = true
    status.textContent = error.message
  }
}

const model = await loadModel()
if (model) {
  submit.disabled = false
  item.addEventListener('input', () => {
    status.textContent = ''
  })
  item.addEventListener('paste', event => {
    const text = event.clipboardData?.getData('text/plain')
    if (!text) return
    event.preventDefault()
    showRing(model, text)
  })
  form.addEventListener('submit', event => {
    event.preventDefault()
    showRing(model, item.value)
  })
  if (item.value.trim()) showRing(model, item.value)
}
