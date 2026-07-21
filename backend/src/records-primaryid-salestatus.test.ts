import { describe, it, expect, vi } from 'vitest'

// 回归点：vitem 系聚合报表（operation_performance / category_leaf / category_root）按 sale_status
// （在售/仓库）分桶。真实数据实测（36 端点全量拉数跑碰撞检测）发现：同一
// (date_key, event_type, platform_type, store_id, op_manager, cat_root_name, cat_full_name)
// 下，在售行与仓库行是两条独立记录，但旧白名单没含 sale_status → 撞同一 primaryId → 同步互相覆盖丢数据。
// 修复：sale_status 纳入 STABLE_ID_FIELDS。此测试守护「两行 sale_status 不同 → primaryId 必须不同」。
vi.mock('./openApiClient', async (orig) => {
  const mod = (await orig()) as any
  return {
    ...mod,
    OpenApiClient: class {
      async fetchFieldsMeta() {
        return {
          primary_key: 'date_key',
          defaults: ['net_profit'],
          granularity: 'day',
          max_range_days: 90,
          required_fields: ['store_id'],
          fields: {
            date_key: { kind: 'dimension', type: 'time', title: '日期键', description: '' },
            event_type: { kind: 'dimension', type: 'string', title: '事件类型', description: '' },
            platform_type: { kind: 'dimension', type: 'string', title: '平台类型', description: '' },
            store_id: { kind: 'dimension', type: 'string', title: '店铺ID', description: '' },
            op_manager: { kind: 'dimension', type: 'string', title: '运营ID', description: '' },
            cat_root_name: { kind: 'dimension', type: 'string', title: '一级类目', description: '' },
            cat_full_name: { kind: 'dimension', type: 'string', title: '全类目名称', description: '' },
            sale_status: { kind: 'dimension', type: 'string', title: '在售状态', description: '' },
            net_profit: { kind: 'measure', type: 'decimal', title: '净利润', description: '', format: 'money' },
          },
        }
      }
      async fetchReportPage() {
        // 类目名保持短 ASCII，避免 join 超 100 字节触发 primaryId 哈希（哈希后断言看不到 sale_status 子串）。
        const common = {
          date_key: '2026-06-18', event_type: 'PAID', platform_type: 'taobao',
          store_id: 's1', op_manager: 'opX', cat_root_name: 'catR',
          cat_full_name: 'catR/leaf',
        }
        return {
          items: [
            { ...common, sale_status: '在售', net_profit: '100' },
            { ...common, sale_status: '仓库', net_profit: '5' }, // 同类目同运营同日，仅在售状态不同
          ],
          page: 1, page_size: 2, has_next: false,
        }
      }
    },
  }
})

import { handleRecords } from './recordsHandler'

describe('handleRecords primaryId 含 sale_status（回归守护：在售/仓库不撞键）', () => {
  it('同类目同运营同日、sale_status 不同的两行，primaryId 必须不同', async () => {
    const res = await handleRecords(
      {
        apiToken: 't',
        endpointKey: 'category_leaf_daily',
        endpointPath: '/open/v1/category-leaf/daily',
        storeIds: [],
        itemIds: [],
        dateRangeDays: 30,
        selectedFields: ['sale_status', 'net_profit'],
        eventType: 'PAID' as const,
      },
      undefined,
    )
    expect(res.records).toHaveLength(2)
    const [a, b] = res.records
    expect(a.primaryId).not.toBe(b.primaryId)
    expect(a.primaryId).toContain('在售')
    expect(b.primaryId).toContain('仓库')
  })
})
