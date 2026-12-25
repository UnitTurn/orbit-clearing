import test from 'node:test'
import assert from 'node:assert/strict'
import { languageFor, landing } from '../src/preferences.mjs'

const url = (suffix) => new URL('https://example.org/orbit/' + suffix)
test('Chinese locales select Chinese. Other locales and missing browser settings fall back to English.', () => {
  for (const locale of ['zh-CN', 'zh-Hant-HK', 'zh_TW', 'zh']) {
    assert.equal(languageFor(url(''), null, locale), 'zh')
  }
  for (const locale of ['en', 'ja-JP', 'fr', '', undefined]) {
    assert.equal(languageFor(url(''), null, locale), 'en')
  }
})
test('Explicit links outrank remembered manual choices, which outrank the browser.', () => {
  assert.equal(languageFor(url('?lang=en'), 'zh', 'zh-CN'), 'en')
  assert.equal(languageFor(url('?lang=zh-CN'), 'en', 'en-GB'), 'zh')
  assert.equal(languageFor(url('#en'), undefined, 'zh-HK'), 'en')
  assert.equal(languageFor(url('?lang=invalid'), 'zh', 'de'), 'zh')
})
test('Shared cases open the intended ledger or period without starting a transaction.', () => {
  assert.deepEqual(landing('?view=ledger&case=high-water&period=2'), {
    view: 1,
    scenario: 1,
    step: 4,
    watch: false,
  })
  assert.equal(landing('?view=risk').view, 2)
  assert.equal(landing('?case=gap').step, 4)
  assert.deepEqual(landing('?view=live&case=custom&period=99&broadcast=1'), {
    view: 0,
    scenario: 0,
    step: 3,
    watch: false,
  })
})
