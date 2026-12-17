<script setup lang="ts">
import type { components } from "#openapi"
import { listContentProposals } from "~/services/content-proposals"
import { formatPassRate } from "~/services/evaluations"
import { listFeedbackReports } from "~/services/feedback"
import type { TopicStat } from "~/services/topics"
import { getTopicStats } from "~/services/topics"

type AccuracyDashboard = components["schemas"]["AccuracyDashboard"]
type MessagePageResponse = components["schemas"]["MessagePageResponse"]

const { data: accuracy, status: accuracyStatus, error: accuracyError } = await useAsyncData(
  "overview-accuracy",
  () => apiFetch<AccuracyDashboard>("/api/v1/evals/accuracy", { query: { limit: 1, offset: 0 } }),
  { lazy: true },
)

const { data: topicsRaw, status: topicsStatus, error: topicsError } = await useAsyncData(
  "overview-topics",
  () => getTopicStats(),
  { lazy: true },
)

const { data: feedbackData, status: feedbackStatus, error: feedbackError } = await useAsyncData(
  "overview-feedback",
  () => listFeedbackReports({ status: "open", limit: 5, offset: 0 }),
  { lazy: true },
)

const { data: proposalsData, status: proposalsStatus, error: proposalsError } = await useAsyncData(
  "overview-proposals",
  () => listContentProposals(),
  { lazy: true },
)

const { data: messagesData, status: messagesStatus, error: messagesError } = await useAsyncData(
  "overview-messages",
  () => apiFetch<MessagePageResponse>("/api/v1/messages/page", { query: { limit: 4, offset: 0 } }),
  { lazy: true },
)

const latestRun = computed(() => accuracy.value?.monthly?.[0]?.run ?? accuracy.value?.runs?.[0] ?? null)
const passRateText = computed(() => formatPassRate(latestRun.value?.pass_rate))

const extractLabel = (item: TopicStat, fallback: string): string => {
  for (const key of ["label", "name", "title", "topic_label", "topic"]) {
    const value = item[key]
    if (typeof value === "string" && value.trim()) {
      return value
    }
  }
  return fallback
}

const extractCount = (item: TopicStat): number => {
  for (const key of ["count", "total", "messages", "value"]) {
    const value = item[key]
    if (typeof value === "number" && Number.isFinite(value)) {
      return value
    }
  }
  return 0
}

const topicOpacities = [1, 0.78, 0.6, 0.45, 0.32]

const parsedTopics = computed(() =>
  (topicsRaw.value ?? [])
    .map((item, index) => ({
      id: typeof item.topic_id === "number" ? `topic-${item.topic_id}` : `topic-${index}`,
      label: extractLabel(item, `Тема ${index + 1}`),
      count: extractCount(item),
    }))
    .filter(item => item.count > 0)
    .toSorted((a, b) => b.count - a.count),
)

const totalTopicCount = computed(() => parsedTopics.value.reduce((sum, item) => sum + item.count, 0))

const topTopics = computed(() => {
  const items = parsedTopics.value.slice(0, 5)
  const max = items[0]?.count ?? 1
  const total = totalTopicCount.value || 1
  return items.map((item, index) => ({
    ...item,
    shareText: `${Math.round((item.count / total) * 100)}% · ${item.count}`,
    widthPercent: Math.max(8, Math.round((item.count / max) * 100)),
    opacity: topicOpacities[index] ?? 0.32,
  }))
})

const openFeedbackCount = computed(() => feedbackData.value?.total ?? feedbackData.value?.reports.length ?? 0)
const openFeedbackItems = computed(() => feedbackData.value?.reports ?? [])
const pendingProposals = computed(() =>
  (proposalsData.value ?? []).filter(item => item.status !== "approved" && item.status !== "rejected"),
)
const pendingProposalsCount = computed(() => pendingProposals.value.length)
const recentMessages = computed(() => messagesData.value?.items ?? [])

const dateFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Novosibirsk",
})

function formatTimestamp(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "—" : dateFormatter.format(date)
}
</script>

<template lang="pug">
ui-page(title="Пульс кампании" description="Оперативная сводка по качеству ответов, обращениям абитуриентов и ключевым темам.")
  div(class="grid grid-cols-1 lg:grid-cols-12 gap-4")
    section(class="admin-panel lg:col-span-7 p-6 flex flex-col justify-between space-y-5")
      div(class="flex items-start justify-between gap-2")
        div
          div(class="admin-eyebrow" style="color: var(--admin-primary)") ПУЛЬС НЕДЕЛИ
          h2(class="text-2xl font-bold tracking-[-0.045em] leading-[1.08] mt-1") О чём спрашивают абитуриенты
        span(
          v-if="totalTopicCount > 0"
          class="text-xs px-2.5 py-1 rounded-full admin-muted tabular-nums shrink-0"
          style="background: var(--admin-canvas)"
        ) {{ totalTopicCount }} обращений
      ui-empty-state(v-if="topicsStatus === 'pending' && !topicsRaw" kind="loading" title="Загрузка тем…")
      ui-empty-state(v-else-if="topicsError" kind="error" title="Не удалось загрузить статистику тем")
      ui-empty-state(v-else-if="!topTopics.length" kind="empty" title="Данных по темам пока нет")
      div(v-else class="space-y-3.5 text-xs")
        div(v-for="topic in topTopics" :key="topic.id" class="space-y-1.5")
          div(class="flex items-center justify-between gap-3")
            span(class="font-semibold truncate") {{ topic.label }}
            span(class="font-bold tabular-nums shrink-0" style="color: var(--admin-primary)") {{ topic.shareText }}
          div(class="h-2.5 w-full rounded-full overflow-hidden" style="background: var(--admin-canvas)")
            div(
              class="h-full rounded-full transition-all"
              :style="{ width: `${topic.widthPercent}%`, background: 'var(--admin-primary)', opacity: topic.opacity }"
            )
      div(class="pt-3 border-t border-default flex justify-between items-center gap-3 text-xs")
        span(class="admin-muted") Вопросы без уверенного ответа в базе знаний
        nuxt-link(to="/gaps" class="font-semibold hover:underline shrink-0" style="color: var(--admin-primary)") Открыть пробелы →

    section(class="admin-hero-brand lg:col-span-5 flex flex-col justify-between relative overflow-hidden")
      .arch-stripes(class="absolute inset-y-0 right-0 w-1/3" aria-hidden="true")
      div(class="relative z-10 space-y-2")
        div(class="admin-eyebrow text-white/85") АВТООЦЕНКА КАЧЕСТВА
        p(class="text-4xl font-bold tracking-[-0.045em] leading-[1.08] tabular-nums") {{ accuracyStatus === 'pending' && !accuracy ? '…' : passRateText }}
        p(v-if="latestRun?.passed != null && latestRun?.total != null" class="text-xs text-white/90 leading-relaxed") Точность по эталонному набору ({{ latestRun.passed }} из {{ latestRun.total }} сценариев пройдено).
        p(v-else-if="accuracyError" class="text-xs text-white/85 leading-relaxed") Не удалось загрузить результаты автооценки.
        p(v-else-if="accuracyStatus !== 'pending'" class="text-xs text-white/85 leading-relaxed") Замер точности по эталонному набору ещё не проводился.
      div(class="relative z-10 mt-6 space-y-2")
        nuxt-link(
          to="/rag/inspector"
          class="flex w-full items-center justify-center py-2.5 px-4 rounded-xl bg-white text-xs font-bold text-[#202330] transition hover:opacity-95 active:scale-[0.98]"
        ) Проверить ответ бота →
        nuxt-link(
          to="/testing"
          class="flex w-full items-center justify-center py-2 px-4 rounded-xl bg-white/15 text-xs font-medium text-white transition hover:bg-white/25"
        ) Отчёт автооценки

    section(class="admin-panel lg:col-span-6 p-5 space-y-3")
      div(class="admin-eyebrow" style="color: var(--admin-primary)") ТРЕБУЕТ РЕШЕНИЯ СЕГОДНЯ
      div(class="space-y-2 text-xs")
        nuxt-link(to="/feedback" class="admin-sage-row p-3.5 flex items-center justify-between gap-3")
          div(class="min-w-0")
            div(class="font-semibold")
              template(v-if="feedbackError") Не удалось загрузить обращения
              template(v-else-if="feedbackStatus === 'pending' && !feedbackData") Загружаем обращения…
              template(v-else) {{ openFeedbackCount }} открытых обращений из ботов
            div(class="admin-muted mt-0.5 truncate")
              template(v-if="openFeedbackItems[0]") {{ openFeedbackItems[0].comment }}
              template(v-else-if="!feedbackError && feedbackStatus !== 'pending'") Неразобранных жалоб нет
          span(class="px-2.5 py-1 rounded-full font-semibold admin-pill-warn shrink-0") Разобрать
        nuxt-link(to="/rag/proposals" class="admin-sage-row p-3.5 flex items-center justify-between gap-3")
          div(class="min-w-0")
            div(class="font-semibold")
              template(v-if="proposalsError") Не удалось загрузить предложения
              template(v-else-if="proposalsStatus === 'pending' && !proposalsData") Загружаем предложения…
              template(v-else) {{ pendingProposalsCount }} предложений в базу знаний
            div(class="admin-muted mt-0.5 truncate")
              template(v-if="pendingProposals[0]") {{ pendingProposals[0].title }}
              template(v-else-if="!proposalsError && proposalsStatus !== 'pending'") Новых предложений нет
          span(class="px-2.5 py-1 rounded-full font-semibold admin-pill-brand shrink-0") Проверить

    section(class="admin-panel lg:col-span-6 p-5 space-y-3")
      div(class="flex justify-between items-center gap-3")
        div(class="admin-eyebrow admin-muted") ПОСЛЕДНИЕ ДИАЛОГИ
        nuxt-link(to="/messages" class="text-xs font-semibold hover:underline shrink-0" style="color: var(--admin-primary)") Все сообщения →
      ui-empty-state(v-if="messagesStatus === 'pending' && !messagesData" kind="loading" title="Загрузка диалогов…")
      ui-empty-state(v-else-if="messagesError" kind="error" title="Не удалось загрузить последние диалоги")
      ui-empty-state(v-else-if="!recentMessages.length" kind="empty" title="Сообщений пока нет")
      div(v-else class="space-y-2 text-xs")
        div(v-for="msg in recentMessages.slice(0, 2)" :key="msg.id" class="admin-sage-row p-3.5 flex justify-between gap-2")
          div(class="min-w-0")
            div(class="font-medium truncate") «{{ msg.user_text }}»
            div(class="admin-muted mt-0.5 truncate") {{ [msg.messenger, msg.username || `ID ${msg.user_id}`].filter(Boolean).join(" · ") }}
          span(class="admin-muted shrink-0 tabular-nums") {{ formatTimestamp(msg.created_at) }}
</template>
