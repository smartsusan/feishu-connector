import dayjs, { Dayjs } from 'dayjs'

export type Granularity = 'day' | 'week' | 'month' | 'none'

/** 最近一个"已完整结束"的周（周一 → 周日，周日 ≤ 昨日）。 */
function getLastFullWeek(): [Dayjs, Dayjs] {
  const yesterday = dayjs().subtract(1, 'day').startOf('day')
  const dow = yesterday.day()
  const lastSunday = dow === 0 ? yesterday : yesterday.subtract(dow, 'day')
  return [lastSunday.subtract(6, 'day'), lastSunday]
}

/** 最近一个"已完整结束"的月（月初 → 月末，月末 ≤ 昨日）。 */
function getLastFullMonth(): [Dayjs, Dayjs] {
  const yesterday = dayjs().subtract(1, 'day').startOf('day')
  const lastMonthEnd = yesterday.date() === yesterday.daysInMonth()
    ? yesterday
    : yesterday.date(1).subtract(1, 'day')
  return [lastMonthEnd.date(1), lastMonthEnd]
}

function daysInclusive(from: Dayjs, to: Dayjs): number {
  return Math.round(to.diff(from, 'day', true)) + 1
}

/** 过去 N 天窗口 → {date_from,date_to}。
 *  day/none：终点默认=昨天（当日数据未完整，默认不含今日）；includeToday=true 时终点=今天。
 *    起点=终点-(N-1)天。
 *  week：终点=最后一个完整周的周日，起点=往前 ceil(N/7) 个完整周的周一（不受 includeToday 影响）。
 *  month：终点=最后一个完整自然月的月末，起点=往前 ceil(N/30) 个完整月的 1 号（不受 includeToday 影响）。
 *  maxRangeDays：week/month 向上取整对齐后跨度可能反超它（如 365 天=53 周=370 天），
 *  超出时把 from 往后推一个周期（保持周一/月初对齐），直到跨度 ≤ maxRangeDays。 */
export function computeDateRange(
  windowDays: number,
  granularity: Granularity = 'day',
  maxRangeDays?: number,
  includeToday = false,
): { date_from: string; date_to: string } {
  if (granularity === 'week') {
    const [, lastSunday] = getLastFullWeek()
    const weeks = Math.ceil(windowDays / 7)
    let start = lastSunday.subtract(6, 'day').subtract(weeks - 1, 'week')
    if (maxRangeDays) {
      while (daysInclusive(start, lastSunday) > maxRangeDays) start = start.add(1, 'week')
    }
    return { date_from: ymd(start), date_to: ymd(lastSunday) }
  }
  if (granularity === 'month') {
    const [, lastMonthEnd] = getLastFullMonth()
    const months = Math.ceil(windowDays / 30)
    let start = lastMonthEnd.date(1).subtract(months - 1, 'month')
    if (maxRangeDays) {
      while (daysInclusive(start, lastMonthEnd) > maxRangeDays) start = start.add(1, 'month')
    }
    return { date_from: ymd(start), date_to: ymd(lastMonthEnd) }
  }
  const today = new Date()
  const anchor = includeToday ? today : new Date(today.getTime() - 86400 * 1000)
  const start = new Date(anchor.getTime() - (windowDays - 1) * 86400 * 1000)
  return { date_from: ymd(start), date_to: ymd(anchor) }
}

function ymd(d: Date | Dayjs): string {
  const dj = dayjs.isDayjs(d) ? d : dayjs(d)
  return dj.format('YYYY-MM-DD')
}
