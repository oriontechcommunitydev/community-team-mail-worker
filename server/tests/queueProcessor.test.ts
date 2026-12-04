import { test } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { once } from 'node:events'
import { createQueueProcessor, type QueueStore, type ClaimedJob } from '../lib/queueProcessor'
import { requireCronSecret } from '../lib/cronAuthorization'
import { BrevoError } from '../lib/brevo'

function fixture() {
  const job = { id: 1, recipient_email: 'test@example.com', recipient_name: null, template_code: 'test', template_params: {}, priority: 'high' as const, status: 'pending' as const, attempt_count: 0, last_attempt_at: null, sent_at: null, error_message: null, brevo_message_id: null, created_at: '', updated_at: '' }
  let claimed = false, finished = false
  const outcomes: string[] = []
  const store: QueueStore = {
    settings: async () => ({ enabled: true, daily_limit: 300, retry_limit: 3, brevo_api_key: 'mock', sender_email: 'sender@example.com', sender_name: 'Test', sender_logo_url: null, sender_website: null, sender_address: null }),
    remainingQuota: async () => 300,
    candidates: async () => finished ? [] : [job],
    claim: async () => {
      if (claimed || finished) return null
      claimed = true
      return { ...job, attempt_count: 1, delivery_claim_token: 'mock-claim', next_attempt_at: '' } satisfies ClaimedJob
    },
    template: async () => ({ id: 1, template_code: 'test', template_name: 'Test', subject: 'Hello', html_content: '<p>Hello</p>', brevo_template_id: null, is_active: true, created_at: '' }),
    finish: async (_job, outcome) => { outcomes.push(outcome); if (outcome !== 'uncertain') claimed = false; finished = outcome === 'sent' || outcome === 'failed' },
    log: async () => {},
  }
  return { store, outcomes }
}
test('two independent workers claim only once; logging failure cannot resend', async () => {
  const { store, outcomes } = fixture()
  let sends = 0
  store.log = async () => { throw Error('mock log failure') }
  const deliver = async () => { sends++; await new Promise(r => setTimeout(r, 10)); return { messageId: 'mock' } }
  const a = createQueueProcessor(store, deliver), b = createQueueProcessor(store, deliver)
  await Promise.all([a(), b(1)])
  await a()
  assert.equal(sends, 1)
  assert.deepEqual(outcomes, ['sent'])
})
test('empty queue does not send', async () => {
  const { store } = fixture()
  store.candidates = async () => []
  const result = await createQueueProcessor(store, async () => { throw Error('must not send') })()
  assert.equal(result.success, true); assert.equal(result.sent, 0)
})
test('explicit rate-limit rejection retries; unknown provider outcome remains claimed', async () => {
  const a = fixture()
  await createQueueProcessor(a.store, async () => { throw new BrevoError('mock', 429, true) })()
  assert.deepEqual(a.outcomes, ['retry'])
  const b = fixture()
  let sends = 0
  const run = createQueueProcessor(b.store, async () => { sends++; throw new BrevoError('mock', 0, true) })
  await run(); await run()
  assert.deepEqual(b.outcomes, ['uncertain']); assert.equal(sends, 1)
})
test('failed confirmation write keeps claim and prevents a second delivery', async () => {
  const { store } = fixture()
  store.finish = async () => { throw Error('mock update failure') }
  let sends = 0
  const run = createQueueProcessor(store, async () => { sends++; return { messageId: 'mock' } })
  assert.equal((await run()).success, false)
  await run()
  assert.equal(sends, 1)
})
test('scheduled route fails closed without correct configured secret', async () => {
  const app = express()
  let calls = 0
  let secret: string | undefined
  app.get('/api/process-queue', requireCronSecret(() => secret), (_req, res) => { calls++; res.json({ ok: true }) })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const url = 'http://127.0.0.1:' + address.port + '/api/process-queue'
    assert.equal((await fetch(url)).status, 503)
    secret = 'x'.repeat(48)
    assert.equal((await fetch(url)).status, 401)
    assert.equal((await fetch(url, { headers: { Authorization: 'Bearer wrong' } })).status, 401)
    assert.equal(calls, 0)
    assert.equal((await fetch(url, { headers: { Authorization: 'Bearer ' + secret } })).status, 200)
    assert.equal(calls, 1)
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())) }
})

test('invalid producer template parameters never reach provider',async()=>{
 const {store,outcomes}=fixture()
 const template=await store.template('test');assert.ok(template)
 store.template=async()=>({...template,template_code:'task_assigned',subject:'{{task_name}}'})
 let sends=0
 await createQueueProcessor(store,async()=>{sends++;return {messageId:'mock'}})()
 assert.equal(sends,0);assert.deepEqual(outcomes,['failed'])
})

test('queued delivery uses the configured branding in the actual mocked provider payload',async()=>{
 const {store}=fixture()
 const settings=await store.settings()
 const logo='https://assets.example.invalid/brand.png'
 store.settings=async()=>({...settings,sender_logo_url:logo,sender_name:'Orion & Team'})
 let captured=''
 const result=await createQueueProcessor(store,async payload=>{captured=payload.htmlContent??'';return {messageId:'mock'}})()
 assert.equal(result.sent,1)
 assert.ok(captured.includes('src="'+logo+'"'))
 assert.ok(captured.includes('Orion &amp; Team'))
 assert.ok(captured.includes('<p>Hello</p>'))
 assert.equal(captured.split('orion-mail-layout:v2').length-1,1)
})
