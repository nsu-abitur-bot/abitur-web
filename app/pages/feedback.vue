<script setup lang="ts">
import { getFeedbackReport, listFeedbackReports, updateFeedbackReportStatus } from "~/services/feedback"
import { parseUserId } from "~/services/message-filters"
import type { FeedbackReportResponse, FeedbackStatus } from "~/types/feedback"

const statusFilter = ref<FeedbackStatus | null>(null)
const userIdFilter = ref("")
const sessionIdFilter = ref("")
const appliedUserId = ref<number | null>(null)
const appliedSessionId = ref<string | null>(null)
const limit = ref(50)
const offset = ref(0)
const toast = useToast()
const filterError = ref("")
let detailsVersion = 0

const statusOptions: Array<{ label: string, value: FeedbackStatus | null }> = [
  { label: "Все", value: null },
  { label: "Открытые", value: "open" },
  { label: "Проверенные", value: "reviewed" },
  { label: "Игнорировать", value: "ignored" },
]

const statusMeta: Record<FeedbackStatus, { label: string, color: "primary" | "success" | "warning" | "neutral" }> = {
  open: { label: "Открыто", color: "warning" },
  reviewed: { label: "Проверено", color: "success" },
  ignored: { label: "Игнорируется", color: "neutral" },
}

const getStatusMeta = (status: string) => {
  return statusMeta[status as FeedbackStatus] ?? { label: status, color: "neutral" as const }
}

const { data, status, error, refresh } = await useAsyncData("feedback-reports", () => listFeedbackReports({
  status: statusFilter.value,
  user_id: appliedUserId.value,
  session_id: appliedSessionId.value,
  limit: limit.value,
  offset: offset.value,
}), {
  watch: [statusFilter, limit, offset],
})

const reports = computed(() => data.value?.reports ?? [])
const total = computed(() => data.value?.total ?? 0)
const page = computed(() => Math.floor(offset.value / limit.value) + 1)
const canGoBack = computed(() => offset.value > 0)
const canGoForward = computed(() => offset.value + limit.value < total.value)

const hasFilters = computed(() => statusFilter.value !== null || appliedUserId.value !== null || appliedSessionId.value !== null)
async function resetFilters() {
  userIdFilter.value = ""
  sessionIdFilter.value = ""
  filterError.value = ""
  appliedUserId.value = null
  appliedSessionId.value = null
  statusFilter.value = null
  offset.value = 0
  await refresh()
}

const selectedReport = ref<FeedbackReportResponse | null>(null)
const isDetailsOpen = ref(false)
const isDetailsLoading = ref(false)
const detailsError = ref(false)
const isUpdatingStatus = ref(false)

watch([statusFilter, limit], () => {
  offset.value = 0
})

const applyFilters = async () => {
  filterError.value = ""
  try {
    appliedUserId.value = parseUserId(userIdFilter.value) ?? null
  } catch {
    filterError.value = "Введите целый идентификатор пользователя."
    return
  }
  appliedSessionId.value = sessionIdFilter.value.trim() || null
  offset.value = 0
  await refresh()
}

const openDetails = async (reportId: number) => {
  const version = ++detailsVersion
  isDetailsOpen.value = true
  selectedReport.value = null
  detailsError.value = false
  isDetailsLoading.value = true
  try {
    const report = await getFeedbackReport(reportId)
    if (version === detailsVersion) {
      selectedReport.value = report
    }
  } catch {
    if (version === detailsVersion) {
      detailsError.value = true
    }
    toast.add({ title: "Ошибка", description: "Не удалось загрузить обращение", color: "error" })
  } finally {
    if (version === detailsVersion) {
      isDetailsLoading.value = false
    }
  }
}

const updateStatus = async (reportId: number, nextStatus: FeedbackStatus) => {
  isUpdatingStatus.value = true
  try {
    const updated = await updateFeedbackReportStatus(reportId, { status: nextStatus })
    if (selectedReport.value?.id === reportId) {
      selectedReport.value = updated
    }
    toast.add({ title: "Статус обновлен", color: "success" })
    await refresh()
  } catch {
    toast.add({ title: "Ошибка", description: "Не удалось обновить статус", color: "error" })
  } finally {
    isUpdatingStatus.value = false
  }
}

const formatDate = (value: string) => {
  return new Date(value).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

const goBack = () => {
  if (canGoBack.value) {
    offset.value = Math.max(0, offset.value - limit.value)
  }
}

const goForward = () => {
  if (canGoForward.value) {
    offset.value += limit.value
  }
}
</script>

<template lang="pug">
ui-page(title="Обратная связь" eyebrow="Триаж качества")
  template(#actions)
    u-button(
      icon="i-heroicons-arrow-path"
      color="neutral"
      variant="soft"
      class="rounded-full"
      :loading="status === 'pending'"
      @click="() => refresh()"
    ) Обновить

  ui-box(title="Фильтры" eyebrow="Отбор обращений")
    div(class="feedback-filters")
      u-form-field(label="Статус")
        u-select(v-model="statusFilter" :items="statusOptions" class="w-full")
      u-form-field(label="ID пользователя")
        u-input(v-model="userIdFilter" type="number" placeholder="123456" class="w-full" @keydown.enter.prevent="applyFilters")
      u-form-field(label="ID сессии")
        u-input(v-model="sessionIdFilter" placeholder="Введите идентификатор сессии" class="w-full" @keydown.enter.prevent="applyFilters")
      u-button(color="primary" @click="applyFilters") Применить

  p(v-if="filterError" role="alert" class="text-error text-sm") {{ filterError }}

  ui-box(v-if="(status === 'pending' && !reports.length) || error || !reports.length" :title="`Обращения (${total})`")
    ui-empty-state(v-if="status === 'pending' && !reports.length" kind="loading" title="Загрузка обращений…")
    ui-empty-state(v-else-if="error" kind="error" title="Не удалось загрузить обращения")
      u-button(color="neutral" variant="outline" @click="() => refresh()") Повторить
    ui-empty-state(v-else :kind="hasFilters ? 'no-results' : 'empty'" :title="hasFilters ? 'Ничего не найдено' : offset ? 'На этой странице обращений нет' : 'Обращений пока нет'")
      u-button(v-if="hasFilters" color="neutral" variant="outline" @click="resetFilters") Сбросить фильтры

  template(v-else)
    div(class="flex flex-wrap items-center justify-between gap-2")
      h2(class="text-base font-semibold") Обращения ({{ total }})
      span(class="text-xs admin-muted tabular-nums") Страница {{ page }}

    div(class="space-y-3")
      article(
        v-for="report in reports"
        :key="report.id"
        class="admin-panel space-y-2.5 text-xs"
      )
        div(class="flex flex-wrap items-center justify-between gap-2")
          div(class="flex flex-wrap items-center gap-2")
            span(
              class="px-2.5 py-0.5 rounded-full font-semibold"
              :class="report.status === 'reviewed' ? 'admin-pill-brand' : report.status === 'open' ? 'admin-pill-warn' : 'border border-[var(--admin-rule)] bg-[var(--admin-canvas)] admin-muted'"
            ) {{ getStatusMeta(report.status).label }}
            span(
              v-if="report.channel"
              class="px-2 py-0.5 rounded-full border border-[var(--admin-rule)] bg-[var(--admin-canvas)] font-medium"
            ) {{ report.channel }}
            span(class="admin-muted tabular-nums") {{ `#${report.id}` }}
            span(class="admin-muted tabular-nums") Пользователь {{ report.user_id }}
          span(class="admin-muted tabular-nums") {{ formatDate(report.created_at) }}
        p(class="font-bold text-sm text-[var(--admin-ink)] pre-wrap-anywhere") {{ report.comment }}
        div(
          v-if="report.question"
          class="p-3 rounded-xl border border-[var(--admin-rule)] bg-[var(--admin-canvas)] admin-muted line-clamp-2 break-anywhere"
        ) Вопрос: {{ report.question }}
        div(class="flex flex-wrap gap-2 pt-1")
          u-button(color="neutral" variant="outline" size="sm" class="rounded-xl" @click="openDetails(report.id)") Детали
          u-button(
            v-if="report.status !== 'reviewed'"
            color="primary"
            size="sm"
            class="rounded-xl"
            :loading="isUpdatingStatus"
            @click="updateStatus(report.id, 'reviewed')"
          ) Проверено
          u-button(
            v-if="report.status !== 'ignored'"
            color="neutral"
            variant="soft"
            size="sm"
            class="rounded-xl"
            :loading="isUpdatingStatus"
            @click="updateStatus(report.id, 'ignored')"
          ) Игнорировать

    div(class="flex items-center justify-between text-sm admin-muted")
      span Страница {{ page }}
      div(class="flex gap-2")
        u-button(color="neutral" variant="soft" size="sm" class="rounded-xl" :disabled="!canGoBack" @click="goBack") Назад
        u-button(color="neutral" variant="soft" size="sm" class="rounded-xl" :disabled="!canGoForward" @click="goForward") Вперед

  ui-detail-dialog(v-model:open="isDetailsOpen" title="Обращение обратной связи" size="regular")
    template(#default)
      ui-empty-state(v-if="isDetailsLoading" kind="loading" title="Загрузка обращения…")
      ui-empty-state(v-else-if="detailsError" kind="error" title="Не удалось загрузить обращение" description="Откройте его повторно.")
      div(v-else-if="selectedReport" class="space-y-5")
        div(class="flex flex-wrap items-center gap-3 text-xs admin-muted")
          span {{ '#' + selectedReport.id }}
          span {{ getStatusMeta(selectedReport.status).label }}
          span {{ selectedReport.channel }}
          span {{ formatDate(selectedReport.created_at) }}
        section.feedback-copy
          h3 Комментарий
          p {{ selectedReport.comment }}
        section.feedback-copy(v-if="selectedReport.question")
          h3 Вопрос
          p {{ selectedReport.question }}
        section.feedback-copy(v-if="selectedReport.bot_response")
          h3 Ответ бота
          p {{ selectedReport.bot_response }}
        details.modal-disclosure
          summary Данные сессии
          dl(class="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3")
            div
              dt Пользователь
              dd {{ selectedReport.user_id }}
            div
              dt Сессия
              dd(class="font-mono break-anywhere") {{ selectedReport.session_id }}
            div(v-if="selectedReport.reviewed_at")
              dt Проверено
              dd {{ formatDate(selectedReport.reviewed_at) }}
        details.modal-disclosure(v-if="selectedReport.logs_snapshot?.length")
          summary Снимок логов
          pre {{ JSON.stringify(selectedReport.logs_snapshot, null, 2) }}
    template(v-if="selectedReport && !isDetailsLoading && !detailsError" #footer)
      div(class="flex flex-wrap items-center justify-end gap-2 w-full")
        u-button(v-if="selectedReport.status !== 'open'" color="neutral" variant="ghost" :loading="isUpdatingStatus" @click="updateStatus(selectedReport.id, 'open')") Открыть снова
        u-button(color="neutral" variant="ghost" :disabled="selectedReport.status === 'ignored'" :loading="isUpdatingStatus" @click="updateStatus(selectedReport.id, 'ignored')") Игнорировать
        u-button(color="primary" :disabled="selectedReport.status === 'reviewed'" :loading="isUpdatingStatus" @click="updateStatus(selectedReport.id, 'reviewed')") Проверено
</template>

<style scoped>
.feedback-filters {
  display: grid;
  grid-template-columns: minmax(120px, 1fr) minmax(140px, 1fr) minmax(180px, 1.5fr) auto;
  align-items: end;
  gap: 16px 12px;
}

.feedback-filters > * {
  min-width: 0;
}
@media (width <= 1000px) {
  .feedback-filters {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (width <= 600px) {
  .feedback-filters {
    grid-template-columns: minmax(0, 1fr);
  }

  .feedback-filters > button {
    justify-self: start;
  }
}
</style>
