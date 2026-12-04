// Public browser client. Never import the server service-role key here.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

let instance: SupabaseClient | null = null
export function getSupabaseClient(): SupabaseClient {
  if (!url || !key) {
    throw new Error('Missing public Supabase configuration: VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY')
  }
  if (!instance) instance = createClient(url, key)
  return instance
}

export const supabase = getSupabaseClient()
