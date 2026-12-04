import type { RequestHandler } from 'express'

type Operator = { id: string; app_metadata?: Record<string, unknown>; is_anonymous?: boolean }
type Verify = (token: string) => Promise<Operator | null>

export function requireMailOperator(verify: Verify): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer ([^\s,]+)$/i.exec(req.get('authorization') ?? '')?.[1]
    if (!token || token.length > 8192) {
      res.status(401).json({ success: false, error: 'Authentication required' })
      return
    }
    try {
      const user = await verify(token)
      if (!user) {
        res.status(401).json({ success: false, error: 'Invalid or expired session' })
        return
      }
      const role = user.app_metadata?.mail_role
      if (user.is_anonymous || (role !== 'admin' && role !== 'operator')) {
        res.status(403).json({ success: false, error: 'Mail operator permission required' })
        return
      }
      res.locals.operator = { id: user.id, role }
      next()
    } catch {
      res.status(503).json({ success: false, error: 'Authentication service unavailable' })
    }
  }
}

// Per-process, per-user fixed window. Distributed limits belong at the gateway.
export function mailSendRateLimit(limit = 5, windowMs = 60_000, now = Date.now): RequestHandler {
  const windows = new Map<string, { until: number; count: number }>()
  return (_req, res, next) => {
    const id = res.locals.operator?.id as string | undefined
    if (!id) {
      res.status(401).json({ success: false, error: 'Authentication required' })
      return
    }
    const time = now()
    for (const [key, value] of windows) if (value.until <= time) windows.delete(key)
    const current = windows.get(id) ?? { until: time + windowMs, count: 0 }
    if (current.count >= limit) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((current.until - time) / 1000))))
      res.status(429).json({ success: false, error: 'Too many mail requests' })
      return
    }
    current.count++
    windows.set(id, current)
    next()
  }
}
