<template>
  <section class="page" data-module="canopy-resurvey">
    <header class="page-head">
      <div>
        <h2>同点盖度变化复测</h2>
        <p class="page-desc">
          按真实观测点编号与覆盖类型双键配对两期覆盖，核对盖度差后可直接申请植被样方覆盖复测单；同编号同类型才同点，覆盖类型相同也不混点。
        </p>
      </div>
      <div class="page-actions">
        <RouterLink class="btn" data-testid="go-quadrat-dispatch" to="/quadrat/dispatch">前往样方接件</RouterLink>
      </div>
    </header>

    <div class="stat-row">
      <article class="stat-card">
        <span class="stat-label">同点两期样点</span>
        <strong class="stat-value" data-testid="stat-pair-total">{{ total }}</strong>
      </article>
      <article class="stat-card">
        <span class="stat-label">未签收复测单</span>
        <strong class="stat-value" data-testid="stat-order-pending">{{ pendingOrders }}</strong>
      </article>
      <article class="stat-card">
        <span class="stat-label">已实领复测单</span>
        <strong class="stat-value" data-testid="stat-order-received">{{ receivedOrders }}</strong>
      </article>
      <article class="stat-card">
        <span class="stat-label">已排除旧单</span>
        <strong class="stat-value" data-testid="stat-order-excluded">{{ excludedOrders }}</strong>
      </article>
    </div>

    <form class="filter-bar" data-testid="pair-filter" @submit.prevent="reload(1)">
      <label class="filter-item">
        <span>观测点编号</span>
        <input v-model="filters.pointCode" data-testid="filter-pair-point" placeholder="如 GC-14" />
      </label>
      <label class="filter-item">
        <span>覆盖类型</span>
        <input v-model="filters.coverType" data-testid="filter-pair-type" placeholder="如 常绿阔叶林" />
      </label>
      <button class="btn primary" data-testid="pair-query" type="submit">查询</button>
      <button class="btn ghost" data-testid="pair-reset" type="button" @click="resetFilters">重置条件</button>
    </form>

    <form class="filter-bar" data-testid="trace-form" @submit.prevent="traceOrder">
      <label class="filter-item">
        <span>复测单编号核查（含已排除旧单）</span>
        <input v-model="traceNo" data-testid="trace-input" placeholder="如 FCD-0001" />
      </label>
      <button class="btn" data-testid="trace-button" type="submit">按编号核查</button>
    </form>

    <div class="table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th>观测点编号</th>
            <th>覆盖类型</th>
            <th>上一期登记编号</th>
            <th>上一期采样日期</th>
            <th>上一期郁闭度</th>
            <th>当期登记编号</th>
            <th>当期采样日期</th>
            <th>当期郁闭度</th>
            <th>盖度差</th>
            <th>路线</th>
            <th>在办复测单</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="pair in pairs"
            :key="pair.key"
            :data-testid="`pair-row-${pair.pointCode}`"
            :data-point="pair.pointCode"
          >
            <td>{{ pair.pointCode }}</td>
            <td>{{ pair.coverType }}</td>
            <td>{{ pair.previous.regNo }}</td>
            <td>{{ pair.previous.date }}</td>
            <td>{{ pair.previous.coverage }}</td>
            <td>{{ pair.current.regNo }}</td>
            <td>{{ pair.current.date }}</td>
            <td>{{ pair.current.coverage }}</td>
            <td data-testid="pair-diff">{{ pair.diffText }}</td>
            <td>{{ pair.current.route }}</td>
            <td>
              <span v-if="pair.activeOrderNo" :data-testid="`active-order-${pair.pointCode}`">
                {{ pair.activeOrderNo }}（{{ pair.activeOrderStatus }}）
              </span>
              <span v-else>—</span>
            </td>
            <td class="row-actions">
              <button
                class="link"
                type="button"
                :data-testid="`apply-${pair.pointCode}`"
                @click="openApply(pair)"
              >
                申请复测单
              </button>
              <button
                class="link"
                type="button"
                :data-testid="`correct-${pair.pointCode}`"
                @click="openCorrect(pair)"
              >
                覆盖更正
              </button>
            </td>
          </tr>
          <tr v-if="!pairs.length">
            <td colspan="12" class="empty-state">没有匹配的同点两期覆盖记录</td>
          </tr>
        </tbody>
      </table>
    </div>

    <footer class="page-foot">
      <span data-testid="pair-page-info">第 {{ page }} / {{ totalPages }} 页，本页 {{ pairs.length }} 条，共 {{ total }} 个同点样点</span>
      <span class="pager">
        <button class="btn" data-testid="page-first" type="button" :disabled="page <= 1" @click="reload(1)">首页</button>
        <button class="btn" data-testid="page-prev" type="button" :disabled="page <= 1" @click="reload(page - 1)">上一页</button>
        <button class="btn" data-testid="page-next" type="button" :disabled="page >= totalPages" @click="reload(page + 1)">下一页</button>
        <button class="btn" data-testid="page-last" type="button" :disabled="page >= totalPages" @click="reload(totalPages)">末页</button>
      </span>
    </footer>

    <div v-if="applyTarget" class="modal-backdrop" data-testid="apply-modal">
      <form class="modal" @submit.prevent="submitApply">
        <h3>申请覆盖复测单</h3>
        <dl class="dag-detail">
          <dt>观测点编号</dt><dd data-testid="apply-point">{{ applyTarget.pointCode }}</dd>
          <dt>覆盖类型</dt><dd>{{ applyTarget.coverType }}</dd>
          <dt>上一期</dt><dd>{{ applyTarget.previous.date }} {{ applyTarget.previous.coverage }}（{{ applyTarget.previous.regNo }}）</dd>
          <dt>当期</dt><dd>{{ applyTarget.current.date }} {{ applyTarget.current.coverage }}（{{ applyTarget.current.regNo }}）</dd>
          <dt>盖度差</dt><dd>{{ applyTarget.diffText }}</dd>
          <dt>路线</dt><dd>{{ applyTarget.current.route }}</dd>
        </dl>
        <label class="create-field">
          <span>复测种类与现场范围</span>
          <select v-model="applyKind" data-testid="apply-kind">
            <option value="单期复测">单期复测（{{ applyTarget.pointCode === 'GC-14' ? '北侧62%限范围' : '当期范围' }}）</option>
            <option value="联合复核">联合复核（一次补齐两期测点）</option>
          </select>
        </label>
        <label class="create-field">
          <span>附注</span>
          <input v-model="applyRemark" data-testid="apply-remark" />
        </label>
        <p v-if="applyTarget.pointCode === 'GC-14'" class="page-desc" data-testid="gc14-note">
          GC-14：上一期南侧范围已被更正排除，当期北侧 62% 经核实且班长已授权单独复测；两期重新比对也已授权，但当班只能领取北侧复测或联合复核之一。
        </p>
        <div class="page-actions">
          <button class="btn" type="button" @click="applyTarget = null">取消</button>
          <button class="btn primary" data-testid="apply-submit" type="submit">提交申请</button>
        </div>
      </form>
    </div>

    <div v-if="correctTarget" class="modal-backdrop" data-testid="correct-modal">
      <form class="modal" @submit.prevent="submitCorrect">
        <h3>覆盖更正</h3>
        <dl class="dag-detail">
          <dt>观测点编号</dt><dd data-testid="correct-point">{{ correctTarget.pointCode }}</dd>
          <dt>覆盖类型</dt><dd>{{ correctTarget.coverType }}</dd>
        </dl>
        <label class="create-field">
          <span>更正期次</span>
          <select v-model.number="correctRecordId" data-testid="correct-period">
            <option :value="correctTarget.previous.recordId">上一期（{{ correctTarget.previous.date }} 原值 {{ correctTarget.previous.coverage }}）</option>
            <option :value="correctTarget.current.recordId">当期（{{ correctTarget.current.date }} 原值 {{ correctTarget.current.coverage }}）</option>
          </select>
        </label>
        <label class="create-field">
          <span>更正后郁闭度</span>
          <input v-model="correctCoverage" data-testid="correct-coverage" placeholder="如 48%" />
        </label>
        <label class="create-field">
          <span>更正原因</span>
          <input v-model="correctReason" data-testid="correct-reason" placeholder="如 南侧范围勘界更正" />
        </label>
        <div class="page-actions">
          <button class="btn" type="button" @click="correctTarget = null">取消</button>
          <button class="btn primary" data-testid="correct-submit" type="submit">更正生效</button>
        </div>
      </form>
    </div>

    <div v-if="traceOrderDetail" class="modal-backdrop" data-testid="trace-modal">
      <div class="modal">
        <h3>复测单核查：{{ traceOrderDetail.orderNo }}</h3>
        <dl class="dag-detail">
          <dt>观测点编号</dt><dd data-testid="trace-point">{{ traceOrderDetail.pointCode }}</dd>
          <dt>覆盖类型</dt><dd>{{ traceOrderDetail.coverType }}</dd>
          <dt>复测种类</dt><dd>{{ traceOrderDetail.kind }} / {{ traceOrderDetail.scope }}</dd>
          <dt>单据状态</dt><dd>
            {{ traceOrderDetail.status }}
            <span v-if="traceOrderDetail.excluded" data-testid="trace-excluded">（已排除：{{ traceOrderDetail.excludeReason }}）</span>
          </dd>
          <dt>上一期原值</dt><dd>{{ traceOrderDetail.snapshot.previous.date }} {{ traceOrderDetail.snapshot.previous.coverage }}（{{ traceOrderDetail.snapshot.previous.regNo }}）</dd>
          <dt>当期原值</dt><dd>{{ traceOrderDetail.snapshot.current.date }} {{ traceOrderDetail.snapshot.current.coverage }}（{{ traceOrderDetail.snapshot.current.regNo }}）</dd>
          <dt>盖度差</dt><dd>{{ traceOrderDetail.snapshot.diffText }}</dd>
          <dt>路线</dt><dd data-testid="trace-route">{{ traceOrderDetail.snapshot.current.route }}</dd>
          <dt>实领回执</dt>
          <dd v-if="traceOrderDetail.receipt" data-testid="trace-receipt">
            {{ traceOrderDetail.receipt.receivedAt }} 实领；获准日期 {{ traceOrderDetail.receipt.authorizedDates.join('、') }}
            <template v-if="traceOrderDetail.receipt.limitedCoverage">；限范围盖度 {{ traceOrderDetail.receipt.limitedCoverage }}</template>
          </dd>
          <dd v-else>未签收</dd>
        </dl>
        <div class="page-actions">
          <button class="btn primary" type="button" @click="traceOrderDetail = null">关闭</button>
        </div>
      </div>
    </div>

    <footer class="page-foot">
      <span v-if="message" :class="messageOk ? '' : 'error-text'" data-testid="resurvey-message">{{ message }}</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import {
  applyResurveyOrder,
  correctCanopyCoverage,
  listCanopyPairs,
  listResurveyOrdersForView,
  traceResurveyOrder,
} from '@/api/local-service'
import type { PairPageResult, ResurveyKind, ResurveyOrder, SamePointPair } from '@/data/types'

const pairs = ref<SamePointPair[]>([])
const total = ref(0)
const page = ref(1)
const totalPages = ref(1)
const filters = ref<Record<string, string>>({ pointCode: '', coverType: '' })
const orders = ref<ResurveyOrder[]>([])
const message = ref('')
const messageOk = ref(true)

const pendingOrders = computed(() => orders.value.filter((order) => !order.excluded && order.status === '未签收').length)
const receivedOrders = computed(() => orders.value.filter((order) => !order.excluded && order.status === '已实领').length)
const excludedOrders = computed(() => orders.value.filter((order) => order.excluded).length)

function notify(ok: boolean, text: string) {
  messageOk.value = ok
  message.value = text
}

function reload(targetPage = page.value) {
  const payload: PairPageResult = listCanopyPairs(filters.value, targetPage)
  pairs.value = payload.items
  total.value = payload.total
  page.value = payload.page
  totalPages.value = payload.totalPages
  orders.value = listResurveyOrdersForView()
}

function resetFilters() {
  filters.value = { pointCode: '', coverType: '' }
  reload(1)
}

const applyTarget = ref<SamePointPair | null>(null)
const applyKind = ref<ResurveyKind>('单期复测')
const applyRemark = ref('')

function openApply(pair: SamePointPair) {
  applyTarget.value = pair
  applyKind.value = '单期复测'
  applyRemark.value = ''
  message.value = ''
}

function submitApply() {
  if (!applyTarget.value) return
  const result = applyResurveyOrder({
    pointCode: applyTarget.value.pointCode,
    coverType: applyTarget.value.coverType,
    kind: applyKind.value,
    scope: applyKind.value === '单期复测' && applyTarget.value.pointCode === 'GC-14' ? '北侧' : undefined,
    remark: applyRemark.value,
  })
  notify(result.ok, result.message)
  if (result.ok) applyTarget.value = null
  reload()
}

const correctTarget = ref<SamePointPair | null>(null)
const correctRecordId = ref(0)
const correctCoverage = ref('')
const correctReason = ref('')

function openCorrect(pair: SamePointPair) {
  correctTarget.value = pair
  correctRecordId.value = pair.previous.recordId
  correctCoverage.value = ''
  correctReason.value = ''
  message.value = ''
}

function submitCorrect() {
  if (!correctTarget.value) return
  const result = correctCanopyCoverage({
    pointCode: correctTarget.value.pointCode,
    coverType: correctTarget.value.coverType,
    recordId: correctRecordId.value,
    newCoverage: correctCoverage.value,
    reason: correctReason.value,
  })
  notify(result.ok, result.message)
  if (result.ok) correctTarget.value = null
  reload()
}

const traceNo = ref('')
const traceOrderDetail = ref<ResurveyOrder | null>(null)

function traceOrder() {
  const result = traceResurveyOrder(traceNo.value)
  notify(result.ok, result.message)
  if (result.ok && result.order) {
    traceOrderDetail.value = result.order
  }
}

onMounted(() => reload(1))
</script>
