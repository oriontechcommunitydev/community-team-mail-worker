import { supabase } from './supabaseClient'

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(path, window.location.origin)
  if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/')) {
    throw new Error('Invalid API destination')
  }
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session) throw new Error('Oturum açmanız gerekiyor')
  const headers = new Headers(init.headers)
  headers.set('Authorization', 'Bearer ' + data.session.access_token)
  return fetch(url, { ...init, headers, redirect: 'error' })
}
