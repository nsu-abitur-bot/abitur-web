<script setup lang="ts">
import { useDocumentVisibility, useIntervalFn } from "@vueuse/core"

const { popularLimit } = useStatsSettings()

const popularLimitInput = computed({
  get: () => popularLimit.value,
  set: (value: number | string) => {
    const numeric = Number(value)
    if (Number.isNaN(numeric)) {
      return
    }

    const normalized = Math.min(50, Math.max(1, Math.round(numeric)))
    popularLimit.value = normalized
  },
})

const query = computed(() => ({
  limit: popularLimit.value,
}))

const { data, refresh, status, error } = await useApi("/api/v1/logs/popular", {
  query,
  lazy: true,
})

const visibility = useDocumentVisibility()
const preparing = computed(() => data.value?.status === "pending")
const failed = computed(() => Boolean(error.value) || data.value?.status === "error")
const { pause, resume } = useIntervalFn(() => {
  if (visibility.value === "visible" && status.value !== "pending") {
    void refresh()
  }
}, 2000, { immediate: false })

watch(() => preparing.value || failed.value, (waiting) => {
  if (waiting) {
    resume()
  } else {
    pause()
  }
}, { immediate: true })

const questions = computed(() => data.value?.questions ?? [])
const topQuestion = computed(() => questions.value[0])
const otherQuestions = computed(() => questions.value.slice(1))

const getQuestionVariants = (item: { question: string, variants?: string[] }) =>
  (item.variants ?? []).filter(variant => variant && variant !== item.question)
</script>

<template lang="pug">
ui-box(title="Самые популярные вопросы" eyebrow="ПОПУЛЯРНЫЕ ВОПРОСЫ" class="w-full min-w-0")
  template(#right)
    div(class="flex items-center gap-2")
      span(class="text-xs admin-muted") Показать
      u-input(
        v-model.number="popularLimitInput"
        type="number"
        min="1"
        max="50"
        class="w-20"
      )

  ui-empty-state(v-if="status === 'pending' || preparing" kind="loading" title="Загрузка вопросов…")
  ui-empty-state(v-else-if="failed" kind="error" title="Не удалось загрузить популярные вопросы")
    u-button(color="neutral" variant="outline" @click="() => refresh()") Повторить
  ui-empty-state(v-else-if="!topQuestion" title="Нет данных по вопросам")

  div(v-else class="space-y-3")
    blockquote(class="admin-detail text-sm")
      div(class="flex flex-wrap items-start justify-between gap-2")
        p(class="font-semibold leading-snug") "{{ topQuestion.question }}"
        footer(class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold admin-pill-brand shrink-0 tabular-nums not-italic")
          | {{ topQuestion.count }} запросов
      details(v-if="getQuestionVariants(topQuestion).length" class="mt-3 not-italic group")
        summary(class="inline-flex cursor-pointer select-none items-center gap-1 text-xs font-medium hover:underline" style="color: var(--admin-primary)")
          u-icon(name="i-heroicons-chevron-right" class="size-3 transition-transform group-open:rotate-90")
          span Похожие формулировки ({{ getQuestionVariants(topQuestion).length }})
        ul(class="mt-2 space-y-1 pl-4 text-xs admin-muted")
          li(v-for="variant in getQuestionVariants(topQuestion)" :key="variant" class="break-anywhere") {{ variant }}

    ol(v-if="otherQuestions.length" class="space-y-2 text-xs")
      li.admin-sage-row(v-for="(item, index) in otherQuestions" :key="item.question" class="p-3 flex items-start gap-2.5")
        span(class="w-5 text-right admin-mono-code shrink-0 pt-0.5") {{ index + 2 }}.
        div(class="min-w-0 flex-1")
          div(class="flex flex-wrap items-start justify-between gap-2")
            div(class="font-semibold leading-snug break-words") {{ item.question }}
            div(class="admin-muted font-medium tabular-nums shrink-0") {{ item.count }} запросов
          details(v-if="getQuestionVariants(item).length" class="mt-1.5 group")
            summary(class="inline-flex cursor-pointer select-none items-center gap-1 text-xs font-medium hover:underline" style="color: var(--admin-primary)")
              u-icon(name="i-heroicons-chevron-right" class="size-3 transition-transform group-open:rotate-90")
              span Похожие формулировки ({{ getQuestionVariants(item).length }})
            ul(class="mt-1 space-y-1 pl-4 text-xs admin-muted")
              li(v-for="variant in getQuestionVariants(item)" :key="variant" class="break-anywhere") {{ variant }}
</template>
