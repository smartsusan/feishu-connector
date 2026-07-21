import { describe, it, expect, vi } from 'vitest'

// taobao_campaign_daily 真实形状：primary_key='date_key'，required_fields=['store_id','cost','campaign_id']
// （cost 是 measure，campaign_id/store_id 是 dimension），fields 里另含易变描述属性
// display_status/campaign_name（dimension，但不是自然键成分——用户下次同步改状态/改名，
// 这两个值就会变）。回归点：primaryId 只应含稳定自然键（date_key/store_id/campaign_id），
// 不含 display_status/campaign_name；否则描述属性一变，飞书就把同一行当新行插入，行 id 不稳。
vi.mock('./openApiClient', async (orig) => {
  const mod = (await orig()) as any
  return {
    ...mod,
    OpenApiClient: class {
      async fetchFieldsMeta() {
        return {
          primary_key: 'date_key',
          defaults: ['cost', 'display_status', 'campaign_name'],
          granularity: 'day',
          max_range_days: 90,
          required_fields: ['store_id', 'cost', 'campaign_id'],
          fields: {
            date_key: { kind: 'dimension', type: 'time', title: '日期', description: '' },
            store_id: { kind: 'dimension', type: 'string', title: '店铺ID', description: '' },
            campaign_id: { kind: 'dimension', type: 'string', title: '计划ID', description: '' },
            display_status: { kind: 'dimension', type: 'string', title: '投放状态', description: '' },
            campaign_name: { kind: 'dimension', type: 'string', title: '计划名称', description: '' },
            cost: { kind: 'measure', type: 'decimal', title: '花费', description: '', format: 'money' },
          },
        }
      }
      async fetchReportPage() {
        return {
          items: [
            { date_key: '2026-07-15', store_id: 's1', campaign_id: 'camp-A', display_status: 'enable', campaign_name: '618大促', cost: '10' },
            // 同一逻辑行，下次同步 display_status/campaign_name 变了（用户暂停了计划、改了名）
            { date_key: '2026-07-15', store_id: 's1', campaign_id: 'camp-A', display_status: 'pause', campaign_name: '618大促-新', cost: '10' },
            { date_key: '2026-07-15', store_id: 's1', campaign_id: 'camp-B', display_status: 'enable', campaign_name: '双11', cost: '20' },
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

describe('handleRecords primaryId（回归守护：稳定自然键，非全部 dimension）', () => {
  it('同一 (date_key,store_id,campaign_id) 但 display_status/campaign_name 变化的两行，primaryId 必须相同', async () => {
    const res = await handleRecords(
      {
        apiToken: 't',
        endpointKey: 'taobao_campaign_daily',
        endpointPath: '/open/v1/taobao/campaign/daily',
        storeIds: [],
        itemIds: [],
        dateRangeDays: 30,
        selectedFields: ['campaign_id', 'display_status', 'campaign_name', 'cost'],
        eventType: 'PAID',
      },
      undefined,
    )
    const [rowA1, rowA2, rowB] = res.records
    expect(rowA1.primaryId).toBe(rowA2.primaryId)
    expect(rowA1.primaryId).not.toBe(rowB.primaryId)
  })

  it('不同 campaign_id 的行必须得到不同 primaryId，且各自含 campaign_id 值', async () => {
    const res = await handleRecords(
      {
        apiToken: 't',
        endpointKey: 'taobao_campaign_daily',
        endpointPath: '/open/v1/taobao/campaign/daily',
        storeIds: [],
        itemIds: [],
        dateRangeDays: 30,
        selectedFields: ['campaign_id', 'cost'],
        eventType: 'PAID',
      },
      undefined,
    )
    const [rowA1, , rowB] = res.records
    expect(rowA1.primaryId).toContain('camp-A')
    expect(rowB.primaryId).toContain('camp-B')
  })

  it('measure(cost) 不出现在 primaryId', async () => {
    const res = await handleRecords(
      {
        apiToken: 't',
        endpointKey: 'taobao_campaign_daily',
        endpointPath: '/open/v1/taobao/campaign/daily',
        storeIds: [],
        itemIds: [],
        dateRangeDays: 30,
        selectedFields: ['campaign_id', 'cost'],
        eventType: 'PAID',
      },
      undefined,
    )
    for (const r of res.records) {
      const parts = r.primaryId.split('|')
      expect(parts).not.toContain('10')
      expect(parts).not.toContain('20')
    }
  })
})
