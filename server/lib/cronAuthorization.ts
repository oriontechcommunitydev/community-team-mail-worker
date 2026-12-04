import { timingSafeEqual, createHash } from 'node:crypto'
import type { RequestHandler } from 'express'

export function requireCronSecret(getSecret: () => string | undefined): RequestHandler {
  return (req, res, next) => {
    const secret = getSecret()
    if (!secret || !/^[A-Za-z0-9_-]{43,}$/.test(secret) || /^(replace|change|your|placeholder)/i.test(secret)) {
      res.status(503).json({ success: false, error: 'Scheduled execution is not configured' })
      return
    }
    const token = /^Bearer ([^\s,]+)$/i.exec(req.get('authorization') ?? '')?.[1] ?? ''
    const digest = (s: string) => createHash('sha256').update(s).digest()
    if (!token || !timingSafeEqual(digest(token), digest(secret))) {
      res.status(401).json({ success: false, error: 'Unauthorized scheduler' })
      return
    }
    next()
  }
}
