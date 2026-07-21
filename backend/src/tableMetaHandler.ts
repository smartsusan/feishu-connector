import { OpenApiClient } from './openApiClient'
import { buildTableFields, type FeishuField } from './fieldMap'
import { resolveSelectedFields } from './resolveFields'
import type { ConnectorConfig } from './config'

export async function handleTableMeta(cfg: ConnectorConfig): Promise<{ tableName: string; fields: FeishuField[] }> {
  const client = new OpenApiClient(cfg.apiToken)
  const meta = await client.fetchFieldsMeta(cfg.endpointKey)
  const selected = resolveSelectedFields(meta, cfg.selectedFields, cfg.endpointKey)
  const fields = buildTableFields(meta, selected)
  return { tableName: `名传-${cfg.endpointLabel || cfg.endpointKey}`, fields }
}
