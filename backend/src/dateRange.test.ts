import { describe, it, expect } from 'vitest'
import { computeDateRange } from './dateRange'

function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

describe('computeDateRange', () => {
  it('day/none：默认终点=昨天（不含今日），起点=昨天-(N-1)天', () => {
    const { date_from, date_to } = computeDateRange(7, 'day')
    const from = parseYmd(date_from)
    const to = parseYmd(date_to)
    const diffDays = Math.round((to.getTime() - from.getTime()) / 86400000)
    expect(diffDays).toBe(6)
    const today = new Date()
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
    expect(date_to).toBe(`${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`)
  })

  it('day/none：includeToday=true 时终点=今天', () => {
    const { date_to } = computeDateRange(7, 'day', undefined, true)
    const today = new Date()
    expect(date_to).toBe(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`)
  })

  it('week：date_from 是周一，date_to 是周日', () => {
    const { date_from, date_to } = computeDateRange(14, 'week')
    expect(parseYmd(date_from).getDay()).toBe(1)
    expect(parseYmd(date_to).getDay()).toBe(0)
  })

  it('month：date_from 是 1 号，date_to 是月末', () => {
    const { date_from, date_to } = computeDateRange(60, 'month')
    const from = parseYmd(date_from)
    const to = parseYmd(date_to)
    expect(from.getDate()).toBe(1)
    const nextDay = new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1)
    expect(nextDay.getDate()).toBe(1) // to 是月末 => 加一天进下个月的 1 号
  })

  it('week 跨度覆盖 ceil(N/7) 个完整周', () => {
    const { date_from, date_to } = computeDateRange(10, 'week') // ceil(10/7)=2 周
    const from = parseYmd(date_from)
    const to = parseYmd(date_to)
    const diffDays = Math.round((to.getTime() - from.getTime()) / 86400000)
    expect(diffDays).toBe(13) // 2 周 = 14 天窗口，首尾相差 13 天
  })

  it('week + maxRangeDays：对齐后跨度不得反超 maxRangeDays，仍保持周一/周日边界', () => {
    // ceil(365/7)=53 周 = 371 天(diffDays=370) > 365，必须收窄直到 daysInclusive<=365
    const { date_from, date_to } = computeDateRange(365, 'week', 365)
    const from = parseYmd(date_from)
    const to = parseYmd(date_to)
    const daysInclusive = Math.round((to.getTime() - from.getTime()) / 86400000) + 1
    expect(daysInclusive).toBeLessThanOrEqual(365)
    expect(from.getDay()).toBe(1) // 仍是周一
    expect(to.getDay()).toBe(0) // 仍是周日
  })

  it('month + maxRangeDays：对齐后跨度不得反超 maxRangeDays，仍是 1 号到月末', () => {
    // ceil(365/30)=13 个月，通常 > 365 天，必须收窄
    const { date_from, date_to } = computeDateRange(365, 'month', 365)
    const from = parseYmd(date_from)
    const to = parseYmd(date_to)
    const daysInclusive = Math.round((to.getTime() - from.getTime()) / 86400000) + 1
    expect(daysInclusive).toBeLessThanOrEqual(365)
    expect(from.getDate()).toBe(1)
    const nextDay = new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1)
    expect(nextDay.getDate()).toBe(1) // to 仍是月末
  })
})
