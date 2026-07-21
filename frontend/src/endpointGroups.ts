import type { ReportEndpoint } from './configModel'

// 数据源按「主题 family」分组、组内列粒度，参考侧边栏插件 extensions-shared/endpointGroups.ts。
type Family =
  | 'shop' | 'item' | 'tracked' | 'sku' | 'operation_performance'
  | 'category_leaf' | 'category_root' | 'taobao_campaign' | 'taobao_adgroup' | 'taobao_guanghe'

function familyOf(key: string): Family {
  if (key.startsWith('shop_')) return 'shop'
  if (/_tracked$/.test(key)) return 'tracked'
  if (key.startsWith('sku_')) return 'sku'
  if (key.startsWith('operation_performance_')) return 'operation_performance'
  if (key.startsWith('category_leaf_')) return 'category_leaf'
  if (key.startsWith('category_root_')) return 'category_root'
  if (key.startsWith('taobao_campaign_')) return 'taobao_campaign'
  if (key.startsWith('taobao_adgroup_')) return 'taobao_adgroup'
  if (key.startsWith('taobao_guanghe')) return 'taobao_guanghe'
  return 'item'
}

const FAMILY_ORDER: Family[] = [
  'shop', 'item', 'tracked', 'sku', 'operation_performance',
  'category_leaf', 'category_root', 'taobao_campaign', 'taobao_adgroup', 'taobao_guanghe',
]
const FAMILY_LABEL: Record<Family, string> = {
  shop: '店铺', item: '商品', tracked: '单品跟踪', sku: '产品（SKU）', operation_performance: '运营绩效',
  category_leaf: '叶子类目', category_root: '一级类目',
  taobao_campaign: '淘宝广告计划', taobao_adgroup: '淘宝广告单元', taobao_guanghe: '淘宝内容作品',
}
const GRAN_SHORT: Record<string, string> = { day: '日报', week: '周报', month: '月报', none: '汇总' }

export interface EndpointOption { value: string; label: string; short: string }
export interface GroupedOption { label: string; options: EndpointOption[] }

/** 把扁平的 report-endpoints 组织成 antd 分组 Select 的 options。 */
export function buildGroupedOptions(endpoints: ReportEndpoint[]): GroupedOption[] {
  const byFam = new Map<Family, ReportEndpoint[]>()
  for (const e of endpoints) {
    const f = familyOf(e.key)
    if (!byFam.has(f)) byFam.set(f, [])
    byFam.get(f)!.push(e)
  }
  const groups: GroupedOption[] = []
  for (const fam of FAMILY_ORDER) {
    const eps = byFam.get(fam)
    if (!eps?.length) continue
    groups.push({
      label: FAMILY_LABEL[fam],
      options: eps.map(e => ({ value: e.key, label: e.label, short: GRAN_SHORT[e.granularity] ?? e.label })),
    })
  }
  return groups
}
