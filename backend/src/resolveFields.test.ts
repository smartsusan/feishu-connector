import { describe, it, expect } from 'vitest'
import { resolveSelectedFields, identifyingKeyFields } from './resolveFields'
import type { EndpointMeta } from './openApiClient'

describe('resolveSelectedFields', () => {
  const meta: EndpointMeta = {
    primary_key: 'store_id',
    defaults: ['gmv'],
    granularity: 'day',
    max_range_days: 90,
    required_fields: ['store_id', 'item_id', 'event_type'],
    fields: {
      store_id: { kind: 'dimension', type: 'string', title: '店铺ID', description: '' },
      item_id: { kind: 'dimension', type: 'string', title: '商品ID', description: '' },
      event_type: { kind: 'dimension', type: 'string', title: '口径', description: '' },
      gmv: { kind: 'measure', type: 'decimal', title: '成交额', description: '', format: 'money' },
    },
  }

  it('required_fields + primary_key 强制并入用户选中字段，required 在前，去重保序', () => {
    const out = resolveSelectedFields(meta, ['gmv'])
    expect(out).toEqual(['store_id', 'item_id', 'event_type', 'gmv'])
  })

  it('用户选中字段已含部分 required 时不重复', () => {
    const out = resolveSelectedFields(meta, ['item_id', 'gmv'])
    expect(out).toEqual(['store_id', 'item_id', 'event_type', 'gmv'])
  })

  it('selectedFields 为空时用 meta.defaults 兜底', () => {
    const out = resolveSelectedFields(meta, [])
    expect(out).toEqual(['store_id', 'item_id', 'event_type', 'gmv'])
  })

  it('meta 中不存在的字段被忽略', () => {
    const out = resolveSelectedFields(meta, ['gmv', 'unknown_field'])
    expect(out).not.toContain('unknown_field')
  })
})

describe('identifyingKeyFields', () => {
  it('sku_daily 形状（无 required_fields）：返回白名单里的 store_id/item_id/sku_id，不含 sku_qty/cost_price', () => {
    const skuMeta: EndpointMeta = {
      primary_key: null,
      defaults: ['sku_qty', 'cost_price', 'gmv'],
      granularity: 'day',
      max_range_days: 90,
      required_fields: [],
      fields: {
        store_id: { kind: 'dimension', type: 'string', title: '店铺ID', description: '' },
        item_id: { kind: 'dimension', type: 'string', title: '商品ID', description: '' },
        sku_id: { kind: 'dimension', type: 'string', title: 'SKU ID', description: '' },
        sku_qty: { kind: 'dimension', type: 'number', title: '库存', description: '' },
        cost_price: { kind: 'dimension', type: 'decimal', title: '成本价', description: '' },
        gmv: { kind: 'measure', type: 'decimal', title: '成交额', description: '', format: 'money' },
      },
    }
    const out = identifyingKeyFields(skuMeta)
    expect(out).toEqual(expect.arrayContaining(['store_id', 'item_id', 'sku_id']))
    expect(out).not.toContain('sku_qty')
    expect(out).not.toContain('cost_price')
  })

  it('campaign 形状：不含 measure(cost)，含 primary_key/required_fields 里的 dimension', () => {
    const campaignMeta: EndpointMeta = {
      primary_key: 'date_key',
      defaults: ['cost', 'display_status'],
      granularity: 'day',
      max_range_days: 90,
      required_fields: ['store_id', 'cost', 'campaign_id'],
      fields: {
        date_key: { kind: 'dimension', type: 'time', title: '日期', description: '' },
        store_id: { kind: 'dimension', type: 'string', title: '店铺ID', description: '' },
        campaign_id: { kind: 'dimension', type: 'string', title: '计划ID', description: '' },
        display_status: { kind: 'dimension', type: 'string', title: '投放状态', description: '' },
        cost: { kind: 'measure', type: 'decimal', title: '花费', description: '', format: 'money' },
      },
    }
    const out = identifyingKeyFields(campaignMeta)
    expect(out).toEqual(expect.arrayContaining(['date_key', 'store_id', 'campaign_id']))
    expect(out).not.toContain('cost')
    expect(out).not.toContain('display_status')
  })
})

describe('identifyingKeyFields 端点族主键覆盖', () => {
  const mk = (fieldKeys: string[]): EndpointMeta => ({
    primary_key: 'date_key', defaults: [], granularity: 'day', max_range_days: 90, required_fields: [],
    fields: Object.fromEntries(fieldKeys.map(k => [k, { kind: 'dimension', type: 'string', title: k, description: '' }])),
  })

  it('item_* → date_key/event_type/platform_type/store_id/item_id，去掉 cat_root_name/cat_full_name', () => {
    const meta = mk(['date_key', 'event_type', 'platform_type', 'store_id', 'item_id', 'cat_root_name', 'cat_full_name'])
    const out = identifyingKeyFields(meta, 'item_daily')
    expect(out).toEqual(['date_key', 'event_type', 'platform_type', 'store_id', 'item_id'])
  })

  it('item_summary → 无 date_key 时自动过滤', () => {
    const meta = mk(['event_type', 'platform_type', 'store_id', 'item_id', 'cat_full_name'])
    const out = identifyingKeyFields(meta, 'item_summary')
    expect(out).toEqual(['event_type', 'platform_type', 'store_id', 'item_id'])
  })

  it('sku_* 未覆盖，走白名单：含 store_id/item_id/sku_id/sku_code', () => {
    const meta = mk(['date_key', 'event_type', 'platform_type', 'store_id', 'item_id', 'sku_id', 'sku_code'])
    const out = identifyingKeyFields(meta, 'sku_weekly')
    expect(out).toEqual(expect.arrayContaining(['date_key', 'store_id', 'item_id', 'sku_id', 'sku_code']))
  })

  it('taobao_adgroup_* → date_key/store_id/campaign_id/adgroup_id，去掉 item_id/cat_*', () => {
    const meta = mk(['date_key', 'store_id', 'campaign_id', 'adgroup_id', 'item_id', 'cat_full_name', 'cat_root_name'])
    const out = identifyingKeyFields(meta, 'taobao_adgroup_monthly')
    expect(out).toEqual(['date_key', 'store_id', 'campaign_id', 'adgroup_id'])
  })

  it('未覆盖端点（category_leaf）仍走白名单，含 sale_status', () => {
    const meta = mk(['date_key', 'event_type', 'platform_type', 'store_id', 'op_manager', 'cat_root_name', 'cat_full_name', 'sale_status'])
    const out = identifyingKeyFields(meta, 'category_leaf_daily')
    expect(out).toEqual(expect.arrayContaining(['op_manager', 'cat_full_name', 'sale_status']))
  })
})
