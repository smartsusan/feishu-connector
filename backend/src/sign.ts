import crypto from 'crypto'

export function verifyBaseSignature(
  headers: Record<string, string | undefined>,
  rawBody: string,
  token: string,
): boolean {
  const sig = headers['x-base-signature']
  if (!sig) {
    // 生产且已配置 verification token 时，缺签名头一律拒绝；否则（本地调试/未配置）放行
    return process.env.NODE_ENV !== 'production' || !token
  }
  const ts = headers['x-base-request-timestamp'] ?? ''
  const nonce = headers['x-base-request-nonce'] ?? ''
  // 对飞书发送的原始 body 字节验签，最精确：避免 JSON.stringify(parsed body) 因 key 顺序/空白/数字精度
  // 与飞书原始序列化不一致导致签名总是算不出来。
  const expected = crypto
    .createHash('sha1')
    .update(ts + nonce + token + rawBody)
    .digest('hex')
  return expected === sig
}
