import { MODULE_BY_KEY } from '@/data/modules'
import { allRows, listRows, resetRows, saveRows } from '@/data/local-store'
import { listResurveyOrders, resetResurveyOrders, saveResurveyOrders } from '@/data/resurvey-store'
import type {
  ActionResult,
  CoverageSnapshot,
  EntryRow,
  ModuleMeta,
  OverviewResult,
  PageResult,
  PairPageResult,
  QuadratTask,
  ResurveyKind,
  ResurveyOrder,
  ResurveyScope,
  SamePointPair,
} from '@/data/types'
import {
  CANOPY_PAGE_SIZE,
  buildQuadratTasks,
  buildReceipt,
  buildRecheckTodos,
  buildSamePointPairs,
  nextOrderNo,
  pagePairs,
  parseCoverage,
  scopeFor,
  shouldExcludeOnCorrection,
  traceByOrderNo,
  validateApply,
  validateReceive,
} from '@/domain/canopy'
import { domainFor } from '@/domain'

// 会写进数据的「往回走」动作：命中就把这条记录标成异常态，看板上能一眼看出来。
const NEGATIVE_ACTIONS = ['撤回', '撤销', '作废', '拒绝', '驳回', '停用', '忽略', '下线', '回滚']

export function moduleMeta(key: string): ModuleMeta {
  const meta = MODULE_BY_KEY.get(key)
  if (!meta) {
    throw new Error(`没有登记名为 ${key} 的业务模块`)
  }
  return meta
}

export function filterRows(rows: EntryRow[], filters: Record<string, string>): EntryRow[] {
  const pairs = Object.entries(filters).filter(([, value]) => value.trim() !== '')
  if (pairs.length === 0) {
    return rows
  }
  return rows.filter((row) =>
    pairs.every(([field, value]) => String(row[field] ?? '').includes(value.trim())),
  )
}

export function listEntries(key: string, filters: Record<string, string> = {}): PageResult {
  const matched = filterRows(listRows(key), filters)
  return { items: matched, total: matched.length, page: 1, size: matched.length }
}

export function createEntry(key: string, values: Record<string, string>): ActionResult {
  const meta = moduleMeta(key)
  const missing = domainFor(key).validate(values)
  if (missing.length) {
    return { ok: false, message: `缺少必填字段：${missing.join('、')}` }
  }
  const rows = listRows(key)
  const id = Math.max(0, ...rows.map((row) => Number(row.id) || 0)) + 1
  const entry: EntryRow = {
    id,
    ...Object.fromEntries(meta.fields.map((field) => [field, values[field]?.trim() ?? ''])),
    status: meta.statuses[0],
    pending: true,
    abnormal: false,
  }
  saveRows(key, [...rows, entry])
  return { ok: true, message: `${meta.entity}已登记` }
}

export function runAction(key: string, id: number, action: string): ActionResult {
  const meta = moduleMeta(key)
  const target = domainFor(key).actionTarget(action)
  if (!target) {
    return { ok: false, message: `${meta.entity}没有登记「${action}」这个动作` }
  }
  const rows = listRows(key)
  const index = rows.findIndex((row) => Number(row.id) === id)
  if (index < 0) {
    return { ok: false, message: `没有找到编号为 ${id} 的${meta.entity}` }
  }
  const hold = meta.hold
  if (hold && action === hold.action) {
    const link = rows[index][hold.match_field]
    if (!link || listRows(hold.source).some(row => row[hold.match_field] === link && row.status === hold.source_status)) {
      return { ok: false, message: hold.message }
    }
  }
  const lastStatus = meta.statuses[meta.statuses.length - 1]
  const updated: EntryRow = {
    ...rows[index],
    status: target,
    pending: target !== lastStatus && target !== '已确认',
    abnormal: NEGATIVE_ACTIONS.some((verb) => action.startsWith(verb)),
  }
  const next = [...rows]
  next[index] = updated
  saveRows(key, next)
  return { ok: true, message: `${meta.entity}已${action}，当前状态「${target}」` }
}

export function resetModule(key: string): PageResult {
  resetRows(key)
  return listEntries(key)
}

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value)
  if (/^[=+@-]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

export function exportEntries(
  key: string,
  filters: Record<string, string> = {},
): { filename: string; content: string } {
  const meta = moduleMeta(key)
  const header = ['id', ...meta.fields, 'status']
  const lines = [header.map(csvCell).join(',')]
  for (const row of filterRows(listRows(key), filters)) {
    lines.push([row.id, ...meta.fields.map((field) => row[field] ?? ''), row.status].map(csvCell).join(','))
  }
  return { filename: `${meta.key}.csv`, content: `\uFEFF${lines.join('\n')}` }
}

export function downloadEntries(key: string, filters: Record<string, string> = {}): void {
  const { filename, content } = exportEntries(key, filters)
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}

export function loadOverview(): OverviewResult {
  const rows = allRows()
  const modules = [...MODULE_BY_KEY.values()].map((meta) => {
    const entries = rows[meta.key] ?? []
    return {
      name: meta.name,
      created: entries.length,
      pending: entries.filter((row) => row.pending).length,
      abnormal: entries.filter((row) => row.abnormal).length,
    }
  })
  const cards = [
    { label: '业务模块', value: modules.length },
    { label: '登记总量', value: modules.reduce((sum, item) => sum + item.created, 0) },
    { label: '待处理', value: modules.reduce((sum, item) => sum + item.pending, 0) },
    { label: '异常量', value: modules.reduce((sum, item) => sum + item.abnormal, 0) },
  ]
  return { cards, modules }
}


export function getOverview() {
  const all = allRows()
  const plots = all['plot'] || []
  const quadrats = all['quadrat'] || []
  const wildlifes = all['wildlife'] || []
  const summaries = all['summary'] || []
  const species = [...new Set(wildlifes.map(w => w['物种名称']).filter(Boolean))]
  return {
    totalPlots: plots.length,
    confirmedPlots: plots.filter(p => p.status === '已确认').length,
    pendingQuadrats: quadrats.filter(q => q.pending).length,
    speciesCount: species.length,
    summariesCompleted: summaries.filter(s => s.status === '已确认').length,
  }
}

function nowText(): string {
  return new Date().toISOString()
}

function snapshotOf(pair: SamePointPair): ResurveyOrder['snapshot'] {
  const toSnapshot = (period: SamePointPair['previous']): CoverageSnapshot => ({
    recordId: period.recordId,
    regNo: period.regNo,
    date: period.date,
    coverage: period.coverage,
    coverageValue: period.coverageValue,
    route: period.route,
  })
  return {
    previous: toSnapshot(pair.previous),
    current: toSnapshot(pair.current),
    diffText: pair.diffText,
  }
}

/** 同点盖度复测视图：固定 50 条/页，返回两期覆盖、盖度差与在办复测单编号。 */
export function listCanopyPairs(
  filters: Record<string, string> = {},
  page = 1,
  size: number = CANOPY_PAGE_SIZE,
): PairPageResult {
  return pagePairs(listRows('canopy'), listResurveyOrders(), filters, page, size)
}

export function findCanopyPair(pointCode: string, coverType: string): SamePointPair | undefined {
  const target = `${pointCode.trim()}||${coverType.trim()}`
  return buildSamePointPairs(listRows('canopy'), listResurveyOrders()).find(
    (pair) => `${pair.pointCode}||${pair.coverType}` === target,
  )
}

export type ApplyResurveyInput = {
  pointCode: string
  coverType: string
  kind: ResurveyKind
  scope?: ResurveyScope
  remark?: string
}

export type ApplyResurveyResult = ActionResult & { order?: ResurveyOrder }

/** 观测员在冠层图上申请给植被样方的覆盖复测单。 */
export function applyResurveyOrder(input: ApplyResurveyInput): ApplyResurveyResult {
  const pointCode = input.pointCode.trim()
  const coverType = input.coverType.trim()
  const kind = input.kind
  const scope: ResurveyScope = input.scope ?? scopeFor(kind)
  const orders = listResurveyOrders()
  const pair = findCanopyPair(pointCode, coverType)
  const error = validateApply(pair, pointCode, coverType, kind, scope, orders)
  if (error || !pair) {
    return { ok: false, message: error ?? '同点两期覆盖记录不完整，无法申请复测单' }
  }
  const order: ResurveyOrder = {
    orderNo: nextOrderNo(orders),
    pointCode,
    coverType,
    kind,
    scope,
    status: '未签收',
    excluded: false,
    excludeReason: '',
    createdAt: nowText(),
    receivedAt: '',
    remark: input.remark?.trim() ?? '',
    snapshot: snapshotOf(pair),
    receipt: null,
  }
  saveResurveyOrders([...orders, order])
  return {
    ok: true,
    message: `覆盖复测单 ${order.orderNo} 已申请，范围「${scope}」，等待植被样方实领签收`,
    order,
  }
}

export type ReceiveResurveyResult = ActionResult & {
  order?: ResurveyOrder
  receipt?: ResurveyOrder['receipt']
}

/** 植被样方实领复测单：北侧限范围出队回执或两期联合补测任务，同点当班只能领一份。 */
export function receiveResurveyOrder(orderNo: string): ReceiveResurveyResult {
  const orders = listResurveyOrders()
  const index = orders.findIndex((order) => order.orderNo === orderNo.trim())
  const target = index >= 0 ? orders[index] : undefined
  const error = validateReceive(target, orders)
  if (error || !target) {
    return { ok: false, message: error ?? '没有找到这张覆盖复测单' }
  }
  const receivedAt = nowText()
  const receipt = buildReceipt(target, receivedAt)
  const received: ResurveyOrder = { ...target, status: '已实领', receivedAt, receipt }
  const next = [...orders]
  next[index] = received
  saveResurveyOrders(next)
  return {
    ok: true,
    message:
      received.scope === '两期联合'
        ? `复测单 ${received.orderNo} 已实领为两期联合补测任务，北侧不再开独立出队单`
        : `复测单 ${received.orderNo} 已实领，出具${received.scope}限范围出队回执，并生成南侧重新比对待办`,
    order: received,
    receipt,
  }
}

export type CorrectCoverageInput = {
  pointCode: string
  coverType: string
  recordId?: number
  date?: string
  newCoverage: string
  reason: string
}

/**
 * 覆盖更正：更新指定同点某一期郁闭度并升版；未实领且指向被更正期次的旧单当场排除，
 * 已实领旧单保留，仍可按编号核查当时两期原值与路线。
 */
export function correctCanopyCoverage(input: CorrectCoverageInput): ActionResult {
  const pointCode = input.pointCode.trim()
  const coverType = input.coverType.trim()
  const newCoverage = input.newCoverage.trim()
  const reason = input.reason.trim()
  if (!pointCode || !coverType) return { ok: false, message: '更正必须带真实观测点编号与覆盖类型' }
  if (parseCoverage(newCoverage) === null) {
    return { ok: false, message: `更正后的盖度「${newCoverage}」无法识别为百分数` }
  }
  if (!reason) return { ok: false, message: '覆盖更正必须填写更正原因' }

  const rows = listRows('canopy')
  const matched = rows.filter(
    (row) => String(row['观测点编号']) === pointCode && String(row['覆盖类型']) === coverType,
  )
  if (!matched.length) {
    return { ok: false, message: `没有找到观测点 ${pointCode}（${coverType}）的冠层覆盖记录` }
  }
  const targetRows = matched.filter((row) =>
    input.recordId ? Number(row.id) === Number(input.recordId) : String(row['采样日期']) === (input.date ?? '').trim(),
  )
  if (!targetRows.length) {
    return { ok: false, message: '更正目标期次不存在，请用记录编号或采样日期定位' }
  }
  const affectedDates = [...new Set(targetRows.map((row) => String(row['采样日期'])))]
  const nextRows = rows.map((row) => {
    if (!targetRows.includes(row)) return row
    const previousVersion = String(row['生效版本'] || 'v1')
    const bumped = previousVersion.includes('.')
      ? previousVersion.replace(/(\d+)$/, (digit) => String(Number(digit) + 1))
      : `${previousVersion}.1`
    return {
      ...row,
      郁闭度: newCoverage,
      生效版本: bumped,
      附注: `${row['附注'] ? `${row['附注']}；` : ''}覆盖更正：${reason}`,
    }
  })
  saveRows('canopy', nextRows)

  const orders = listResurveyOrders()
  let excludedCount = 0
  const nextOrders = orders.map((order) => {
    if (!shouldExcludeOnCorrection(order, pointCode, coverType, affectedDates)) return order
    excludedCount += 1
    return {
      ...order,
      excluded: true,
      excludeReason: `覆盖更正生效（${affectedDates.join('、')}：${newCoverage}；${reason}）`,
    }
  })
  saveResurveyOrders(nextOrders)
  return {
    ok: true,
    message:
      excludedCount > 0
        ? `观测点 ${pointCode} 覆盖更正已生效，${excludedCount} 张未签收旧复测单已排除，已实领旧单仍可按编号核查`
        : `观测点 ${pointCode} 覆盖更正已生效，没有需要排除的在办复测单`,
  }
}

/** 按复测单编号核查当时两期原值与路线（含已排除旧单）。 */
export function traceResurveyOrder(orderNo: string): ActionResult & { order?: ResurveyOrder } {
  const order = traceByOrderNo(listResurveyOrders(), orderNo)
  if (!order) {
    return { ok: false, message: `没有找到编号为 ${orderNo} 的覆盖复测单` }
  }
  return {
    ok: true,
    message: `复测单 ${order.orderNo}：${order.pointCode}（${order.coverType}），上一期 ${order.snapshot.previous.date} ${order.snapshot.previous.coverage}、当期 ${order.snapshot.current.date} ${order.snapshot.current.coverage}，路线 ${order.snapshot.current.route}`,
    order,
  }
}

/** 样方接件页面：已实领任务 + 单期实领后南侧重新比对待办 + 不可办/未签收旧单提示。 */
export function listQuadratTasks(): { tasks: QuadratTask[]; todos: QuadratTask[]; blocked: QuadratTask[] } {
  const orders = listResurveyOrders()
  const derived = buildQuadratTasks(orders)
  const todos = buildRecheckTodos(orders)
  return {
    tasks: derived.filter((task) => task.taskType === '出队回执' || task.taskType === '联合补测任务'),
    todos,
    blocked: derived.filter((task) => task.taskType === '不可办旧单'),
  }
}

export function listResurveyOrdersForView(): ResurveyOrder[] {
  return listResurveyOrders()
}

export function resetResurvey(): ActionResult {
  resetResurveyOrders()
  return { ok: true, message: '覆盖复测单已清空' }
}

