# CHANGELOG

飞书自定义同步连接器变更记录。日期为 UTC+8。

## [未发布] — 2026-07-16

首个可联调版本。经一轮严格 code review（5 独立 finder + 复审）后修复了一批「真实环境必现」的契约缺陷——这些缺陷因单测 mock 掉了名传云开放 API 而未被早期测试发现。所有修复均补充了能验到真实契约的回归测试。

### 新增

- 后端 Express 薄适配：`GET /meta.json`（`data_connector` 协议清单，`disabledPeriodicSync:false` 开自动同步）、`GET /healthz`、`POST /api/table_meta`、`POST /api/records`，并托管前端配置 UI 于 `/config`。
- 前端 React + antd 配置 UI：填 `mc_live_*` Token → 动态拉报表/店铺/字段 → `saveConfigAndGoNext`。
- 名传云开放 API 客户端（`json-bigint`，`storeAsString` 保 19 位大整数 id 精度）。
- 字段/记录映射：`GenericFieldType` → 飞书 `fieldType`（text=1/number=2/currency=8/url=10），大整数 id 走 text 保精度。
- Dockerfile（多阶段）+ k8s 清单 + monorepo 侧 `GET /open/v1/report-endpoints`（供配置 UI 报表下拉）。

### 修复（严格 review 发现）

**Critical**
- **records 缺开放 API 必填参数**：`/api/records` 原只发 `{page, store_id}`，漏发必填的 `date_from`/`date_to`/`event_type`/`fields`，真实环境每次 400、表永远同步不到数据。现按 `dateRangeDays` 计算日期窗、`event_type` 默认 `PAID`（cube 端点自动忽略）、`fields` 与 `table_meta` 声明列对齐。
- **primaryId 稳定性**：飞书按 `primaryId` 增量 upsert，原实现硬编码 4 个候选键（`date_key/store_id/item_id/sku_id`），覆盖不了 `taobao_campaign`(campaign_id)/`guanghe`(content_id)/`category`(cat_full_name)/`operation_performance`(op_manager) 等端点 → 行碰撞、静默丢数据。改为 **meta 驱动的稳定自然键** `identifyingKeyFields` = 维度 ∩ (`primary_key` ∪ `required_fields` ∪ 实体 id 白名单)，**刻意排除易变描述维度**（`title`/`sku_qty`/`display_status`/`cost_price` 等），保证同一逻辑行跨刷新 id 稳定。
- **签名生产收紧未生效**：`sign.ts` 的「生产强制签名」依赖 `NODE_ENV==='production'`，但 Dockerfile/k8s 从未设该变量 → 恒放行无签名请求。现 Dockerfile + k8s 均设 `NODE_ENV=production`。
- **商品跟踪端点必 400**：`item_*_tracked` 端点服务端要求 `item_id` 必填，原连接器无对应配置/输入。现 config + 配置 UI 增「跟踪商品 ID」并透传。

**High**
- **`max_range_days` 未夹取**：daily 端点上限多为 31 天，UI 允许填到 365 → 超限每次同步 400。现按 `meta.max_range_days` 夹取（周/月对齐后再次夹取，避免向上取整反超）。
- **`required_fields` 未合并**：用户取消勾选必需维度时，cube 静默过聚合返回错数（200 无报错）。现 `resolveSelectedFields` 强制并入 `primary_key`/`required_fields`/稳定自然键维度。

**Medium**
- **容器时区**：`computeDateRange` 用本地时间，但容器默认 UTC → 北京 0–8 点「昨天」差一天。现 Dockerfile + k8s 设 `TZ=Asia/Shanghai`。
- **周/月区间未对齐**：`*_weekly`/`*_monthly` 端点原用平铺「过去 N 天」→ 首尾残缺周期。现按 `granularity` 对齐到完整周（周一→周日）/ 完整月（1 号→月末）。
- **Dockerfile 带 devDependencies**：运行镜像原含 tsx/vitest/typescript。现 run 阶段 `npm ci --omit=dev`。
- **签名改用 raw body**：原用 `JSON.stringify(解析后 body)` 重算 sha1，字节可能与飞书原文不符。现用 `express.json` 的 `verify` 钩子捕获**原始请求字节**参与验签，更精确。
- **fields-meta 无缓存**：每页 records 都重拉整份字段元信息。现加 60s 进程内缓存（registry 与 org 无关，全局安全）。
- **表名可读性**：原用 `名传-item_daily_tracked`，现用中文 label `名传-商品跟踪·日报`。

### 待联调验证（未闭环）

- **飞书翻页协议**：`nextPageToken` 是否由飞书按 `body.pageToken` 回传，无一手证据（官方模版是静态桩）。代码已容错读取 `body?.pageToken ?? body?.nextPageToken`，**须在 Step 5 真机联调确认多页拉取**（详见 README）。
- **签名字节一致性**：rawBody 验签需真实飞书请求验证一次不被误拒。

### 已知取舍

- 强制并入稳定自然键维度会让查询按这些 id 分组（如 `sku_summary` 变为按 店铺×SKU，比纯 SKU 更细）——为保证 `primaryId` 稳定的正确代价。
- `web/server` 的 `REPORT_ENDPOINT_LABELS`/`PATHS` 是展示常量的复制（client/server 不共享模块），非机密；`fields.yml` 为路径权威源，改路由重命名时需同步。
- k8s ingress TLS 的 `cluster-issuer`/`secretName` 为占位，部署时按集群实际替换。
