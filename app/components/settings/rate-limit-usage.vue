<script setup lang="ts">
import type { RateLimitUsage } from "~/services/rate-limits"
import { getRateLimitUsage } from "~/services/rate-limits"
import { formatLimitTime, usageProgress } from "~/utils/rate-limits"

const counters = [
  { key: "requests", label: "Вопросы" },
  { key: "input_tokens", label: "Входные токены" },
  { key: "output_tokens", label: "Выходные токены" },
  { key: "embedding_tokens", label: "Токены эмбеддингов" },
] as const

const usage = ref<RateLimitUsage>()
const loading = ref(false)
const error = ref("")
const numbers = new Intl.NumberFormat("ru-RU")
const rows = computed(() => {
  const snapshot = usage.value
  if (!snapshot) {
    return []
  }
  return counters.map(({ key, label }) => {
    const counter = snapshot[key]
    return {
      key,
      label,
      progress: usageProgress(counter),
      values: [
        { name: "Лимит", value: counter.limit },
        { name: "Расход", value: counter.used },
        { name: "Резерв", value: counter.reserved },
        { name: "Доступно", value: counter.remaining },
      ],
    }
  })
})

async function refresh() {
  if (loading.value) {
    return
  }
  loading.value = true
  error.value = ""
  try {
    usage.value = await getRateLimitUsage()
  } catch (err) {
    usage.value = undefined
    error.value = (err as { statusCode?: number }).statusCode === 403
      ? "Для просмотра статистики нужны права администратора."
      : "Статистика недоступна. Попробуйте обновить её позже."
  } finally {
    loading.value = false
  }
}

onMounted(refresh)
</script>

<template>
  <section class="space-y-3 border-t border-default pt-5" aria-label="Расход за сутки">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="text-base font-semibold c-ink">
        Расход за сутки
      </h2>
      <u-button icon="i-lucide-refresh-cw" color="neutral" variant="outline" size="sm" :loading="loading" @click="refresh">
        Обновить
      </u-button>
    </div>

    <p v-if="error" role="alert" class="text-sm text-error">
      {{ error }}
    </p>
    <template v-else-if="usage">
      <p class="text-sm admin-muted" aria-live="polite">
        За {{ usage.date }} (UTC) · Обновлено {{ formatLimitTime(usage.as_of) }} · Сброс {{ formatLimitTime(usage.resets_at) }} по Новосибирску (00:00 UTC)
      </p>
      <div class="grid min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-4">
        <article
          v-for="row in rows"
          :key="row.key"
          :aria-label="row.label"
          class="min-w-0 space-y-3 rounded-xl border border-default p-4 text-sm tabular-nums"
        >
          <div class="flex flex-wrap items-center justify-between gap-2 xl:flex-col xl:items-start">
            <h3 class="font-semibold c-ink">
              {{ row.label }}
            </h3>
            <u-badge :color="row.progress.color" variant="subtle">
              {{ row.progress.percent }}% · {{ row.progress.label }}
            </u-badge>
          </div>
          <u-progress :model-value="Math.min(row.progress.percent, 100)" :color="row.progress.color" :aria-label="row.label" size="sm" />
          <dl class="grid grid-cols-2 gap-x-3 gap-y-2">
            <div v-for="item in row.values" :key="item.name" class="min-w-0">
              <dt class="text-xs admin-muted">
                {{ item.name }}
              </dt>
              <dd class="font-medium wrap-anywhere c-ink">
                {{ numbers.format(item.value) }}
              </dd>
            </div>
          </dl>
        </article>
      </div>
      <p class="text-sm admin-muted">
        Расход и резерв учитываются вместе. Если лимит исчерпан, новые операции по нему заблокированы до сброса или увеличения лимита.
      </p>
    </template>
    <p v-else role="status" class="text-sm admin-muted">
      Загрузка статистики…
    </p>
  </section>
</template>
