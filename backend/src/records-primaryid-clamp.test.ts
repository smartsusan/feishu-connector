import { describe, it, expect, vi } from 'vitest'

// 回归点：飞书要求 primaryID 长度 1~100。含 cat_full_name（全类目路径）等长维度的端点，
// 自然键 `|` 拼串可能超 100 字符，飞书报 `primaryID length need between 1 and 100`。
// 修复后：超长时退化为稳定哈希（h_<sha1>，42 字符），同一自然键恒定映射同一 id、跨刷新稳定。
vi.mock('./openApiClient', async (orig) => {
  const mod = (await orig()) as any
  const longCat = '服饰内衣/女装/连衣裙/2026春夏新款/法式复古碎花裙/中长款过膝/收腰显瘦气质款/超长类目路径用于触发主键超长'
  return {
    ...mod,
    OpenApiClient: class {
      async fetchFieldsMeta() {
        return {
          primary_key: 'date_key',
          defaults: ['sales_amount'],
          granularity: 'day',
          max_range_days: 90,
          required_fields: ['store_id'],
          fields: {
            date_key: { kind: 'dimension', type: 'time', title: '日期', description: '' },
            store_id: { kind: 'dimension', type: 'string', title: '店铺ID', description: '' },
            cat_full_name: { kind: 'dimension', type: 'string', title: '类目全路径', description: '' },
            sales_amount: { kind: 'measure', type: 'decimal', title: '销售额', description: '', format: 'money' },
          },
        }
      }
      async fetchReportPage() {
        return {
          items: [
            { date_key: '2026-07-15', store_id: 's1', cat_full_name: longCat, sales_amount: '10' },
            // 同一自然键（值完全相同）→ 哈希后 primaryId 必须仍相同
            { date_key: '2026-07-15', store_id: 's1', cat_full_name: longCat, sales_amount: '20' },
            { date_key: '2026-07-15', store_id: 's1', cat_full_name: longCat + '-别的', sales_amount: '30' },
          ],
          page: 1,
          page_size: 3,
          has_next: false,
        }
      }
    },
  }
})

import { handleRecords } from './recordsHandler'

const cfg = {
  apiToken: 't',
  endpointKey: 'category_leaf_daily',
  endpointPath: '/open/v1/category/leaf/daily',
  storeIds: [],
  itemIds: [],
  dateRangeDays: 30,
  selectedFields: ['cat_full_name', 'sales_amount'],
  eventType: 'PAID' as const,
}

describe('handleRecords primaryId 长度钳制（回归守护：1~100）', () => {
  it('超长自然键退化为稳定哈希，长度在 1~100 之间', async () => {
    const res = await handleRecords(cfg, undefined)
    for (const r of res.records) {
      expect(r.primaryId.length).toBeGreaterThanOrEqual(1)
      expect(r.primaryId.length).toBeLessThanOrEqual(100)
      expect(r.primaryId).toMatch(/^h_[0-9a-f]{40}$/)
    }
  })

  it('相同自然键哈希一致、不同自然键哈希不同', async () => {
    const res = await handleRecords(cfg, undefined)
    const [a1, a2, b] = res.records
    expect(a1.primaryId).toBe(a2.primaryId)
    expect(a1.primaryId).not.toBe(b.primaryId)
  })
})
