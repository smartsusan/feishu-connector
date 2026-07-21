import crypto from 'crypto'
import { OpenApiClient } from './openApiClient'
import { buildTableFields, mapRowToRecord } from './fieldMap'
import { computeDateRange } from './dateRange'
import { resolveSelectedFields, identifyingKeyFields } from './resolveFields'
import {
  DATA_DATE_FIELD_ID, STAT_PERIOD_FIELD_ID,
  dataDateMs, computePeriodValue, firstBucketKey,
} from './periodFields'
import type { ConnectorConfig } from './config'

// 飞书要求 primaryID 长度 1~100，且按 UTF-8 字节计（一个中文=3 字节）：
// cat_full_name 全类目路径等含中文的自然键，30 多个字就破 100 字节。
// 超长时退化为稳定哈希：同一自然键恒定映射同一 id，跨刷新行 id 仍稳定、不重复。
function clampPrimaryId(raw: string): string {
  if (!raw.length) return raw // 空串交由上游兜底逻辑保证非空
  if (Buffer.byteLength(raw, 'utf8') <= 100) return raw
  return 'h_' + crypto.createHash('sha1').update(raw).digest('hex') // 42 字节，稳定唯一
}

export async function handleRecords(
  cfg: ConnectorConfig,
  pageToken: string | undefined,
): Promise<{ records: { primaryId: string; data: Record<string, unknown> }[]; nextPageToken: string; hasMore: boolean }> {
  const client = new OpenApiClient(cfg.apiToken)
  const meta = await client.fetchFieldsMeta(cfg.endpointKey)
  const selected = resolveSelectedFields(meta, cfg.selectedFields, cfg.endpointKey)
  const fields = buildTableFields(meta, selected)

  const page = pageToken ? Number(pageToken) : 1
  const days = Math.min(Math.max(1, cfg.dateRangeDays), meta.max_range_days || cfg.dateRangeDays)
  const { date_from, date_to } = computeDateRange(days, meta.granularity, meta.max_range_days, cfg.includeToday)
  const params: Record<string, string> = {
    page: String(page),
    date_from,
    date_to,
    event_type: cfg.eventType, // cube 端点（taobao_* 等）schema 非 strict 会自动 strip，多传也安全
    fields: selected.join(','),
  }
  if (cfg.storeIds.length) params.store_id = cfg.storeIds.join(',')
  // item_id 仅对单品跟踪(_tracked)端点作过滤条件（服务端必填）；非 tracked 端点即便 cfg 残留 itemIds
  // （历史脏配置：先配跟踪、切商品日报未清）也不带，否则商品日报被误过滤成只查那几个单品。
  if (cfg.itemIds.length && cfg.endpointKey.endsWith('_tracked')) params.item_id = cfg.itemIds.join(',')

  const pageResp = await client.fetchReportPage(cfg.endpointKey, cfg.endpointPath, params)

  // primaryId = 稳定自然键（primary_key/required_fields/白名单里的 dimension）值按序 join。
  // 刻意不用 selected 里全部 dimension：像 sku_qty/display_status/title 这类易变描述属性
  // 下次同步值一变，primaryId 就变，飞书会把它当新行，行 id 不稳。
  const keyFields = identifyingKeyFields(meta, cfg.endpointKey)
  // meta.granularity 运行时若缺失（开放 API 未返回，无 schema 校验）兜底为 day，避免 undefined 落入 month 分支。
  const gran = meta.granularity ?? 'day'
  // 空 date_key 行（如淘宝广告当期无指标维度行）兜底用本次首个分桶键，避免写 Invalid Date。
  const firstKey = firstBucketKey(date_from, gran)
  const records = pageResp.items.map((row, idx) => {
    const rec = mapRowToRecord(row, fields, r => {
      const parts = keyFields.filter(k => r[k] !== undefined && r[k] !== null).map(k => String(r[k]))
      // 兜底：端点无稳定自然键维度时（极罕见）退化为分页坐标，随分页漂移，不保证跨刷新稳定。
      return clampPrimaryId(parts.length ? parts.join('|') : `${page}:${idx}`)
    })
    // 附加列（与 buildTableFields 声明的 _data_date / _stat_period 对应）：
    const dateKey = meta.primary_key ? String(row[meta.primary_key] ?? '') : ''
    const eff = dateKey || (gran !== 'none' ? firstKey : '')
    if (gran !== 'none' && eff) {
      const ms = dataDateMs(eff)
      if (Number.isFinite(ms)) rec.data[DATA_DATE_FIELD_ID] = ms
    }
    if (gran !== 'day') {
      const period = computePeriodValue(eff, gran, date_from, date_to)
      if (period) rec.data[STAT_PERIOD_FIELD_ID] = period
    }
    return rec
  })
  return {
    records,
    hasMore: pageResp.has_next,
    nextPageToken: pageResp.has_next ? String(page + 1) : '',
  }
}
