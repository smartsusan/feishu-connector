import { describe, it, expect, vi } from 'vitest'

// sku_daily 走白名单推断，主键 = date_key+event_type+platform_type+store_id+item_id+sku_id+sku_code。
// store_id/item_id/sku_id/sku_code 是白名单自然键；sku_qty(库存)/cost_price(成本价) 是易变描述属性
// ——同一 sku 下次同步库存/成本变了不应换行 id。
vi.mock('./openApiClient', async (orig) => {
  const mod = (await orig()) as any
  return {
    ...mod,
    OpenApiClient: class {
      async fetchFieldsMeta() {
        return {
          primary_key: 'date_key',
          defaults: ['sku_qty', 'cost_price', 'gmv'],
          granularity: 'day',
          max_range_days: 90,
          required_fields: [],
          fields: {
            date_key: { kind: 'dimension', type: 'time', title: '日期键', description: '' },
            event_type: { kind: 'dimension', type: 'string', title: '事件类型', description: '' },
            platform_type: { kind: 'dimension', type: 'string', title: '平台类型', description: '' },
            store_id: { kind: 'dimension', type: 'string', title: '店铺ID', description: '' },
            item_id: { kind: 'dimension', type: 'string', title: '商品ID', description: '' },
            sku_id: { kind: 'dimension', type: 'string', title: 'SKU ID', description: '' },
            sku_code: { kind: 'dimension', type: 'string', title: 'SKU编码', description: '' },
            sku_qty: { kind: 'dimension', type: 'number', title: '库存', description: '' },
            cost_price: { kind: 'dimension', type: 'decimal', title: '成本价', description: '' },
            gmv: { kind: 'measure', type: 'decimal', title: '成交额', description: '', format: 'money' },
          },
        }
      }
      async fetchReportPage() {
        return {
          items: [
            { date_key: '2026-07-15', event_type: 'PAID', platform_type: 'taobao', store_id: 's1', item_id: 'i1', sku_id: 'sku1', sku_code: 'CODE-A', sku_qty: '100', cost_price: '9.9', gmv: '1000' },
          ],
          page: 1,
          page_size: 1,
          has_next: false,
        }
      }
    },
  }
})

import { handleRecords } from './recordsHandler'

describe('handleRecords primaryId（sku_daily：白名单自然键）', () => {
  it('primaryId 含 store_id/item_id/sku_id/sku_code，不含易变 sku_qty/cost_price', async () => {
    const res = await handleRecords(
      {
        apiToken: 't',
        endpointKey: 'sku_daily',
        endpointPath: '/open/v1/item/sku/daily',
        storeIds: [],
        itemIds: [],
        dateRangeDays: 30,
        selectedFields: ['sku_qty', 'cost_price', 'gmv'],
        eventType: 'PAID',
      },
      undefined,
    )
    const parts = res.records[0].primaryId.split('|')
    expect(parts).toContain('s1')       // store_id
    expect(parts).toContain('i1')       // item_id
    expect(parts).toContain('sku1')     // sku_id
    expect(parts).toContain('CODE-A')   // sku_code
    expect(parts).not.toContain('100')  // 库存（易变，不入键）
    expect(parts).not.toContain('9.9')  // 成本价（易变，不入键）
  })
})
