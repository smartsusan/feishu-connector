import type { EndpointMeta } from './openApiClient'

/** 稳定实体标识维度白名单：这些是各端点的自然键成分（id/日期/口径维度），
 *  刻意排除易变描述属性（title/name/status/qty/price/stock/outer_id/store_name 等）。
 *  新增端点若有新 id 维度需在此登记。数据依据见 review：fields.generated.json 各端点维度。 */
export const STABLE_ID_FIELDS = new Set<string>([
  'date_key', 'report_date', 'event_type', 'platform_type',
  'store_id', 'item_id', 'sku_id', 'sku_code',
  'campaign_id', 'adgroup_id', 'content_id',
  'op_manager', 'cat_full_name', 'cat_root_name',
  // 在售/仓库：vitem 系聚合报表（运营绩效/叶子·一级类目）按此分桶，是真实分组维度，
  // 漏它会让「同类目同运营同日」的在售行与仓库行撞同一 primaryId → 同步互相覆盖丢数据。
  // 实测证据：36 端点全量拉数跑碰撞检测，唯一碰撞源即此字段（见 records-primaryid-salestatus.test.ts）。
  // 注意与 campaign 的 display_status（投放状态，易变属性）区分——后者刻意不入键。
  'sale_status',
])

/** 按端点族显式指定主键，覆盖白名单推断。用于「白名单会纳入实为 1:1 属性的维度、
 *  导致主键过细」的端点：商品去掉类目名、广告单元归到计划+单元。
 *  命中后仅保留该端点实际存在的 dimension（summary 端点无 date_key 会被自动过滤）。
 *  未列入的端点仍走白名单推断：其中 SKU 端点白名单结果即
 *  date_key+event_type+platform_type+store_id+item_id+sku_id+sku_code（符合预期，无需覆盖）；
 *  店铺/类目/运营绩效/广告计划/内容作品等同理。
 *  改动依据：实测新键在真实数据 0 碰撞。 */
const PRIMARY_KEY_OVERRIDES: Array<{ test: RegExp; fields: string[] }> = [
  { test: /^item_/, fields: ['date_key', 'event_type', 'platform_type', 'store_id', 'item_id'] },
  { test: /^taobao_adgroup_/, fields: ['date_key', 'store_id', 'campaign_id', 'adgroup_id'] },
]

/** 端点的稳定自然键字段（dimension 且 是主键/必需/白名单，或命中端点族覆盖）。
 *  用于强制并入 selected + 拼 primaryId。endpointKey 缺省时退化为纯白名单推断（向后兼容）。 */
export function identifyingKeyFields(meta: EndpointMeta, endpointKey?: string): string[] {
  const override = endpointKey ? PRIMARY_KEY_OVERRIDES.find(o => o.test.test(endpointKey)) : undefined
  if (override) {
    return override.fields.filter(k => meta.fields[k]?.kind === 'dimension')
  }
  const req = meta.required_fields ?? []
  return Object.keys(meta.fields).filter(k => {
    const f = meta.fields[k]
    if (!f || f.kind !== 'dimension') return false   // 过滤 measure（如 required_fields 里的 cost）
    return k === meta.primary_key || req.includes(k) || STABLE_ID_FIELDS.has(k)
  })
}

/** 用户选中字段 ∪ identifyingKeyFields(meta)，去重、保序（稳定自然键在前）。
 *  强制并入稳定自然键维度（而非全部 required_fields，因为 required_fields 可能含 measure，
 *  且并入的目的是保证 primaryId 可稳定拼出，非 identifying 的 required measure 无需强制入选）。 */
export function resolveSelectedFields(meta: EndpointMeta, selectedFields: string[], endpointKey?: string): string[] {
  const base = selectedFields.length ? selectedFields : meta.defaults
  const forced = [
    ...(meta.primary_key ? [meta.primary_key] : []),
    ...(meta.required_fields ?? []),
    ...identifyingKeyFields(meta, endpointKey),
  ]
  const seen = new Set<string>()
  const out: string[] = []
  for (const k of [...forced, ...base]) {
    if (!seen.has(k) && meta.fields[k]) { seen.add(k); out.push(k) }
  }
  return out
}
