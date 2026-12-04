import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Request, Response } from 'express'
export type Operation = 'send'|'enqueue'
export type Receipt = {state:'processing'|'completed'|'review';operation:Operation;payload_hash:string;response:Record<string,unknown>|null;http_status:number|null}
export type Identity = {operator_id:string;request_key:string;operation:Operation;payload_hash:string}
export type Reply = {status:number;body:Record<string,unknown>}
export interface RequestStore {
  reserve(id:Identity):Promise<boolean>
  get(id:Identity):Promise<Receipt|null>
  checkpoint(id:Identity,progress:unknown[]):Promise<void>
  finish(id:Identity,reply:Reply,review:boolean):Promise<void>
}
export const validRequestKey = (key:unknown):key is string => typeof key==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)
export const payloadHash = (body:unknown) => createHash('sha256').update(JSON.stringify(body)).digest('hex')
export const queueKey = (id:Identity,email:string) => 'manual:'+payloadHash([id.operator_id,id.request_key,email.toLowerCase()])
const reviewReply = ():Reply => ({status:409,body:{success:false,code:'DELIVERY_REVIEW_REQUIRED',error:'Bu istek işleniyor veya sonucu belirsiz. Tekrar gönderim yapmadan geçmişi ve inceleme kayıtlarını kontrol edin.'}})
export function createRequestStore(db:SupabaseClient):RequestStore {
  return {
    async reserve(id) {
      const {error}=await db.from('manual_mail_requests').insert(id)
      if(error?.code==='23505') return false
      if(error) throw Error('Request reservation failed')
      return true
    },
    async get(id) {
      const {data,error}=await db.from('manual_mail_requests').select('state,operation,payload_hash,response,http_status').eq('operator_id',id.operator_id).eq('request_key',id.request_key).maybeSingle()
      if(error) throw Error('Request lookup failed')
      return data as Receipt|null
    },
    async checkpoint(id,progress) {
      const {data,error}=await db.from('manual_mail_requests').update({progress,updated_at:new Date().toISOString()}).eq('operator_id',id.operator_id).eq('request_key',id.request_key).eq('state','processing').select('request_key').maybeSingle()
      if(error||!data) throw Error('Request checkpoint failed')
    },
    async finish(id,reply,review) {
      const {data,error}=await db.from('manual_mail_requests').update({state:review?'review':'completed',response:reply.body,http_status:reply.status,updated_at:new Date().toISOString()}).eq('operator_id',id.operator_id).eq('request_key',id.request_key).eq('state','processing').select('request_key').maybeSingle()
      if(error||!data) throw Error('Request finalization failed')
    },
  }
}
export async function executeOnce(store:RequestStore,id:Identity,action:(checkpoint:(progress:unknown[])=>Promise<void>)=>Promise<Reply & {review?:boolean}>):Promise<Reply>{
  if(!await store.reserve(id)){
    const prior=await store.get(id)
    if(!prior) return reviewReply()
    if(prior.payload_hash!==id.payload_hash||prior.operation!==id.operation) return {status:409,body:{success:false,code:'IDEMPOTENCY_CONFLICT',error:'Aynı istek anahtarı farklı işlem veya içerikle kullanılamaz.'}}
    if(prior.state==='completed' && prior.response && prior.http_status) return {status:prior.http_status,body:prior.response}
    return reviewReply()
  }
  try{
    const reply=await action(progress=>store.checkpoint(id,progress))
    await store.finish(id,reply,!!reply.review)
    return reply.review?reviewReply():reply
  }catch{
    // A reservation is never released automatically. The provider may have accepted delivery.
    return reviewReply()
  }
}
export async function manualRequest(req:Request,res:Response,db:SupabaseClient,operation:Operation,body:unknown,action:(id:Identity,checkpoint:(progress:unknown[])=>Promise<void>)=>Promise<Reply & {review?:boolean}>) {
  const key=req.get('Idempotency-Key')
  if(!validRequestKey(key)){res.status(400).json({success:false,code:'IDEMPOTENCY_KEY_REQUIRED',error:'Geçerli Idempotency-Key gerekli.'});return}
  const id:Identity={operator_id:res.locals.operator.id,request_key:key.toLowerCase(),operation,payload_hash:payloadHash(body)}
  try{
    const reply=await executeOnce(createRequestStore(db),id,checkpoint=>action(id,checkpoint))
    res.status(reply.status).json(reply.body)
  }catch{res.status(503).json({success:false,code:'REQUEST_STORE_UNAVAILABLE',error:'İstek kaydı doğrulanamadı. Aynı istek anahtarıyla tekrar kontrol edin.'})}
}
