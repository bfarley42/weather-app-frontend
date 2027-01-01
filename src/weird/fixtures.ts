import type sample from './sample.json'

// Preview only. These examples deliberately mix invented readings with
// unchanged sample periods. Never mutate the imported sample.
const cases = ['cold','record','provisional','tie','warm','short','gaps','long']

export function fixture(source: typeof sample, id: string | null) {
  if (!id || !cases.includes(id)) return null
  const report = structuredClone(source)
  const today = report.windows[0]
  report.lead_window = today.key
  const main = today.main
  const reading = main.years[main.years.length-1]
  for (const w of report.windows) w.source_note = 'Fictional example for testing. Not an actual weather report.'
  today.fact = ''
  today.final = true

  if (id === 'cold') {
    main.axis = [-20,65]
    reading.value = -9
    main.years[0].value = -12
    today.level = 3
    today.headline = 'A rare day below zero.'
    today.sentence = 'The high was −9°F. Only December 30, 1996 was colder in these 31 years.'
  }
  if (id === 'record' || id === 'tie' || id === 'provisional') {
    const tie = id === 'tie'
    reading.value = tie ? 52 : 65
    main.axis = [10,75]
    today.level = 4
    if (tie) Object.assign(today, { record: { status: 'tie', year: 2022 } })
    if (id === 'provisional') Object.assign(today, { record: { status: 'provisional' } })
    today.headline = tie ? 'Today ties the record for December 30.'
      : id === 'provisional' ? 'A provisional record high for December 30.'
      : 'A record high for December 30.'
    today.sentence = tie ? 'Today reached 52°F, matching 2022.' : 'Today reached 65°F. The previous high was 52°F in 2022.'
  }
  if (id === 'warm') {
    report.place.label = 'Palm Cove, FL'
    report.place.place = 'test:warm'
    report.snow_race.show = false
    for (const w of report.windows) {
      const m = w.main
      for (const p of m.years) p.value = Math.round(80 + (p.value - m.normal) / 3)
      m.axis = [65,95]
      m.value = m.years[m.years.length-1].value
      m.normal = 80
      w.final = true
      w.headline = 'Warm weather by the coast.'
      w.sentence = (m.decimals ? 'The average high was ' : 'The high was ') + m.value + '°F. Normal is 80°F.'
      w.fact = ''
      w.level = 0
      w.extra_chart = null
      w.ranks = []
    }
    report.lead_window = 'last_30_days'
  }
  if (id === 'short' || id === 'gaps') {
    const short = id === 'short'
    for (const w of report.windows) {
      w.main.years = w.main.years.filter(p => short ? p.year >= 2015 : ![1998,2003,2004,2018,2025].includes(p.year))
      w.ranks = []
      w.fact = ''
      w.sentence = short ? 'This station has 12 years of readings, starting in 2015.'
        : 'Five years are missing. The slider skips years without readings.'
      w.headline = short ? 'A shorter weather history.' : 'Some years are missing.'
    }
    report.snow_race.show = false
  }
  if (id === 'long') {
    today.final = false
    report.place.label = 'North Upper Grand Traverse Lakeside Village of Saint Clair Shores, MI'
    report.place.place = 'test:long'
    report.snow_race.subtitle = 'Total snow this winter and the 20 before it'
  }
  main.value = reading.value
  return report
}
