export interface ReportEndpoint { key: string; label: string; granularity: string; path: string }
export type EventType = 'PAID' | 'SHIPPED' | 'COMPLETED'
export interface ConfigInput {
  apiToken: string
  endpoint: ReportEndpoint | null
  storeIds: string[]
  itemIds: string[]
  dateRangeDays: number
  selectedFields: string[]
  eventType: EventType
  includeToday: boolean
}
export interface ConnectorConfigOut {
  apiToken: string; endpointKey: string; endpointPath: string; endpointLabel: string
  storeIds: string[]; itemIds: string[]; dateRangeDays: number; selectedFields: string[]
  eventType: EventType; includeToday: boolean
}
export function buildConfig(input: ConfigInput): ConnectorConfigOut {
  if (!input.apiToken) throw new Error('请填写 API Token')
  if (!input.endpoint) throw new Error('请选择报表')
  return {
    apiToken: input.apiToken,
    endpointKey: input.endpoint.key,
    endpointPath: input.endpoint.path,
    endpointLabel: input.endpoint.label,
    storeIds: input.storeIds,
    itemIds: input.itemIds ?? [],
    dateRangeDays: input.dateRangeDays,
    selectedFields: input.selectedFields,
    eventType: input.eventType,
    includeToday: input.includeToday,
  }
}
