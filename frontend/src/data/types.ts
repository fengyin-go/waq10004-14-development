/** 工作台的记录、分页结果与操作回执。 */

export type EntryRow = {
  id: number
  status: string
  pending: boolean
  abnormal: boolean
  [field: string]: string | number | boolean
}

export type ModuleMeta = {
  key: string
  name: string
  entity: string
  desc: string
  fields: string[]
  statuses: string[]
  actions: string[]
  actionTargets: Record<string, string>
  hold?: { action: string; source: string; match_field: string; source_status: string; message: string } | null
  metrics: string[]
}

export type PageResult = {
  items: EntryRow[]
  total: number
  page: number
  size: number
}

export type ActionResult = {
  ok: boolean
  message: string
}

export type OverviewResult = {
  cards: { label: string; value: number }[]
  modules: { name: string; created: number; pending: number; abnormal: number }[]
}

/** 覆盖复测单：复测种类、现场范围与流转状态。 */
export type ResurveyKind = '单期复测' | '联合复核'
export type ResurveyScope = '北侧' | '南侧' | '当期' | '两期联合'
export type ResurveyStatus = '未签收' | '已实领'

/** 同一观测点某一期覆盖记录的核查快照。 */
export type CoverageSnapshot = {
  recordId: number
  regNo: string
  date: string
  coverage: string
  coverageValue: number | null
  route: string
}

export type ResurveyReceipt = {
  orderNo: string
  pointCode: string
  coverType: string
  scope: ResurveyScope
  authorizedDates: string[]
  limitedCoverage: string | null
  route: string
  receivedAt: string
  recheck: string
}

export type ResurveyOrder = {
  orderNo: string
  pointCode: string
  coverType: string
  kind: ResurveyKind
  scope: ResurveyScope
  status: ResurveyStatus
  excluded: boolean
  excludeReason: string
  createdAt: string
  receivedAt: string
  remark: string
  snapshot: {
    previous: CoverageSnapshot
    current: CoverageSnapshot
    diffText: string
  }
  receipt: ResurveyReceipt | null
}

/** 同点两期覆盖配对结果。 */
export type CoveragePeriod = {
  recordId: number
  regNo: string
  date: string
  coverage: string
  coverageValue: number | null
  route: string
}

export type SamePointPair = {
  key: string
  pointCode: string
  coverType: string
  previous: CoveragePeriod
  current: CoveragePeriod
  diff: number | null
  diffText: string
  activeOrderNo: string | null
  activeOrderStatus: ResurveyStatus | null
}

export type PairPageResult = {
  items: SamePointPair[]
  total: number
  page: number
  size: number
  totalPages: number
}

/** 植被样方接件页面派生的现场任务。 */
export type QuadratTask = {
  key: string
  orderNo: string
  pointCode: string
  coverType: string
  taskType: '出队回执' | '联合补测任务' | '重新比对待办' | '不可办旧单'
  scope: ResurveyScope
  authorizedDates: string[]
  limitedCoverage: string | null
  route: string
  detail: string
  traceRegNos: string[]
}
