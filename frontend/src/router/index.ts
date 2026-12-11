import { createRouter, createWebHistory } from 'vue-router'

import CanopyResurveyView from '@/views/CanopyResurveyView.vue'
import Overview from '@/views/Overview.vue'
import QuadratDispatchView from '@/views/QuadratDispatchView.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/canopy/resurvey', name: 'canopy-resurvey', component: CanopyResurveyView },
    { path: '/quadrat/dispatch', name: 'quadrat-dispatch', component: QuadratDispatchView },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
