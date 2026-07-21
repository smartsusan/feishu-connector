import { describe, it, expect } from 'vitest'
import { buildConfig } from './configModel'

describe('buildConfig', () => {
  it('组装出后端需要的 config（含 endpointPath/endpointLabel/itemIds/eventType）', () => {
    const cfg = buildConfig({
      apiToken: 'mc_live_x',
      endpoint: { key: 'shop_daily', label: '店铺日报', granularity: 'day', path: '/open/v1/shop/daily' },
      storeIds: ['s1', 's2'], itemIds: ['i1', 'i2'], dateRangeDays: 30, selectedFields: ['gmv'], eventType: 'PAID', includeToday: false,
    })
    expect(cfg.endpointKey).toBe('shop_daily')
    expect(cfg.endpointPath).toBe('/open/v1/shop/daily')
    expect(cfg.endpointLabel).toBe('店铺日报')
    expect(cfg.storeIds).toEqual(['s1', 's2'])
    expect(cfg.itemIds).toEqual(['i1', 'i2'])
    expect(cfg.eventType).toBe('PAID')
    expect(cfg.includeToday).toBe(false)
  })
  it('includeToday 透传', () => {
    const cfg = buildConfig({
      apiToken: 'x', endpoint: { key: 'shop_daily', label: 'x', granularity: 'day', path: '/p' },
      storeIds: [], itemIds: [], dateRangeDays: 30, selectedFields: [], eventType: 'PAID', includeToday: true,
    })
    expect(cfg.includeToday).toBe(true)
  })
  it('缺 apiToken 抛错', () => {
    expect(() => buildConfig({ apiToken: '', endpoint: null as any, storeIds: [], itemIds: [], dateRangeDays: 30, selectedFields: [], eventType: 'PAID', includeToday: false })).toThrow()
  })
})
