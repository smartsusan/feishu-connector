import { useState, useEffect, useRef, useMemo, type ReactNode } from 'react'
import { bitable } from '@lark-base-open/connector-api'
import { Button, Form, Input, Select, InputNumber, Checkbox, Tag, Tooltip, Alert, Space, Modal, message } from 'antd'
import { CopyOutlined, SnippetsOutlined, KeyOutlined, DatabaseOutlined, ControlOutlined, ProfileOutlined, CheckCircleFilled } from '@ant-design/icons'
import { buildConfig, type ReportEndpoint, type EventType } from './configModel'
import { fetchReportEndpoints, fetchStores, fetchFieldsMeta } from './openApi'
import { buildGroupedOptions } from './endpointGroups'
import { selectedTitlesToText, parseTitlesToApiKeys, writeClipboard, readClipboard } from './fieldClipboard'
import { curatedDefaultFields } from './curatedDefaults'

interface FieldMeta { kind: 'dimension' | 'measure'; title: string; group?: string; sort?: number }
interface EndpointMeta {
  primary_key: string | null
  defaults: string[]
  fields: Record<string, FieldMeta>
  granularity?: 'day' | 'week' | 'month' | 'none'
  max_range_days: number
  required_fields?: string[]
}

const uniq = (arr: string[]) => Array.from(new Set(arr))

export default function App() {
  const [token, setToken] = useState('')
  const [endpoints, setEndpoints] = useState<ReportEndpoint[]>([])
  const [endpointKey, setEndpointKey] = useState<string | undefined>(undefined)
  const [reg, setReg] = useState<Record<string, EndpointMeta>>({})
  const [stores, setStores] = useState<any[]>([])
  const [storeIds, setStoreIds] = useState<string[]>([])
  const [itemIds, setItemIds] = useState('')
  const [selectedFields, setSelectedFields] = useState<string[]>([])
  const [dateRangeDays, setDateRangeDays] = useState(30)
  const [includeToday, setIncludeToday] = useState(false)
  const [eventType, setEventType] = useState<EventType>('PAID')
  const [metaLoading, setMetaLoading] = useState(false)
  const [metaError, setMetaError] = useState<string | null>(null)
  const [fieldKw, setFieldKw] = useState('')
  const [activeSection, setActiveSection] = useState<'account' | 'source' | 'params' | 'fields'>('account')

  const seq = useRef(0)
  const pending = useRef<any>(null) // 待回填的已存配置（等 token 加载完 reg 后应用）

  // 粘贴 token 后自动加载（500ms 防抖 + seq 防竞态），无需点按钮。
  const loadAll = async (tok: string) => {
    const s = ++seq.current
    setMetaLoading(true); setMetaError(null)
    try {
      const [eps, st, r] = await Promise.all([fetchReportEndpoints(tok), fetchStores(tok), fetchFieldsMeta(tok)])
      if (s !== seq.current) return
      setEndpoints(eps); setStores(st); setReg(r)
      const pend = pending.current
      if (pend) {
        setEndpointKey(pend.endpointKey)
        setSelectedFields(
          Array.isArray(pend.selectedFields) && pend.selectedFields.length
            ? pend.selectedFields.map(String)
            : defaultFieldsFor(pend.endpointKey, r[pend.endpointKey]),
        )
        pending.current = null
        setActiveSection('fields') // 回填已配置连接器：直达字段设置
      } else {
        setActiveSection(prev => (prev === 'account' ? 'source' : prev)) // 首配加载完自动进数据源选择
      }
    } catch (e: any) {
      if (s === seq.current) setMetaError(String(e?.message ?? e))
    } finally {
      if (s === seq.current) setMetaLoading(false)
    }
  }

  useEffect(() => {
    const tok = token.trim()
    if (!tok) return
    const t = setTimeout(() => loadAll(tok), 500)
    return () => clearTimeout(t)
  }, [token])

  // 打开已配置连接器时回填上次配置。
  useEffect(() => {
    bitable.getConfig().then((cfg: any) => {
      if (!cfg?.apiToken) return
      pending.current = cfg
      setToken(cfg.apiToken)
      if (cfg.dateRangeDays != null) setDateRangeDays(Number(cfg.dateRangeDays))
      if (cfg.includeToday != null) setIncludeToday(Boolean(cfg.includeToday))
      if (cfg.eventType) setEventType(cfg.eventType)
      if (Array.isArray(cfg.storeIds)) setStoreIds(cfg.storeIds.map(String))
      if (Array.isArray(cfg.itemIds)) setItemIds(cfg.itemIds.join(','))
    }).catch(() => { /* 首配无 config */ })
  }, [])

  const groupedOptions = useMemo(() => buildGroupedOptions(endpoints), [endpoints])
  const endpoint = endpoints.find(e => e.key === endpointKey) ?? null
  const meta: EndpointMeta | undefined = endpointKey ? reg[endpointKey] : undefined
  const isTracked = /_tracked$/.test(endpointKey ?? '')

  // 必选：primary_key + required_fields（跟踪端点强制加 item_id）。这些恒勾且禁用取消。
  const forced = useMemo(() => {
    if (!meta) return []
    const req = meta.required_fields ?? []
    const withItem = isTracked && !req.includes('item_id') ? ['item_id', ...req] : req
    return uniq([...(meta.primary_key ? [meta.primary_key] : []), ...withItem])
  }, [meta, isTracked])

  // 维度置顶（保后端原序）、指标按 group→sort 排。
  const orderedFields = useMemo(() => {
    if (!meta) return [] as { apiKey: string; m: FieldMeta }[]
    const f = meta.fields
    const keys = Object.keys(f)
    const dims = keys.filter(k => f[k].kind === 'dimension')
    const measures = keys.filter(k => f[k].kind === 'measure').sort((a, b) => {
      const ga = f[a].group ?? '', gb = f[b].group ?? ''
      if (ga !== gb) return ga < gb ? -1 : 1
      const sa = f[a].sort ?? Number.MAX_SAFE_INTEGER, sb = f[b].sort ?? Number.MAX_SAFE_INTEGER
      return sa !== sb ? sa - sb : (a < b ? -1 : 1)
    })
    return [...dims, ...measures].map(k => ({ apiKey: k, m: f[k] }))
  }, [meta])

  const visibleFields = useMemo(() => {
    const kw = fieldKw.trim().toLowerCase()
    if (!kw) return orderedFields
    return orderedFields.filter(({ apiKey, m }) => apiKey.toLowerCase().includes(kw) || (m.title ?? '').toLowerCase().includes(kw))
  }, [orderedFields, fieldKw])

  // 默认勾选字段：优先用与侧边栏对齐的 curated 清单（按 family），curated 全不命中时回退后端 defaults。
  // 恒并入 primary_key + required_fields（同步必需），维度/curated 顺序在前以决定飞书表列顺序。
  // key 显式传入（不读 endpointKey state）——onPickEndpoint 里 setEndpointKey 尚未生效。
  function curatedFor(key: string | undefined, m?: EndpointMeta): string[] {
    if (!m || !key) return []
    const curated = curatedDefaultFields(key, Object.keys(m.fields))
    return curated.length ? curated : (m.defaults ?? [])
  }
  function defaultFieldsFor(key: string | undefined, m?: EndpointMeta): string[] {
    if (!m || !key) return []
    const req = m.required_fields ?? []
    const f = [...(m.primary_key ? [m.primary_key] : []), ...req, ...curatedFor(key, m)]
    return uniq(f.filter(k => k in m.fields))
  }
  // 「默认」Tag 依据 curated 清单（含回退），而非后端保底 defaults。
  const curatedSet = useMemo(() => new Set(curatedFor(endpointKey, meta)), [endpointKey, meta])

  const onPickEndpoint = (key: string) => {
    setEndpointKey(key)
    setFieldKw('')
    setSelectedFields(defaultFieldsFor(key, reg[key]))
  }
  const toggleField = (apiKey: string, checked: boolean) => {
    if (forced.includes(apiKey)) return // 必选不可取消
    setSelectedFields(prev => checked ? uniq([...prev, apiKey]) : prev.filter(k => k !== apiKey))
  }

  // 复制/粘贴已选字段（中文名，每行一个）。
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const allFieldsFlat = useMemo(() => orderedFields.map(({ apiKey, m }) => ({ apiKey, title: m.title || apiKey })), [orderedFields])
  const handleCopy = async () => {
    const text = selectedTitlesToText(uniq([...forced, ...selectedFields]), allFieldsFlat)
    if (!text) { message.info('当前没有已选字段'); return }
    if (await writeClipboard(text)) message.success(`已复制 ${text.split('\n').length} 个字段`)
    else message.error('复制失败，请手动选择复制')
  }
  const applyPasted = (text: string): boolean => {
    const titleToKey = new Map(allFieldsFlat.map(f => [f.title, f.apiKey] as const))
    const { apiKeys, matchedCount, unmatched } = parseTitlesToApiKeys(text, titleToKey)
    if (matchedCount === 0) { message.warning('未识别到任何字段，请检查内容'); return false }
    setSelectedFields(uniq([...forced, ...apiKeys]))
    const segs = [`已勾选 ${matchedCount} 个字段`]
    if (unmatched.length) segs.push(`${unmatched.length} 个未识别：${unmatched.slice(0, 3).join('、')}${unmatched.length > 3 ? ' 等' : ''}`)
    message.success(segs.join('；'))
    return true
  }
  const handlePaste = async () => {
    const text = await readClipboard()
    if (text == null) { setPasteText(''); setPasteOpen(true); return } // 限权 → 手动粘贴框兜底
    applyPasted(text)
  }

  const onSave = async () => {
    try {
      // item_id 仅对单品跟踪(_tracked)端点有意义；切到非跟踪端点(如商品日报)时即便输入框残留也不带，
      // 否则会把商品日报误过滤成只查那几个单品（切端点 bug）。
      const itemIdList = isTracked ? itemIds.split(',').map(s => s.trim()).filter(Boolean) : []
      const selected = uniq([...forced, ...selectedFields]) // 保证必选一定带上
      const cfg = buildConfig({ apiToken: token, endpoint, storeIds, itemIds: itemIdList, dateRangeDays, selectedFields: selected, eventType, includeToday })
      await bitable.saveConfigAndGoNext(cfg as any)
    } catch (e: any) { message.error(String(e?.message ?? e)) }
  }

  const selectedCount = uniq([...forced, ...selectedFields]).length
  const tokenOk = Boolean(token && !metaError && endpoints.length)

  // 选完 token 自动跳到数据源、选完数据源自动跳到参数，减少点击。
  const onPickEndpointNav = (key: string) => { onPickEndpoint(key); setActiveSection('params') }

  const NAV: Array<{ key: typeof activeSection; label: string; icon: ReactNode; done: boolean }> = [
    { key: 'account', label: '账号设置', icon: <KeyOutlined />, done: tokenOk },
    { key: 'source', label: '数据源选择', icon: <DatabaseOutlined />, done: Boolean(endpoint) },
    { key: 'params', label: '参数设置', icon: <ControlOutlined />, done: Boolean(endpoint) },
    { key: 'fields', label: '字段设置', icon: <ProfileOutlined />, done: Boolean(endpoint) && selectedCount > 0 },
  ]

  const needEndpointHint = (
    <Alert type="info" showIcon message="请先在「账号设置」填写 Token 并在「数据源选择」选择一个数据源" />
  )

  // 向导式前进：非末步「下一步」进入下一分区；末步（字段设置）才提交给飞书（saveConfigAndGoNext）。
  const SECTION_ORDER = ['account', 'source', 'params', 'fields'] as const
  const secIdx = SECTION_ORDER.indexOf(activeSection)
  const isLastSection = activeSection === 'fields'
  const canProceed = activeSection === 'account' ? tokenOk : Boolean(endpoint)
  const goNext = () => { if (isLastSection) { onSave(); return } setActiveSection(SECTION_ORDER[secIdx + 1]) }
  const goPrev = () => { if (secIdx > 0) setActiveSection(SECTION_ORDER[secIdx - 1]) }

  return (
    <div style={{ display: 'flex', height: '100vh', minHeight: 520, fontSize: 13, color: '#1f2329', background: '#fff' }}>
      {/* 左侧导航 */}
      <div style={{ width: 200, flexShrink: 0, borderRight: '1px solid #eef0f2', padding: '16px 10px', background: '#fafbfc' }}>
        {NAV.map(item => {
          const active = activeSection === item.key
          return (
            <div key={item.key} onClick={() => setActiveSection(item.key)}
              style={{
                display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px', marginBottom: 4,
                borderRadius: 6, cursor: 'pointer', fontWeight: active ? 600 : 400,
                color: active ? '#2b5aed' : '#1f2329', background: active ? '#eef1fd' : 'transparent',
              }}>
              <span style={{ fontSize: 15, opacity: 0.85 }}>{item.icon}</span>
              <span style={{ flex: 1 }}>{item.label}</span>
              {item.done && <CheckCircleFilled style={{ color: '#34c759', fontSize: 13 }} />}
            </div>
          )
        })}
      </div>

      {/* 右侧内容 + 底部操作条 */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <div style={{ flex: 1, overflow: 'auto', padding: '20px 28px' }}>
          {activeSection === 'account' && (
            <Form layout="vertical" style={{ maxWidth: 560 }}>
              <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 16 }}>账号设置</div>
              <Alert type="info" showIcon style={{ marginBottom: 20 }}
                message="使用前请先在名传云完成准备"
                description={
                  <div style={{ fontSize: 12.5, lineHeight: 1.9 }}>
                    <div>1. 注册并登录 <a href="https://e.chachazhan.com" target="_blank" rel="noreferrer">名传云 e.chachazhan.com</a>。</div>
                    <div>2. 在名传云绑定并授权需要同步的电商店铺，授权后方可同步该店数据；店铺首次授权后需在授权页点击「同步」，约 1 小时后才会产出数据。</div>
                    <div>3. 在「个人中心 → 开放API → API Token」创建 Token，粘贴到下方即可自动加载数据源。</div>
                  </div>
                } />
              <Form.Item label="名传云 API Token" required
                help={metaLoading ? '加载中…' : metaError ? undefined : tokenOk ? '已加载报表与字段' : '粘贴后自动加载'}
                validateStatus={metaError ? 'error' : undefined}>
                <Input.Password value={token} onChange={e => setToken(e.target.value)} placeholder="mc_live_..." />
                {metaError && <Alert type="error" showIcon style={{ marginTop: 8 }} message={metaError}
                  action={<Button size="small" onClick={() => loadAll(token.trim())}>重试</Button>} />}
              </Form.Item>
            </Form>
          )}

          {activeSection === 'source' && (
            <Form layout="vertical" style={{ maxWidth: 520 }}>
              <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 16 }}>数据源选择</div>
              {!tokenOk ? <Alert type="info" showIcon message="请先在「账号设置」填写 Token" /> : (
                <Form.Item label="选择要同步的数据源" required>
                  <Select showSearch value={endpointKey} onChange={onPickEndpointNav} placeholder="选择要同步的数据源"
                    options={groupedOptions as any} loading={metaLoading} style={{ width: '100%' }}
                    filterOption={(input, opt: any) => (opt?.label ?? '').toLowerCase().includes(input.toLowerCase())} />
                </Form.Item>
              )}
            </Form>
          )}

          {activeSection === 'params' && (
            <Form layout="vertical" style={{ maxWidth: 520 }}>
              <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 16 }}>参数设置</div>
              {!endpoint ? needEndpointHint : (
                <>
                  <Form.Item label="店铺（留空=全部）">
                    <Select mode="multiple" allowClear value={storeIds} onChange={setStoreIds}
                      placeholder="留空同步全部店铺"
                      options={stores.map((s: any) => ({ value: s.store_id, label: s.store_name }))} />
                  </Form.Item>
                  {isTracked && (
                    <Form.Item label="跟踪商品 ID（逗号分隔，商品跟踪端点必填）">
                      <Input value={itemIds} onChange={e => setItemIds(e.target.value)} placeholder="如 123456,789012" />
                    </Form.Item>
                  )}
                  <Form.Item label="同步近 N 天">
                    <InputNumber min={1} max={meta?.max_range_days ?? 365} value={dateRangeDays}
                      onChange={v => setDateRangeDays(v ?? 30)} style={{ width: 160 }} />
                    {meta?.max_range_days && <span style={{ color: '#999', marginLeft: 8 }}>上限 {meta.max_range_days} 天</span>}
                  </Form.Item>
                  {(meta?.granularity === 'day' || meta?.granularity === 'none') && (
                    <Form.Item label="包含今日">
                      <Checkbox checked={includeToday} onChange={e => setIncludeToday(e.target.checked)}>
                        勾选后同步窗口含当日（默认不含，当日数据未完整）
                      </Checkbox>
                    </Form.Item>
                  )}
                  <Form.Item label="统计口径">
                    <Space>
                      <Select value={eventType} onChange={setEventType} style={{ width: 160 }} options={[
                        { value: 'PAID', label: '支付口径' },
                        { value: 'SHIPPED', label: '发货口径' },
                        { value: 'COMPLETED', label: '完结口径' },
                      ]} />
                      <a href="https://www.yuque.com/heqian-pzt9e/fuenih/zg2lg5eas80zyxgs" target="_blank" rel="noreferrer">口径说明</a>
                    </Space>
                  </Form.Item>
                </>
              )}
            </Form>
          )}

          {activeSection === 'fields' && (
            <div style={{ maxWidth: 640 }}>
              <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 16 }}>
                字段设置
                {endpoint && <span style={{ color: '#8a9099', fontWeight: 400, fontSize: 13, marginLeft: 10 }}>已选 {selectedCount} / 共 {orderedFields.length}</span>}
              </div>
              {!endpoint ? needEndpointHint : (
                <>
                  <Space.Compact style={{ width: '100%', marginBottom: 8 }}>
                    <Input allowClear value={fieldKw} onChange={e => setFieldKw(e.target.value)} placeholder="搜索字段名 / 中文标题" />
                    <Button onClick={() => setSelectedFields(defaultFieldsFor(endpointKey, meta))}>恢复默认</Button>
                    <Tooltip title="复制已选字段"><Button icon={<CopyOutlined />} onClick={handleCopy} /></Tooltip>
                    <Tooltip title="从剪切板粘贴快速勾选字段"><Button icon={<SnippetsOutlined />} onClick={handlePaste} /></Tooltip>
                  </Space.Compact>
                  <div style={{ maxHeight: 'calc(100vh - 220px)', minHeight: 240, overflow: 'auto', border: '1px solid #e5e5e5', borderRadius: 6, padding: 8 }}>
                    {visibleFields.map(({ apiKey, m }) => {
                      const isPrimary = apiKey === meta?.primary_key
                      const isRequired = forced.includes(apiKey)
                      const isDefault = curatedSet.has(apiKey)
                      const checked = selectedFields.includes(apiKey) || isRequired
                      return (
                        <div key={apiKey} style={{ padding: '3px 4px' }}>
                          <Checkbox checked={checked} disabled={isRequired}
                            onChange={e => toggleField(apiKey, e.target.checked)}>
                            <Tooltip title={apiKey} placement="left" mouseEnterDelay={0.3}>
                              <span style={{ fontSize: 12.5 }}>
                                {m.title || apiKey}
                                {isPrimary && <Tag color="blue" style={{ marginLeft: 4 }}>主键</Tag>}
                                {isRequired && !isPrimary && <Tag color="orange" style={{ marginLeft: 4 }}>必选</Tag>}
                                {isDefault && !isRequired && <Tag bordered={false} style={{ marginLeft: 4 }}>默认</Tag>}
                              </span>
                            </Tooltip>
                          </Checkbox>
                        </div>
                      )
                    })}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* 底部操作条：向导式上一步/下一步 */}
        <div style={{ borderTop: '1px solid #eef0f2', padding: '12px 28px', display: 'flex', justifyContent: 'space-between', background: '#fff' }}>
          <Button onClick={goPrev} disabled={secIdx === 0}>上一步</Button>
          <Button type="primary" onClick={goNext} disabled={!canProceed}>{isLastSection ? '完成，进入同步设置' : '下一步'}</Button>
        </div>
      </div>

      <Modal title="粘贴字段名（每行一个中文名）" open={pasteOpen}
        onOk={() => { if (applyPasted(pasteText)) setPasteOpen(false) }}
        onCancel={() => setPasteOpen(false)} okText="勾选" cancelText="取消">
        <Input.TextArea rows={8} value={pasteText} onChange={e => setPasteText(e.target.value)}
          placeholder={'剪贴板被限权时在此粘贴，例如：\n日期键\n店铺名称\n成交金额'} />
      </Modal>
    </div>
  )
}
