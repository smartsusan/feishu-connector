import { describe, it, expect, vi } from 'vitest'
import request from 'supertest'

vi.mock('./openApiClient', async (orig) => {
  const mod = await orig() as any
  return { ...mod, OpenApiClient: class {
    async fetchFieldsMeta() {
      return { primary_key: 'date_key', defaults: [], granularity: 'day', max_range_days: 90, fields: {
        date_key: { kind: 'dimension', type: 'time', title: '日期', description: '' },
        gmv: { kind: 'measure', type: 'decimal', title: '成交额', description: '', format: 'money' },
      }}
    }
  }}
})

import { createApp } from './app'

describe('POST /api/table_meta', () => {
  it('返回表结构且 code=0', async () => {
    const res = await request(createApp()).post('/api/table_meta').send({
      config: { apiToken: 't', endpointKey: 'shop_daily', endpointPath: '/open/v1/shop/daily', selectedFields: ['gmv'] },
    })
    expect(res.status).toBe(200)
    expect(res.body.code).toBe(0)
    expect(res.body.data.fields[0].fieldId).toBe('date_key')
    expect(res.body.data.fields[0].isPrimary).toBe(true)
  })

  it('缺 apiToken 返回 code!=0', async () => {
    const res = await request(createApp()).post('/api/table_meta').send({ config: { endpointKey: 'shop_daily' } })
    expect(res.body.code).not.toBe(0)
  })

  it('传 endpointLabel 时 tableName 用 label 而非 endpointKey', async () => {
    const res = await request(createApp()).post('/api/table_meta').send({
      config: { apiToken: 't', endpointKey: 'shop_daily', endpointPath: '/open/v1/shop/daily', endpointLabel: '店铺日报', selectedFields: ['gmv'] },
    })
    expect(res.body.data.tableName).toBe('名传-店铺日报')
  })
})
