import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveSigningSecret } from '../src/auth/devSecret.ts'

test('production never uses the published development signing secret', () => {
  assert.throws(() => resolveSigningSecret(undefined, 'production'), /AUTH_SIGNING_SECRET/)
  assert.throws(() => resolveSigningSecret('  ', 'production'), /AUTH_SIGNING_SECRET/)
  assert.equal(resolveSigningSecret('private-secret', 'production'), 'private-secret')
})

test('local development can start without configuring a secret', () => {
  assert.equal(resolveSigningSecret(undefined, 'development'), 'local-development-secret-not-for-production')
})
