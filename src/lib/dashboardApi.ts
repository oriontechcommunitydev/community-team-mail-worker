import { apiFetch } from './apiFetch'
export class DashboardApiError extends Error {
  constructor(public status:number, public code:string, message:string) { super(message); this.name='DashboardApiError' }
}
export async function dashboardApi<T>(path:string,init?:RequestInit):Promise<T> {
  const response = await apiFetch(path,init)
  const body = await response.json().catch(()=>null)
  if (!response.ok || !body || body.success === false) {
    const messages:Record<number,string> = {401:'Oturumunuz geçersiz.',403:'Bu işlem için yetkiniz yok.',503:'Veritabanına veya sunucuya erişilemiyor.'}
    throw new DashboardApiError(response.status,body?.code ?? 'API_ERROR',messages[response.status] ?? (response.status===409?'Kayıt zaten mevcut veya işlem çakışıyor.':response.status===400?'Geçersiz istek.':response.status===404?'Kayıt bulunamadı.':'İşlem tamamlanamadı.'))
  }
  return body as T
}
