import { describe, it, expect } from 'vitest'
import { parseConfig, extractPageToken } from './config'

// 飞书 data_connector 请求体形状（结构取自真机联调，值为测试占位）：
// body = { params: "<json>", context: "<json>" }
// params = { datasourceConfig: "<json>", pageToken?: ... }
// datasourceConfig = 用户配置对象
function feishuBody(config: Record<string, unknown>, extraParams: Record<string, unknown> = {}) {
  return {
    params: JSON.stringify({ datasourceConfig: JSON.stringify(config), ...extraParams }),
    context: JSON.stringify({ type: 'script', tenantKey: 'test_tenant_key' }),
  }
}

const REAL_CONFIG = {
  apiToken: 'mc_live_TESTONLY_0000000000000000000000',
  endpointKey: 'shop_daily',
  endpointPath: '/open/v1/shop/daily',
  endpointLabel: '店铺日报',
  storeIds: [],
  itemIds: [],
  dateRangeDays: 30,
  selectedFields: [],
  eventType: 'PAID',
}

describe('parseConfig', () => {
  it('解析飞书双层 JSON 结构（params.datasourceConfig）', () => {
    const cfg = parseConfig(feishuBody(REAL_CONFIG))
    expect(cfg.apiToken).toBe('mc_live_TESTONLY_0000000000000000000000')
    expect(cfg.endpointKey).toBe('shop_daily')
    expect(cfg.endpointPath).toBe('/open/v1/shop/daily')
    expect(cfg.endpointLabel).toBe('店铺日报')
    expect(cfg.eventType).toBe('PAID')
    expect(cfg.dateRangeDays).toBe(30)
  })

  it('兼容 body.config 回退（本地/单测直传）', () => {
    const cfg = parseConfig({ config: { apiToken: 't', endpointKey: 'item_daily', endpointPath: '/open/v1/item/daily' } })
    expect(cfg.endpointKey).toBe('item_daily')
  })

  it('飞书结构缺 apiToken 抛错', () => {
    const bad = { ...REAL_CONFIG, apiToken: '' }
    expect(() => parseConfig(feishuBody(bad))).toThrow(/apiToken/)
  })

  it('itemIds 支持数组或逗号串', () => {
    expect(parseConfig(feishuBody({ ...REAL_CONFIG, itemIds: ['1', '2'] })).itemIds).toEqual(['1', '2'])
    expect(parseConfig(feishuBody({ ...REAL_CONFIG, itemIds: '3, 4' })).itemIds).toEqual(['3', '4'])
  })
})

describe('extractPageToken', () => {
  it('从飞书 params 取 pageToken', () => {
    expect(extractPageToken(feishuBody(REAL_CONFIG, { pageToken: '2' }))).toBe('2')
  })
  it('无游标返回 undefined', () => {
    expect(extractPageToken(feishuBody(REAL_CONFIG))).toBeUndefined()
  })
  it('回退 body 顶层 pageToken', () => {
    expect(extractPageToken({ pageToken: '3' })).toBe('3')
  })
})
