import { useState, useEffect } from 'react'
import { brevoStatusText, type BrevoStatus } from '../lib/brevoStatus'
import { dashboardApi } from '../lib/dashboardApi'
import SenderLogo from './SenderLogo'
import { brandingFromSettings, isRetiredBrandSetting } from '../lib/templateEngine'
import { Settings, Save, Loader2 } from 'lucide-react'

const fields = [
  ['sender_email','Gönderici e-posta','email'],
  ['sender_name','Gönderici adı','text'],
  ['sender_logo_url','Mail içi logo URL','url'],
  ['sender_website','Website URL','url'],
  ['sender_address','Adres (Footer)','text'],
  ['daily_limit','Günlük mail limiti','number'],
  ['retry_limit','Maksimum deneme sayısı','number'],
  ['enabled','Genel mail gönderimi (manuel ve otomatik)','toggle'],
] as const

export default function SettingsPanel() {
  const [values,setValues] = useState<Record<string,string>>({})
  const [savedValues,setSavedValues]=useState<Record<string,string>>({})
  const [configured,setConfigured] = useState(false)
  const [canEdit,setCanEdit] = useState(false)
  const [loading,setLoading] = useState(true)
  const [saving,setSaving] = useState<string|null>(null)
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  const [checking, setChecking] = useState(false)
  const [connection, setConnection] = useState<BrevoStatus | null>(null)
  async function checkConnection() {
    setChecking(true)
    setConnection(null)
    try {
      const { code } = await dashboardApi<{code:BrevoStatus}>('/api/settings/brevo-connection')
      setConnection(Object.prototype.hasOwnProperty.call(brevoStatusText, code) ? code : 'unavailable')
    } catch { setConnection('unavailable') }
    finally { setChecking(false) }
  }
  async function load() {
    setLoading(true); setError('')
    try {
      const response = await dashboardApi<{data:Record<string,string>;brevo_configured:boolean;can_edit:boolean}>('/api/settings')
      setValues(response.data); setSavedValues(response.data); setConfigured(response.brevo_configured); setCanEdit(response.can_edit)
    } catch(err) { setError(err instanceof Error ? err.message : 'Ayarlar alınamadı') }
    finally { setLoading(false) }
  }
  useEffect(()=>{void load()},[])
  async function save(key:string,value:string) {
    setSaving(key);setError('');setNotice('')
    try {
      await dashboardApi('/api/settings/'+encodeURIComponent(key),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({value})})
      setValues(v=>({...v,[key]:value}));setSavedValues(v=>({...v,[key]:value}))
      setNotice('Ayar kaydedildi.')
    } catch(err) {setError(err instanceof Error ? err.message : 'Ayar kaydedilemedi')}
    finally {setSaving(null)}
  }
  async function clearRetired(key:'sender_logo_url'|'sender_website') {
    setSaving(key);setError('');setNotice('')
    try{
      await dashboardApi('/api/settings/retired-brand/'+key,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expected:savedValues[key]})})
      setValues(old=>({...old,[key]:''}));setSavedValues(old=>({...old,[key]:''}))
      setNotice('Eski marka URL’si temizlendi.')
    }catch(err){setError(err instanceof Error?err.message:'Temizleme başarısız.')}
    finally{setSaving(null)}
  }
  if(loading) return <div className="p-6"><Loader2 className="animate-spin" /></div>
  const branding=brandingFromSettings(savedValues)
  const draftBranding=brandingFromSettings(values)
  const retiredLogo=isRetiredBrandSetting('sender_logo_url',savedValues.sender_logo_url)
  const senderDomain=(values.sender_email??'').split('@').at(-1)?.toLowerCase()
  const sharedSenderDomain=['proton.me','protonmail.com','pm.me','gmail.com','outlook.com','hotmail.com','yahoo.com'].includes(senderDomain??'')
  const retiredWebsite=isRetiredBrandSetting('sender_website',savedValues.sender_website)
  return <section className="min-w-0 wrap-anywhere bg-gray-800 border border-gray-700 rounded-2xl p-5 space-y-5">
    <h2 className="flex gap-2 items-center font-semibold"><Settings size={18}/> Sistem Ayarları</h2>
    {!canEdit && <p className="text-sm text-gray-400">Ayarlar salt okunur; değişiklik için admin yetkisi gerekir.</p>}
    {error && <p role="alert" className="text-red-400">{error} <button onClick={()=>void load()} className="underline">Yenile</button></p>}
    {notice && <p role="status" className="text-emerald-400">{notice}</p>}
    <div className="space-y-2">
      <label className="block text-sm">Brevo API anahtarı — {configured?'Kayıtlı':'Tanımlı değil'}</label>
      <p className="text-xs text-gray-400">Anahtar yalnızca yetkili sunucu/veritabanı yönetimi üzerinden değiştirilir; dashboard üzerinden okunamaz veya değiştirilemez.</p>
      {canEdit && <div className="space-y-2">
        <button type="button" onClick={() => void checkConnection()} disabled={checking} className="bg-indigo-600 rounded-lg px-3 py-2 text-sm disabled:opacity-50">{checking ? 'Kontrol ediliyor…' : 'Brevo bağlantısını kontrol et'}</button>
        <p className="text-xs text-gray-400">Bu işlem e-posta göndermeden sunucunun Brevo hesabına erişimini sınar.</p>
        {connection && <p role="status" className={connection === 'connected' ? 'text-emerald-300' : 'text-amber-300'}>{brevoStatusText[connection]}</p>}
      </div>}
    </div>
    <div className="flex items-center gap-3"><SenderLogo url={branding.sender_logo_url} name={branding.sender_name}/><span className="text-xs text-gray-400">Kayıtlı etkin mail içi logo (gelen kutusu avatarı değildir)</span></div>
    {(retiredLogo||retiredWebsite)&&<div role="status" className="text-xs text-amber-300 space-y-2"><p>Eski veya geçersiz kayıtlı marka URL’leri kullanılmıyor. TTC yerleşik logo etkin.</p>{retiredLogo&&canEdit&&<button type="button" disabled={!!saving} onClick={()=>void clearRetired('sender_logo_url')} className="rounded border border-gray-600 px-3 py-1.5">Eski logo URL'sini temizle</button>}{retiredWebsite&&canEdit&&<button type="button" disabled={!!saving} onClick={()=>void clearRetired('sender_website')} className="rounded border border-gray-600 px-3 py-1.5">Eski website URL'sini temizle</button>}</div>}
    <div className="rounded-xl border border-gray-700 bg-gray-900 p-4 space-y-2">
      <h3 className="text-sm font-semibold">Gelen kutusundaki gönderen logosu</h3>
      <p className="text-xs text-gray-300">Mail içi logo bu avatarı değiştirmez. Gelen kutusunda logo gösterimi alıcı uygulamasına ve doğrulanmış gönderen kimliğine bağlıdır.</p>
      {sharedSenderDomain&&<p className="text-xs text-amber-300">Mevcut adres ortak bir e-posta sağlayıcısının alan adını kullanıyor. TTC adına BIMI DNS kaydı yayımlamak için yönetebildiğiniz kurumsal bir gönderim alan adı gerekir.</p>}
      <p className="text-xs text-gray-400">Brevo alan adı doğrulaması (DKIM/DMARC), BIMI uyumlu SVG ve desteklenen istemcilerde gereken marka sertifikası kontrol edilmelidir. Gmail için VMC veya CMC gerekir. Bu panel DNS veya sertifika durumunu doğrulamaz.</p>
      <a href="https://help.brevo.com/hc/en-us/articles/27769318543506-Implement-BIMI-to-display-your-logo-next-to-your-emails" target="_blank" rel="noopener noreferrer" className="text-xs text-cyan-300 underline">Brevo BIMI kurulum kılavuzu</a>
    </div>
    <p className="text-xs text-gray-400">Otomatik gönderim ayrı olarak Mail Kuyruğu ekranından açılır veya kapatılır. Genel gönderim kapalıysa manuel gönderim de durur.</p>
    <p className="text-xs text-gray-400">Her alan ayrı kaydedilir. Kaydetmeden değişiklikler gönderimlerde kullanılmaz. Logo URL boş bırakıldığında TTC yerleşik logo kullanılır. Adres alanı isteğe bağlı gerçek adres veya konumdur.</p>
    {draftBranding.sender_logo_url!==branding.sender_logo_url&&<p className="text-xs text-amber-300">Logo değişikliği henüz kaydedilmedi.</p>}
    {fields.map(([key,label,type])=><div key={key} className="space-y-1">
      <label className="block text-sm">{label}</label>
      {type==='toggle'? <button disabled={!canEdit||!!saving} onClick={()=>void save(key,values[key]==='true'?'false':'true')} className="rounded-lg bg-gray-900 px-4 py-2 disabled:opacity-50">{values[key]==='true'?'Etkin':'Devre dışı'}</button> :
      <div className="flex gap-2"><input aria-label={label} type={type} disabled={!canEdit||!!saving} value={values[key]??''} onChange={e=>setValues(v=>({...v,[key]:e.target.value}))} className="flex-1 min-w-0 bg-gray-900 rounded-xl p-2"/>
      {canEdit && <button type="button" title={label+' kaydet'} aria-label={label+' kaydet'} disabled={!!saving||(values[key]??'')===(savedValues[key]??'')} onClick={()=>void save(key,values[key]??'')} className="bg-indigo-600 rounded-xl p-2 disabled:opacity-50">{saving===key?<Loader2 size={18} className="animate-spin"/>:<Save size={18}/>}</button>}</div>}
    </div>)}
  </section>
}
