import dayjs from 'dayjs'
import type { Granularity } from './dateRange'

// 与名传云飞书侧边栏（web/client feishu-extension/sync.ts）注入的两列对齐：
//   数据日期：DateTime 列，值=date_key 转当地零点毫秒，供时间分析/图表（Text 的 date_key 不行）。
//   统计周期：Text 列，标识聚合区间；day 不写、week/month 用行内 date_key 算、none 用同步区间。
// 用固定内部 fieldId（下划线前缀）避免与真实 apiKey 撞车。
export const DATA_DATE_FIELD_ID = '_data_date'
export const DATA_DATE_FIELD_NAME = '数据日期'
export const STAT_PERIOD_FIELD_ID = '_stat_period'
export const STAT_PERIOD_FIELD_NAME = '统计周期'
export const FEISHU_DATETIME_TYPE = 5 // 飞书多维表格字段类型：日期

/** date_key(YYYY-MM-DD) → 当地零点毫秒时间戳（飞书 DateTime 值）。非法日期返回 NaN。 */
export function dataDateMs(dateKey: string): number {
  return new Date(dateKey + 'T00:00:00').getTime()
}

/** 「统计周期」列取值。day→null（不写）；week→dateKey~+6d；month→月初~月末；none→dateFrom~dateTo。 */
export function computePeriodValue(
  dateKey: string,
  gran: Granularity,
  dateFrom?: string,
  dateTo?: string,
): string | null {
  if (gran === 'day') return null
  if (gran === 'none') return dateFrom && dateTo ? `${dateFrom} ~ ${dateTo}` : null
  const start = dayjs(dateKey)
  if (!start.isValid()) return null
  const end = gran === 'week' ? start.add(6, 'day') : start.endOf('month')
  return `${start.format('YYYY-MM-DD')} ~ ${end.format('YYYY-MM-DD')}`
}

/** date_from 所在 granularity 的首桶左边界（YYYY-MM-DD）。仅用于空 date_key 行兜底，避免写 Invalid Date。
 *  day→date_from 本身；week→回退本周周一（dayjs.day() 手算，避免引入 isoWeek 插件）；month→月初；none→空串。 */
export function firstBucketKey(from: string, gran: Granularity): string {
  if (gran === 'none') return ''
  let cur = dayjs(from)
  if (gran === 'week') cur = cur.subtract((cur.day() + 6) % 7, 'day')
  else if (gran === 'month') cur = cur.startOf('month')
  return cur.isValid() ? cur.format('YYYY-MM-DD') : ''
}
