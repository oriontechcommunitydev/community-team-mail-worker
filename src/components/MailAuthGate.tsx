import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabaseClient'
import { apiFetch } from '../lib/apiFetch'

export default function MailAuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [verifiedToken, setVerifiedToken] = useState('')
  const [error, setError] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const token = session?.access_token ?? ''

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      setReady(true)
    })
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!token) { setVerifiedToken(''); return }
    let active = true
    setError('')
    void apiFetch('/api/session').then(response => {
      if (!active) return
      if (response.ok) setVerifiedToken(token)
      else setError(response.status === 403 ? 'Mail operatörü yetkiniz yok.' : 'Oturum doğrulanamadı.')
    }).catch(() => { if (active) setError('Oturum doğrulanamadı.') })
    return () => { active = false }
  }, [token])

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({ email, password })
      if (authError) setError('Giriş başarısız. Bilgilerinizi kontrol edin.')
    } catch { setError('Giriş yapılamadı.') }
    finally { setBusy(false); setPassword('') }
  }

  async function logout() {
    setVerifiedToken('')
    const { error: signOutError } = await supabase.auth.signOut()
    if (signOutError) setError('Oturum kapatılamadı. Tekrar deneyin.')
  }

  if (token && verifiedToken === token) return (
    <>
      <div className="bg-gray-900 text-gray-200 px-6 py-2 flex justify-end">
        <button onClick={() => void logout()} className="text-sm underline">Çıkış yap</button>
      </div>
      {children}
    </>
  )
  return (
    <main className="min-h-screen bg-gray-950 text-white flex items-center justify-center p-6">
      <section className="w-full max-w-sm rounded-xl bg-gray-900 p-6 space-y-4">
        <h1 className="text-xl font-semibold">Mailer Dashboard</h1>
        {!ready ? <p>Oturum kontrol ediliyor…</p> : token ? (
          <><p>{error || 'Yetki kontrol ediliyor…'}</p><button className="underline" onClick={() => void logout()}>Çıkış yap</button></>
        ) : (
          <form onSubmit={login} className="space-y-4">
            <label className="block">E-posta<input required type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} className="block w-full rounded bg-gray-800 p-2" /></label>
            <label className="block">Şifre<input required type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} className="block w-full rounded bg-gray-800 p-2" /></label>
            {error && <p role="alert" className="text-red-400">{error}</p>}
            <button disabled={busy} className="w-full rounded bg-indigo-600 p-2 disabled:opacity-50">{busy ? 'Giriş yapılıyor…' : 'Giriş yap'}</button>
          </form>
        )}
      </section>
    </main>
  )
}
