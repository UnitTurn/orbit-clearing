import { build } from 'esbuild'
import { readFile, mkdir, writeFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import process from 'node:process'
import { deflateRawSync } from 'node:zlib'
import { texture } from './texture.mjs'
import { checkedArchive } from '../src/oracle-model.mjs'
import { kernel } from '../src/engine.mjs'
process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const read = async (file) => readFile(file, 'utf8')
const base64 = async (file) => (await readFile(file)).toString('base64')
const land = JSON.parse(await read('assets/land.geojson'))
// Pin the two public archives so a fresh local broadcast cannot change the review.
const baseline = 'evidence/run-1798178086064/'
const book = JSON.parse(await read(baseline + 'session.json'))
if (!book.finished || book.rounds.length !== 4) throw Error('Incomplete stress-test archive')
const archive = JSON.parse(await read(baseline + 'receipts.json'))
const zipped = deflateRawSync(JSON.stringify(archive)).toString('base64')
const refDir = 'evidence/reflector-v2/'
const refBook = JSON.parse(await read(refDir + 'session.json'))
const binary = await readFile('wasm/settlement.wasm')
if (!checkedArchive(kernel(binary), refBook)) throw Error('Missing completed oracle settlements')
const refZip = deflateRawSync(await read(refDir + 'receipts.json')).toString('base64')
const data = {
  enCaptions: JSON.stringify(await read('docs/en.vtt')),
  zhCaptions: JSON.stringify(await read('docs/zh.vtt')),
  refBook: JSON.stringify(refBook),
  refZip: JSON.stringify(refZip),
  book: JSON.stringify(book),
  receipts: JSON.stringify(zipped),
  raster: JSON.stringify(texture(0.68, land)),
  vault: JSON.stringify(await base64('wasm/orbit_vault.wasm')),
  binary: JSON.stringify(binary.toString('base64')),
}
const bundled = await build({
  entryPoints: ['src/app.jsx'],
  bundle: true,
  minify: true,
  jsx: 'automatic',
  write: false,
  target: ['es2022'],
  format: 'iife',
  legalComments: 'inline',
  metafile: true,
  plugins: [
    {
      name: 'orbit-data',
      setup(b) {
        b.onResolve({ filter: /^orbit-data$/ }, () => ({ path: 'orbit-data', namespace: 'inline' }))
        b.onLoad({ filter: /.*/, namespace: 'inline' }, () => ({
          contents: Object.keys(data)
            .map((k) => 'export const ' + k + '=' + data[k])
            .join(';'),
          loader: 'js',
        }))
      },
    },
  ],
})
let css = (await read('src/style.css')) + '\n' + (await read('src/oracle.css'))
const sans = await base64(
  'node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2',
)
const mono = await base64(
  'node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2',
)
css = css.replace('MANROPE_DATA', sans).replace('PLEX_DATA', mono)
const html = await read('src/page.html')
await mkdir('dist', { recursive: true })
const packages = new Set(['@fontsource-variable/manrope', '@fontsource/ibm-plex-mono'])
for (const key of Object.keys(bundled.metafile.inputs)) {
  const match = key.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)\//)
  if (match) packages.add(match[1])
}
const notices = [
  'BTC/USD observations · Reflector External CEX & DEX Pulse, Stellar Testnet · https://reflector.network/docs',
  'Map data · Natural Earth, 1:110m land, public domain',
  'Market sample · Polymarket Gamma and Data API v2, December 21, 2026 UTC',
  'Stellar Soroban SDK · Apache-2.0 · https://github.com/stellar/rs-soroban-sdk',
]
for (const name of [...packages].sort()) {
  const folder = join('node_modules', name)
  const file = (await readdir(folder)).find((f) => /^licen[cs]e(\.(md|txt))?$/i.test(f))
  const pkg = JSON.parse(await read(join(folder, 'package.json')))
  notices.push(
    name +
      ' ' +
      pkg.version +
      ' · ' +
      pkg.license +
      '\n' +
      (file ? await read(join(folder, file)) : 'https://www.npmjs.com/package/' + name),
  )
}
const noticeText = notices.join('\n\n')
await writeFile('THIRD_PARTY_NOTICES.txt', noticeText)
const result = html
  .replace('/*css*/', () => css)
  .replace('/*bundle*/', () => bundled.outputFiles[0].text.replaceAll('</script', '<\\/script'))
  .replace(
    '</body>',
    () =>
      '<pre hidden id="third-party-notices">' +
      noticeText.replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
      '</pre></body>',
  )
await writeFile(join('dist', 'Orbit.html'), result)
await mkdir('docs', { recursive: true })
await writeFile(join('docs', 'index.html'), result)
await writeFile(join('docs', '.nojekyll'), '')
console.log(
  'Built dist/Orbit.html · ' + (Buffer.byteLength(result) / 1024).toFixed(0) + ' KiB · ' + book.contract,
)
