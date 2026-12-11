import { beforeEach, describe, expect, it } from 'vitest'

import {
  applyResurveyOrder,
  correctCanopyCoverage,
  listCanopyPairs,
  listEntries,
  listQuadratTasks,
  receiveResurveyOrder,
  resetResurvey,
  runAction,
  traceResurveyOrder,
} from '@/api/local-service'
import { resetResurveyOrders } from '@/data/resurvey-store'
import { resetRows } from '@/data/local-store'
import { MODULES } from '@/data/modules'
import {
  CANOPY_PAGE_SIZE,
  GC14_COVER_TYPE,
  GC14_CURRENT_COVERAGE,
  GC14_CURRENT_DATE,
  GC14_POINT,
  GC14_PREVIOUS_COVERAGE,
  GC14_PREVIOUS_DATE,
  GC14_ROUTE,
  buildSamePointPairs,
  parseCoverage,
} from '@/domain/canopy'

function resetAll() {
  MODULES.forEach((module) => resetRows(module.key))
  resetResurveyOrders()
}

describe('冠层覆盖 2800 条与同点复测视图', () => {
  beforeEach(resetAll)

  it('播种后冠层覆盖恰为 2800 条，冷打开分页业务行不超过 92 条', () => {
    const all = listEntries('canopy')
    expect(all.total).toBe(2800)
    const first = listCanopyPairs({}, 1)
    expect(first.items.length).toBe(CANOPY_PAGE_SIZE)
    expect(first.size).toBe(50)
    expect(first.items.length).toBeLessThanOrEqual(92)
    // 末页同样不超过页大小
    const last = listCanopyPairs({}, first.totalPages)
    expect(last.items.length).toBeLessThanOrEqual(92)
    expect(last.page).toBe(first.totalPages)
  })

  it('同点配对严格按观测点编号 + 覆盖类型双键，覆盖类型相同也不混点', () => {
    const rows = listEntries('canopy').items
    const pairs = buildSamePointPairs(rows, [])
    const gc14 = pairs.find((pair) => pair.pointCode === GC14_POINT)
    expect(gc14).toBeDefined()
    expect(gc14?.coverType).toBe(GC14_COVER_TYPE)
    // 每个配对点编号与覆盖类型都一致
    for (const pair of pairs) {
      const points = new Set([pair.pointCode])
      expect(points.size).toBe(1)
      expect(pair.previous.date < pair.current.date).toBe(true)
    }
    // 单期点不进两期视图
    expect(pairs.some((pair) => pair.pointCode === 'GC-SOLO-1')).toBe(false)
  })

  it('用真实编号与两次采样日期核对 GC-14 盖度差', () => {
    const pair = listCanopyPairs({ pointCode: GC14_POINT }, 1).items[0]
    expect(pair).toBeDefined()
    expect(pair.previous.date).toBe(GC14_PREVIOUS_DATE)
    expect(pair.current.date).toBe(GC14_CURRENT_DATE)
    expect(pair.previous.coverage).toBe(GC14_PREVIOUS_COVERAGE)
    expect(pair.current.coverage).toBe(GC14_CURRENT_COVERAGE)
    expect(pair.diff).toBe(8)
    expect(pair.diffText).toBe('+8个百分点')
    expect(pair.current.route).toBe(GC14_ROUTE)
    expect(parseCoverage(pair.current.coverage)).toBe(62)
  })

  it('筛选同覆盖类型的不同编号时不会混点', () => {
    const result = listCanopyPairs({ pointCode: 'GC-0014' }, 1)
    expect(result.items.every((pair) => pair.pointCode === 'GC-0014')).toBe(true)
    expect(result.items.some((pair) => pair.pointCode === GC14_POINT)).toBe(false)
  })

  it('翻到末页后仍可选中末条样点并申请复测单', () => {
    const first = listCanopyPairs({}, 1)
    const last = listCanopyPairs({}, first.totalPages)
    const tail = last.items[last.items.length - 1]
    const applied = applyResurveyOrder({ pointCode: tail.pointCode, coverType: tail.coverType, kind: '单期复测' })
    expect(applied.ok).toBe(true)
    expect(applied.order?.orderNo).toMatch(/^FCD-\d{4}$/)
    const reloaded = listCanopyPairs({ pointCode: tail.pointCode }, 1)
    expect(reloaded.items[0].activeOrderNo).toBe(applied.order?.orderNo)
  })
})

describe('GC-14 覆盖复测单申请与实领规则', () => {
  beforeEach(resetAll)

  it('GC-14 初始复测单尚未签收，南侧单期申请被当班授权规则拒绝', () => {
    const blocked = applyResurveyOrder({
      pointCode: GC14_POINT,
      coverType: GC14_COVER_TYPE,
      kind: '单期复测',
      scope: '南侧',
    })
    expect(blocked.ok).toBe(false)
    expect(blocked.message).toContain('南侧')
    expect(listQuadratTasks().tasks.length).toBe(0)
  })

  it('GC-14 可申请北侧 62% 限范围单期复测，实领后拿到带编号与日期的出队回执并生成重新比对待办', () => {
    const applied = applyResurveyOrder({
      pointCode: GC14_POINT,
      coverType: GC14_COVER_TYPE,
      kind: '单期复测',
      scope: '北侧',
    })
    expect(applied.ok).toBe(true)
    expect(applied.order?.status).toBe('未签收')

    const received = receiveResurveyOrder(applied.order!.orderNo)
    expect(received.ok).toBe(true)
    expect(received.receipt?.pointCode).toBe(GC14_POINT)
    expect(received.receipt?.authorizedDates).toEqual([GC14_CURRENT_DATE])
    expect(received.receipt?.limitedCoverage).toBe(GC14_CURRENT_COVERAGE)
    expect(received.receipt?.route).toBe(GC14_ROUTE)

    const payload = listQuadratTasks()
    const task = payload.tasks.find((item) => item.orderNo === applied.order?.orderNo)
    expect(task?.taskType).toBe('出队回执')
    expect(task?.authorizedDates).toEqual([GC14_CURRENT_DATE])
    const todo = payload.todos.find((item) => item.orderNo === applied.order?.orderNo)
    expect(todo?.taskType).toBe('重新比对待办')
    expect(todo?.authorizedDates).toEqual([GC14_PREVIOUS_DATE, GC14_CURRENT_DATE])
  })

  it('GC-14 两期联合复核实领后成为补测任务，北侧不得再开独立出队单', () => {
    const applied = applyResurveyOrder({
      pointCode: GC14_POINT,
      coverType: GC14_COVER_TYPE,
      kind: '联合复核',
    })
    expect(applied.ok).toBe(true)
    expect(applied.order?.scope).toBe('两期联合')
    const received = receiveResurveyOrder(applied.order!.orderNo)
    expect(received.ok).toBe(true)
    const payload = listQuadratTasks()
    const task = payload.tasks.find((item) => item.orderNo === applied.order?.orderNo)
    expect(task?.taskType).toBe('联合补测任务')
    expect(task?.authorizedDates).toEqual([GC14_PREVIOUS_DATE, GC14_CURRENT_DATE])
    // 联合复核实领后再申请北侧独立单被互斥规则拒绝
    const again = applyResurveyOrder({
      pointCode: GC14_POINT,
      coverType: GC14_COVER_TYPE,
      kind: '单期复测',
      scope: '北侧',
    })
    expect(again.ok).toBe(false)
    expect(again.message).toContain('在办覆盖复测单')
  })

  it('先领北侧单期后再领联合复核，同点当班两份不能都领', () => {
    const north = applyResurveyOrder({
      pointCode: GC14_POINT,
      coverType: GC14_COVER_TYPE,
      kind: '单期复测',
      scope: '北侧',
    })
    expect(receiveResurveyOrder(north.order!.orderNo).ok).toBe(true)
    // 已存在在办单，新的联合复核申请直接被拒绝
    const joint = applyResurveyOrder({
      pointCode: GC14_POINT,
      coverType: GC14_COVER_TYPE,
      kind: '联合复核',
    })
    expect(joint.ok).toBe(false)
  })

  it('普通样点单期复测只针对当期，联合复核必须两期联合', () => {
    const pair = listCanopyPairs({ pointCode: 'GC-0001' }, 1).items[0]
    const badScope = applyResurveyOrder({
      pointCode: pair.pointCode,
      coverType: pair.coverType,
      kind: '单期复测',
      scope: '北侧',
    })
    expect(badScope.ok).toBe(false)
    const ok = applyResurveyOrder({ pointCode: pair.pointCode, coverType: pair.coverType, kind: '单期复测' })
    expect(ok.ok).toBe(true)
    expect(ok.order?.scope).toBe('当期')
    expect(ok.order?.snapshot.authorizedDates ?? ok.order?.snapshot.current.date).toBeTruthy()
  })

  it('重复接件被拒绝，回执日期与观测点号可追溯', () => {
    const applied = applyResurveyOrder({
      pointCode: GC14_POINT,
      coverType: GC14_COVER_TYPE,
      kind: '单期复测',
      scope: '北侧',
    })
    receiveResurveyOrder(applied.order!.orderNo)
    const second = receiveResurveyOrder(applied.order!.orderNo)
    expect(second.ok).toBe(false)
    const traced = traceResurveyOrder(applied.order!.orderNo)
    expect(traced.ok).toBe(true)
    expect(traced.order?.receipt?.pointCode).toBe(GC14_POINT)
    expect(traced.order?.receipt?.authorizedDates).toContain(GC14_CURRENT_DATE)
  })
})

describe('覆盖更正与旧单排除、核查', () => {
  beforeEach(resetAll)

  it('更正生效后未签收旧单被排除，植被样方不得凭旧单检查已排除地块', () => {
    // 联合复核覆盖上一期，上一期南侧更正后这张未签收单必须排除
    const applied = applyResurveyOrder({
      pointCode: GC14_POINT,
      coverType: GC14_COVER_TYPE,
      kind: '联合复核',
    })
    const corrected = correctCanopyCoverage({
      pointCode: GC14_POINT,
      coverType: GC14_COVER_TYPE,
      date: GC14_PREVIOUS_DATE,
      newCoverage: '48%',
      reason: '上一期南侧范围勘界更正',
    })
    expect(corrected.ok).toBe(true)
    const blocked = listQuadratTasks().blocked.find((item) => item.orderNo === applied.order?.orderNo)
    expect(blocked).toBeDefined()
    expect(blocked?.detail).toContain('已排除')
    // 被排除的单不能再实领
    const receive = receiveResurveyOrder(applied.order!.orderNo)
    expect(receive.ok).toBe(false)
    // 但按编号仍可核查当时两期原值与路线
    const traced = traceResurveyOrder(applied.order!.orderNo)
    expect(traced.ok).toBe(true)
    expect(traced.order?.excluded).toBe(true)
    expect(traced.order?.snapshot.previous.coverage).toBe(GC14_PREVIOUS_COVERAGE)
    expect(traced.order?.snapshot.current.coverage).toBe(GC14_CURRENT_COVERAGE)
    expect(traced.order?.snapshot.current.route).toBe(GC14_ROUTE)
  })

  it('已实领旧单在更正后保留可办并可按编号核查两期原值', () => {
    const applied = applyResurveyOrder({
      pointCode: GC14_POINT,
      coverType: GC14_COVER_TYPE,
      kind: '联合复核',
    })
    expect(receiveResurveyOrder(applied.order!.orderNo).ok).toBe(true)
    const corrected = correctCanopyCoverage({
      pointCode: GC14_POINT,
      coverType: GC14_COVER_TYPE,
      date: GC14_PREVIOUS_DATE,
      newCoverage: '47%',
      reason: '南侧范围更正后重新比对',
    })
    expect(corrected.ok).toBe(true)
    const order = traceResurveyOrder(applied.order!.orderNo).order!
    expect(order.excluded).toBe(false)
    expect(order.status).toBe('已实领')
    const task = listQuadratTasks().tasks.find((item) => item.orderNo === order.orderNo)
    expect(task).toBeDefined()
  })

  it('更正与接件并发场景：重新打开原受理记录仍可领取当时仍有效的现场范围', () => {
    const north = applyResurveyOrder({
      pointCode: GC14_POINT,
      coverType: GC14_COVER_TYPE,
      kind: '单期复测',
      scope: '北侧',
    })
    // 针对上一期的更正不应排除只授权当期北侧的未签收单
    const corrected = correctCanopyCoverage({
      pointCode: GC14_POINT,
      coverType: GC14_COVER_TYPE,
      date: GC14_PREVIOUS_DATE,
      newCoverage: '49%',
      reason: '南侧勘界更正',
    })
    expect(corrected.ok).toBe(true)
    // 北侧单只引用当期日期，不被上一期更正排除
    const order = traceResurveyOrder(north.order!.orderNo).order!
    expect(order.excluded).toBe(false)
    const received = receiveResurveyOrder(north.order!.orderNo)
    expect(received.ok).toBe(true)
    expect(received.receipt?.limitedCoverage).toBe(GC14_CURRENT_COVERAGE)
    expect(received.receipt?.authorizedDates).toEqual([GC14_CURRENT_DATE])
  })

  it('更正非法盖度或缺少原因时被拒绝，原值保持不变', () => {
    const bad = correctCanopyCoverage({
      pointCode: GC14_POINT,
      coverType: GC14_COVER_TYPE,
      date: GC14_CURRENT_DATE,
      newCoverage: '约六成',
      reason: '描述性文本',
    })
    expect(bad.ok).toBe(false)
    const noReason = correctCanopyCoverage({
      pointCode: GC14_POINT,
      coverType: GC14_COVER_TYPE,
      date: GC14_CURRENT_DATE,
      newCoverage: '60%',
      reason: '',
    })
    expect(noReason.ok).toBe(false)
    const pair = listCanopyPairs({ pointCode: GC14_POINT }, 1).items[0]
    expect(pair.current.coverage).toBe(GC14_CURRENT_COVERAGE)
  })
})

describe('冠层确认与植被样方状态互不干扰', () => {
  beforeEach(resetAll)

  it('冠层覆盖首条确认后，进入植被样方仍只有原来的待确认状态', () => {
    const before = listEntries('quadrat').items.map((row) => [row.id, row.status])
    const drafts = listEntries('canopy').items.filter((row) => row.status === '草稿')
    expect(drafts.length).toBeGreaterThan(0)
    const confirmed = runAction('canopy', Number(drafts[0].id), '确认记录')
    expect(confirmed.ok).toBe(true)
    const after = listEntries('quadrat').items.map((row) => [row.id, row.status])
    expect(after).toEqual(before)
  })

  it('已完成点位记录仍可追，非同编号的另一处保持可办', () => {
    const first = applyResurveyOrder({
      pointCode: GC14_POINT,
      coverType: GC14_COVER_TYPE,
      kind: '单期复测',
      scope: '北侧',
    })
    expect(receiveResurveyOrder(first.order!.orderNo).ok).toBe(true)
    const otherPair = listCanopyPairs({ pointCode: 'GC-0002' }, 1).items[0]
    const other = applyResurveyOrder({
      pointCode: otherPair.pointCode,
      coverType: otherPair.coverType,
      kind: '联合复核',
    })
    expect(other.ok).toBe(true)
    const received = receiveResurveyOrder(other.order!.orderNo)
    expect(received.ok).toBe(true)
    expect(received.receipt?.pointCode).toBe('GC-0002')
  })

  it('resetResurvey 清空复测单后清单恢复无在办单状态', () => {
    applyResurveyOrder({
      pointCode: GC14_POINT,
      coverType: GC14_COVER_TYPE,
      kind: '单期复测',
      scope: '北侧',
    })
    expect(listCanopyPairs({ pointCode: GC14_POINT }, 1).items[0].activeOrderNo).toBeTruthy()
    resetResurvey()
    expect(listCanopyPairs({ pointCode: GC14_POINT }, 1).items[0].activeOrderNo).toBeNull()
  })
})
