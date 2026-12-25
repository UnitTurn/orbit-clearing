import { pack, hex, digest } from './engine.mjs'

// Demonstrates confidential delivery of the template before publication.
// The demo uses a fresh local recipient and publishes its example terms on-chain.
export async function seal(terms, tamper = false) {
  const plain = pack(terms)
  const expected = await digest(plain)
  const recipient = await crypto.subtle.generateKey(
    {
      name: 'RSA-OAEP',
      hash: 'SHA-256',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
    },
    false,
    ['wrapKey', 'unwrapKey'],
  )
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain))
  const wrapped = await crypto.subtle.wrapKey('raw', key, recipient.publicKey, 'RSA-OAEP')
  const local = await crypto.subtle.unwrapKey(
    'raw',
    wrapped,
    recipient.privateKey,
    'RSA-OAEP',
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  )
  if (tamper) ciphertext[0] ^= 1
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, local, ciphertext)
  const commitment = hex(await digest(bytes))
  if (commitment !== hex(expected)) throw Error('Digest mismatch')
  return { commitment, cipher: hex(ciphertext), bytes: ciphertext.length, wrapped: wrapped.byteLength }
}
