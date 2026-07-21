import { describe, it, expect } from 'vitest'
import { curatedDefaultFields } from './curatedDefaults'

describe('curatedDefaultFields（与侧边栏对齐的按 family 默认字段）', () => {
  it('shop 端点返回 shop 维度+指标，过滤掉不存在的 key', () => {
    const exist = ['date_key', 'store_id', 'store_name', 'paid_amount', 'net_profit', 'unknown_metric']
    const got = curatedDefaultFields('shop_daily', exist)
    expect(got).toContain('paid_amount')
    expect(got).toContain('net_profit')
    expect(got).toContain('store_name')
    expect(got).not.toContain('unknown_metric') // 不在期望清单
    // 维度在指标前（列顺序）
    expect(got.indexOf('store_id')).toBeLessThan(got.indexOf('paid_amount'))
  })

  it('sku 端点走 SKU 默认（sku_code 而非 item_id）', () => {
    const exist = ['sku_code', 'sku_name', 'inventory_value', 'paid_amount']
    const got = curatedDefaultFields('sku_daily', exist)
    expect(got).toContain('sku_code')
    expect(got).toContain('inventory_value')
  })

  it('taobao_campaign 走广告计划默认（cost/roi 等）', () => {
    const exist = ['date_key', 'campaign_id', 'campaign_name', 'cost', 'roi', 'item_count']
    const got = curatedDefaultFields('taobao_campaign_daily', exist)
    expect(got).toContain('campaign_id')
    expect(got).toContain('cost')
    expect(got).toContain('roi')
  })

  it('operation_performance / category 走 vitem 聚合指标', () => {
    const exist = ['date_key', 'op_manager', 'op_manager_name', 'net_profit', 'ad_roi', 'item_count']
    const got = curatedDefaultFields('operation_performance_daily', exist)
    expect(got).toContain('op_manager')
    expect(got).toContain('ad_roi')
    expect(got).toContain('item_count')
  })

  it('未知/商品端点回退商品默认（item_id/title）', () => {
    const exist = ['date_key', 'item_id', 'title', 'net_profit', 'ad_cost']
    const got = curatedDefaultFields('item_daily', exist)
    expect(got).toContain('item_id')
    expect(got).toContain('net_profit')
  })

  it('curated 全不命中时返回空（调用方回退后端 defaults）', () => {
    const got = curatedDefaultFields('shop_daily', ['totally_unrelated_col'])
    expect(got).toEqual([])
  })
})
