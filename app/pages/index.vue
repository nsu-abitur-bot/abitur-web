<script setup lang="ts">
import type { components } from "#openapi"
import { listContentProposals } from "~/services/content-proposals"
import { formatPassRate } from "~/services/evaluations"
import { listFeedbackReports } from "~/services/feedback"
import type { TopicStat } from "~/services/topics"
import { getTopicStats } from "~/services/topics"

type AccuracyDashboard = components["schemas"]["AccuracyDashboard"]
type MessagePageResponse = components["schemas"]["MessagePageResponse"]

const { showToast } = useJournalToast()

const {
  data: topicsRaw,
  status: topicsStatus,
  error: topicsError,
  refresh: refreshTopics,
} = useAsyncData<TopicStat[]>("pulse-topics", () => getTopicStats(), { lazy: true })

const {
  data: accuracyData,
  status: accuracyStatus,
  error: accuracyError,
  refresh: refreshAccuracy,
} = useAsyncData<AccuracyDashboard>(
  "pulse-accuracy",
  () => apiFetch<AccuracyDashboard>("/api/v1/evals/accuracy", { query: { limit: 1, offset: 0 } }),
  { lazy: true },
)

const {
  data: decisionsData,
  status: decisionsStatus,
  refresh: refreshDecisions,
} = useAsyncData(
  "pulse-decisions",
  async () => {
    const [fbRes, propRes] = await Promise.allSettled([
      listFeedbackReports({ status: "open", limit: 3, offset: 0 }),
      listContentProposals(),
    ])
    return {
      feedback: fbRes.status === "fulfilled" ? fbRes.value : null,
      feedbackError: fbRes.status === "rejected",
      proposals: propRes.status === "fulfilled" ? propRes.value : null,
      proposalsError: propRes.status === "rejected",
    }
  },
  { lazy: true },
)

const {
  data: messagesData,
  status: messagesStatus,
  error: messagesError,
  refresh: refreshMessages,
} = useAsyncData<MessagePageResponse>(
  "pulse-messages",
  () => apiFetch<MessagePageResponse>("/api/v1/messages/page", { query: { limit: 3, offset: 0 } }),
  { lazy: true },
)

function pluralize(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n) % 100
  const mod10 = abs % 10
  if (abs >= 11 && abs <= 19) {
    return many
  }
  if (mod10 === 1) {
    return one
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return few
  }
  return many
}

function extractTopicLabel(item: TopicStat, index: number): string {
  for (const key of ["label", "name", "title", "topic_label", "topic"]) {
    const value = item[key]
    if (typeof value === "string" && value.trim()) {
      return value.trim()
    }
  }
  return `Тема ${index + 1}`
}

function extractTopicCount(item: TopicStat): number {
  for (const key of ["count", "total", "messages", "value"]) {
    const value = item[key]
    if (typeof value === "number" && Number.isFinite(value)) {
      return value
    }
  }
  return 0
}

const parsedTopics = computed(() => {
  const list = topicsRaw.value ?? []
  return list
    .map((item, index) => ({
      label: extractTopicLabel(item, index),
      count: extractTopicCount(item),
    }))
    .filter(item => item.count > 0)
    .sort((a, b) => b.count - a.count)
})

const totalTopicCount = computed(() => parsedTopics.value.reduce((sum, item) => sum + item.count, 0))

const topTopics = computed(() => {
  const slice = parsedTopics.value.slice(0, 4)
  const maxCount = slice[0]?.count ?? 0
  const total = totalTopicCount.value
  const opacities = [1, 0.72, 0.5, 0.35]
  return slice.map((item, index) => {
    const pct = total > 0 ? Math.round((item.count / total) * 100) : 0
    const width = maxCount > 0 ? Math.max(8, Math.round((item.count / maxCount) * 86)) : 0
    return {
      label: item.label,
      value: `${pct}% · ${item.count.toLocaleString("ru-RU")}`,
      width,
      opacity: opacities[index] ?? 0.35,
    }
  })
})

const topicsTotalBadge = computed(() => {
  if (topicsStatus.value === "pending" && !topicsRaw.value) {
    return "Загрузка…"
  }
  const total = totalTopicCount.value
  return `${total.toLocaleString("ru-RU")} ${pluralize(total, "диалог", "диалога", "диалогов")}`
})

const latestAccuracyRun = computed(() => {
  const data = accuracyData.value
  if (!data) {
    return null
  }
  return data.monthly?.[0]?.run
    ?? data.runs?.find(run => run.status === "completed")
    ?? data.runs?.[0]
    ?? null
})

const accuracyRateText = computed(() => {
  if (accuracyStatus.value === "pending" && !accuracyData.value) {
    return "…"
  }
  return formatPassRate(latestAccuracyRun.value?.pass_rate)
})

const accuracySummary = computed(() => {
  if (accuracyStatus.value === "pending" && !accuracyData.value) {
    return "Загружаем результаты автооценки…"
  }
  if (accuracyError.value) {
    return "Не удалось загрузить отчёт автооценки."
  }
  const datasetTotal = accuracyData.value?.dataset?.total ?? latestAccuracyRun.value?.total ?? null
  if (!datasetTotal && !latestAccuracyRun.value) {
    return "Эталонный набор для автооценки ещё не настроен."
  }
  if (accuracyData.value?.active_id) {
    return `Сейчас выполняется новый замер качества (${datasetTotal ?? "—"} сценариев).`
  }
  if (latestAccuracyRun.value && latestAccuracyRun.value.passed !== null && latestAccuracyRun.value.total !== null) {
    return `Точность по эталонному набору (${datasetTotal ?? latestAccuracyRun.value.total} сценариев): ${latestAccuracyRun.value.passed} из ${latestAccuracyRun.value.total} точных ответов.`
  }
  return `Эталонный набор включает ${datasetTotal} сценариев. Завершённых замеров пока нет.`
})

const openFeedbackCount = computed(() => {
  const fb = decisionsData.value?.feedback
  if (!fb) {
    return 0
  }
  return fb.total ?? fb.reports.length
})

const feedbackPreview = computed(() => {
  if (decisionsStatus.value === "pending" && !decisionsData.value) {
    return "Загружаем список обращений…"
  }
  if (decisionsData.value?.feedbackError) {
    return "Не удалось загрузить обращения"
  }
  const reports = decisionsData.value?.feedback?.reports ?? []
  if (!reports.length) {
    return "Открытых жалоб из Mini App нет"
  }
  return reports
    .map(item => (item.question || item.comment || "").trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(" · ") || "Обращения ждут разбора"
})

const pendingProposals = computed(() => {
  const list = decisionsData.value?.proposals ?? []
  return list.filter(item => item.status !== "approved" && item.status !== "rejected")
})

const proposalsPreview = computed(() => {
  if (decisionsStatus.value === "pending" && !decisionsData.value) {
    return "Загружаем предложения по базе знаний…"
  }
  if (decisionsData.value?.proposalsError) {
    return "Не удалось загрузить предложения"
  }
  if (!pendingProposals.value.length) {
    return "Все предложения по обновлению сайта разобраны"
  }
  return pendingProposals.value
    .slice(0, 2)
    .map(item => (item.title || item.source_url || "").trim())
    .filter(Boolean)
    .join(" · ") || "Обнаружены обновления на сайте"
})

const recentMessages = computed(() => (messagesData.value?.items ?? []).slice(0, 3))

function formatChannel(value?: string | null): string {
  const norm = value?.trim().toLowerCase()
  if (norm === "tg" || norm === "telegram") {
    return "Telegram"
  }
  if (norm === "max") {
    return "MAX"
  }
  if (norm === "vk") {
    return "VK"
  }
  if (norm === "web") {
    return "Web"
  }
  return value?.trim() || "Бот"
}

function formatMessageTime(isoDate: string): string {
  const date = new Date(isoDate)
  if (Number.isNaN(date.getTime())) {
    return "—"
  }
  const now = new Date()
  const sameDay = date.toDateString() === now.toDateString()
  return sameDay
    ? date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
}

async function retryBlock(fn: () => Promise<void>, label: string) {
  await fn()
  showToast(`Обновлено: ${label}`)
}
</script>

<template>
  <div class="grid grid-cols-1 md:grid-cols-12 gap-4 anim-stagger">
    <div class="md:col-span-7 j-card p-6 flex flex-col justify-between space-y-5">
      <div class="flex items-start justify-between gap-2">
        <div>
          <div class="eyebrow c-brand">
            ПУЛЬС НЕДЕЛИ
          </div>
          <h1 class="text-2xl font-bold editorial-title c-ink mt-1">
            О чём спрашивают абитуриенты
          </h1>
        </div>
        <span class="text-xs px-2.5 py-1 rounded-full c-paper c-muted tabular shrink-0">{{ topicsTotalBadge }}</span>
      </div>

      <div v-if="topicsStatus === 'pending' && !topicsRaw" class="space-y-3.5 text-xs">
        <div v-for="idx in 4" :key="idx" class="space-y-1.5">
          <div class="flex justify-between">
            <span class="h-3.5 w-40 rounded c-paper inline-block" />
            <span class="h-3.5 w-14 rounded c-paper inline-block" />
          </div>
          <div class="h-2.5 rounded-full c-paper" />
        </div>
      </div>

      <div v-else-if="topicsError" class="p-4 rounded-2xl border c-border c-paper flex items-center justify-between gap-3 text-xs">
        <span class="c-muted">Не удалось загрузить статистику по темам.</span>
        <button type="button" class="px-3 py-1.5 rounded-xl font-semibold c-brand-soft cursor-pointer shrink-0" @click="retryBlock(refreshTopics, 'темы')">
          Повторить
        </button>
      </div>

      <div v-else-if="!topTopics.length" class="p-4 rounded-2xl border c-border c-paper text-xs c-muted">
        Данных по темам пока нет — распределение появится после первых диалогов.
      </div>

      <div v-else class="space-y-3.5 text-xs">
        <div v-for="t in topTopics" :key="t.label" class="space-y-1.5">
          <div class="flex justify-between gap-2">
            <span class="font-semibold c-ink truncate">{{ t.label }}</span>
            <span class="font-bold tabular c-brand shrink-0">{{ t.value }}</span>
          </div>
          <div class="h-2.5 rounded-full c-paper overflow-hidden">
            <div class="h-full rounded-full c-brand-bg bar-fill-x" :style="{ width: `${t.width}%`, opacity: t.opacity }" />
          </div>
        </div>
      </div>

      <div class="pt-3 border-t c-border flex justify-between items-center text-xs">
        <span class="c-muted">Всего активных тем: {{ parsedTopics.length }}</span>
        <nuxt-link to="/gaps" class="font-semibold c-brand hover:underline">
          Открыть пробелы →
        </nuxt-link>
      </div>
    </div>

    <div class="md:col-span-5 p-6 text-white flex flex-col justify-between relative overflow-hidden c-brand-bg j-hero-brand">
      <div class="absolute inset-y-0 right-0 w-1/3 arch-stripes pointer-events-none" />
      <div class="relative z-10 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <div class="eyebrow opacity-85">
            АВТООЦЕНКА КАЧЕСТВА
          </div>
          <button
            v-if="accuracyError"
            type="button"
            class="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/20 hover:bg-white/30 cursor-pointer"
            @click="retryBlock(refreshAccuracy, 'автооценка')"
          >
            Повторить
          </button>
        </div>
        <div class="text-4xl font-bold editorial-title tabular">
          {{ accuracyRateText }}
        </div>
        <p class="text-xs opacity-90 leading-relaxed">
          {{ accuracySummary }}
        </p>
      </div>
      <div class="relative z-10 mt-6 space-y-2">
        <nuxt-link to="/testing" class="block text-center w-full py-2.5 px-4 rounded-xl bg-white text-xs font-bold transition hover:opacity-95" style="color: #202330;">
          Проверить ответ бота →
        </nuxt-link>
        <nuxt-link to="/evals" class="block text-center w-full py-2 px-4 rounded-xl bg-white/15 text-xs font-medium text-white transition hover:bg-white/25">
          Отчёт автооценки
        </nuxt-link>
      </div>
    </div>

    <div class="md:col-span-6 j-card p-5 space-y-3">
      <div class="flex justify-between items-center gap-2">
        <div class="eyebrow c-brand">
          ТРЕБУЕТ РЕШЕНИЯ СЕГОДНЯ
        </div>
        <button
          v-if="decisionsData?.feedbackError || decisionsData?.proposalsError"
          type="button"
          class="text-xs font-semibold c-brand hover:underline cursor-pointer"
          @click="retryBlock(refreshDecisions, 'задачи на сегодня')"
        >
          Обновить
        </button>
      </div>
      <div class="space-y-2 text-xs">
        <nuxt-link to="/feedback" class="p-3.5 rounded-2xl border c-border c-paper flex items-center justify-between gap-3 row-hover">
          <div class="min-w-0">
            <div class="font-semibold c-ink">
              <template v-if="decisionsStatus === 'pending' && !decisionsData">
                Загрузка обращений…
              </template>
              <template v-else-if="decisionsData?.feedbackError">
                Обратная связь недоступна
              </template>
              <template v-else>
                {{ openFeedbackCount }} {{ pluralize(openFeedbackCount, 'обращение', 'обращения', 'обращений') }} из Mini App
              </template>
            </div>
            <div class="c-muted mt-0.5 truncate">
              {{ feedbackPreview }}
            </div>
          </div>
          <span class="px-2.5 py-1 rounded-full font-semibold c-warn-pill shrink-0">Разобрать</span>
        </nuxt-link>
        <nuxt-link to="/rag/proposals" class="p-3.5 rounded-2xl border c-border c-paper flex items-center justify-between gap-3 row-hover">
          <div class="min-w-0">
            <div class="font-semibold c-ink">
              <template v-if="decisionsStatus === 'pending' && !decisionsData">
                Загрузка предложений…
              </template>
              <template v-else-if="decisionsData?.proposalsError">
                Предложения недоступны
              </template>
              <template v-else>
                {{ pendingProposals.length }} {{ pluralize(pendingProposals.length, 'предложение', 'предложения', 'предложений') }} по обновлению сайта
              </template>
            </div>
            <div class="c-muted mt-0.5 truncate">
              {{ proposalsPreview }}
            </div>
          </div>
          <span class="px-2.5 py-1 rounded-full font-semibold c-brand-soft shrink-0">Проверить</span>
        </nuxt-link>
      </div>
    </div>

    <div class="md:col-span-6 j-card p-5 space-y-3">
      <div class="flex justify-between items-center">
        <div class="eyebrow c-muted">
          ПОСЛЕДНИЕ ДИАЛОГИ
        </div>
        <nuxt-link to="/messages" class="text-xs font-semibold c-brand hover:underline">
          Все сообщения →
        </nuxt-link>
      </div>

      <div v-if="messagesStatus === 'pending' && !messagesData" class="space-y-2 text-xs">
        <div v-for="idx in 3" :key="idx" class="p-3.5 rounded-2xl border c-border c-paper space-y-1.5">
          <div class="h-3.5 w-3/4 rounded c-surface" />
          <div class="h-3 w-1/2 rounded c-surface" />
        </div>
      </div>

      <div v-else-if="messagesError" class="p-4 rounded-2xl border c-border c-paper flex items-center justify-between gap-3 text-xs">
        <span class="c-muted">Не удалось загрузить последние диалоги.</span>
        <button type="button" class="px-3 py-1.5 rounded-xl font-semibold c-brand-soft cursor-pointer shrink-0" @click="retryBlock(refreshMessages, 'диалоги')">
          Повторить
        </button>
      </div>

      <div v-else-if="!recentMessages.length" class="p-4 rounded-2xl border c-border c-paper text-xs c-muted">
        Сообщений пока нет.
      </div>

      <div v-else class="space-y-2 text-xs">
        <nuxt-link
          v-for="m in recentMessages"
          :key="m.id"
          to="/messages"
          class="p-3.5 rounded-2xl border c-border c-paper flex justify-between items-center gap-2 row-hover"
        >
          <div class="min-w-0">
            <div class="font-medium c-ink truncate">
              «{{ m.user_text }}»
            </div>
            <div class="c-muted mt-0.5 truncate">
              {{ formatChannel(m.messenger) }} · {{ m.username ? `@${m.username}` : `ID ${m.user_id}` }} · {{ formatMessageTime(m.created_at) }}
            </div>
          </div>
          <span class="shrink-0 px-2 py-0.5 rounded-full c-brand-soft font-semibold">{{ formatChannel(m.messenger) }}</span>
        </nuxt-link>
      </div>
    </div>
  </div>
</template>
