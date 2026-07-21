# feishu-connector

飞书多维表格「自定义同步」连接器。

薄适配层：把「名传云」开放 API（`e.chachazhan.com/open/v1/*`）的广告/经营报表数据，按飞书自定义同步协议（`meta.json` / `table_meta` / `records`）暴露出来，用户在飞书多维表格里配置一次，即可把某个店铺的报表数据同步进表格。

## 目录结构

- `backend/` — Node 20 + TypeScript + Express 4。实现 `/meta.json`、`/healthz`、`/api/table_meta`、`/api/records`，并托管前端配置 UI 静态产物（`/config`）。
- `frontend/` — Vite + React + antd5，飞书侧「新增数据源」弹出的配置 UI（`npm run build` 产出 `frontend/dist`，由后端 `/config` 挂载）。
- `index.html` + `assets/` — 连接器介绍页（静态，资源相对引用）。

## 本地跑

```bash
# 后端（:3000）
cd backend
npm install
npm test
npm run dev

# 前端配置 UI（独立开发预览，:5173；飞书联调时用后端托管的构建产物 /config）
cd frontend
npm install
npm run dev
```

后端环境变量（本地开发在 `backend/.env`，无该文件则手动创建）：

| 变量 | 说明 | 必填 |
|------|------|------|
| `VERIFICATION_TOKEN` | 与飞书「自定义同步应用」配置的 Verification token 完全一致，用于校验飞书请求签名 | 是 |
| `PUBLIC_BASE_URL` | 连接器对外可访问的根 URL（如 `https://your-connector.example.com`），用于 `/meta.json` 里拼配置 UI 地址 | 是（部署环境） |
| `OPEN_API_BASE` | 名传云开放 API 根地址，默认 `https://e.chachazhan.com` | 否 |
| `PORT` | 监听端口，默认 `3000` | 否 |

## 飞书接入步骤

1. 打开飞书多维表格 → 新建数据表 / 同步数据 → 「自定义同步」应用。
2. **应用服务地址**：填连接器根 URL（连接器需公网可达），飞书会请求该地址下的 `/meta.json` 获取协议清单。
3. **Verification token**：填与后端环境变量 `VERIFICATION_TOKEN` 完全一致的值（用于校验请求签名，见 `backend/src/sign.ts`）。
4. 飞书弹出连接器提供的配置 UI（`/config/index.html`）：填入名传云 `mc_live_*` API Token、选择报表类型（如「店铺日报」）、选择店铺，下一步完成建表映射。
5. 建表成功后飞书会调用 `/api/records` 拉取数据；若开启周期同步，飞书会按设定频率重复调用。

## 设计要点与已知契约

几个联调时需要理解的关键点（完整变更清单见 [CHANGELOG.md](CHANGELOG.md)）：

- **primaryId = 稳定自然键**：飞书按 `primaryId` 做增量 upsert。连接器用 meta 驱动的 `identifyingKeyFields`（`primary_key` ∪ `required_fields` ∪ 实体 id 白名单里的**维度**）拼 primaryId，**刻意排除易变描述维度**（`title`/`sku_qty`/`display_status`/`cost_price` 等），保证同一逻辑行跨刷新 id 不变。新增端点若引入新 id 维度，需在 `backend/src/resolveFields.ts` 的 `STABLE_ID_FIELDS` 白名单登记。
- **records 必发参数**：`date_from`/`date_to`（按 `dateRangeDays` 算、按 `max_range_days` 夹取）、`event_type`（默认 `PAID`，cube 端点自动忽略）、`fields`（含强制并入的稳定自然键 + `required_fields`）。
- **日期窗口**：daily 平铺「过去 N 天」；weekly/monthly 对齐到完整周（周一→周日）/ 完整月（1 号→月末）。
- **签名**：对飞书请求的**原始字节**（`req.rawBody`）算 `sha1(ts+nonce+token+rawBody)`；生产强制签名依赖 `NODE_ENV=production`。
- **单表模型**：一个连接器实例 = 一张表；一个 org 想同步多张报表需在飞书里多次添加连接器、各配一次。
