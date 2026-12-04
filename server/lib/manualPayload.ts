import { z } from 'zod'
const address = z.string().trim().max(254).email()
const name = z.string().trim().max(200)
const recipient = z.object({ email: address, name, type: z.enum(['member', 'speaker', 'external']) })
const ccRecipient = z.object({ email: address, name })

export const manualPayloadSchema = z.object({
  to: z.array(recipient).min(1).max(50),
  cc: z.array(ccRecipient).max(20).default([]),
  subject: z.string().trim().min(1).max(200).refine(v => !/[\r\n]/.test(v)),
  html_content: z.string().max(200_000).refine(v => v.trim().length > 0),
}).superRefine((body, ctx) => {
  if (body.to.length * (1 + body.cc.length) > 100) {
    ctx.addIssue({ code: 'custom', message: 'Too many deliveries' })
  }
  const emails = [...body.to, ...body.cc].map(r => r.email.toLowerCase())
  if (new Set(emails).size !== emails.length) {
    ctx.addIssue({ code: 'custom', message: 'Duplicate recipients' })
  }
})
