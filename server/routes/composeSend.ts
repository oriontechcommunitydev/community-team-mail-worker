import { manualPayloadSchema } from '../lib/manualPayload'
import { Router } from 'express'
import { supabase } from '../lib/supabase'
import { loadEmailSettings } from '../lib/settingsLoader'
import { sendEmail, BrevoError } from '../lib/brevo'
import { wrapWithEmailLayout } from '../../src/lib/templateEngine'
import { manualRequest } from '../lib/manualIdempotency'
const router=Router()
router.post('/compose/send',async(req,res)=>{
  const parsed=manualPayloadSchema.safeParse(req.body)
  if(!parsed.success){res.status(400).json({success:false,error:'Geçersiz mail içeriği veya alıcı sınırı'});return}
  const body=parsed.data
  await manualRequest(req,res,supabase,'send',body,async(_identity,checkpoint)=>{
    const settings=await loadEmailSettings(supabase)
    if(!settings.enabled) return {status:503,body:{success:false,error:'Mail sistemi devre dışı'}}
    const {data:inserted,error}=await supabase.from('manual_emails').insert({
      sender_name:settings.sender_name,sender_email:settings.sender_email,to_emails:body.to,cc_emails:body.cc,
      subject:body.subject,html_content:body.html_content,status:'pending',brevo_message_ids:[],sent_by:res.locals.operator.id,
    }).select('id').single()
    if(error||!inserted) throw Error('History reservation failed')
    const results:Array<{email:string;success:boolean;messageId?:string;error?:string;uncertain?:boolean}>=[]
    const progress:Array<{index:number;state:string;messageId?:string;code?:string;historyId:number}>=[]
    const wrapped=wrapWithEmailLayout(body.html_content,settings)
    for(const [index,recipient] of body.to.entries()){
      progress.push({index,state:'in_flight',historyId:inserted.id})
      await checkpoint(progress)
      try{
        const result=await sendEmail({sender:{name:settings.sender_name,email:settings.sender_email},to:[{email:recipient.email,name:recipient.name}],cc:body.cc.length?body.cc:undefined,subject:body.subject,htmlContent:wrapped},settings.brevo_api_key)
        if(!result.messageId) throw Error('Missing confirmation')
        results.push({email:recipient.email,success:true,messageId:result.messageId})
        progress[index]={index,state:'sent',messageId:result.messageId,historyId:inserted.id}
      }catch(err){
        const rejected=err instanceof BrevoError && err.statusCode>=400 && err.statusCode<500 && err.statusCode!==408
        const code=rejected?'PROVIDER_REJECTED':'PROVIDER_OUTCOME_UNKNOWN'
        results.push({email:recipient.email,success:false,error:code,uncertain:!rejected})
        progress[index]={index,state:rejected?'failed':'review',code,historyId:inserted.id}
      }
      await checkpoint(progress)
      // Persist known message IDs after each recipient; never send the same request again.
      const {error:saveError}=await supabase.from('manual_emails').update({brevo_message_ids:results.flatMap(r=>r.messageId?[r.messageId]:[])}).eq('id',inserted.id)
      if(saveError) throw Error('History checkpoint failed')
    }
    const sent=results.filter(r=>r.success).length
    const failed=results.length-sent
    const review=results.some(r=>r.uncertain)
    const {error:finishError}=await supabase.from('manual_emails').update({
      status:review?'pending':sent>0?'sent':'failed',sent_at:sent?new Date().toISOString():null,
      error_message:review?'Delivery outcome requires review':failed?'One or more recipients rejected':null,
    }).eq('id',inserted.id)
    if(finishError) throw Error('History finalization failed')
    return {status:200,body:{success:failed===0,sent_count:sent,failed_count:failed,results},review}
  })
})
export {router as composeSendRouter}
