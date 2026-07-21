import { describe, it, expect, vi } from 'vitest'
import request from 'supertest'

const capturedParams: Record<string, string>[] = []

vi.mock('./openApiClient', async (orig) => {
  const mod = await orig() as any
  return { ...mod, OpenApiClient: class {
    async fetchFieldsMeta() {
      return { primary_key: 'date_key', defaults: ['gmv'], granularity: 'day', max_range_days: 90, fields: {
        date_key: { kind: 'dimension', type: 'time', title: '日期', description: '' },
        item_id: { kind: 'dimension', type: 'string', title: '商品ID', description: '' },
        gmv: { kind: 'measure', type: 'decimal', title: '成交额', description: '', format: 'money' },
      }}
    }
    async fetchReportPage(_k: string, _p: string, params: Record<string,string>) {
      capturedParams.push(params)
      const page = Number(params.page ?? '1')
      if (page === 1) return { items: [{ date_key: '2026-07-15', item_id: '1234567890123456789', gmv: '12.5' }], page: 1, page_size: 1, has_next: true }
      return { items: [{ date_key: '2026-07-16', item_id: '999', gmv: '3' }], page: 2, page_size: 1, has_next: false }
    }
  }}
})

import { createApp } from './app'

describe('POST /api/records', () => {
  it('首页返回 hasMore + nextPageToken=2，大整数保精度', async () => {
    const res = await request(createApp()).post('/api/records').send({
      config: { apiToken: 't', endpointKey: 'item_daily', endpointPath: '/open/v1/item/daily', selectedFields: ['item_id','gmv'] },
    })
    expect(res.body.code).toBe(0)
    expect(res.body.data.hasMore).toBe(true)
    expect(res.body.data.nextPageToken).toBe('2')
    expect(res.body.data.records[0].data.item_id).toBe('1234567890123456789')
    expect(res.body.data.records[0].data.gmv).toBe(12.5)
    expect(res.body.data.records[0].primaryId).toContain('1234567890123456789')
  })

  it('末页 hasMore=false 且 nextPageToken 空', async () => {
    const res = await request(createApp()).post('/api/records').send({
      config: { apiToken: 't', endpointKey: 'item_daily', endpointPath: '/open/v1/item/daily', selectedFields: ['item_id','gmv'] },
      pageToken: '2',
    })
    expect(res.body.data.hasMore).toBe(false)
    expect(res.body.data.nextPageToken).toBe('')
  })

  it('契约：请求 Open API 时带上必填的 date_from/date_to/event_type/fields，并透传 store_id', async () => {
    capturedParams.length = 0
    await request(createApp()).post('/api/records').send({
      config: {
        apiToken: 't', endpointKey: 'item_daily', endpointPath: '/open/v1/item/daily',
        selectedFields: ['item_id', 'gmv'], storeIds: ['s1', 's2'], eventType: 'PAID',
      },
    })
    expect(capturedParams.length).toBeGreaterThan(0)
    const params = capturedParams[0]
    expect(params.event_type).toBe('PAID')
    expect(params.date_from).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(params.date_to).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(params.fields.split(',')).toEqual(expect.arrayContaining(['item_id', 'gmv']))
    expect(params.store_id).toBe('s1,s2')
  })

  it('游标读取容错：body.pageToken 缺失时回退读 body.nextPageToken', async () => {
    const res = await request(createApp()).post('/api/records').send({
      config: { apiToken: 't', endpointKey: 'item_daily', endpointPath: '/open/v1/item/daily', selectedFields: ['item_id', 'gmv'] },
      nextPageToken: '2',
    })
    expect(res.body.data.hasMore).toBe(false)
  })

  it('tracked 端点透传 itemIds 为 item_id 参数', async () => {
    capturedParams.length = 0
    await request(createApp()).post('/api/records').send({
      config: {
        apiToken: 't', endpointKey: 'item_daily_tracked', endpointPath: '/open/v1/item/daily-tracked',
        selectedFields: ['item_id', 'gmv'], itemIds: ['1', '2'],
      },
    })
    expect(capturedParams[0].item_id).toBe('1,2')
  })

  it('非 tracked 端点即便残留 itemIds 也不带 item_id（切端点 bug 防御）', async () => {
    capturedParams.length = 0
    await request(createApp()).post('/api/records').send({
      config: {
        apiToken: 't', endpointKey: 'item_daily', endpointPath: '/open/v1/item/daily',
        selectedFields: ['item_id', 'gmv'], itemIds: ['1', '2'],
      },
    })
    expect(capturedParams[0].item_id).toBeUndefined()
  })

  it('day 端点注入「数据日期」DateTime(毫秒)，不注入「统计周期」', async () => {
    const res = await request(createApp()).post('/api/records').send({
      config: { apiToken: 't', endpointKey: 'item_daily', endpointPath: '/open/v1/item/daily', selectedFields: ['item_id', 'gmv'] },
    })
    const data = res.body.data.records[0].data
    expect(data._data_date).toBe(new Date('2026-07-15T00:00:00').getTime()) // date_key=2026-07-15
    expect(data._stat_period).toBeUndefined() // day 粒度不写统计周期
  })
})
