<template>
  <section class="page" data-module="quadrat-dispatch">
    <header class="page-head">
      <div>
        <h2>植被样方接件</h2>
        <p class="page-desc">
          凭覆盖复测单实领现场任务：北侧限范围出队回执或两期联合补测任务；同点当班只能领取其一。未签收旧单与已排除地块不得据此检查。
        </p>
      </div>
      <div class="page-actions">
        <RouterLink class="btn" data-testid="go-resurvey" to="/canopy/resurvey">返回同点盖度复测视图</RouterLink>
      </div>
    </header>

    <div class="stat-row">
      <article class="stat-card">
        <span class="stat-label">可办现场任务</span>
        <strong class="stat-value" data-testid="stat-task-total">{{ tasks.length }}</strong>
      </article>
      <article class="stat-card">
        <span class="stat-label">重新比对待办</span>
        <strong class="stat-value" data-testid="stat-todo-total">{{ todos.length }}</strong>
      </article>
      <article class="stat-card">
        <span class="stat-label">不可办/未签收旧单</span>
        <strong class="stat-value" data-testid="stat-blocked-total">{{ blocked.length }}</strong>
      </article>
    </div>

    <form class="filter-bar" data-testid="dispatch-filter" @submit.prevent="reload">
      <label class="filter-item">
        <span>按观测点编号筛选</span>
        <input v-model="pointFilter" data-testid="dispatch-filter-point" placeholder="如 GC-14" />
      </label>
      <button class="btn primary" data-testid="dispatch-query" type="submit">查询</button>
      <button class="btn ghost" type="button" @click="pointFilter = ''; reload()">重置条件</button>
    </form>

    <h3>待签收复测单</h3>
    <div class="table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th>复测单编号</th>
            <th>观测点编号</th>
            <th>覆盖类型</th>
            <th>复测种类</th>
            <th>现场范围</th>
            <th>获准日期</th>
            <th>路线</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="order in pendingOrders" :key="order.orderNo" :data-testid="`pending-row-${order.orderNo}`">
            <td>{{ order.orderNo }}</td>
            <td>{{ order.pointCode }}</td>
            <td>{{ order.coverType }}</td>
            <td>{{ order.kind }}</td>
            <td>{{ order.scope }}</td>
            <td>{{ pendingDates(order).join('、') }}</td>
            <td>{{ order.snapshot.current.route }}</td>
            <td class="row-actions">
              <button
                class="link"
                type="button"
                :data-testid="`receive-${order.orderNo}`"
                @click="receive(order.orderNo)"
              >
                接件实领
              </button>
            </td>
          </tr>
          <tr v-if="!pendingOrders.length">
            <td colspan="8" class="empty-state">暂无待签收复测单</td>
          </tr>
        </tbody>
      </table>
    </div>

    <h3>已实领现场任务</h3>
    <div class="table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th>复测单编号</th>
            <th>任务类型</th>
            <th>观测点编号</th>
            <th>覆盖类型</th>
            <th>现场范围</th>
            <th>获准观测点号与日期</th>
            <th>限范围盖度</th>
            <th>路线</th>
            <th>任务说明</th>
            <th>可追登记编号</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="task in tasks" :key="task.key" :data-testid="`task-row-${task.orderNo}`">
            <td>{{ task.orderNo }}</td>
            <td data-testid="task-type">{{ task.taskType }}</td>
            <td>{{ task.pointCode }}</td>
            <td>{{ task.coverType }}</td>
            <td>{{ task.scope }}</td>
            <td data-testid="task-dates">{{ task.pointCode }}：{{ task.authorizedDates.join('、') }}</td>
            <td>{{ task.limitedCoverage ?? '—' }}</td>
            <td>{{ task.route }}</td>
            <td>{{ task.detail }}</td>
            <td>{{ task.traceRegNos.join('、') }}</td>
          </tr>
          <tr v-if="!tasks.length">
            <td colspan="10" class="empty-state">暂无已实领任务，先在待签收清单接件</td>
          </tr>
        </tbody>
      </table>
    </div>

    <h3>南侧更正重新比对待办</h3>
    <div class="table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th>来源复测单</th>
            <th>观测点编号</th>
            <th>覆盖类型</th>
            <th>待办类型</th>
            <th>两期日期</th>
            <th>路线</th>
            <th>说明</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="todo in todos" :key="todo.key" :data-testid="`todo-row-${todo.orderNo}`">
            <td>{{ todo.orderNo }}</td>
            <td>{{ todo.pointCode }}</td>
            <td>{{ todo.coverType }}</td>
            <td data-testid="todo-type">{{ todo.taskType }}</td>
            <td>{{ todo.authorizedDates.join('、') }}</td>
            <td>{{ todo.route }}</td>
            <td>{{ todo.detail }}</td>
          </tr>
          <tr v-if="!todos.length">
            <td colspan="7" class="empty-state">暂无重新比对待办</td>
          </tr>
        </tbody>
      </table>
    </div>

    <h3>不可办旧单与未签收提示</h3>
    <div class="table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th>复测单编号</th>
            <th>观测点编号</th>
            <th>覆盖类型</th>
            <th>状态</th>
            <th>说明</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in blocked" :key="item.key" :data-testid="`blocked-row-${item.orderNo}`">
            <td>{{ item.orderNo }}</td>
            <td>{{ item.pointCode }}</td>
            <td>{{ item.coverType }}</td>
            <td data-testid="blocked-status">{{ item.scope }}</td>
            <td>{{ item.detail }}</td>
          </tr>
          <tr v-if="!blocked.length">
            <td colspan="5" class="empty-state">没有不可办旧单</td>
          </tr>
        </tbody>
      </table>
    </div>

    <footer class="page-foot">
      <span v-if="message" :class="messageOk ? '' : 'error-text'" data-testid="dispatch-message">{{ message }}</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import {
  listQuadratTasks,
  listResurveyOrdersForView,
  receiveResurveyOrder,
} from '@/api/local-service'
import type { QuadratTask, ResurveyOrder } from '@/data/types'

const allOrders = ref<ResurveyOrder[]>([])
const tasks = ref<QuadratTask[]>([])
const todos = ref<QuadratTask[]>([])
const blocked = ref<QuadratTask[]>([])
const pointFilter = ref('')
const message = ref('')
const messageOk = ref(true)

const pendingOrders = computed(() =>
  allOrders.value.filter(
    (order) =>
      !order.excluded &&
      order.status === '未签收' &&
      (!pointFilter.value.trim() || order.pointCode.includes(pointFilter.value.trim())),
  ),
)

function pendingDates(order: ResurveyOrder): string[] {
  return order.kind === '联合复核'
    ? [order.snapshot.previous.date, order.snapshot.current.date]
    : [order.snapshot.current.date]
}

function receive(orderNo: string) {
  const result = receiveResurveyOrder(orderNo)
  messageOk.value = result.ok
  message.value = result.message
  reload()
}

function reload() {
  allOrders.value = listResurveyOrdersForView()
  const payload = listQuadratTasks()
  const keyword = pointFilter.value.trim()
  const keep = (task: QuadratTask) => !keyword || task.pointCode.includes(keyword)
  tasks.value = payload.tasks.filter(keep)
  todos.value = payload.todos.filter(keep)
  blocked.value = payload.blocked.filter(keep)
}

onMounted(reload)
</script>
