import { describe, it, expect } from 'vitest'
import { computePeriodValue, dataDateMs, firstBucketKey } from './periodFields'

describe('computePeriodValue', () => {
  it('day 粒度不写此列，返回 null', () => {
    expect(computePeriodValue('2026-07-16', 'day')).toBeNull()
  })
  it('week: dateKey ~ dateKey+6 天', () => {
    expect(computePeriodValue('2026-07-13', 'week')).toBe('2026-07-13 ~ 2026-07-19')
  })
  it('month: 月初 ~ 月末', () => {
    expect(computePeriodValue('2026-07-01', 'month')).toBe('2026-07-01 ~ 2026-07-31')
  })
  it('none(summary): dateFrom ~ dateTo', () => {
    expect(computePeriodValue('', 'none', '2026-06-01', '2026-07-01')).toBe('2026-06-01 ~ 2026-07-01')
  })
  it('none 缺 from/to 返回 null', () => {
    expect(computePeriodValue('', 'none')).toBeNull()
  })
  it('非法 dateKey 返回 null（不写 Invalid Date）', () => {
    expect(computePeriodValue('', 'week')).toBeNull()
  })
})

describe('dataDateMs', () => {
  it('YYYY-MM-DD → 当地零点毫秒（与飞书 DateTime 一致）', () => {
    expect(dataDateMs('2026-07-16')).toBe(new Date('2026-07-16T00:00:00').getTime())
  })
})

describe('firstBucketKey', () => {
  it('day: date_from 本身', () => {
    expect(firstBucketKey('2026-07-14', 'day')).toBe('2026-07-14')
  })
  it('week: ≤from 的周一', () => {
    const k = firstBucketKey('2026-07-15', 'week')
    expect(new Date(k + 'T00:00:00').getDay()).toBe(1) // 周一
    expect(k <= '2026-07-15').toBe(true)
  })
  it('month: 月初', () => {
    expect(firstBucketKey('2026-06-15', 'month')).toBe('2026-06-01')
  })
  it('none: 空串', () => {
    expect(firstBucketKey('2026-06-15', 'none')).toBe('')
  })
})
