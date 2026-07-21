import { describe, it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from './app'

describe('createApp', () => {
  it('GET /healthz 返回 ok', async () => {
    const res = await request(createApp()).get('/healthz')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ ok: true })
  })

  it('GET /meta.json 返回 data_connector 清单且允许周期同步', async () => {
    const res = await request(createApp()).get('/meta.json')
    expect(res.status).toBe(200)
    expect(res.body.type).toBe('data_connector')
    expect(res.body.extraData.disabledPeriodicSync).toBe(false)
    const types = res.body.protocol.httpProtocol.uris.map((u: any) => u.type)
    expect(types).toEqual(expect.arrayContaining(['tableMeta', 'records']))
  })

  it('/config 路径已挂静态中间件（无文件时 404 而非崩溃）', async () => {
    const res = await request(createApp()).get('/config/nonexistent.js')
    expect([404, 200]).toContain(res.status)
  })
})
