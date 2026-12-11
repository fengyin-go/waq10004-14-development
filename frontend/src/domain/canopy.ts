import type {
  CoveragePeriod,
  EntryRow,
  PairPageResult,
  ResurveyKind,
  ResurveyOrder,
  ResurveyReceipt,
  ResurveyScope,
  SamePointPair,
} from '@/data/types'

export const MODULE = 'canopy'
export const ENTITY = '冠层覆盖'
export const NAME = '冠层覆盖'
export const OPERATION_TERM = "确认记录"
export const FIELDS = ["观测点编号", "覆盖类型", "郁闭度", "采样日期", "路线", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["观测点编号", "覆盖类型", "郁闭度"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认记录": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

// 同点盖度复测相关常量。
export const CANOPY_PAGE_SIZE = 50
export const GC14_POINT = 'GC-14'
export const GC14_COVER_TYPE = '常绿阔叶林'
export const GC14_PREVIOUS_DATE = '2026-05-12'
export const GC14_CURRENT_DATE = '2026-09-18'
export const GC14_ROUTE = '样线L3-南坡'
export const GC14_PREVIOUS_COVERAGE = '54%'
export const GC14_CURRENT_COVERAGE = '62%'
export const GC14_PREVIOUS_REG_NO = 'CANO-GC14-P'
export const GC14_CURRENT_REG_NO = 'CANO-GC14-C'

const COVERAGE_TYPES = [
  '常绿阔叶林', '针阔混交林', '落叶阔叶林', '针叶林', '竹林',
  '灌丛', '经济林', '疏林',
]

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}

/** 解析盖度文本中的百分数，无法识别时返回 null，避免把非数值文本当成盖度差。 */
export function parseCoverage(text: string): number | null {
  if (text === undefined || text === null) return null
  const matched = String(text).match(/-?\d+(\.\d+)?/)
  if (!matched) return null
  const value = Number(matched[0])
  return Number.isFinite(value) ? value : null
}

function rowText(row: EntryRow, field: string): string {
  const value = row[field]
  return value === undefined || value === null ? '' : String(value)
}

/** 同点判定：真实观测点编号与覆盖类型都相同才算同一个点，覆盖类型相同也不能混点。 */
export function samePointKey(row: EntryRow): string {
  return `${rowText(row, '观测点编号')}||${rowText(row, '覆盖类型')}`
}

function toPeriod(row: EntryRow): CoveragePeriod {
  const coverage = rowText(row, '郁闭度')
  return {
    recordId: Number(row.id),
    regNo: rowText(row, '登记编号'),
    date: rowText(row, '采样日期'),
    coverage,
    coverageValue: parseCoverage(coverage),
    route: rowText(row, '路线'),
  }
}

/**
 * 按「观测点编号 + 覆盖类型」双键把已确认记录配成同点两期。
 * 只有恰好两期（一次上一期、一次当期）的点才进入复测视图，单期点保留在清单里供补录追踪。
 */
export function buildSamePointPairs(rows: EntryRow[], orders: ResurveyOrder[] = []): SamePointPair[] {
  const groups = new Map<string, EntryRow[]>()
  for (const row of rows) {
    if (row.status !== '已确认') continue
    const key = samePointKey(row)
    const bucket = groups.get(key)
    if (bucket) {
      bucket.push(row)
    } else {
      groups.set(key, [row])
    }
  }
  const activeByKey = new Map<string, ResurveyOrder>()
  for (const order of orders) {
    if (order.excluded) continue
    const key = `${order.pointCode}||${order.coverType}`
    const kept = activeByKey.get(key)
    if (!kept || order.createdAt > kept.createdAt) {
      activeByKey.set(key, order)
    }
  }
  const pairs: SamePointPair[] = []
  for (const [key, bucket] of groups) {
    if (bucket.length !== 2) continue
    const sorted = [...bucket].sort((a, b) => rowText(a, '采样日期').localeCompare(rowText(b, '采样日期')))
    const previous = toPeriod(sorted[0])
    const current = toPeriod(sorted[1])
    const diff =
      previous.coverageValue === null || current.coverageValue === null
        ? null
        : Number((current.coverageValue - previous.coverageValue).toFixed(2))
    const diffText = diff === null ? '盖度未量化' : diff > 0 ? `+${diff}个百分点` : `${diff}个百分点`
    const active = activeByKey.get(key) ?? null
    pairs.push({
      key,
      pointCode: rowText(bucket[0], '观测点编号'),
      coverType: rowText(bucket[0], '覆盖类型'),
      previous,
      current,
      diff,
      diffText,
      activeOrderNo: active ? active.orderNo : null,
      activeOrderStatus: active ? active.status : null,
    })
  }
  // 自然排序：GC-2 排在 GC-14 前；关键观测点 GC-14 置顶，末页末条为普通样点，便于翻页后直接选末条办理。
  return pairs.sort((a, b) => {
    if (a.pointCode === GC14_POINT) return -1
    if (b.pointCode === GC14_POINT) return 1
    return a.key.localeCompare(b.key, 'en')
  })
}

export function filterPairs(pairs: SamePointPair[], filters: Record<string, string>): SamePointPair[] {
  const point = filters.pointCode?.trim() ?? ''
  const coverType = filters.coverType?.trim() ?? ''
  return pairs.filter((pair) => {
    if (point && !pair.pointCode.includes(point)) return false
    if (coverType && !pair.coverType.includes(coverType)) return false
    return true
  })
}

/** 复测视图固定 50 条/页：2800 条冠层覆盖冷打开时，页面业务行不超过 92 条。 */
export function pagePairs(
  rows: EntryRow[],
  orders: ResurveyOrder[],
  filters: Record<string, string>,
  page: number,
  size: number = CANOPY_PAGE_SIZE,
): PairPageResult {
  const filtered = filterPairs(buildSamePointPairs(rows, orders), filters)
  const totalPages = Math.max(1, Math.ceil(filtered.length / size))
  const safePage = Math.min(Math.max(1, page), totalPages)
  const start = (safePage - 1) * size
  return {
    items: filtered.slice(start, start + size),
    total: filtered.length,
    page: safePage,
    size,
    totalPages,
  }
}

export function isGc14Pair(pair: Pick<SamePointPair, 'pointCode' | 'coverType'>): boolean {
  return pair.pointCode === GC14_POINT && pair.coverType === GC14_COVER_TYPE
}

export function scopeFor(kind: ResurveyKind): ResurveyScope {
  return kind === '联合复核' ? '两期联合' : '当期'
}

/** GC-14 当班授权：南侧范围上一期已被更正排除，只有北侧与两期联合可领。 */
export function gc14AllowedScopes(): ResurveyScope[] {
  return ['北侧', '两期联合']
}

export function validateApply(
  pair: SamePointPair | undefined,
  pointCode: string,
  coverType: string,
  kind: ResurveyKind,
  scope: ResurveyScope,
  orders: ResurveyOrder[],
): string | null {
  if (!pair) {
    return `没有找到观测点 ${pointCode}（覆盖类型：${coverType || '未填'}）的同点两期覆盖记录`
  }
  if (pair.pointCode !== pointCode || pair.coverType !== coverType) {
    return '观测点编号与覆盖类型必须同点匹配，不能跨编号或跨覆盖类型混点申请'
  }
  if (kind !== '单期复测' && kind !== '联合复核') {
    return '复测种类只支持单期复测或联合复核'
  }
  const openOrder = orders.find(
    (order) =>
      order.pointCode === pointCode &&
      order.coverType === coverType &&
      !order.excluded,
  )
  if (openOrder) {
    return `观测点 ${pointCode} 已有在办覆盖复测单 ${openOrder.orderNo}，不能重复申请`
  }
  if (isGc14Pair(pair)) {
    if (!gc14AllowedScopes().includes(scope)) {
      return `观测点 ${GC14_POINT} 上一期南侧范围已被更正排除，当班只授权北侧限范围复测或两期联合复核`
    }
    if (kind === '联合复核' && scope !== '两期联合') {
      return '联合复核必须按两期联合范围申请'
    }
    if (kind === '单期复测' && scope !== '北侧') {
      return `观测点 ${GC14_POINT} 单期复测只允许北侧 62% 限范围出队`
    }
  } else if (kind === '联合复核' && scope !== '两期联合') {
    return '联合复核必须按两期联合范围申请'
  } else if (kind === '单期复测' && scope !== '当期') {
    return '单期复测只能针对当期覆盖范围'
  }
  return null
}

export function nextOrderNo(orders: ResurveyOrder[]): string {
  const max = orders.reduce((highest, order) => {
    const matched = order.orderNo.match(/(\d+)$/)
    if (!matched) return highest
    return Math.max(highest, Number(matched[1]))
  }, 0)
  return `FCD-${String(max + 1).padStart(4, '0')}`
}

export function authorizedDatesFor(kind: ResurveyKind, pair: SamePointPair): string[] {
  return kind === '联合复核' ? [pair.previous.date, pair.current.date] : [pair.current.date]
}

export function limitedCoverageFor(scope: ResurveyScope, pair: SamePointPair): string | null {
  if (scope === '北侧') return pair.current.coverage
  return null
}

/** 实领互斥：同一同点对当班只能领一张在办单；联合复核实领后北侧不得再开独立出队单，反之亦然。 */
export function validateReceive(order: ResurveyOrder | undefined, orders: ResurveyOrder[]): string | null {
  if (!order) return '没有找到这张覆盖复测单'
  if (order.excluded) return `复测单 ${order.orderNo} 已随覆盖更正排除，不能再凭旧单检查该地块`
  if (order.status === '已实领') return `复测单 ${order.orderNo} 已经实领，不能重复接件`
  const conflict = orders.find(
    (item) =>
      item.orderNo !== order.orderNo &&
      item.pointCode === order.pointCode &&
      item.coverType === order.coverType &&
      !item.excluded &&
      item.status === '已实领',
  )
  if (conflict) {
    return `观测点 ${order.pointCode} 当班已实领 ${conflict.orderNo}，北侧出队与两期联合复核不能两份都领`
  }
  return null
}

export function buildReceipt(order: ResurveyOrder, receivedAt: string): ResurveyReceipt {
  const recheck =
    order.scope === '两期联合'
      ? '两期测点联合补测，北侧不再单独开出队单'
      : '南侧更正后的重新比对待办另发，本单仅限批准范围出队'
  return {
    orderNo: order.orderNo,
    pointCode: order.pointCode,
    coverType: order.coverType,
    scope: order.scope,
    // 实领回执必须带实际获准使用的观测点号和日期。
    authorizedDates: order.kind === '联合复核'
      ? [order.snapshot.previous.date, order.snapshot.current.date]
      : [order.snapshot.current.date],
    limitedCoverage: order.scope === '北侧' ? order.snapshot.current.coverage : null,
    route: order.snapshot.current.route,
    receivedAt,
    recheck,
  }
}

/**
 * 覆盖更正生效：未签收且授权范围覆盖被更正期次的旧单当场排除——
 * 当班不得凭未领旧单检查已经排除的地块；范围不重叠（如仅授权当期北侧，更正的是上一期南侧）的单仍可领，
 * 已实领旧单一律保留，仍可按编号核查当时两期原值与路线。
 */
export function shouldExcludeOnCorrection(
  order: ResurveyOrder,
  pointCode: string,
  coverType: string,
  affectedDates: string[],
): boolean {
  if (order.excluded) return false
  if (order.pointCode !== pointCode || order.coverType !== coverType) return false
  if (order.status === '已实领') return false
  const orderDates =
    order.kind === '联合复核'
      ? [order.snapshot.previous.date, order.snapshot.current.date]
      : [order.snapshot.current.date]
  return orderDates.some((date) => affectedDates.includes(date))
}

/** 按复测单编号核查当时两期原值与路线；已排除的单也保留历史快照可追。 */
export function traceByOrderNo(orders: ResurveyOrder[], orderNo: string): ResurveyOrder | undefined {
  const keyword = orderNo.trim()
  return orders.find((order) => order.orderNo === keyword)
}

export function orderRegNos(order: ResurveyOrder): string[] {
  return [order.snapshot.previous.regNo, order.snapshot.current.regNo].filter(Boolean)
}

/** 样方接件页面：把复测单派生成可办理/待办/不可办现场任务。 */
export function buildQuadratTasks(orders: ResurveyOrder[]): import('@/data/types').QuadratTask[] {
  return orders
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((order) => {
      const traceRegNos = orderRegNos(order)
      // 已排除优先：即使单据仍显示未签收，也只能作为不可办旧单提示，原值仍可按编号核查。
      if (order.excluded) {
        return {
          key: order.orderNo,
          orderNo: order.orderNo,
          pointCode: order.pointCode,
          coverType: order.coverType,
          taskType: '不可办旧单' as const,
          scope: order.scope,
          authorizedDates: [],
          limitedCoverage: null,
          route: order.snapshot.current.route,
          detail: `${order.excludeReason}；当班不得凭未领的旧覆盖复测单检查已排除地块，原值仍可按编号核查`,
          traceRegNos,
        }
      }
      if (order.status !== '已实领' || !order.receipt) {
        return {
          key: order.orderNo,
          orderNo: order.orderNo,
          pointCode: order.pointCode,
          coverType: order.coverType,
          taskType: '不可办旧单' as const,
          scope: order.scope,
          authorizedDates: [],
          limitedCoverage: null,
          route: order.snapshot.current.route,
          detail: `复测单 ${order.orderNo} 尚未签收，植被样方不能凭未领单据出队`,
          traceRegNos,
        }
      }
      if (order.scope === '两期联合') {
        return {
          key: order.orderNo,
          orderNo: order.orderNo,
          pointCode: order.pointCode,
          coverType: order.coverType,
          taskType: '联合补测任务' as const,
          scope: order.scope,
          authorizedDates: order.receipt.authorizedDates,
          limitedCoverage: null,
          route: order.receipt.route,
          detail: '两期测点一次补齐的联合复核补测任务；北侧不得再开独立出队单',
          traceRegNos,
        }
      }
      return {
        key: order.orderNo,
        orderNo: order.orderNo,
        pointCode: order.pointCode,
        coverType: order.coverType,
        taskType: '出队回执' as const,
        scope: order.scope,
        authorizedDates: order.receipt.authorizedDates,
        limitedCoverage: order.receipt.limitedCoverage,
        route: order.receipt.route,
        detail: '限范围出队回执，另可见南侧更正后的重新比对待办',
        traceRegNos,
      }
    })
}

/** 单期北侧实领后，同点南侧更正产生的重新比对待办。 */
export function buildRecheckTodos(orders: ResurveyOrder[]): import('@/data/types').QuadratTask[] {
  const todos: import('@/data/types').QuadratTask[] = []
  for (const order of orders) {
    if (order.excluded || order.status !== '已实领' || order.kind !== '单期复测') continue
    todos.push({
      key: `${order.orderNo}-recheck`,
      orderNo: order.orderNo,
      pointCode: order.pointCode,
      coverType: order.coverType,
      taskType: '重新比对待办',
      scope: '两期联合',
      authorizedDates: [order.snapshot.previous.date, order.snapshot.current.date],
      limitedCoverage: null,
      route: order.snapshot.current.route,
      detail: `上一期 ${order.snapshot.previous.date} 南侧范围已被更正，需重新比对两期原值；本待办不另开北侧出队单`,
      traceRegNos: orderRegNos(order),
    })
  }
  return todos
}

export function coverTypeForIndex(index: number): string {
  return COVERAGE_TYPES[index % COVERAGE_TYPES.length]
}
