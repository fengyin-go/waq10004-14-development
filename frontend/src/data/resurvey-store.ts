import type { ResurveyOrder } from './types'

// 覆盖复测单独立落盘，避免和各业务模块的 EntryRow 记录混写。
const STORAGE_KEY = 'eco-monitor:resurvey-orders'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function readStorage(): ResurveyOrder[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return []
  }
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as ResurveyOrder[]) : []
  } catch {
    return []
  }
}

let cache: ResurveyOrder[] | null = null

export function listResurveyOrders(): ResurveyOrder[] {
  if (cache === null) {
    cache = readStorage()
  }
  return cache
}

export function saveResurveyOrders(orders: ResurveyOrder[]): void {
  cache = clone(orders)
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cache))
  }
}

export function resetResurveyOrders(): ResurveyOrder[] {
  saveResurveyOrders([])
  return []
}

export function resurveyStorageKey(): string {
  return STORAGE_KEY
}
