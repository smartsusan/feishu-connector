import JSONBig from 'json-bigint'

const JSONbig = JSONBig({ useNativeBigInt: true, storeAsString: true })

export interface FieldMeta {
  kind: 'dimension' | 'measure'
  type: string
  title: string
  description: string
  group?: string
  sort?: number
  format?: string
}
export interface EndpointMeta {
  primary_key: string | null
  defaults: string[]
  fields: Record<string, FieldMeta>
  granularity: 'day' | 'week' | 'month' | 'none'
  max_range_days: number
  required_fields?: string[]
}
export interface ReportPage {
  items: Array<Record<string, unknown>>
  page: number
  page_size: number
  has_next: boolean
}

// fields-meta 是全局字段定义 registry（与 org/token 无关），进程内 TTL 缓存，避免每页全量拉取。
let _fmCache: { data: any; ts: number } | null = null
const FM_TTL_MS = 60_000

// 部分 Open API 错误码定制成对飞书用户更友好、可操作的文案（覆盖 API 默认 message）。
// 40301：余额拦截（point_transactions 求和<0），report 数据端点会命中 → 定时同步会失败。
const FRIENDLY_ERROR_MSG: Record<string, string> = {
  '40301': '点数余额不足，请至名传云充值点数包',
}

export class OpenApiClient {
  constructor(
    private token: string,
    private baseUrl: string = process.env.OPEN_API_BASE ?? 'https://e.chachazhan.com',
  ) {}

  private async getJson(pathWithQuery: string): Promise<any> {
    const resp = await fetch(this.baseUrl + pathWithQuery, {
      method: 'GET',
      headers: { Authorization: `Bearer ${this.token}` },
    })
    const text = await resp.text()
    // storeAsString=true：json-bigint 仅把超出 JS 安全整数范围的数字转为字符串，普通数字仍为 number；大整数 id 因此保精度
    const body = JSONbig.parse(text)
    if (!resp.ok || (body && body.code !== 0 && body.code !== undefined && body.code !== '0')) {
      const code = body?.code
      // Open API 错误响应字段是 message（非 msg）；优先友好文案 → API message → 兜底状态码
      const msg = FRIENDLY_ERROR_MSG[String(code)]
        ?? body?.message
        ?? `Open API 调用失败 status=${resp.status} code=${code}`
      const err = new Error(msg) as Error & { code?: unknown; status?: number }
      err.code = code
      err.status = resp.status
      throw err
    }
    return body
  }

  async fetchFieldsMeta(endpointKey: string): Promise<EndpointMeta> {
    let registry: any
    if (_fmCache && Date.now() - _fmCache.ts < FM_TTL_MS) {
      registry = _fmCache.data
    } else {
      const body = await this.getJson('/open/v1/fields-meta')
      registry = body.data
      _fmCache = { data: registry, ts: Date.now() }
    }
    const meta = registry?.[endpointKey]
    if (!meta) throw new Error(`unknown endpoint ${endpointKey}`)
    return meta as EndpointMeta
  }

  async fetchReportPage(
    _endpointKey: string,
    path: string,
    params: Record<string, string>,
  ): Promise<ReportPage> {
    const qs = new URLSearchParams(params).toString()
    const body = await this.getJson(qs ? `${path}?${qs}` : path)
    const d = body.data ?? {}
    return {
      items: d.items ?? [],
      page: Number(d.page ?? 1),
      page_size: Number(d.page_size ?? 0),
      has_next: Boolean(d.has_next),
    }
  }
}
