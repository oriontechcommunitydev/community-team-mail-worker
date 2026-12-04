// Durable claim remains a lock even after its review deadline; expiry never authorizes resend.
export const REVIEW_AFTER_MS=5*60_000
export function deliveryState(row:{status:string;delivery_claimed_at?:string|null;attempt_count:number;next_attempt_at?:string|null;error_message?:string|null},now=Date.now()){
  if(row.status==='sent'||row.status==='failed') return row.status
  if(row.delivery_claimed_at) return row.error_message || now-Date.parse(row.delivery_claimed_at)>=REVIEW_AFTER_MS?'review':'processing'
  if(row.next_attempt_at && Date.parse(row.next_attempt_at)>now) return 'retry_wait'
  return 'pending'
}
export function safeDeliveryReason(value:unknown){
  if(typeof value!=='string'||!value)return null
  const reasons:Record<string,string>={
    'Active template not found':'Aktif şablon bulunamadı.',
    'Invalid CC data':'CC alıcı bilgileri geçersiz.',
    'Preparation failed before delivery':'Gönderim öncesi hazırlık hatası.',
    'Provider rate limit':'Sağlayıcı hız sınırı; yeniden denenecek.',
    'Provider outcome unknown; review required':'Sağlayıcı sonucu belirsiz; tekrar göndermeden inceleyin.',
    'Provider response lacks message ID; review required':'Sağlayıcı onayı eksik; inceleme gerekiyor.',
    'Retry limit exhausted':'Maksimum deneme sayısı doldu.',
    'Template contract rejected: inactive':'Şablon etkin değil.',
    'Template contract rejected: missing_parameter':'Zorunlu şablon parametresi eksik veya geçersiz.',
    'Template contract rejected: invalid_template':'Şablon içeriği geçersiz.',
    'Template contract rejected: invalid_subject':'Şablon konusu geçersiz.',
  }
  if(/^Provider rejected delivery \(HTTP 4\d\d\)$/.test(value))return 'Sağlayıcı gönderimi reddetti (HTTP '+value.slice(-4,-1)+').'
  return Object.prototype.hasOwnProperty.call(reasons,value)?reasons[value]:'Gönderim hatası; sunucu kayıtlarını inceleyin.'
}
export function retryDelayMs(attempt:number){return Math.min(3600,60*2**Math.min(10,Math.max(0,attempt-1)))*1000}
