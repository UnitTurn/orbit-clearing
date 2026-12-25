const key = 'orbit-clearing:language:v1'
const views = ['orbit', 'ledger', 'risk', 'evidence', 'oracle']
const cases = ['recurring', 'high-water', 'gap', 'drawdown']

function languageOf(value) {
  return /^(en|zh)(?:[-_]|$)/i.exec(value || '')?.[1].toLowerCase()
}

export function languageFor(url, stored, browser) {
  const fromLink = languageOf(url.searchParams.get('lang')) || languageOf(url.hash.slice(1))
  return fromLink || languageOf(stored) || languageOf(browser) || 'en'
}

export function initialLanguage() {
  let saved
  try {
    saved = window.localStorage.getItem(key)
  } catch {
    // A downloaded file or a privacy setting can block access to storage.
  }
  return languageFor(new URL(location.href), saved, navigator.languages?.[0] || navigator.language)
}

export function rememberLanguage(lang) {
  try {
    window.localStorage.setItem(key, lang)
  } catch {
    // The toggle still works for this page.
  }
  const url = new URL(location.href)
  if (url.searchParams.has('lang') || languageOf(url.hash.slice(1))) {
    url.searchParams.set('lang', lang)
    if (languageOf(url.hash.slice(1))) url.hash = ''
    try {
      window.history.replaceState(null, '', url)
    } catch {
      // Local files may not permit history updates.
    }
  }
}

// Only read-only views can be opened by URL. Never accept custom terms or broadcasts.
export function landing(search) {
  const q = new URLSearchParams(search)
  const view =
    !q.has('view') && !q.has('case') && !q.has('period') ? 4 : Math.max(0, views.indexOf(q.get('view')))
  const scenario = Math.max(0, cases.indexOf(q.get('case')))
  const period = Number(q.get('period'))
  const max = [6, 6, 1, 2][scenario]
  const step =
    Number.isInteger(period) && period > 0 && period <= max ? period + 2 : [3, 3, 4, 4][scenario]
  return { view, scenario, step, watch: q.get('watch') === '1' }
}
