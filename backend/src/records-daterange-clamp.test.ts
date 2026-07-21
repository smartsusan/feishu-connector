import { describe, it, expect, vi } from 'vitest'

const capturedParams: Record<string, string>[] = []

// meta.max_range_days=31，cfg.dateRangeDays=90：请求 Open API 时跨度必须被夹到 <=31 天，不能直接透传 90。
vi.mock('./openApiClient', async (orig) => {
  const mod = (await orig()) as any
  return {
    ...mod,
    OpenApiClient: class {
      async fetchFieldsMeta() {
        return {
          primary_key: 'date_key',
          defaults: ['gmv'],
          granularity: 'day',
          max_range_days: 31,
          fields: {
            date_key: { kind: 'dimension', type: 'time', title: '日期', description: '' },
            gmv: { kind: 'measure', type: 'decimal', title: '成交额', description: '', format: 'money' },
          },
        }
      }
      async fetchReportPage(_k: string, _p: string, params: Record<string, string>) {
        capturedParams.push(params)
        return { items: [], page: 1, page_size: 0, has_next: false }
      }
    },
  }
})

import { handleRecords } from './recordsHandler'

describe('handleRecords 日期跨度夹取（F4）', () => {
  it('cfg.dateRangeDays=90 但 meta.max_range_days=31 时，实际请求跨度不超过 31 天', async () => {
    capturedParams.length = 0
    await handleRecords(
      {
        apiToken: 't',
        endpointKey: 'shop_daily',
        endpointPath: '/open/v1/shop/daily',
        storeIds: [],
        itemIds: [],
        dateRangeDays: 90,
        selectedFields: ['gmv'],
        eventType: 'PAID',
      },
      undefined,
    )
    const { date_from, date_to } = capturedParams[0]
    const from = new Date(date_from)
    const to = new Date(date_to)
    const spanDays = Math.round((to.getTime() - from.getTime()) / 86400000) + 1
    expect(spanDays).toBeLessThanOrEqual(31)
  })
})
