import { test } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { once } from 'node:events'
import { requireMailOperator, mailSendRateLimit } from '../lib/mailAuthorization'
import { manualPayloadSchema } from '../lib/manualPayload'

test('anonymous and ordinary users never reach protected mail operations', async () => {
  let calls = 0
  const app = express()
  app.use('/api', requireMailOperator(async token => {
    if (token === 'bad') return null
    if (token === 'outage') throw new Error('private error')
    return { id: token, app_metadata: { mail_role: token === 'admin' ? 'admin' : token === 'operator' ? 'operator' : 'member' } }
  }))
  app.post('/api/send', mailSendRateLimit(2), (_req, res) => { calls++; res.json({ ok: true }) })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const call = (token?: string) => fetch('http://127.0.0.1:' + address.port + '/api/send', {
      method: 'POST', headers: token ? { Authorization: 'Bearer ' + token } : {}
    })
    assert.equal((await call()).status, 401)
    assert.equal((await call('bad')).status, 401)
    assert.equal((await call('member')).status, 403)
    assert.equal((await call('outage')).status, 503)
    assert.equal(calls, 0)
    assert.equal((await call('admin')).status, 200)
    assert.equal((await call('operator')).status, 200)
    assert.equal((await call('operator')).status, 200)
    assert.equal((await call('operator')).status, 429)
    assert.equal(calls, 3)
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()))
  }
})

test('manual payload rejects bad recipients, duplicates, empty content and excessive fan-out', () => {
  const recipient = { email: 'user@example.com', name: 'User', type: 'external' }
  const valid = { to: [recipient], subject: 'Hello', html_content: '<p>Hello</p>' }
  assert.equal(manualPayloadSchema.safeParse(valid).success, true)
  assert.equal(manualPayloadSchema.safeParse({ ...valid, to: [{ ...recipient, email: 'bad' }] }).success, false)
  assert.equal(manualPayloadSchema.safeParse({ ...valid, to: [recipient, recipient] }).success, false)
  assert.equal(manualPayloadSchema.safeParse({ ...valid, html_content: ' ' }).success, false)
  assert.equal(manualPayloadSchema.safeParse({ ...valid, to: Array.from({ length: 51 }, (_, i) => ({ ...recipient, email: 'u' + i + '@example.com' })) }).success, false)
  assert.equal(manualPayloadSchema.safeParse({ ...valid, to: Array.from({ length: 50 }, (_, i) => ({ ...recipient, email: 'u' + i + '@example.com' })), cc: [{ email: 'a@example.com', name: 'A' }, { email: 'b@example.com', name: 'B' }] }).success, false)
  const parsed = manualPayloadSchema.parse({ ...valid, sent_by: 'forged' })
  assert.equal('sent_by' in parsed, false)
})
