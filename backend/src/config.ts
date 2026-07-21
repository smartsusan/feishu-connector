export interface ConnectorConfig {
  apiToken: string
  endpointKey: string
  endpointPath: string
  endpointLabel?: string
  storeIds: string[]
  itemIds: string[]
  dateRangeDays: number
  selectedFields: string[]
  eventType: 'PAID' | 'SHIPPED' | 'COMPLETED'
  /** day/none 粒度是否把窗口终点扩到今天；默认 false（终点=昨天，当日数据未完整）。
   *  可选：老配置/测试省略时按 false 处理。 */
  includeToday?: boolean
}

/** 飞书 data_connector 请求体形如 { params: "<json>", context: "<json>" }（实测）：
 *  params(JSON 串) = { datasourceConfig: "<json>", pageToken?: ... }；
 *  datasourceConfig(JSON 串) = saveConfigAndGoNext 存的用户配置对象。
 *  故需双层 JSON.parse 才拿到真实配置。 */
function parseParams(body: any): any {
  try {
    return typeof body?.params === 'string' ? JSON.parse(body.params) : (body?.params ?? {})
  } catch {
    return {}
  }
}

/** 取用户配置对象。优先飞书结构 params.datasourceConfig（双层 JSON）；
 *  回退 body.config（本地调试 / 单测直接传配置）。 */
export function extractDatasourceConfig(body: any): any {
  const params = parseParams(body)
  const ds = params?.datasourceConfig
  try {
    const cfg = typeof ds === 'string' ? JSON.parse(ds) : ds
    if (cfg && cfg.apiToken) return cfg
  } catch {
    /* fall through */
  }
  return body?.config ?? {}
}

/** 取分页游标。飞书把它放在 params 里（记录接口翻页用）；回退 body 顶层。 */
export function extractPageToken(body: any): string | undefined {
  const params = parseParams(body)
  const t = params?.pageToken ?? params?.nextPageToken ?? body?.pageToken ?? body?.nextPageToken
  return t != null && t !== '' ? String(t) : undefined
}

export function parseConfig(body: any): ConnectorConfig {
  const c = extractDatasourceConfig(body)
  if (!c.apiToken) throw new Error('missing apiToken')
  if (!c.endpointKey) throw new Error('missing endpointKey')
  if (!c.endpointPath) throw new Error('missing endpointPath')
  return {
    apiToken: String(c.apiToken),
    endpointKey: String(c.endpointKey),
    endpointPath: String(c.endpointPath),
    endpointLabel: c.endpointLabel ? String(c.endpointLabel) : undefined,
    storeIds: Array.isArray(c.storeIds) ? c.storeIds.map(String) : [],
    itemIds: Array.isArray(c.itemIds)
      ? c.itemIds.map(String)
      : (typeof c.itemIds === 'string' && c.itemIds ? c.itemIds.split(',').map((s: string) => s.trim()).filter(Boolean) : []),
    dateRangeDays: Number(c.dateRangeDays ?? 30),
    selectedFields: Array.isArray(c.selectedFields) ? c.selectedFields.map(String) : [],
    eventType: (c.eventType === 'SHIPPED' || c.eventType === 'COMPLETED') ? c.eventType : 'PAID',
    includeToday: Boolean(c.includeToday),
  }
}
