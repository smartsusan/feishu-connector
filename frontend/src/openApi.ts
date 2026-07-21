const BASE = 'https://e.chachazhan.com'
async function get<T>(token: string, path: string): Promise<T> {
  const r = await fetch(BASE + path, { headers: { Authorization: `Bearer ${token}` } })
  const b = await r.json()
  if (b.code !== 0) throw new Error(b.msg || b.message || '接口错误')
  return b.data
}
export const fetchReportEndpoints = (t: string) => get<any[]>(t, '/open/v1/report-endpoints')
export const fetchStores = (t: string) => get<{ stores: any[] }>(t, '/open/v1/stores').then(d => d.stores ?? d)
export const fetchFieldsMeta = (t: string) => get<Record<string, any>>(t, '/open/v1/fields-meta')
