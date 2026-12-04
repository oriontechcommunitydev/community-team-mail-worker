import express from 'express'
import cors from 'cors'
import path from 'path'
import { fileURLToPath } from 'url'
import { composeSendRouter } from './routes/composeSend'
import { queueSendRouter } from './routes/queueSend'
import { queueEnqueueManualRouter } from './routes/queueEnqueueManual'
import { composeHistoryRouter } from './routes/composeHistory'
import { templatesRouter } from './routes/templates'
import { queueDetailRouter } from './routes/queueDetail'
import { supabase } from './lib/supabase'
import { requireMailOperator, mailSendRateLimit } from './lib/mailAuthorization'
import type { ErrorRequestHandler } from 'express'
import { processEmailQueue } from './lib/queueWorker'
import { requireCronSecret } from './lib/cronAuthorization'
import { createDashboardRouter } from './routes/dashboard'
import { createHealthRouter, createReadinessProbe, createSchedulerMonitor, schedulerConfigValid, schedulerMode, QUEUE_INTERVAL_MS } from './lib/readiness'



const __filename = fileURLToPath(import.meta.url)

const __dirname = path.dirname(__filename)

const app = express()
const port = Number(process.env.PORT ?? 3000)

// ── Middleware ──────────────────────────────────
app.use(cors({ origin: true, credentials: false }))


// ── Health check ────────────────────────────────
const ready = createReadinessProbe(supabase)
const mode = schedulerMode(process.env)
const configValid = () => schedulerConfigValid(process.env)
const scheduler = createSchedulerMonitor(processEmailQueue, () => configValid() && mode !== 'disabled' ? ready() : Promise.resolve(false))
app.use(createHealthRouter(ready, configValid))

// ── API Routes ──────────────────────────────────
// GET is scheduler-only; POST is operator-only via the normal API middleware.
app.head('/api/process-queue', (_req, res) => { res.status(405).end() })
app.get('/api/process-queue', requireCronSecret(() => process.env.CRON_SECRET), async (_req, res) => {
  res.set('Cache-Control', 'no-store')
  if (mode !== 'external' || !configValid()) { res.status(503).json({success:false,error:'External scheduler disabled'}); return }
  const result = await scheduler.tick('external')
  res.status(result.success ? 200 : 503).json(result)
})
app.use('/api', requireMailOperator(async token => {
  const { data, error } = await supabase.auth.getUser(token)
  if (error) {
    if ([400, 401, 403].includes(error.status ?? 0)) return null
    throw new Error('Auth unavailable')
  }
  return data.user
}))
app.use('/api', (_req,res,next)=>{res.set('Cache-Control','no-store');next()})
app.use('/api', express.json({ limit: '512kb' }))
app.use('/api', createDashboardRouter(supabase))
app.get('/api/session', (_req, res) => res.json({ role: res.locals.operator.role }))
app.get('/api/scheduler/status', (_req,res)=>res.json(scheduler.status(mode)))
const sendLimit = mailSendRateLimit()
app.post('/api/process-queue', sendLimit, async (_req, res) => {
  const result = await processEmailQueue()
  res.status(result.success ? 200 : 503).json(result)
})
app.post('/api/compose/send', sendLimit)
app.post('/api/queue/enqueue-manual', sendLimit)
app.post('/api/queue/:id/send', sendLimit)
app.use('/api', composeSendRouter)
app.use('/api', queueSendRouter)
app.use('/api', queueEnqueueManualRouter)
app.use('/api/compose-history', composeHistoryRouter)
app.use('/api', templatesRouter)
app.use('/api', queueDetailRouter)
app.use('/api', (_req, res) => { res.status(404).json({ success: false, error: 'API route not found' }) })
const apiError: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) { next(err); return }
  const status = err.status === 413 ? 413 : err.status === 400 ? 400 : 500
  res.status(status).json({ success: false, error: status === 413 ? 'Payload too large' : status === 400 ? 'Invalid JSON' : 'Server error' })
}
app.use('/api', apiError)



// ── Frontend Static Files ───────────────────────

// Vite build çıktısını serve et
const distPath = path.join(__dirname, '../dist')
app.use(express.static(distPath))

// SPA fallback — tüm bilinmeyen route'lar index.html'e
// Express 5 uyumlu (wildcard desteklenmiyor, app.use kullan)
app.use((_req, res) => {
  res.sendFile(path.join(distPath, 'index.html'))
})

// ── Listen ──────────────────────────────────────
app.listen(port, '0.0.0.0', () => {
  console.log(`[server] http://localhost:${port}`)
  // Opt-in on the always-on Express host. Do not enable alongside an external cron.
  if (!configValid()) console.error('[scheduler] invalid configuration; scheduling disabled')
  else if (mode === 'internal') {
    setInterval(() => { void scheduler.tick('internal') }, QUEUE_INTERVAL_MS).unref()
    console.info('[scheduler] internal scheduler enabled (5 minutes)')
  } else console.info('[scheduler]', mode)
})


