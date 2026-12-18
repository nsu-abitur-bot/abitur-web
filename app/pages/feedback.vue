<script setup lang="ts">
import { getFeedbackReport, listFeedbackReports, updateFeedbackReportStatus } from "~/services/feedback"
import { parseUserId } from "~/services/message-filters"
import type { FaqItem } from "~/types/faq"
import type { FeedbackReportListItem, FeedbackReportResponse, FeedbackStatus } from "~/types/feedback"

const { isAdmin } = useRole()
const { showToast } = useJournalToast()

const statusFilter = ref<FeedbackStatus | null>(null)
const userIdFilter = ref("")
const sessionIdFilter = ref("")
const appliedUserId = ref<number | null>(null)
const appliedSessionId = ref<string | null>(null)
const limit = ref(50)
const offset = ref(0)
const filterError = ref("")
let detailsVersion = 0

const statusOptions: Array<{ label: string, value: FeedbackStatus | null }> = [
  { label: "Все", value: null },
  { label: "Открытые", value: "open" },
  { label: "Проверенные", value: "reviewed" },
  { label: "Игнорируемые", value: "ignored" },
]

const statusMeta: Record<FeedbackStatus, { label: string, pillClass: string }> = {
  open: { label: "Открыто", pillClass: "c-warn-pill" },
  reviewed: { label: "Проверено", pillClass: "c-brand-soft" },
  ignored: { label: "Игнорируется", pillClass: "c-paper border c-border c-muted" },
}

function getStatusMeta(statusValue: string) {
  return statusMeta[statusValue as FeedbackStatus] ?? { label: statusValue, pillClass: "c-paper border c-border c-muted" }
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

watch([statusFilter, limit], () => {
  offset.value = 0
})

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

async function applyFilters() {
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

const selectedReport = ref<FeedbackReportResponse | null>(null)
const isDetailsOpen = ref(false)
const isDetailsLoading = ref(false)
const detailsError = ref(false)
const isUpdatingStatus = ref(false)

async function openDetails(reportId: number) {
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
    showToast("Не удалось загрузить обращение")
  } finally {
    if (version === detailsVersion) {
      isDetailsLoading.value = false
    }
  }
}

async function updateStatus(reportId: number, nextStatus: FeedbackStatus) {
  isUpdatingStatus.value = true
  try {
    const updated = await updateFeedbackReportStatus(reportId, { status: nextStatus })
    if (selectedReport.value?.id === reportId) {
      selectedReport.value = updated
    }
    showToast("Статус обращения обновлён")
    await refresh()
  } catch {
    showToast("Не удалось обновить статус")
  } finally {
    isUpdatingStatus.value = false
  }
}

const faqModalOpen = ref(false)
const faqTargetReport = ref<FeedbackReportListItem | null>(null)
const faqQuestion = ref("")
const faqAnswer = ref("")
const faqSaving = ref(false)
const faqError = ref("")

function openFaqModal(report: FeedbackReportListItem) {
  faqTargetReport.value = report
  faqQuestion.value = report.question?.trim() || report.comment.trim()
  faqAnswer.value = report.bot_response?.trim() || ""
  faqError.value = ""
  faqModalOpen.value = true
}

async function saveAsFaq() {
  const question = faqQuestion.value.trim()
  const answer = faqAnswer.value.trim()
  if (!question || !answer || faqSaving.value || !faqTargetReport.value) {
    faqError.value = "Заполните и вопрос, и ответ для FAQ."
    return
  }
  faqSaving.value = true
  faqError.value = ""
  try {
    await apiFetch<FaqItem>("/api/v1/faq", {
      method: "POST",
      body: {
        question,
        answer,
        aliases: [],
        verification_status: "draft",
        source_document: null,
        source_location: null,
        confirmed_by: null,
        confirmed_at: null,
      },
    })
    if (faqTargetReport.value.status !== "reviewed") {
      await updateFeedbackReportStatus(faqTargetReport.value.id, { status: "reviewed" })
    }
    faqModalOpen.value = false
    showToast("Сохранено в FAQ и отмечено проверенным")
    await refresh()
  } catch {
    faqError.value = "Не удалось создать запись FAQ. Проверьте права и повторите."
  } finally {
    faqSaving.value = false
  }
}

function formatDate(value: string) {
  return new Date(value).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function goBack() {
  if (canGoBack.value) {
    offset.value = Math.max(0, offset.value - limit.value)
  }
}

function goForward() {
  if (canGoForward.value) {
    offset.value += limit.value
  }
}
</script>

<template>
  <div class="space-y-4 anim-stagger">
    <section class="j-card p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="eyebrow c-brand">
            КОНТРОЛЬ КАЧЕСТВА
          </div>
          <h1 class="text-2xl font-bold editorial-title c-ink mt-0.5">
            Обратная связь
          </h1>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-2.5 py-1 rounded-full c-paper border c-border text-xs c-muted tabular">
            Всего: {{ total }}
          </span>
          <button
            type="button"
            class="px-3.5 py-1.5 rounded-full border c-border c-paper text-xs font-semibold c-ink cursor-pointer"
            :disabled="status === 'pending'"
            @click="() => refresh()"
          >
            {{ status === 'pending' ? 'Обновление…' : 'Обновить' }}
          </button>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Быстрый фильтр по статусу">
        <button
          v-for="opt in statusOptions"
          :key="String(opt.value)"
          type="button"
          class="sub-btn"
          :class="{ active: statusFilter === opt.value }"
          :aria-pressed="statusFilter === opt.value"
          @click="statusFilter = opt.value"
        >
          {{ opt.label }}
        </button>
      </div>

      <div class="feedback-filters">
        <u-form-field label="Статус">
          <u-select v-model="statusFilter" :items="statusOptions" class="w-full" />
        </u-form-field>
        <u-form-field label="ID пользователя">
          <u-input
            v-model="userIdFilter"
            type="number"
            placeholder="123456"
            class="w-full"
            @keydown.enter.prevent="applyFilters"
          />
        </u-form-field>
        <u-form-field label="ID сессии">
          <u-input
            v-model="sessionIdFilter"
            placeholder="Введите идентификатор сессии"
            class="w-full"
            @keydown.enter.prevent="applyFilters"
          />
        </u-form-field>
        <u-button type="button" color="primary" class="min-h-8" @click="applyFilters">
          Применить
        </u-button>
      </div>

      <p v-if="filterError" role="alert" class="text-xs font-medium" style="color: var(--danger-text);">
        {{ filterError }}
      </p>
    </section>

    <div v-if="status === 'pending' && !reports.length" class="j-card p-5">
      <ui-empty-state kind="loading" title="Загрузка обращений…" />
    </div>

    <div v-else-if="error" class="j-card p-5">
      <ui-empty-state kind="error" title="Не удалось загрузить обращения">
        <button
          type="button"
          class="px-4 py-2 rounded-xl text-xs font-semibold border c-border c-paper c-ink cursor-pointer"
          @click="() => refresh()"
        >
          Повторить
        </button>
      </ui-empty-state>
    </div>

    <div v-else-if="!reports.length" class="j-card p-5">
      <ui-empty-state
        :kind="hasFilters ? 'no-results' : 'empty'"
        :title="hasFilters ? 'Ничего не найдено' : offset ? 'На этой странице обращений нет' : 'Обращений пока нет'"
      >
        <button
          v-if="hasFilters"
          type="button"
          class="px-4 py-2 rounded-xl text-xs font-semibold border c-border c-paper c-ink cursor-pointer"
          @click="resetFilters"
        >
          Сбросить фильтры
        </button>
      </ui-empty-state>
    </div>

    <div v-else class="space-y-3">
      <article v-for="report in reports" :key="report.id" class="j-card p-5 space-y-2.5 text-xs">
        <div class="flex flex-wrap justify-between items-center gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="px-2.5 py-0.5 rounded-full font-semibold" :class="getStatusMeta(report.status).pillClass">
              {{ getStatusMeta(report.status).label }}
            </span>
            <span class="px-2 py-0.5 rounded-full c-paper border c-border c-muted font-medium">
              {{ report.channel }}
            </span>
            <span class="c-muted tabular">#{{ report.id }} · Пользователь {{ report.user_id }}</span>
          </div>
          <span class="c-muted tabular">{{ formatDate(report.created_at) }}</span>
        </div>

        <div class="font-bold text-sm c-ink pre-wrap-anywhere">
          «{{ report.question || report.comment }}»
        </div>

        <div v-if="report.question && report.comment" class="c-muted pre-wrap-anywhere">
          Комментарий: {{ report.comment }}
        </div>

        <div v-if="report.bot_response" class="p-3 rounded-xl c-paper border c-border c-muted pre-wrap-anywhere">
          Ответ бота: {{ report.bot_response }}
        </div>

        <div class="flex flex-wrap gap-2 pt-1">
          <button
            v-if="isAdmin && report.status !== 'reviewed'"
            type="button"
            class="px-3.5 py-1.5 rounded-xl font-semibold c-brand-btn cursor-pointer"
            @click="openFaqModal(report)"
          >
            Превратить в FAQ
          </button>
          <button
            type="button"
            class="px-3 py-1.5 rounded-xl border c-border c-surface c-ink font-semibold cursor-pointer"
            @click="openDetails(report.id)"
          >
            Детали
          </button>
          <button
            v-if="report.status !== 'reviewed'"
            type="button"
            class="px-3 py-1.5 rounded-xl border c-border c-paper c-ink font-semibold cursor-pointer"
            :disabled="isUpdatingStatus"
            @click="updateStatus(report.id, 'reviewed')"
          >
            Проверено
          </button>
          <button
            v-if="report.status !== 'ignored'"
            type="button"
            class="px-3 py-1.5 rounded-xl border c-border c-paper c-muted font-semibold cursor-pointer"
            :disabled="isUpdatingStatus"
            @click="updateStatus(report.id, 'ignored')"
          >
            Игнорировать
          </button>
          <nuxt-link
            v-if="isAdmin"
            :to="report.question ? { path: '/testing', query: { q: report.question } } : '/testing'"
            class="px-3 py-1.5 rounded-xl border c-border c-surface c-ink"
          >
            Проверить в песочнице
          </nuxt-link>
        </div>
      </article>

      <div class="j-card px-5 py-3.5 flex items-center justify-between text-xs c-muted">
        <span class="tabular">Страница {{ page }}</span>
        <div class="flex gap-2">
          <button
            type="button"
            class="px-3 py-1.5 rounded-xl border c-border c-paper c-ink font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            :disabled="!canGoBack"
            @click="goBack"
          >
            Назад
          </button>
          <button
            type="button"
            class="px-3 py-1.5 rounded-xl border c-border c-paper c-ink font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            :disabled="!canGoForward"
            @click="goForward"
          >
            Вперёд
          </button>
        </div>
      </div>
    </div>

    <ui-detail-dialog v-model:open="isDetailsOpen" title="Обращение обратной связи" size="regular">
      <template #default>
        <ui-empty-state v-if="isDetailsLoading" kind="loading" title="Загрузка обращения…" />
        <ui-empty-state
          v-else-if="detailsError"
          kind="error"
          title="Не удалось загрузить обращение"
          description="Откройте его повторно."
        />
        <div v-else-if="selectedReport" class="space-y-5">
          <div class="flex flex-wrap items-center gap-3 text-xs admin-muted">
            <span>#{{ selectedReport.id }}</span>
            <span>{{ getStatusMeta(selectedReport.status).label }}</span>
            <span>{{ selectedReport.channel }}</span>
            <span>{{ formatDate(selectedReport.created_at) }}</span>
          </div>
          <section class="feedback-copy">
            <h3>Комментарий</h3>
            <p>{{ selectedReport.comment }}</p>
          </section>
          <section v-if="selectedReport.question" class="feedback-copy">
            <h3>Вопрос</h3>
            <p>{{ selectedReport.question }}</p>
          </section>
          <section v-if="selectedReport.bot_response" class="feedback-copy">
            <h3>Ответ бота</h3>
            <p>{{ selectedReport.bot_response }}</p>
          </section>
          <details class="modal-disclosure">
            <summary>Данные сессии</summary>
            <dl class="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
              <div>
                <dt>Пользователь</dt>
                <dd>{{ selectedReport.user_id }}</dd>
              </div>
              <div>
                <dt>Сессия</dt>
                <dd class="font-mono break-anywhere">
                  {{ selectedReport.session_id }}
                </dd>
              </div>
              <div v-if="selectedReport.reviewed_at">
                <dt>Проверено</dt>
                <dd>{{ formatDate(selectedReport.reviewed_at) }}</dd>
              </div>
            </dl>
          </details>
          <details v-if="selectedReport.logs_snapshot?.length" class="modal-disclosure">
            <summary>Снимок логов</summary>
            <pre>{{ JSON.stringify(selectedReport.logs_snapshot, null, 2) }}</pre>
          </details>
        </div>
      </template>
      <template v-if="selectedReport && !isDetailsLoading && !detailsError" #footer>
        <div class="flex flex-wrap items-center justify-end gap-2 w-full">
          <u-button
            v-if="selectedReport.status !== 'open'"
            color="neutral"
            variant="ghost"
            :loading="isUpdatingStatus"
            @click="updateStatus(selectedReport.id, 'open')"
          >
            Открыть снова
          </u-button>
          <u-button
            color="neutral"
            variant="ghost"
            :disabled="selectedReport.status === 'ignored'"
            :loading="isUpdatingStatus"
            @click="updateStatus(selectedReport.id, 'ignored')"
          >
            Игнорировать
          </u-button>
          <u-button
            color="primary"
            :disabled="selectedReport.status === 'reviewed'"
            :loading="isUpdatingStatus"
            @click="updateStatus(selectedReport.id, 'reviewed')"
          >
            Проверено
          </u-button>
        </div>
      </template>
    </ui-detail-dialog>

    <ui-form-dialog v-model:open="faqModalOpen" title="Превратить обращение в FAQ" size="regular">
      <template #body>
        <form id="feedback-to-faq-form" class="space-y-4" @submit.prevent="saveAsFaq">
          <u-form-field label="Вопрос абитуриента" required class="w-full">
            <u-input v-model="faqQuestion" placeholder="Сформулируйте вопрос" class="w-full" />
          </u-form-field>
          <u-form-field label="Эталонный ответ" required class="w-full">
            <u-textarea
              v-model="faqAnswer"
              :rows="5"
              placeholder="Введите точный ответ для базы FAQ…"
              class="w-full"
            />
          </u-form-field>
          <p v-if="faqError" role="alert" class="text-xs font-medium" style="color: var(--danger-text);">
            {{ faqError }}
          </p>
        </form>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <u-button
            color="neutral"
            variant="ghost"
            :disabled="faqSaving"
            @click="faqModalOpen = false"
          >
            Отмена
          </u-button>
          <u-button
            type="submit"
            form="feedback-to-faq-form"
            color="primary"
            :loading="faqSaving"
          >
            Сохранить в FAQ
          </u-button>
        </div>
      </template>
    </ui-form-dialog>
  </div>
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
