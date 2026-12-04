import { useState } from 'react'
import { safeBrandUrl } from '../lib/templateEngine'

function LogoImage({url,name}:{url:string;name:string}) {
  const [failed,setFailed]=useState(false)
  return failed ? <span aria-label={name}>{name.charAt(0).toUpperCase() || 'C'}</span> :
    <img src={url} alt={name} referrerPolicy="no-referrer" onError={()=>setFailed(true)} className="max-w-full max-h-full object-contain"/>
}
export default function SenderLogo({url,name}:{url:string|null|undefined;name:string}) {
  const safe=safeBrandUrl(url)
  return <div className="w-12 h-12 rounded-lg bg-indigo-500/20 text-indigo-300 flex items-center justify-center overflow-hidden">
    {safe ? <LogoImage key={safe} url={safe} name={name}/> : <span aria-label={name}>{name.charAt(0).toUpperCase() || 'C'}</span>}
  </div>
}
