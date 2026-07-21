import { describe, it, expect, vi, afterEach } from 'vitest'
import { OpenApiClient } from './openApiClient'

function mockFetchOnce(jsonText: string, ok = true) {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok, status: ok ? 200 : 500, text: async () => jsonText,
  })) as any)
}
afterEach(() => vi.unstubAllGlobals())

describe('OpenApiClient', () => {
  it('fetchFieldsMeta 取出指定端点子项', async () => {
    mockFetchOnce(JSON.stringify({ code: 0, data: {
      shop_daily: { primary_key: 'date_key', defaults: [], fields: { date_key: { kind: 'dimension', type: 'time', title: '日期', description: '' } }, granularity: 'day', max_range_days: 90 },
    }}))
    const meta = await new OpenApiClient('tok').fetchFieldsMeta('shop_daily')
    expect(meta.primary_key).toBe('date_key')
    expect(meta.fields.date_key.title).toBe('日期')
  })

  it('fetchReportPage 保留 19 位大整数 id 不丢精度', async () => {
    // 注意：不能用 JSON.stringify({ item_id: 1234567890123456789 }) 构造 —— JS 数字字面量
    // 在源码解析阶段就已丢精度（1234567890123456789 -> 1234567890123456800），
    // 发生在 json-bigint 介入之前，与被测代码无关。这里直接拼接 JSON 文本保留原始精度。
    mockFetchOnce('{"code":0,"data":{"items":[{"item_id":1234567890123456789,"gmv":12.5}],"page":1,"page_size":100,"has_next":true}}')
    const page = await new OpenApiClient('tok').fetchReportPage('item_daily', '/open/v1/item/daily', {})
    expect(String(page.items[0].item_id)).toBe('1234567890123456789')
    expect(page.has_next).toBe(true)
  })

  it('fields-meta 进程内 TTL 缓存：连续两次 fetchFieldsMeta 只触发一次 fetch', async () => {
    // 用独立的模块实例隔离缓存状态（_fmCache 是模块级单例，避免被同文件其它用例的调用顺序污染）。
    vi.resetModules()
    const { OpenApiClient: FreshClient } = await import('./openApiClient')
    const spy = vi.fn(async () => ({
      ok: true, status: 200,
      text: async () => JSON.stringify({ code: 0, data: {
        shop_daily: { primary_key: 'date_key', defaults: [], fields: { date_key: { kind: 'dimension', type: 'time', title: '日期', description: '' } }, granularity: 'day', max_range_days: 90 },
      }}),
    }))
    vi.stubGlobal('fetch', spy as any)
    const client = new FreshClient('tok')
    await client.fetchFieldsMeta('shop_daily')
    await client.fetchFieldsMeta('shop_daily')
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('携带 Authorization Bearer 头', async () => {
    const spy = vi.fn(async () => ({ ok: true, status: 200, text: async () => '{"code":0,"data":{"items":[],"page":1,"page_size":100,"has_next":false}}' }))
    vi.stubGlobal('fetch', spy as any)
    await new OpenApiClient('secret-tok').fetchReportPage('shop_daily', '/open/v1/shop/daily', { page: '1' })
    const [, init] = spy.mock.calls[0] as unknown as [string, RequestInit]
    expect((init as any).headers.Authorization).toBe('Bearer secret-tok')
  })

  it('40301 余额不足：抛出友好文案「点数余额不足，请至名传云充值点数包」', async () => {
    mockFetchOnce(JSON.stringify({ code: 40301, message: '点数余额不足，请充值后再调用' }), false)
    await expect(new OpenApiClient('tok').fetchReportPage('item_daily', '/open/v1/item/daily', { page: '1' }))
      .rejects.toThrow('点数余额不足，请至名传云充值点数包')
  })

  it('其它 Open API 错误透传 message 字段（非 msg）', async () => {
    mockFetchOnce(JSON.stringify({ code: 40304, message: '店铺授权已过期，请到名传云重新授权' }), false)
    await expect(new OpenApiClient('tok').fetchReportPage('item_daily', '/open/v1/item/daily', { page: '1' }))
      .rejects.toThrow('店铺授权已过期，请到名传云重新授权')
  })
})
