import express from 'express'
import fs from 'fs'
import path from 'path'
import { verifyBaseSignature } from './sign'
import { parseConfig, extractPageToken } from './config'
import { handleTableMeta } from './tableMetaHandler'
import { handleRecords } from './recordsHandler'

/** 记录飞书调 /api/* 的请求与结果到 stdout（apiToken 脱敏），供 pod 日志排查。 */
function logApi(path: string, req: express.Request, outcome: string): void {
  const raw = String((req as any).rawBody ?? '')
  const masked = raw.replace(/"apiToken"\s*:\s*"[^"]*"/g, '"apiToken":"***"')
  console.log(JSON.stringify({
    t: new Date().toISOString(),
    path,
    outcome,
    hasSig: Boolean(req.headers['x-base-signature']),
    bodyKeys: Object.keys((req.body ?? {}) as object),
    body: masked.slice(0, 1000),
  }))
}

/** 提取错误信息，含 Node fetch 的底层 cause（ENOTFOUND/ECONNREFUSED/证书 等），
 *  便于定位连接器 pod 出网到 Open API 的失败真因。 */
function errMsg(e: any): string {
  const base = String(e?.message ?? e)
  const c = e?.cause
  if (!c) return base
  const detail = c.code ?? c.message ?? String(c)
  return `${base} | cause=${detail}`
}

export function createApp(): express.Express {
  const app = express()
  app.use(express.json({ limit: '2mb', verify: (req, _res, buf) => { (req as any).rawBody = buf.toString('utf8') } }))

  app.get('/healthz', (_req, res) => res.json({ ok: true }))

  app.get('/meta.json', (_req, res) => {
    const raw = fs.readFileSync(path.join(__dirname, '../public/meta.json'), 'utf8')
    const base = process.env.PUBLIC_BASE_URL ?? ''
    const filled = raw.replace('__CONFIG_UI_URI__', `${base}/config/index.html`)
    res.type('application/json').send(filled)
  })

  app.post('/api/table_meta', async (req, res) => {
    try {
      const rawBody = (req as any).rawBody ?? JSON.stringify(req.body)
      if (!verifyBaseSignature(req.headers as any, rawBody, process.env.VERIFICATION_TOKEN ?? '')) {
        logApi('/api/table_meta', req, 'sig-invalid')
        return res.status(200).json({ code: 401, message: 'invalid signature' })
      }
      const cfg = parseConfig(req.body)
      const data = await handleTableMeta(cfg)
      logApi('/api/table_meta', req, `ok fields=${data.fields.length}`)
      res.status(200).json({ code: 0, message: 'ok', data })
    } catch (e: any) {
      logApi('/api/table_meta', req, `error: ${errMsg(e)}`)
      res.status(200).json({ code: 500, message: errMsg(e) })
    }
  })

  app.post('/api/records', async (req, res) => {
    try {
      const rawBody = (req as any).rawBody ?? JSON.stringify(req.body)
      if (!verifyBaseSignature(req.headers as any, rawBody, process.env.VERIFICATION_TOKEN ?? '')) {
        logApi('/api/records', req, 'sig-invalid')
        return res.status(200).json({ code: 401, message: 'invalid signature' })
      }
      const cfg = parseConfig(req.body)
      const data = await handleRecords(cfg, extractPageToken(req.body))
      logApi('/api/records', req, `ok records=${data.records.length} hasMore=${data.hasMore}`)
      res.status(200).json({ code: 0, message: 'ok', data })
    } catch (e: any) {
      logApi('/api/records', req, `error: ${errMsg(e)}`)
      res.status(200).json({ code: 500, message: errMsg(e) })
    }
  })

  app.use('/config', express.static(path.join(__dirname, '../../frontend/dist')))

  return app
}
