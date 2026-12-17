import {buyPrice, parseRing, predict, STAT_LABELS} from './rechner.mjs'

const form = document.querySelector('#ring-form')
const item = document.querySelector('#item')
const submit = document.querySelector('#submit')
const status = document.querySelector('#status')
const result = document.querySelector('#result')
const format = new Intl.NumberFormat('de-DE', {maximumFractionDigits: 3})

async function loadModel() {
  try {
    const response = await fetch('./modell-v5.json')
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

const model = await loadModel()
if (model) {
  submit.disabled = false
  item.addEventListener('input', () => {
    status.textContent = ''
    result.hidden = true
  })
  form.addEventListener('submit', event => {
    event.preventDefault()
    try {
      const ring = parseRing(item.value)
      const estimate = predict(model, ring.stats)
      if (!Number.isFinite(estimate) || estimate <= 0) {
        throw new Error('Für diesen Ring konnte kein gültiger Preis berechnet werden.')
      }
      const {amount, currency} = buyPrice(model, estimate)
      const units = currency === 'div' ? ['Göttliche Sphäre', 'Göttliche Sphären']
        : ['Erhabene Sphäre', 'Erhabene Sphären']
      document.querySelector('#ring-name').textContent = ring.name
      document.querySelector('#price').textContent = `${format.format(amount)} ${units[amount === 1 ? 0 : 1]}`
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
    } catch (error) {
      result.hidden = true
      status.textContent = error.message
    }
  })
}
