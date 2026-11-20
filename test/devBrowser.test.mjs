import { test } from 'node:test'
import assert from 'node:assert/strict'
import { signDevBrowserId, readDevBrowserId } from '../src/auth/devBrowser.ts'

const secret = 'a-test-only-secret-that-is-long-enough'
const now = Date.UTC(2026, 10, 20)

test('the development approval cookie authenticates the browser that signed in', () => {
  const value = signDevBrowserId('dev.GB.customer', secret, now)
  assert.equal(readDevBrowserId(`other=1; dev_sub=${value}; next=2`, secret, now + 1000), 'dev.GB.customer')
})

test('a forged account cookie cannot approve as another customer', () => {
  const value = signDevBrowserId('dev.GB.customer', secret, now)
  const [body, signature] = value.split('.')
  const forged = `${Buffer.from(JSON.stringify({ u: 'dev.GB.victim', exp: now + 31536000000 })).toString('base64url')}.${signature}`
  assert.notEqual(forged, value)
  assert.equal(readDevBrowserId(`dev_sub=${forged}`, secret, now), null)
  assert.equal(readDevBrowserId('dev_sub=dev.GB.victim', secret, now), null)
  assert.equal(readDevBrowserId(`dev_sub=${value}`, 'wrong-secret', now), null)
})

test('an expired development approval cookie is rejected', () => {
  const value = signDevBrowserId('dev.GB.customer', secret, now)
  assert.equal(readDevBrowserId(`dev_sub=${value}`, secret, now + 31536000001), null)
})
