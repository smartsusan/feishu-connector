import { describe, it, expect } from 'vitest'
import { inferGenericType, genericToFeishuFieldType, buildTableFields, mapRowToRecord } from './fieldMap'

describe('inferGenericType', () => {
  it('dimension → text', () => {
    expect(inferGenericType({ kind: 'dimension', type: 'string', title: '', description: '' }, 'store_id')).toBe('text')
  })
  it('money measure → currency', () => {
    expect(inferGenericType({ kind: 'measure', type: 'decimal', title: '', description: '', format: 'money' }, 'gmv')).toBe('currency')
  })
  it('普通 measure → number', () => {
    expect(inferGenericType({ kind: 'measure', type: 'int', title: '', description: '' }, 'orders')).toBe('number')
  })
  it('pic_url → url', () => {
    expect(inferGenericType({ kind: 'dimension', type: 'string', title: '', description: '' }, 'pic_url')).toBe('url')
  })
})

describe('genericToFeishuFieldType', () => {
  it('映射到飞书枚举', () => {
    expect(genericToFeishuFieldType('text')).toBe(1)
    expect(genericToFeishuFieldType('number')).toBe(2)
    expect(genericToFeishuFieldType('currency')).toBe(8)
    expect(genericToFeishuFieldType('url')).toBe(10)
  })
})

describe('buildTableFields', () => {
  const meta = {
    primary_key: 'date_key', defaults: [], granularity: 'day' as const, max_range_days: 90,
    fields: {
      date_key: { kind: 'dimension' as const, type: 'time', title: '日期', description: '' },
      gmv: { kind: 'measure' as const, type: 'decimal', title: '成交额', description: '', format: 'money' },
      item_id: { kind: 'dimension' as const, type: 'string', title: '商品ID', description: '' },
    },
  }
  it('主键排首位且 isPrimary=true', () => {
    const fields = buildTableFields(meta, ['gmv', 'item_id'])
    expect(fields[0].fieldId).toBe('date_key')
    expect(fields[0].isPrimary).toBe(true)
    expect(fields.find(f => f.fieldId === 'gmv')!.fieldType).toBe(8)
    expect(fields.find(f => f.fieldId === 'item_id')!.fieldType).toBe(1)
    // 货币 formatter 必须是 Excel 风格串，'0.00' 会被飞书拒（parse property failed）
    expect(fields.find(f => f.fieldId === 'gmv')!.property).toEqual({ formatter: '#,##0.00', currencyCode: 'CNY' })
  })

  it('primary_key=null 的 summary 端点仍恰有一个 isPrimary=true（退化用第一个字段）', () => {
    const summaryMeta = { ...meta, primary_key: null }
    const fields = buildTableFields(summaryMeta, ['item_id', 'gmv'])
    expect(fields.filter(f => f.isPrimary)).toHaveLength(1)
    expect(fields[0].isPrimary).toBe(true)
    expect(fields[0].fieldId).toBe('item_id')
  })

  it('数字字段按 cube meta.format 设 formatter：percent/int/decimal(2)/decimal(4)', () => {
    const fmtMeta = {
      primary_key: 'date_key', defaults: [], granularity: 'day' as const, max_range_days: 90,
      fields: {
        date_key: { kind: 'dimension' as const, type: 'time', title: '日期', description: '' },
        net_profit_margin: { kind: 'measure' as const, type: 'decimal', title: '净利率', description: '', format: 'percent' },
        trade_count: { kind: 'measure' as const, type: 'int', title: '订单数', description: '', format: 'int' },
        ad_roi: { kind: 'measure' as const, type: 'decimal', title: 'ROI', description: '', format: 'decimal(2)' },
        rate4: { kind: 'measure' as const, type: 'decimal', title: '四位小数', description: '', format: 'decimal(4)' },
        secs: { kind: 'measure' as const, type: 'int', title: '时长', description: '', format: 'time_hms' },
      },
    }
    const fields = buildTableFields(fmtMeta, ['net_profit_margin', 'trade_count', 'ad_roi', 'rate4', 'secs'])
    const byId = Object.fromEntries(fields.map(f => [f.fieldId, f]))
    expect(byId.net_profit_margin.fieldType).toBe(2)
    expect(byId.net_profit_margin.property).toEqual({ formatter: '0.00%' })
    expect(byId.trade_count.property).toEqual({ formatter: '0' })
    expect(byId.ad_roi.property).toEqual({ formatter: '0.00' })
    expect(byId.rate4.property).toEqual({ formatter: '0.0000' })
    // time_hms / 未知 format：不显式设 formatter，沿用飞书默认
    expect(byId.secs.property).toBeUndefined()
  })

  it('按 granularity 追加 数据日期(DateTime)/统计周期(Text) 列', () => {
    // day：有数据日期(5)、无统计周期
    const dayFields = buildTableFields(meta, ['gmv'])
    expect(dayFields.find(f => f.fieldId === '_data_date')?.fieldType).toBe(5)
    expect(dayFields.find(f => f.fieldId === '_data_date')?.isPrimary).toBe(false)
    expect(dayFields.find(f => f.fieldId === '_stat_period')).toBeUndefined()
    // week：两列都有（统计周期=Text 1）
    const weekFields = buildTableFields({ ...meta, granularity: 'week' as const }, ['gmv'])
    expect(weekFields.find(f => f.fieldId === '_data_date')?.fieldType).toBe(5)
    expect(weekFields.find(f => f.fieldId === '_stat_period')?.fieldType).toBe(1)
    // none(summary)：无数据日期、有统计周期；且仍恰一个 isPrimary（不落到附加列）
    const sumFields = buildTableFields({ ...meta, granularity: 'none' as const, primary_key: null }, ['gmv', 'item_id'])
    expect(sumFields.find(f => f.fieldId === '_data_date')).toBeUndefined()
    expect(sumFields.find(f => f.fieldId === '_stat_period')?.fieldType).toBe(1)
    expect(sumFields.filter(f => f.isPrimary)).toHaveLength(1)
    expect(sumFields.find(f => f.isPrimary)?.fieldId).not.toBe('_stat_period')
  })
})

describe('mapRowToRecord', () => {
  const fields = [
    { fieldId: 'item_id', fieldName: '商品ID', fieldType: 1, isPrimary: false },
    { fieldId: 'gmv', fieldName: '成交额', fieldType: 8, isPrimary: false },
  ]
  it('大整数 id 保字符串，货币转数字，primaryId 由 builder 生成', () => {
    const rec = mapRowToRecord(
      { item_id: '1234567890123456789', gmv: '12.5', date_key: '2026-07-15', store_id: 's1' },
      fields,
      r => `${r.date_key}|${r.store_id}|${r.item_id}`,
    )
    expect(rec.data.item_id).toBe('1234567890123456789')
    expect(rec.data.gmv).toBe(12.5)
    expect(rec.primaryId).toBe('2026-07-15|s1|1234567890123456789')
  })
})
