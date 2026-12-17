<script setup lang="ts">
import type { ChartData, ChartOptions } from "chart.js"
import { Line as ChartLine } from "vue-chartjs"

interface TabsItem {
  label: string
  value: string
}

type PeriodType = "1d" | "7d" | "30d" | "all"

const periodTabItems = ref<TabsItem[]>([
  { label: "24 часа", value: "1d" },
  { label: "7 дней", value: "7d" },
  { label: "30 дней", value: "30d" },
  { label: "Все время", value: "all" },
])
const period = ref<PeriodType>("7d")

const periodConfig: Record<PeriodType, { groupBy: string, daysBack?: number }> = {
  "1d": { groupBy: "hour", daysBack: 1 },
  "7d": { groupBy: "day", daysBack: 7 },
  "30d": { groupBy: "day", daysBack: 30 },
  "all": { groupBy: "week" },
}

const queryParams = computed(() => {
  const config = periodConfig[period.value]
  const now = new Date()
  const params: Record<string, string> = { group_by: config.groupBy }
  if (config.daysBack !== undefined) {
    const start = new Date(now)
    start.setDate(start.getDate() - config.daysBack)
    params.start = start.toISOString()
    params.end = now.toISOString()
  }
  return params
})

const { data: statsData, status, error, refresh } = await useApi("/api/v1/logs/token-stats", {
  query: queryParams,
  lazy: true,
})

function formatLabel(isoDate: string, groupBy: string): string {
  const date = new Date(isoDate)
  if (groupBy === "hour") {
    return date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })
  }
  if (groupBy === "day") {
    return date.toLocaleDateString("ru-RU", { day: "numeric", month: "short" })
  }
  return date.toLocaleDateString("ru-RU", { month: "short", year: "numeric" })
}

function formatTokens(value: number): string {
  return value.toLocaleString("ru-RU")
}

const { lineColor, ticksColor, gridColor } = useChartColors()

const chartData = computed<ChartData<"line"> | null>(() => {
  const buckets = statsData.value?.buckets
  if (!buckets) {
    return null
  }
  const groupBy = periodConfig[period.value].groupBy
  return {
    labels: buckets.map(b => formatLabel(b.period, groupBy)),
    datasets: [{
      data: buckets.map(b => b.tokens),
      borderColor: lineColor.value,
      borderWidth: 2,
      tension: 0.3,
      pointRadius: 2,
    }],
  }
})

const chartOptions = computed<ChartOptions<"line">>(() => ({
  responsive: true,
  animation: false,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: ctx => `${formatTokens(Number(ctx.parsed.y))} токенов`,
      },
    },
  },
  scales: {
    x: {
      ticks: { color: ticksColor.value },
      grid: { display: false },
      border: { display: false },
    },
    y: {
      position: "right",
      ticks: {
        color: ticksColor.value,
        callback: value => formatTokens(Number(value)),
      },
      grid: { color: gridColor.value },
      border: { display: false },
    },
  },
}))

const totalTokens = computed(() => statsData.value?.total ?? 0)
</script>

<template lang="pug">
ui-box(title="Потребление токенов" eyebrow="РАСХОД ТОКЕНОВ" class="w-full min-w-0")
  div(class="mb-3 px-3 py-2 rounded-xl border border-[var(--admin-rule)] bg-[var(--admin-canvas)] flex items-center justify-between gap-2 text-xs")
    span(class="admin-muted") Всего за период
    span(class="font-bold tabular-nums") {{ formatTokens(totalTokens) }} токенов

  template(#right)
    u-button(icon="i-lucide-refresh-cw" aria-label="Обновить график" color="neutral" variant="ghost" :loading="status === 'pending'" @click="() => refresh()")
  ui-empty-state(v-if="error" kind="error" title="Не удалось загрузить статистику")
  ui-empty-state(v-else-if="status === 'pending'" kind="loading" title="Загрузка статистики…")
  ui-empty-state(v-else-if="!statsData?.buckets?.length" title="Нет данных за выбранный период")
  div(v-else class="h-48 max-h-[195px] w-full")
    chart-line(v-if="chartData" :data="chartData" :options="chartOptions")

  div(class="mt-4 overflow-x-auto")
    u-tabs(
      v-model="period"
      :items="periodTabItems"
      class="min-w-max"
    )
</template>
