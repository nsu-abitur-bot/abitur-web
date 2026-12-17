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

const topTopics = computed(() => {
  const items = (topicsRaw.value ?? [])
    .map((item, index) => ({
      id: typeof item.topic_id === "number" ? `topic-${item.topic_id}` : `topic-${index}`,
      label: extractLabel(item, `Тема ${index + 1}`),
      count: extractCount(item),
    }))
    .filter(item => item.count > 0)
    .toSorted((a, b) => b.count - a.count)
    .slice(0, 5)
  const max = items[0]?.count ?? 1
  return items.map(item => ({
    ...item,
    widthPercent: Math.max(8, Math.round((item.count / max) * 100)),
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
  div(class="grid grid-cols-1 lg:grid-cols-12 gap-5")
    section(class="admin-hero-brand lg:col-span-7 flex flex-col justify-between gap-6")
      .arch-stripes(aria-hidden="true")
      div(class="relative z-10 space-y-3")
        p(class="text-xs font-semibold uppercase tracking-[0.14em] text-white/80") Качество ответов
        div(class="flex flex-wrap items-baseline gap-4")
          p(class="text-5xl font-bold tracking-tight tabular-nums") {{ accuracyStatus === 'pending' && !accuracy ? '…' : passRateText }}
          span(v-if="latestRun?.passed != null && latestRun?.total != null" class="text-sm text-white/90") Пройдено {{ latestRun.passed }} из {{ latestRun.total }} эталонных вопросов
          span(v-else-if="accuracyError" class="text-sm text-white/85") Не удалось загрузить результаты замера
          span(v-else-if="accuracyStatus !== 'pending'" class="text-sm text-white/85") Замер точности ещё не проводился
      div(class="relative z-10 flex flex-wrap gap-3")
        u-button(to="/rag/inspector" color="neutral" variant="solid" class="bg-white text-neutral-900 hover:bg-white/90") Проверить ответ бота →
        u-button(to="/testing" variant="outline" class="border-white/40 text-white hover:bg-white/15") Автооценка

    ui-box(title="Требует внимания" class="admin-card-interactive lg:col-span-5 flex flex-col justify-between")
      template(#right)
        u-badge(
          v-if="!feedbackError && !proposalsError"
          :color="openFeedbackCount + pendingProposalsCount > 0 ? 'warning' : 'success'"
          variant="subtle"
        ) {{ openFeedbackCount + pendingProposalsCount > 0 ? `${openFeedbackCount + pendingProposalsCount} в работе` : 'Всё разобрано' }}
      div(class="space-y-4")
        div(class="flex items-start justify-between gap-4 rounded-xl border border-default p-3.5")
          div(class="min-w-0 space-y-1")
            p(class="text-sm font-semibold") Открытые жалобы
            p(v-if="feedbackError" class="text-xs text-error") Не удалось загрузить обращения
            p(v-else-if="feedbackStatus === 'pending' && !feedbackData" class="admin-muted text-xs") Загружаем…
            p(v-else-if="openFeedbackItems[0]" class="admin-muted text-xs line-clamp-2") {{ openFeedbackItems[0].comment }}
            p(v-else class="admin-muted text-xs") Неразобранных жалоб нет
          div(class="shrink-0 text-right space-y-1")
            p(class="text-2xl font-bold tabular-nums") {{ feedbackError ? '—' : openFeedbackCount }}
            nuxt-link(to="/feedback" class="block text-xs font-medium text-primary hover:underline") К жалобам →

        div(class="flex items-start justify-between gap-4 rounded-xl border border-default p-3.5")
          div(class="min-w-0 space-y-1")
            p(class="text-sm font-semibold") Предложения в базу знаний
            p(v-if="proposalsError" class="text-xs text-error") Не удалось загрузить предложения
            p(v-else-if="proposalsStatus === 'pending' && !proposalsData" class="admin-muted text-xs") Загружаем…
            p(v-else-if="pendingProposals[0]" class="admin-muted text-xs line-clamp-2") {{ pendingProposals[0].title }}
            p(v-else class="admin-muted text-xs") Новых предложений нет
          div(class="shrink-0 text-right space-y-1")
            p(class="text-2xl font-bold tabular-nums") {{ proposalsError ? '—' : pendingProposalsCount }}
            nuxt-link(to="/rag/proposals" class="block text-xs font-medium text-primary hover:underline") Проверить →

    ui-box(title="Топ-5 тем обращений" class="admin-card-interactive lg:col-span-5")
      template(#right)
        nuxt-link(to="/gaps" class="text-xs font-medium text-primary hover:underline") Пробелы →
      ui-empty-state(v-if="topicsStatus === 'pending' && !topicsRaw" kind="loading" title="Загрузка тем…")
      ui-empty-state(v-else-if="topicsError" kind="error" title="Не удалось загрузить статистику тем")
      ui-empty-state(v-else-if="!topTopics.length" kind="empty" title="Данных по темам пока нет")
      ul(v-else class="space-y-3.5")
        li(v-for="topic in topTopics" :key="topic.id" class="space-y-1.5")
          div(class="flex items-center justify-between gap-3 text-sm")
            span(class="font-medium truncate") {{ topic.label }}
            span(class="admin-muted shrink-0 tabular-nums") {{ topic.count }}
          div(class="h-2 w-full overflow-hidden rounded-full bg-elevated border border-default")
            div(class="h-full rounded-full bg-primary transition-all" :style="{ width: `${topic.widthPercent}%` }")

    ui-box(title="Последние диалоги" class="admin-card-interactive lg:col-span-7")
      template(#right)
        nuxt-link(to="/messages" class="text-xs font-medium text-primary hover:underline") Все сообщения →
      ui-empty-state(v-if="messagesStatus === 'pending' && !messagesData" kind="loading" title="Загрузка диалогов…")
      ui-empty-state(v-else-if="messagesError" kind="error" title="Не удалось загрузить последние диалоги")
      ui-empty-state(v-else-if="!recentMessages.length" kind="empty" title="Сообщений пока нет")
      ul(v-else class="divide-y divide-default")
        li(v-for="msg in recentMessages" :key="msg.id" class="py-3 first:pt-0 last:pb-0 space-y-1")
          div(class="flex items-center justify-between gap-2")
            div(class="flex items-center gap-2 min-w-0")
              u-badge(v-if="msg.messenger" color="neutral" variant="subtle" size="sm") {{ msg.messenger }}
              span(class="admin-muted text-xs truncate") {{ msg.username || `ID ${msg.user_id}` }}
            span(class="admin-muted text-xs shrink-0 tabular-nums") {{ formatTimestamp(msg.created_at) }}
          p(class="text-sm font-medium line-clamp-2") {{ msg.user_text }}
          p(class="admin-muted text-xs line-clamp-1") {{ msg.bot_response }}
</template>
