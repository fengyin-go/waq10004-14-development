import {
  GC14_COVER_TYPE,
  GC14_CURRENT_COVERAGE,
  GC14_CURRENT_DATE,
  GC14_CURRENT_REG_NO,
  GC14_POINT,
  GC14_PREVIOUS_COVERAGE,
  GC14_PREVIOUS_DATE,
  GC14_PREVIOUS_REG_NO,
  GC14_ROUTE,
  coverTypeForIndex,
} from '@/domain/canopy'
import type { EntryRow } from './types'

// 冠层覆盖播种规模：2800 条，用于核对冷打开时复测视图的分页与业务行上限。
const ROUTES = ['样线L1-东坡', '样线L2-北坡', '样线L3-南坡', '样线L4-西坡']

function confirmedRow(id: number, fields: Omit<EntryRow, 'id' | 'status' | 'pending' | 'abnormal'>): EntryRow {
  return { id, status: '已确认', pending: false, abnormal: false, ...fields }
}

function dateOffset(base: string, days: number): string {
  const date = new Date(`${base}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function padded(code: number): string {
  return String(code).padStart(4, '0')
}

/**
 * 冠层覆盖 2800 条：
 * - 3 条原始示例（草稿/待确认/已撤回各一，保留首条确认后的状态链路演示）
 * - 关键观测点 GC-14 的同点两期（上一期 54% 南侧、当期 62% 北侧，覆盖类型一致）
 * - 1 个单期点（仍可追补，不进两期复测视图）
 * - 1397 个同点两期样点，共 2794 条
 */
export function buildCanopySeedRows(): EntryRow[] {
  const rows: EntryRow[] = [
    {
      id: 1,
      status: '草稿',
      pending: true,
      abnormal: false,
      观测点编号: 'CANO-0001',
      覆盖类型: '冠层覆盖样例1',
      郁闭度: '冠层覆盖样例1',
      采样日期: '2026-04-01',
      路线: '样线示例1',
      登记编号: 'CANO-0001',
      负责人: '冠层覆盖样例1',
      生效版本: '冠层覆盖样例1',
      附注: '冠层覆盖样例1',
    },
    {
      id: 2,
      status: '待确认',
      pending: true,
      abnormal: true,
      观测点编号: 'CANO-0002',
      覆盖类型: '冠层覆盖样例2',
      郁闭度: '冠层覆盖样例2',
      采样日期: '2026-04-02',
      路线: '样线示例2',
      登记编号: 'CANO-0002',
      负责人: '冠层覆盖样例2',
      生效版本: '冠层覆盖样例2',
      附注: '冠层覆盖样例2',
    },
    {
      id: 3,
      status: '已撤回',
      pending: false,
      abnormal: true,
      观测点编号: 'CANO-0003',
      覆盖类型: '冠层覆盖样例3',
      郁闭度: '冠层覆盖样例3',
      采样日期: '2026-04-03',
      路线: '样线示例3',
      登记编号: 'CANO-0003',
      负责人: '冠层覆盖样例3',
      生效版本: '冠层覆盖样例3',
      附注: '冠层覆盖样例3',
    },
    // GC-14 上一期：南侧范围原始记录，后续可通过覆盖更正被更正排除。
    confirmedRow(4, {
      观测点编号: GC14_POINT,
      覆盖类型: GC14_COVER_TYPE,
      郁闭度: GC14_PREVIOUS_COVERAGE,
      采样日期: GC14_PREVIOUS_DATE,
      路线: GC14_ROUTE,
      登记编号: GC14_PREVIOUS_REG_NO,
      负责人: '观察员-07',
      生效版本: 'v2025.2',
      附注: '上一期南侧范围记录，覆盖更正前原值',
    }),
    // GC-14 当期：北侧 62%，经核实并由班长授权可单独复测。
    confirmedRow(5, {
      观测点编号: GC14_POINT,
      覆盖类型: GC14_COVER_TYPE,
      郁闭度: GC14_CURRENT_COVERAGE,
      采样日期: GC14_CURRENT_DATE,
      路线: GC14_ROUTE,
      登记编号: GC14_CURRENT_REG_NO,
      负责人: '观察员-07',
      生效版本: 'v2026.2',
      附注: '当期北侧62%，经核实，班长已授权单独复测',
    }),
    // 单期点：只有当期记录，保留在观察点清单里可追补。
    confirmedRow(6, {
      观测点编号: 'GC-SOLO-1',
      覆盖类型: '灌丛',
      郁闭度: '38%',
      采样日期: '2026-09-14',
      路线: '样线L2-北坡',
      登记编号: 'CANO-SOLO1-C',
      负责人: '观察员-12',
      生效版本: 'v2026.2',
      附注: '仅当期一期，上一期测点待补',
    }),
  ]

  let id = 7
  for (let index = 1; index <= 1397; index += 1) {
    const code = padded(index)
    const coverType = coverTypeForIndex(index)
    const route = ROUTES[index % ROUTES.length]
    const previousValue = 40 + (index % 30)
    const delta = (index % 11) - 5
    const currentValue = Math.max(5, Math.min(95, previousValue + delta))
    const previousDate = dateOffset('2026-05-08', index % 7)
    const currentDate = dateOffset('2026-09-10', index % 8)
    rows.push(
      confirmedRow(id, {
        观测点编号: `GC-${code}`,
        覆盖类型: coverType,
        郁闭度: `${previousValue}%`,
        采样日期: previousDate,
        路线: route,
        登记编号: `CANO-${code}-P`,
        负责人: `观察员-${padded((index % 16) + 1)}`,
        生效版本: 'v2025.2',
        附注: `上一期覆盖记录（${previousDate}）`,
      }),
    )
    id += 1
    rows.push(
      confirmedRow(id, {
        观测点编号: `GC-${code}`,
        覆盖类型: coverType,
        郁闭度: `${currentValue}%`,
        采样日期: currentDate,
        路线: route,
        登记编号: `CANO-${code}-C`,
        负责人: `观察员-${padded((index % 16) + 1)}`,
        生效版本: 'v2026.2',
        附注: `当期覆盖记录（${currentDate}）`,
      }),
    )
    id += 1
  }
  return rows
}
