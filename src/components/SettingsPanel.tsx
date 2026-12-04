import { useState, useEffect } from 'react'
import { dashboardApi } from '../lib/dashboardApi'
import SenderLogo from './SenderLogo'
import { Settings, Save, Loader2 } from 'lucide-react'

const fields = [
  ['sender_email','Gönderici e-posta','email'],
  ['sender_name','Gönderici adı','text'],
  ['sender_logo_url','Logo URL','url'],
  ['sender_website','Website URL','url'],
  ['sender_address','Adres (Footer)','text'],
  ['daily_limit','Günlük mail limiti','number'],
  ['retry_limit','Maksimum deneme sayısı','number'],
  ['enabled','Mail gönderimi','toggle'],
] as const

export default function SettingsPanel() {
  const [values,setValues] = useState<Record<string,string>>({})
  const [configured,setConfigured] = useState(false)
  const [canEdit,setCanEdit] = useState(false)
  const [loading,setLoading] = useState(true)
  const [saving,setSaving] = useState<string|null>(null)
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  async function load() {
    setLoading(true); setError('')
    try {
      const response = await dashboardApi<{data:Record<string,string>;brevo_configured:boolean;can_edit:boolean}>('/api/settings')
      setValues(response.data); setConfigured(response.brevo_configured); setCanEdit(response.can_edit)
    } catch(err) { setError(err instanceof Error ? err.message : 'Ayarlar alınamadı') }
    finally { setLoading(false) }
  }
  useEffect(()=>{void load()},[])
  async function save(key:string,value:string) {
    setSaving(key);setError('');setNotice('')
    try {
      await dashboardApi('/api/settings/'+encodeURIComponent(key),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({value})})
      setValues(v=>({...v,[key]:value}))
      setNotice('Ayar kaydedildi.')
    } catch(err) {setError(err instanceof Error ? err.message : 'Ayar kaydedilemedi')}
    finally {setSaving(null)}
  }
  if(loading) return <div className="p-6"><Loader2 className="animate-spin" /></div>
  return <section className="bg-gray-800 border border-gray-700 rounded-2xl p-5 space-y-5">
    <h2 className="flex gap-2 items-center font-semibold"><Settings size={18}/> Sistem Ayarları</h2>
    {!canEdit && <p className="text-sm text-gray-400">Ayarlar salt okunur; değişiklik için admin yetkisi gerekir.</p>}
    {error && <p role="alert" className="text-red-400">{error} <button onClick={()=>void load()} className="underline">Yenile</button></p>}
    {notice && <p role="status" className="text-emerald-400">{notice}</p>}
    <div className="space-y-2">
      <label className="block text-sm">Brevo API anahtarı — {configured?'Tanımlı':'Tanımlı değil'}</label>
      <p className="text-xs text-gray-400">Anahtar yalnızca yetkili sunucu/veritabanı yönetimi üzerinden değiştirilir; dashboard üzerinden okunamaz veya değiştirilemez.</p>
    </div>
    <div className="flex items-center gap-3"><SenderLogo url={values.sender_logo_url} name={values.sender_name || 'Community'}/><span className="text-xs text-gray-400">Gönderici logosu önizleme</span></div>
    {fields.map(([key,label,type])=><div key={key} className="space-y-1">
      <label className="block text-sm">{label}</label>
      {type==='toggle'? <button disabled={!canEdit||!!saving} onClick={()=>void save(key,values[key]==='true'?'false':'true')} className="rounded-lg bg-gray-900 px-4 py-2 disabled:opacity-50">{values[key]==='true'?'Etkin':'Devre dışı'}</button> :
      <div className="flex gap-2"><input aria-label={label} type={type} disabled={!canEdit||!!saving} value={values[key]??''} onChange={e=>setValues(v=>({...v,[key]:e.target.value}))} className="flex-1 bg-gray-900 rounded-xl p-2"/>
      {canEdit && <button disabled={!!saving} onClick={()=>void save(key,values[key]??'')} className="bg-indigo-600 rounded-xl p-2 disabled:opacity-50">{saving===key?<Loader2 size={18} className="animate-spin"/>:<Save size={18}/>}</button>}</div>}
    </div>)}
  </section>
}
