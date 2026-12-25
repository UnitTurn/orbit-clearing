// Run a new Stellar Testnet session. The script never loads a wallet.
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { examples, kernel } from '../src/engine.mjs'
import { runPublic } from '../src/public-run.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
if (!process.argv.includes('--broadcast')) {
  console.log(
    'No transactions sent. Run npm run testnet -- --broadcast for a fresh public Testnet session.',
  )
  process.exit(0)
}

const session = resolve(root, 'evidence', 'run-' + Date.now())

const contract = await readFile(resolve(root, 'wasm/orbit_vault.wasm'))
const engine = kernel(await readFile(resolve(root, 'wasm/settlement.wasm')))

function json(x) {
  return JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2)
}
async function save(book, xdrs) {
  for (const [file, body] of [
    ['session', book],
    ['receipts', xdrs],
  ]) {
    const name = resolve(session, file + '.json')
    await writeFile(name + '.tmp', json(body))
    await rename(name + '.tmp', name)
  }
}

await mkdir(session, { recursive: true })
console.log('TESTNET', session)
await runPublic({
  contract,
  engine,
  examples,
  save,
  onProgress: (row) => console.log(row.name, row.done, row.id || row.hash || ''),
})
console.log('Evidence:', session)
