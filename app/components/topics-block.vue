<script setup lang="ts">
import type { ChartData, ChartOptions } from "chart.js"
import { Doughnut as ChartDoughnut } from "vue-chartjs"

import type { TopicStat } from "~/services/topics"
import { getTopicStats } from "~/services/topics"

interface TopicDatum {
  id: string
  label: string
  value: number
  color: string
}

const palette = [
  "#4e851b",
  "#F97316",
  "#22C55E",
  "#E11D48",
  "#A855F7",
  "#0EA5E9",
  "#F59E0B",
  "#14B8A6",
]

const getColor = (index: number) => palette[index % palette.length] ?? palette[0]!

const { data: stats, refresh, status, error } = await useAsyncData<TopicStat[]>("stats-topics", () => getTopicStats(), { lazy: true })

const extractLabel = (item: TopicStat, fallback: string): string => {
  const candidates = ["label", "name", "title", "topic_label", "topic"]
  for (const key of candidates) {
    const value = item[key]
    if (typeof value === "string" && value.trim()) {
      return value
    }
  }
  return fallback
}

const extractCount = (item: TopicStat): number => {
  const candidates = ["count", "total", "messages", "value"]
  for (const key of candidates) {
    const value = item[key]
    if (typeof value === "number" && Number.isFinite(value)) {
      return value
    }
  }
  return 0
}

const extractId = (item: TopicStat, index: number): string => {
  if (typeof item.topic_id === "number") {
    return `topic-${item.topic_id}`
  }
  const id = item.id
  if (typeof id === "number" || typeof id === "string") {
    return `topic-${id}`
  }
  return `topic-${index}`
}

const topicsData = computed<TopicDatum[]>(() => {
  const list = stats.value ?? []
  return list
    .map((item, index) => ({
      id: extractId(item, index),
      label: extractLabel(item, `Тема ${index + 1}`),
      value: extractCount(item),
      color: getColor(index),
    }))
    .filter(item => item.value > 0)
})

const { gridColor, ticksColor } = useChartColors()

const chartData = computed<ChartData<"doughnut"> | null>(() => topicsData.value.length
  ? {
      labels: topicsData.value.map(item => item.label),
      datasets: [{
        data: topicsData.value.map(item => item.value),
        borderColor: gridColor.value,
        backgroundColor: topicsData.value.map(item => item.color),
        hoverOffset: 4,
      }],
    }
  : null)

const chartOptions = computed<ChartOptions<"doughnut">>(() => ({
  responsive: true,
  animation: false,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      position: "bottom",
      align: "start",
      labels: {
        color: ticksColor.value,
      },
    },
  },
}))
</script>

<template lang="pug">
ui-box(title="Популярные темы" eyebrow="ТОП ТЕМ" class="w-full min-w-0")
  template(#right)
    u-button(
      icon="i-heroicons-arrow-path"
      aria-label="Обновить темы"
      color="neutral"
      variant="soft"
      size="sm"
      :loading="status === 'pending'"
      @click="() => refresh()"
    )

  ui-empty-state(v-if="error" kind="error" title="Не удалось загрузить статистику тем")
  ui-empty-state(v-else-if="status === 'pending'" kind="loading" title="Загрузка статистики…")
  ui-empty-state(v-else-if="!chartData" title="Нет данных по темам")
  div(v-else class="h-48 max-h-[195px] w-full")
    chart-doughnut(:data="chartData" :options="chartOptions")

  div(v-if="topicsData.length" class="mt-4 space-y-1.5")
    div(
      v-for="item in topicsData"
      :key="item.id"
      class="flex items-center justify-between gap-3 px-3 py-1.5 rounded-xl bg-[var(--admin-canvas)] border border-[var(--admin-rule)] text-xs"
    )
      div(class="flex items-center gap-2 min-w-0")
        span(class="inline-block w-2.5 h-2.5 rounded-full shrink-0" :style="`background-color: ${item.color}`")
        span(class="truncate font-medium") {{ item.label }}
      span(class="admin-muted font-semibold tabular-nums shrink-0") {{ item.value }}
</template>
