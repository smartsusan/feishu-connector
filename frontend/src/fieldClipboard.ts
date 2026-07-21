// 「同步字段」复制/粘贴纯逻辑，复刻自侧边栏 extensions-shared/fieldClipboard.ts。
// 复制导出中文字段名（每行一个）；粘贴按中文名反查 apiKey。

/** 已选 apiKey → 中文标题文本（每行一个，按 allFields 显示顺序，不存在的跳过）。 */
export function selectedTitlesToText(
  selectedApiKeys: string[],
  allFields: Array<{ apiKey: string; title: string }>,
): string {
  const set = new Set(selectedApiKeys)
  return allFields.filter(f => set.has(f.apiKey)).map(f => f.title).join('\n')
}

export interface ParseTitlesResult { apiKeys: string[]; matchedCount: number; unmatched: string[] }

/** 粘贴的中文名文本按行反查 apiKey（trim + 全角空格归一化，精确匹配，去重）。 */
export function parseTitlesToApiKeys(text: string, titleToApiKey: Map<string, string>): ParseTitlesResult {
  const apiKeys: string[] = []
  const seenKey = new Set<string>()
  const unmatched: string[] = []
  const seenUn = new Set<string>()
  for (const raw of text.split('\n')) {
    const line = raw.replace(/　/g, ' ').trim()
    if (!line) continue
    const k = titleToApiKey.get(line)
    if (k) { if (!seenKey.has(k)) { seenKey.add(k); apiKeys.push(k) } }
    else if (!seenUn.has(line)) { seenUn.add(line); unmatched.push(line) }
  }
  return { apiKeys, matchedCount: apiKeys.length, unmatched }
}

/** 写剪贴板：navigator.clipboard 失败回退 execCommand（iframe/限权更稳）。 */
export async function writeClipboard(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea')
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'
    document.body.appendChild(ta); ta.focus(); ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch { return false }
}

/** 读剪贴板文本；限权/不支持返回 null（调用方弹手动粘贴框兜底）。 */
export async function readClipboard(): Promise<string | null> {
  try { return await navigator.clipboard.readText() } catch { return null }
}
