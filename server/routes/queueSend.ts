import { Router } from 'express'
import { supabase } from '../lib/supabase'
import { processEmailQueue } from '../lib/queueWorker'

const router = Router()

router.post('/queue/:id/send', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isSafeInteger(id) || id <= 0) {
    res.status(400).json({ success: false, error: 'Geçersiz ID' })
    return
  }
  const result = await processEmailQueue(id)
  res.status(result.success ? 200 : 409).json({ ...result, error: result.success ? undefined : result.message })
})

router.delete('/queue/:id', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isSafeInteger(id) || id <= 0) {
    res.status(400).json({ success: false, error: 'Geçersiz ID' })
    return
  }
  const { data, error } = await supabase.from('email_queue').delete()
    .eq('id', id).is('delivery_claim_token', null).select('id').maybeSingle()
  if (error) { res.status(500).json({ success: false, error: 'Kuyruk kaydı silinemedi' }); return }
  if (!data) { res.status(409).json({ success: false, error: 'Kayıt bulunamadı veya işlemde' }); return }
  res.json({ success: true, message: 'Mail kuyruktan silindi' })
})

export { router as queueSendRouter }
