import { manualPayloadSchema } from '../lib/manualPayload'
import { Router } from 'express'
import { supabase } from '../lib/supabase'
import { loadEmailSettings } from '../lib/settingsLoader'
import { manualRequest, queueKey } from '../lib/manualIdempotency'
import { renderQueueTemplate, TemplateContractError } from '../lib/templateContract'
import type { EmailTemplate } from '../../src/lib/types'
const router=Router()
router.post('/queue/enqueue-manual',async(req,res)=>{
  const parsed=manualPayloadSchema.safeParse(req.body)
  if(!parsed.success){res.status(400).json({success:false,error:'Geçersiz mail içeriği veya alıcı sınırı'});return}
  const body=parsed.data
  await manualRequest(req,res,supabase,'enqueue',body,async(identity)=>{
    const settings=await loadEmailSettings(supabase)
    if(!settings.enabled) return {status:503,body:{success:false,error:'Mail sistemi devre dışı'}}
    const template=await supabase.from('email_templates').select('id,template_name,template_code,subject,html_content,is_active,brevo_template_id,created_at').eq('template_code','manual_compose').eq('is_active',true).maybeSingle()
    if(template.error) throw Error('Template lookup failed')
    if(!template.data) return {status:422,body:{success:false,error:'Aktif manual_compose şablonu bulunamadı'}}
    try { renderQueueTemplate(template.data as EmailTemplate,{subject:body.subject,html_content:body.html_content}) }
    catch(err) { if(err instanceof TemplateContractError) return {status:422,body:{success:false,error:'Manuel mail şablonu geçersiz'}}; throw err }
    const rows=body.to.map(r=>({
      recipient_email:r.email,recipient_name:r.name,template_code:'manual_compose',template_params:{subject:body.subject,html_content:body.html_content},
      cc_emails:body.cc,priority:'medium',status:'pending',attempt_count:0,idempotency_key:queueKey(identity,r.email),
    }))
    const {data,error}=await supabase.from('email_queue').insert(rows).select('id')
    if(error||!data) throw Error('Queue insert failed or unknown')
    return {status:200,body:{success:true,message:'Mail kuyruğa eklendi',queue_ids:data.map(r=>r.id)}}
  })
})
export {router as queueEnqueueManualRouter}
