<script setup lang="ts">
import { useDocumentVisibility, useIntervalFn } from "@vueuse/core"

import type { components } from "#openapi"
import type { TopicStat } from "~/services/topics"
import { getTopicStats } from "~/services/topics"

type RequestCountStatsResponse = components["schemas"]["RequestCountStatsResponse"]
type TokenUsageStatsResponse = components["schemas"]["TokenUsageStatsResponse"]
type UserCountStatsResponse = components["schemas"]["UserCountStatsResponse"]
type PopularQuestionsSnapshotResponse = components["schemas"]["PopularQuestionsSnapshotResponse"]

const { showToast } = useJournalToast()
const { popularLimit } = useStatsSettings()

const rangeTick = ref(0)
const rangeQuery = computed(() => {
  void rangeTick.value
  const end = new Date()
  const start = new Date(end)
  start.setDate(start.getDate() - 7)
  return {
    group_by: "day",
    start: start.toISOString(),
    end: end.toISOString(),
  }
})

const {
  data: requestStats,
  status: requestStatus,
  error: requestError,
  refresh: refreshRequestStats,
} = useAsyncData<RequestCountStatsResponse>(
  "stats-requests-7d",
  () => apiFetch<RequestCountStatsResponse>("/api/v1/logs/request-stats", { query: rangeQuery.value }),
  { lazy: true, watch: [rangeQuery] },
)

const {
  data: tokenStats,
  status: tokenStatus,
  error: tokenError,
  refresh: refreshTokenStats,
} = useAsyncData<TokenUsageStatsResponse>(
  "stats-tokens-7d",
  () => apiFetch<TokenUsageStatsResponse>("/api/v1/logs/token-stats", { query: rangeQuery.value }),
  { lazy: true, watch: [rangeQuery] },
)

const {
  data: usersStats,
  status: usersStatus,
  refresh: refreshUsersStats,
} = useAsyncData<UserCountStatsResponse>(
  "stats-users-count",
  () => apiFetch<UserCountStatsResponse>("/api/v1/users/count-stats"),
  { lazy: true },
)

const {
  data: topicsRaw,
  status: topicsStatus,
  error: topicsError,
  refresh: refreshTopics,
} = useAsyncData<TopicStat[]>(
  "stats-topics",
  () => getTopicStats(),
  { lazy: true },
)

const popularLimitInput = computed({
  get: () => popularLimit.value,
  set: (value: number | string) => {
    const numeric = Number(value)
    if (Number.isNaN(numeric)) {
      return
    }
    popularLimit.value = Math.min(50, Math.max(1, Math.round(numeric)))
  },
})

const popularQuery = computed(() => ({
  limit: popularLimit.value,
}))

const {
  data: popularData,
  status: popularStatus,
  error: popularError,
  refresh: refreshPopular,
} = useAsyncData<PopularQuestionsSnapshotResponse>(
  "stats-popular-questions",
  () => apiFetch<PopularQuestionsSnapshotResponse>("/api/v1/logs/popular", { query: popularQuery.value }),
  { lazy: true, watch: [popularQuery] },
)

const visibility = useDocumentVisibility()
const preparingPopular = computed(() => popularData.value?.status === "pending")
const failedPopular = computed(() => Boolean(popularError.value) || popularData.value?.status === "error")

const { pause: pausePopularPoll, resume: resumePopularPoll } = useIntervalFn(() => {
  if (visibility.value === "visible" && popularStatus.value !== "pending") {
    void refreshPopular()
  }
}, 2000, { immediate: false })

watch(() => preparingPopular.value || failedPopular.value, (waiting) => {
  if (waiting) {
    resumePopularPoll()
  } else {
    pausePopularPoll()
  }
}, { immediate: true })

interface DailyPoint {
  key: string
  day: string
  date: string
  dialogs: number
  tokens: number
  tokensK: number
}

const weekdayFormatter = new Intl.DateTimeFormat("ru-RU", { weekday: "short" })
const shortDateFormatter = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short" })

function formatDayShort(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) {
    return "—"
  }
  const raw = weekdayFormatter.format(d).replace(".", "")
  return raw ? raw[0]!.toUpperCase() + raw.slice(1) : "—"
}

function formatDateShort(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) {
    return ""
  }
  return shortDateFormatter.format(d)
}

const dailyStats = computed<DailyPoint[]>(() => {
  const reqBuckets = requestStats.value?.buckets ?? []
  const tokBuckets = tokenStats.value?.buckets ?? []
  const map = new Map<string, { period: string, dialogs: number, tokens: number }>()

  for (const b of reqBuckets) {
    const key = b.period.slice(0, 10)
    const existing = map.get(key)
    if (existing) {
      existing.dialogs += b.count
    } else {
      map.set(key, { period: b.period, dialogs: b.count, tokens: 0 })
    }
  }

  for (const b of tokBuckets) {
    const key = b.period.slice(0, 10)
    const existing = map.get(key)
    if (existing) {
      existing.tokens += b.tokens
    } else {
      map.set(key, { period: b.period, dialogs: 0, tokens: b.tokens })
    }
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => ({
      key,
      day: formatDayShort(item.period),
      date: formatDateShort(item.period),
      dialogs: item.dialogs,
      tokens: item.tokens,
      tokensK: item.tokens / 1000,
    }))
})

const series = ref<"both" | "dialogs" | "tokens">("both")
const selectedDay = ref(0)

watch(dailyStats, (list) => {
  if (!list.length) {
    selectedDay.value = 0
    return
  }
  if (selectedDay.value >= list.length || selectedDay.value === 0) {
    selectedDay.value = list.length - 1
  }
}, { immediate: true })

const chartW = 540
const chartH = 165
const padL = 34
const padR = 38
const padT = 16
const padB = 26
const plotW = chartW - padL - padR
const plotH = chartH - padT - padB

const maxD = computed(() => {
  const maxVal = Math.max(0, ...dailyStats.value.map(d => d.dialogs))
  return maxVal > 0 ? Math.max(10, Math.ceil(maxVal * 1.15)) : 100
})

const maxT = computed(() => {
  const maxVal = Math.max(0, ...dailyStats.value.map(d => d.tokensK))
  return maxVal > 0 ? Math.max(1, Math.ceil(maxVal * 1.15)) : 100
})

const stepX = computed(() => (dailyStats.value.length > 0 ? plotW / dailyStats.value.length : plotW))
const showBars = computed(() => series.value === "both" || series.value === "dialogs")
const showLine = computed(() => series.value === "both" || series.value === "tokens")
const sel = computed(() => dailyStats.value[selectedDay.value] ?? dailyStats.value[0] ?? null)

const peakDay = computed(() => {
  if (!dailyStats.value.length) {
    return null
  }
  return dailyStats.value.reduce((best, item) => (item.dialogs > best.dialogs ? item : best), dailyStats.value[0]!)
})

const linePts = computed(() =>
  dailyStats.value.map((d, i) => ({
    x: padL + stepX.value * i + stepX.value / 2,
    y: padT + plotH - (d.tokensK / maxT.value) * plotH,
    d,
    i,
  })),
)

const pathD = computed(() =>
  linePts.value.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" "),
)

const areaD = computed(() => {
  const pts = linePts.value
  if (!pts.length) {
    return ""
  }
  return `${pathD.value} L ${pts[pts.length - 1]!.x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${pts[0]!.x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
})

function formatCompactTokens(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "—"
  }
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1)}M`
  }
  if (value >= 1000) {
    return `${Math.round(value / 1000)}K`
  }
  return value.toLocaleString("ru-RU")
}

const totalRequests7d = computed(() => {
  if (typeof requestStats.value?.total === "number") {
    return requestStats.value.total
  }
  if (dailyStats.value.length) {
    return dailyStats.value.reduce((sum, item) => sum + item.dialogs, 0)
  }
  return null
})

const totalTokens7d = computed(() => {
  if (typeof tokenStats.value?.total === "number") {
    return tokenStats.value.total
  }
  if (dailyStats.value.length) {
    return dailyStats.value.reduce((sum, item) => sum + item.tokens, 0)
  }
  return null
})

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

const topicItems = computed(() => {
  const list = topicsRaw.value ?? []
  const parsed = list
    .map((item, index) => ({
      label: extractTopicLabel(item, index),
      count: extractTopicCount(item),
    }))
    .filter(item => item.count > 0)
    .sort((a, b) => b.count - a.count)

  const total = parsed.reduce((sum, item) => sum + item.count, 0)
  const opacities = [1, 0.78, 0.58, 0.42, 0.3]
  return parsed.slice(0, 5).map((item, index) => {
    const pct = total > 0 ? Math.round((item.count / total) * 100) : 0
    return {
      label: item.label,
      count: item.count,
      pct: `${pct}%`,
      w: Math.max(4, pct),
      opacity: opacities[index] ?? 0.3,
    }
  })
})

const totalTopicsCount = computed(() =>
  (topicsRaw.value ?? []).reduce((sum, item) => sum + extractTopicCount(item), 0),
)

const kpis = computed(() => {
  const reqTotal = totalRequests7d.value
  const reqPerDay = reqTotal !== null && dailyStats.value.length > 0
    ? Math.round(reqTotal / dailyStats.value.length)
    : null

  const dayUsers = usersStats.value?.day
  const weekUsers = usersStats.value?.week
  const usersSub = typeof weekUsers === "number"
    ? `За 7 дней: ${weekUsers.toLocaleString("ru-RU")}`
    : "За последние 24 часа"

  const tokTotal = totalTokens7d.value
  const avgTokens = tokTotal !== null && reqTotal && reqTotal > 0
    ? Math.round(tokTotal / reqTotal)
    : null

  return [
    {
      label: "Запросов за 7 дней",
      value: requestStatus.value === "pending" && !requestStats.value
        ? "…"
        : reqTotal !== null
          ? reqTotal.toLocaleString("ru-RU")
          : "—",
      sub: reqPerDay !== null ? `В среднем ${reqPerDay.toLocaleString("ru-RU")} / день` : "За последнюю неделю",
    },
    {
      label: "Количество новых пользователей",
      value: usersStatus.value === "pending" && !usersStats.value
        ? "…"
        : typeof dayUsers === "number"
          ? dayUsers.toLocaleString("ru-RU")
          : "—",
      sub: usersSub,
    },
    {
      label: "Расход токенов",
      value: tokenStatus.value === "pending" && !tokenStats.value
        ? "…"
        : formatCompactTokens(tokTotal),
      sub: avgTokens !== null ? `Среднее ${avgTokens.toLocaleString("ru-RU")} ток/запрос` : "За последние 7 дней",
    },
    {
      label: "Размечено по темам",
      value: topicsStatus.value === "pending" && !topicsRaw.value
        ? "…"
        : totalTopicsCount.value.toLocaleString("ru-RU"),
      sub: `Категорий: ${topicItems.value.length}`,
    },
  ]
})

const chartLoading = computed(() =>
  (requestStatus.value === "pending" || tokenStatus.value === "pending") && !dailyStats.value.length,
)
const chartError = computed(() => Boolean(requestError.value) || Boolean(tokenError.value))

const questions = computed(() => popularData.value?.questions ?? [])
const topQuestion = computed(() => questions.value[0] ?? null)
const otherQuestions = computed(() => questions.value.slice(1))

function getQuestionVariants(item: { question: string, variants?: string[] }) {
  return (item.variants ?? []).filter(variant => variant && variant !== item.question)
}

async function retryCharts() {
  rangeTick.value++
  await Promise.all([refreshRequestStats(), refreshTokenStats(), refreshUsersStats()])
  showToast("График активности обновлён")
}

async function retryTopics() {
  await refreshTopics()
  showToast("Темы обновлены")
}
</script>

<template>
  <div class="space-y-4">
    <h1 class="sr-only">
      Статистика
    </h1>

    <div class="grid grid-cols-2 sm:grid-cols-4 gap-4 anim-stagger">
      <div v-for="k in kpis" :key="k.label" class="j-card p-5">
        <div class="text-xs c-muted">
          {{ k.label }}
        </div>
        <div class="text-3xl font-bold editorial-title tabular c-ink mt-1.5">
          {{ k.value }}
        </div>
        <div class="text-[11px] c-brand font-medium mt-1">
          {{ k.sub }}
        </div>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch anim-stagger">
      <!-- Compact Dual-Series SVG Chart (7 cols) -->
      <div class="lg:col-span-7 j-card p-5 space-y-3.5 flex flex-col justify-between">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div class="eyebrow c-brand">
              АКТИВНОСТЬ ПО ДНЯМ
            </div>
            <h2 class="text-lg font-bold editorial-title c-ink mt-0.5">
              Нагрузка и расход токенов
            </h2>
          </div>
          <div class="inline-flex rounded-xl border c-border p-0.5 c-paper text-[11px]">
            <button
              v-for="[id, lbl] in ([['both', 'Оба'], ['dialogs', 'Диалоги'], ['tokens', 'Токены']] as const)"
              :key="id"
              type="button"
              class="px-2.5 py-1 rounded-lg font-medium cursor-pointer"
              :class="series === id ? 'c-brand-btn' : 'c-muted'"
              @click="series = id"
            >
              {{ lbl }}
            </button>
          </div>
        </div>

        <div v-if="chartLoading" class="py-12 text-center text-xs c-muted" role="status">
          Загрузка статистики активности…
        </div>

        <div v-else-if="chartError" class="p-4 rounded-2xl border c-border c-paper flex items-center justify-between gap-3 text-xs" role="alert">
          <span class="c-muted">Не удалось загрузить статистику активности.</span>
          <button type="button" class="px-3 py-1.5 rounded-xl font-semibold c-brand-soft cursor-pointer shrink-0" @click="retryCharts">
            Повторить
          </button>
        </div>

        <div v-else-if="!dailyStats.length" class="p-6 rounded-2xl border c-border c-paper text-center text-xs c-muted">
          Нет данных за выбранный период.
        </div>

        <template v-else>
          <div v-if="sel" class="px-3 py-2 rounded-xl c-paper border c-border flex flex-wrap items-center justify-between gap-2 text-xs">
            <div class="flex items-center gap-2.5">
              <span class="px-2 py-0.5 rounded-md font-bold c-brand-soft">{{ sel.day }}, {{ sel.date }}</span>
              <span class="c-ink"><b class="tabular">{{ sel.dialogs.toLocaleString('ru-RU') }}</b> диалогов</span>
              <span class="c-muted">·</span>
              <span class="c-ink"><b class="tabular">{{ formatCompactTokens(sel.tokens) }}</b> токенов</span>
            </div>
            <span class="text-[11px] c-brand font-semibold">
              {{ sel.dialogs > 0 ? `${Math.round(sel.tokens / sel.dialogs).toLocaleString('ru-RU')} ток/диалог` : 'Без диалогов' }}
            </span>
          </div>

          <div class="w-full overflow-x-auto">
            <svg :viewBox="`0 0 ${chartW} ${chartH}`" class="w-full max-h-[185px] min-w-[360px] select-none">
              <defs>
                <linearGradient id="tokGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="var(--brand)" stop-opacity="0.16" />
                  <stop offset="100%" stop-color="var(--brand)" stop-opacity="0" />
                </linearGradient>
              </defs>

              <g v-for="frac in [0, 0.5, 1]" :key="frac">
                <line
                  :x1="padL"
                  :y1="padT + plotH - frac * plotH"
                  :x2="chartW - padR"
                  :y2="padT + plotH - frac * plotH"
                  stroke="var(--line)"
                  :stroke-dasharray="frac === 0 ? '0' : '3 4'"
                  stroke-width="1"
                />
                <text :x="padL - 7" :y="padT + plotH - frac * plotH + 3" text-anchor="end" font-size="9.5" fill="var(--muted)" class="tabular">{{ Math.round(frac * maxD) }}</text>
                <text :x="chartW - padR + 7" :y="padT + plotH - frac * plotH + 3" text-anchor="start" font-size="9.5" fill="var(--muted)" class="tabular">{{ Math.round(frac * maxT) }}K</text>
              </g>

              <path v-if="series === 'tokens'" :d="areaD" fill="url(#tokGrad)" />

              <g v-if="showBars">
                <g v-for="(d, i) in dailyStats" :key="d.key" class="cursor-pointer" @click="selectedDay = i">
                  <rect
                    class="svg-bar-anim"
                    :x="padL + stepX * i + stepX / 2 - Math.min(26, stepX * 0.42) / 2"
                    :y="padT + plotH - (d.dialogs / maxD) * plotH"
                    :width="Math.min(26, stepX * 0.42)"
                    :height="(d.dialogs / maxD) * plotH"
                    rx="6"
                    fill="var(--brand)"
                    :opacity="i === selectedDay ? 0.95 : 0.34"
                  />
                  <text
                    v-if="i === selectedDay"
                    :x="padL + stepX * i + stepX / 2"
                    :y="padT + plotH - (d.dialogs / maxD) * plotH - 5"
                    text-anchor="middle"
                    font-size="9.5"
                    font-weight="700"
                    fill="var(--brand)"
                  >{{ d.dialogs }}</text>
                </g>
              </g>

              <g v-if="showLine">
                <path :d="pathD" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
                <circle
                  v-for="p in linePts"
                  :key="p.i"
                  :cx="p.x"
                  :cy="p.y"
                  :r="p.i === selectedDay ? 4.8 : 3"
                  fill="var(--surface)"
                  stroke="var(--ink)"
                  stroke-width="2"
                  class="cursor-pointer"
                  @click="selectedDay = p.i"
                />
              </g>

              <g v-for="(d, i) in dailyStats" :key="`lbl-${d.key}`" class="cursor-pointer" @click="selectedDay = i">
                <rect :x="padL + stepX * i" :y="padT" :width="stepX" :height="plotH + 22" fill="transparent" />
                <text
                  :x="padL + stepX * i + stepX / 2"
                  :y="chartH - 6"
                  text-anchor="middle"
                  font-size="10.5"
                  :font-weight="i === selectedDay ? '700' : '500'"
                  :fill="i === selectedDay ? 'var(--brand)' : 'var(--muted)'"
                >{{ d.day }}</text>
              </g>
            </svg>
          </div>

          <div class="pt-2.5 border-t c-border flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div class="flex items-center gap-3.5">
              <span class="inline-flex items-center gap-1.5 c-muted"><span class="w-2.5 h-2.5 rounded-xs c-brand-bg inline-block" />Диалоги</span>
              <span class="inline-flex items-center gap-1.5 c-muted"><span class="w-3 h-0.5 inline-block" style="background: var(--ink);" />Токены (тыс.)</span>
            </div>
            <span v-if="peakDay" class="c-muted">Пик: <b class="c-ink">{{ peakDay.day }} · {{ peakDay.dialogs.toLocaleString('ru-RU') }}</b></span>
          </div>
        </template>
      </div>

      <!-- Companion Card: Topics Distribution (5 cols) -->
      <div class="lg:col-span-5 j-card p-5 flex flex-col justify-between space-y-4">
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="eyebrow c-muted">
              РАСПРЕДЕЛЕНИЕ НАГРУЗКИ
            </div>
            <h2 class="text-lg font-bold editorial-title c-ink mt-0.5">
              Популярные темы
            </h2>
          </div>
          <button
            type="button"
            class="px-2.5 py-1 rounded-lg border c-border c-paper text-[11px] font-medium c-muted hover:c-ink cursor-pointer"
            @click="retryTopics"
          >
            Обновить
          </button>
        </div>

        <div v-if="topicsStatus === 'pending' && !topicsRaw" class="py-8 text-center text-xs c-muted" role="status">
          Загрузка тем…
        </div>

        <div v-else-if="topicsError" class="p-4 rounded-2xl border c-border c-paper flex items-center justify-between gap-3 text-xs" role="alert">
          <span class="c-muted">Не удалось загрузить статистику тем.</span>
          <button type="button" class="px-3 py-1.5 rounded-xl font-semibold c-brand-soft cursor-pointer shrink-0" @click="retryTopics">
            Повторить
          </button>
        </div>

        <div v-else-if="!topicItems.length" class="p-4 rounded-2xl border c-border c-paper text-xs c-muted">
          Нет данных по темам.
        </div>

        <div v-else class="space-y-3 text-xs">
          <div v-for="t in topicItems" :key="t.label" class="space-y-1">
            <div class="flex justify-between gap-2">
              <span class="c-ink font-medium truncate">{{ t.label }}</span>
              <span class="font-bold tabular c-brand shrink-0">{{ t.pct }} · {{ t.count.toLocaleString('ru-RU') }}</span>
            </div>
            <div class="h-2 rounded-full c-paper overflow-hidden">
              <div class="h-full rounded-full c-brand-bg bar-fill-x" :style="{ width: `${t.w}%`, opacity: t.opacity }" />
            </div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2.5 pt-3 border-t c-border text-xs">
          <div class="p-3 rounded-xl c-paper">
            <div class="c-muted text-[11px]">
              За 30 дней (пользователи)
            </div>
            <div class="text-lg font-bold tabular c-ink mt-0.5">
              {{ typeof usersStats?.month === 'number' ? usersStats.month.toLocaleString('ru-RU') : '—' }}
            </div>
          </div>
          <div class="p-3 rounded-xl c-paper">
            <div class="c-muted text-[11px]">
              Всего за всё время
            </div>
            <div class="text-lg font-bold tabular c-ink mt-0.5">
              {{ typeof usersStats?.all_time === 'number' ? usersStats.all_time.toLocaleString('ru-RU') : '—' }}
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Popular Questions Card -->
    <div class="j-card p-5 space-y-4 anim-stagger">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="eyebrow c-brand">
            ЧАСТЫЕ ОБРАЩЕНИЯ
          </div>
          <h2 class="text-lg font-bold editorial-title c-ink mt-0.5">
            Самые популярные вопросы
          </h2>
        </div>
        <label class="flex items-center gap-2 text-xs c-muted">
          <span>Показать</span>
          <input
            v-model.number="popularLimitInput"
            type="number"
            min="1"
            max="50"
            class="m-input w-20 px-2.5 py-1.5 text-xs tabular c-ink"
          >
        </label>
      </div>

      <div v-if="popularStatus === 'pending' || preparingPopular" class="admin-empty" data-state="loading" role="status">
        <p class="admin-empty-title">
          Загрузка вопросов…
        </p>
      </div>

      <div v-else-if="failedPopular" class="admin-empty" data-state="error" role="alert">
        <p class="admin-empty-title">
          Не удалось загрузить популярные вопросы
        </p>
        <div class="admin-empty-actions">
          <button type="button" class="px-3.5 py-1.5 rounded-xl border c-border c-paper text-xs font-semibold c-ink cursor-pointer" @click="() => refreshPopular()">
            Повторить
          </button>
        </div>
      </div>

      <div v-else-if="!topQuestion" class="admin-empty" data-state="empty" role="status">
        <p class="admin-empty-title">
          Нет данных по вопросам
        </p>
      </div>

      <div v-else class="space-y-3 text-xs">
        <blockquote class="p-4 rounded-2xl border c-border c-paper space-y-2">
          <p class="font-bold text-sm c-ink">
            "{{ topQuestion.question }}"
          </p>
          <footer class="c-muted font-medium not-italic">
            {{ topQuestion.count }} запросов
          </footer>
          <details v-if="getQuestionVariants(topQuestion).length" class="pt-1 group">
            <summary class="cursor-pointer select-none font-semibold c-brand">
              Похожие формулировки ({{ getQuestionVariants(topQuestion).length }})
            </summary>
            <ul class="mt-2 space-y-1 pl-4 c-muted list-disc">
              <li v-for="variant in getQuestionVariants(topQuestion)" :key="variant" class="break-anywhere">
                {{ variant }}
              </li>
            </ul>
          </details>
        </blockquote>

        <ol v-if="otherQuestions.length" class="space-y-2">
          <li
            v-for="(item, index) in otherQuestions"
            :key="item.question"
            class="p-3.5 rounded-2xl border c-border c-paper flex items-start gap-3 row-hover"
          >
            <span class="w-5 text-right font-mono font-bold c-muted shrink-0">{{ index + 2 }}.</span>
            <div class="min-w-0 flex-1 space-y-1">
              <div class="font-semibold c-ink break-anywhere">
                {{ item.question }}
              </div>
              <div class="c-muted">
                {{ item.count }} запросов
              </div>
              <details v-if="getQuestionVariants(item).length" class="pt-0.5">
                <summary class="cursor-pointer select-none font-semibold c-brand">
                  Похожие формулировки ({{ getQuestionVariants(item).length }})
                </summary>
                <ul class="mt-1 space-y-1 pl-4 c-muted list-disc">
                  <li v-for="variant in getQuestionVariants(item)" :key="variant" class="break-anywhere">
                    {{ variant }}
                  </li>
                </ul>
              </details>
            </div>
          </li>
        </ol>
      </div>
    </div>
  </div>
</template>
