// 前端覆盖的默认勾选字段，与飞书侧边栏插件（web/client/src/feishu-extension/App.tsx）保持一致。
// 后端 fields-meta 也带 defaults，但那是保底精简集；产品上希望连接器初始勾选与 BI 常用列对齐，
// 所以这里按 family 维护一套更丰富的默认清单。维度在前、指标在后 —— 数组顺序即写入飞书表的列顺序。
// 端点间字段集有差异（如 summary 端点没 date_key / ad_pv），不存在的 key 会被自动过滤掉。

const SHOP_DIMS = ['date_key', 'event_type', 'platform_type', 'store_id', 'store_name']
const SHOP_METRICS = [
  'paid_amount', 'paid_units', 'trade_count',
  'total_refund_amt', 'total_success_refund_amt',
  'pre_ship_refund_amt', 'post_ship_refund_amt',
  'ad_cost', 'ad_click', 'ad_pv', 'ad_roi',
  'gross_sales', 'net_sales',
  'gross_profit', 'net_profit', 'net_profit_margin',
]
const ITEM_DIMS = [
  'date_key', 'event_type', 'platform_type',
  'store_id', 'store_name',
  'item_id', 'title', 'outer_id',
  'cat_root_name', 'cat_full_name', 'created',
]
const ITEM_METRICS = [
  'total_goods_cost',
  'gross_sales', 'net_sales',
  'net_profit', 'net_profit_margin',
  'ad_cost', 'total_refund_amt',
  'paid_amount', 'trade_count',
  'excluded_amount', 'excluded_trade_count',
  'pre_ship_refund_rate', 'post_ship_refund_rate',
  'ad_direct_trade_amt', 'ad_trade_ratio',
  'net_sales_ad_ratio', 'gross_sales_ad_ratio',
  'gross_profit', 'gross_profit_margin',
  'ad_trade_amt', 'ad_acos', 'ad_roi',
  'bill_cost', 'bill_income', 'total_custom_cost',
  'bill_cost_by_billing',
]
const SKU_DIMS = [
  'sku_code', 'sku_name', 'outer_id',
  'sku_qty', 'cost_price', 'weight', 'volume', 'is_combine', 'created',
]
const SKU_METRICS = [
  'paid_amount', 'paid_units', 'trade_count',
  'excluded_amount', 'excluded_trade_count',
  'paid_store_names',
  'total_refund_amt',
  'pre_ship_refund_rate', 'return_refund_rate', 'post_ship_refund_only_rate',
  'net_sales_ad_ratio', 'gross_sales_ad_ratio',
  'net_sales', 'net_profit', 'net_profit_margin',
  'ad_cost', 'total_goods_cost', 'bill_cost',
  'inventory_value',
]
const TB_CAMPAIGN_DIMS = ['date_key', 'store_id', 'campaign_id', 'campaign_name', 'campaign_biz_code', 'display_status']
const TB_CAMPAIGN_METRICS = [
  'cost', 'pv', 'click', 'ctr', 'cpc',
  'alipay_trade_amt', 'alipay_trade_num', 'roi',
  'cart_num', 'col_num', 'item_count',
]
const TB_ADGROUP_DIMS = [
  'date_key', 'store_id', 'store_name', 'campaign_id', 'campaign_name',
  'adgroup_id', 'material_name', 'item_id', 'title',
  'campaign_biz_code', 'display_status',
]
const TB_ADGROUP_METRICS = [
  'cost', 'pv', 'click', 'ctr', 'cpc',
  'alipay_trade_amt', 'alipay_trade_num', 'roi',
  'cart_num', 'col_num',
]
const TB_GUANGHE_DIMS = ['report_date', 'store_id', 'content_id', 'content_name', 'product_id']
const TB_GUANGHE_METRICS = [
  'play_user_cnt', 'play_cnt', 'complete_play_rate',
  'interaction_user_cnt', 'like_user_cnt', 'share_user_cnt',
  'item_guide_click_user_cnt', 'grass_pay_user_cnt',
  'grass_pay_order_cnt', 'grass_pay_amt',
]
// 运营绩效 / 品类同源 vitem，指标列一致，只是聚合维度不同。
const VITEM_AGG_METRICS = [
  'item_count',
  'paid_amount', 'trade_count',
  'net_sales', 'net_profit', 'net_profit_margin',
  'ad_cost', 'ad_roi', 'total_refund_amt',
]
const OP_PERF_DIMS = ['date_key', 'event_type', 'op_manager', 'op_manager_name']
const CAT_LEAF_DIMS = ['date_key', 'event_type', 'cat_full_name']
const CAT_ROOT_DIMS = ['date_key', 'event_type', 'cat_root_name']

/** 按 endpoint key 前缀归类（与 endpointGroups.ts 的 familyOf 同规则），返回该 family 的期望默认字段。 */
function wantedFor(endpointKey: string): string[] {
  if (endpointKey.startsWith('shop_')) return [...SHOP_DIMS, ...SHOP_METRICS]
  if (endpointKey.startsWith('sku_')) return [...SKU_DIMS, ...SKU_METRICS]
  if (endpointKey.startsWith('operation_performance_')) return [...OP_PERF_DIMS, ...VITEM_AGG_METRICS]
  if (endpointKey.startsWith('category_leaf_')) return [...CAT_LEAF_DIMS, ...VITEM_AGG_METRICS]
  if (endpointKey.startsWith('category_root_')) return [...CAT_ROOT_DIMS, ...VITEM_AGG_METRICS]
  if (endpointKey.startsWith('taobao_campaign_')) return [...TB_CAMPAIGN_DIMS, ...TB_CAMPAIGN_METRICS]
  if (endpointKey.startsWith('taobao_adgroup_')) return [...TB_ADGROUP_DIMS, ...TB_ADGROUP_METRICS]
  if (endpointKey.startsWith('taobao_guanghe')) return [...TB_GUANGHE_DIMS, ...TB_GUANGHE_METRICS]
  return [...ITEM_DIMS, ...ITEM_METRICS] // 商品 / 单品跟踪等其余端点走商品默认
}

/** 端点的 curated 默认字段（过滤掉当前端点不存在的 key）。全不存在时返回 []（调用方回退后端 defaults）。 */
export function curatedDefaultFields(endpointKey: string, fieldKeys: Iterable<string>): string[] {
  const exist = fieldKeys instanceof Set ? fieldKeys : new Set(fieldKeys)
  return wantedFor(endpointKey).filter(k => exist.has(k))
}
