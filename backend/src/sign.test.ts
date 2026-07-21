import { describe, it, expect, afterEach, vi } from 'vitest'
import crypto from 'crypto'
import { verifyBaseSignature } from './sign'

const token = 'my-verify-token'
const rawBody = '{"config":{"endpointKey":"shop_daily"}}'
const ts = '1700000000'
const nonce = 'abc123'
const good = crypto.createHash('sha1').update(ts + nonce + token + rawBody).digest('hex')

describe('verifyBaseSignature', () => {
  it('签名正确时返回 true', () => {
    const headers = { 'x-base-request-timestamp': ts, 'x-base-request-nonce': nonce, 'x-base-signature': good }
    expect(verifyBaseSignature(headers, rawBody, token)).toBe(true)
  })
  it('签名错误时返回 false', () => {
    const headers = { 'x-base-request-timestamp': ts, 'x-base-request-nonce': nonce, 'x-base-signature': 'deadbeef' }
    expect(verifyBaseSignature(headers, rawBody, token)).toBe(false)
  })
  it('无签名头时放行（本地调试，非 production）返回 true', () => {
    expect(verifyBaseSignature({}, rawBody, token)).toBe(true)
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })
  it('production 且已配置 token 时，无签名头一律拒绝', () => {
    vi.stubEnv('NODE_ENV', 'production')
    expect(verifyBaseSignature({}, rawBody, token)).toBe(false)
  })
  it('production 但未配置 token 时，无签名头仍放行', () => {
    vi.stubEnv('NODE_ENV', 'production')
    expect(verifyBaseSignature({}, rawBody, '')).toBe(true)
  })
})
