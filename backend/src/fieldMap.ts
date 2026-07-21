import type { EndpointMeta, FieldMeta } from './openApiClient'
import {
  DATA_DATE_FIELD_ID, DATA_DATE_FIELD_NAME,
  STAT_PERIOD_FIELD_ID, STAT_PERIOD_FIELD_NAME, FEISHU_DATETIME_TYPE,
} from './periodFields'

export type GenericType = 'text' | 'number' | 'currency' | 'url'

const URL_API_KEYS = new Set<string>(['pic_url']) // 对照 extensions-shared 补全

export function inferGenericType(meta: FieldMeta, apiKey?: string): GenericType {
  if (apiKey && URL_API_KEYS.has(apiKey)) return 'url'
  if (meta.kind === 'dimension') return 'text'
  if (meta.kind === 'measure' && meta.type === 'string') return 'text'
  if (meta.format === 'money') return 'currency'
  return 'number'
}

export function genericToFeishuFieldType(g: GenericType): number {
  switch (g) {
    case 'text': return 1
    case 'number': return 2
    case 'currency': return 8
    case 'url': return 10
  }
}

/** cube meta.format → 飞书数字字段 formatter（与侧边栏 numberFormatterFor 对齐，取值即 SDK
 *  NumberFormatter 枚举字符串）。percent 的 cube 值域 0~1，飞书 "0.00%" 会自动 ×100 显示，
 *  故 records 不做换算。返回 null = 不显式设 formatter，沿用飞书默认（如 time_hms 秒数按数字显示）。 */
export function numberFormatterFor(format: string | undefined): string | null {
  switch (format) {
    case 'percent': return '0.00%'
    case 'int': return '0'
    case 'decimal(2)': return '0.00'
    case 'decimal(4)': return '0.0000'
    default: return null
  }
}

export interface FeishuField {
  fieldId: string
  fieldName: string
  fieldType: number
  isPrimary: boolean
  property?: Record<string, unknown>
}

export function buildTableFields(meta: EndpointMeta, selectedApiKeys: string[]): FeishuField[] {
  const primaryKey = meta.primary_key
  const ordered = primaryKey
    ? [primaryKey, ...selectedApiKeys.filter(k => k !== primaryKey)]
    : [...selectedApiKeys]
  const out: FeishuField[] = []
  for (const apiKey of ordered) {
    const m = meta.fields[apiKey]
    if (!m) continue
    const g = inferGenericType(m, apiKey)
    const field: FeishuField = {
      fieldId: apiKey,
      fieldName: m.title || apiKey,
      fieldType: genericToFeishuFieldType(g),
      isPrimary: primaryKey !== null && apiKey === primaryKey,
    }
    // 飞书货币字段 formatter 必须是 Excel 风格数字格式串（如 #,##0.00）；'0.00' 会被飞书拒（parse property failed）
    if (g === 'currency') {
      field.property = { formatter: '#,##0.00', currencyCode: 'CNY' }
    } else if (g === 'number') {
      // 数字字段按 cube meta.format 设格式：percent→百分比、int→整数、decimal(n)→n 位小数
      const fmt = numberFormatterFor(m.format)
      if (fmt) field.property = { formatter: fmt }
    }
    out.push(field)
  }
  // primary_key 为 null 的 summary 端点没有天然主键：飞书要求恰有一个 isPrimary 字段，退化用第一个字段兜底。
  if (out.length && !out.some(f => f.isPrimary)) out[0].isPrimary = true
  // 追加名传云侧边栏同款附加列（紧贴主键/首列之后，值由 recordsHandler 注入）：
  //   数据日期 DateTime（非 summary）、统计周期 Text（非 day）。附加列恒非主键，不参与 primaryId。
  const metaCols: FeishuField[] = []
  if (meta.granularity !== 'none') {
    metaCols.push({ fieldId: DATA_DATE_FIELD_ID, fieldName: DATA_DATE_FIELD_NAME, fieldType: FEISHU_DATETIME_TYPE, isPrimary: false })
  }
  if (meta.granularity !== 'day') {
    metaCols.push({ fieldId: STAT_PERIOD_FIELD_ID, fieldName: STAT_PERIOD_FIELD_NAME, fieldType: 1, isPrimary: false })
  }
  if (metaCols.length) out.splice(Math.min(1, out.length), 0, ...metaCols)
  return out
}

/** 一行数据 → 飞书 record。text/url 保字符串，number/currency 转 Number。 */
export function mapRowToRecord(
  row: Record<string, unknown>,
  fields: FeishuField[],
  primaryKeyBuilder: (row: Record<string, unknown>) => string,
): { primaryId: string; data: Record<string, unknown> } {
  const data: Record<string, unknown> = {}
  for (const f of fields) {
    const raw = row[f.fieldId]
    if (raw === undefined || raw === null) continue
    if (f.fieldType === 2 || f.fieldType === 8) {
      data[f.fieldId] = Number(raw)
    } else if (f.fieldType === 10) {
      data[f.fieldId] = { text: String(raw), link: String(raw) }
    } else {
      data[f.fieldId] = String(raw) // text，含大整数 id 保精度
    }
  }
  return { primaryId: primaryKeyBuilder(row), data }
}
