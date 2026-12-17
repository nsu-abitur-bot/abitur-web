<script setup lang="ts">
// Отчёт о пробелах наполнения (#262): один экран редактора вместо четырёх.
const periods = [
  { label: "7 дней", value: 7 },
  { label: "30 дней", value: 30 },
  { label: "90 дней", value: 90 },
]
const days = ref(30)
const query = computed(() => ({ days: days.value, limit: 10 }))

const { data, refresh, status, error } = await useApi("/api/v1/reports/gaps", {
  query,
  lazy: true,
})

const share = (value: number | null | undefined) =>
  typeof value === "number" ? `${Math.round(value * 100)}%` : "—"

// null только когда данных нет вовсе: v-if по report сужает тип в шаблоне.
const report = computed(() => {
  const value = data.value
  if (!value) {
    return null
  }
  const hasAnything
    = value.quality.questions > 0
      || value.topics.length > 0
      || value.popular.length > 0
      || value.unanswered.length > 0
      || value.disliked.length > 0
  return hasAnything ? value : null
})
</script>

<template lang="pug">
ui-page(title="Пробелы наполнения" eyebrow="Анализ пробелов")
  template(#actions)
    div(class="flex flex-wrap items-center gap-2")
      button.admin-pill-filter(
        v-for="p in periods"
        :key="p.value"
        type="button"
        :class="{ 'is-active': days === p.value }"
        @click="days = p.value"
      ) {{ p.label }}
      u-button(
        icon="i-heroicons-arrow-path"
        color="neutral"
        variant="soft"
        class="rounded-full"
        :loading="status === 'pending'"
        @click="() => refresh()"
      ) Обновить

  ui-box(v-if="status === 'pending'")
    ui-empty-state(kind="loading" title="Загрузка отчёта…")
  ui-box(v-else-if="error")
    ui-empty-state(
      kind="error"
      title="Не удалось загрузить отчёт о пробелах"
      description="Проверьте доступность API и повторите попытку."
    )
      u-button(color="neutral" variant="outline" @click="() => refresh()") Повторить
  ui-box(v-else-if="!report")
    ui-empty-state(
      kind="empty"
      title="Нет данных за период"
      description="За выбранный период вопросов от абитуриентов не было."
    )
  template(v-else)
    ui-box(title="Качество ответов за период" eyebrow="Сводка")
      div(class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs")
        div.admin-sage-card
          p(class="admin-muted") Вопросов и ответов
          p(class="admin-kpi-value mt-1 text-[var(--admin-primary)]") {{ report.quality.questions }}
          p(class="admin-muted mt-1") Ответов модели: {{ report.quality.answers }}
        div.admin-sage-card
          p(class="admin-muted") Честных «не нашёл»
          p(class="admin-kpi-value mt-1") {{ share(report.quality.no_answer_share) }}
          p(class="admin-muted mt-1") {{ report.quality.no_answer }} без уверенного ответа
        div.admin-sage-card
          p(class="admin-muted") Ошибок генерации
          p(class="admin-kpi-value mt-1") {{ share(report.quality.error_share) }}
          p(class="admin-muted mt-1") Зафиксировано сбоев: {{ report.quality.errors }}

    ui-box(title="Кластеры вопросов без уверенного ответа" eyebrow="Очередь наполнения")
      p(v-if="!report.unanswered.length" class="text-sm admin-muted") Неотвеченных вопросов за выбранный период нет.
      div(v-else class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs")
        article.admin-sage-card(
          v-for="q in report.unanswered"
          :key="q.question"
          class="flex flex-col justify-between gap-3"
        )
          div(class="space-y-2")
            div(class="flex items-start justify-between gap-2")
              h3(class="font-bold text-sm text-[var(--admin-ink)] leading-snug break-anywhere") {{ q.question }}
              span(class="px-2.5 py-0.5 rounded-full admin-pill-brand font-bold tabular-nums shrink-0") {{ q.count }} вопр.
            p(class="admin-muted") Вопрос встречается в обращениях без уверенного ответа. Добавьте готовый ответ в FAQ или загрузите материал.
          div(class="flex flex-wrap gap-2")
            u-button(to="/faq" size="xs" color="primary" class="rounded-xl") Создать FAQ
            u-button(to="/" size="xs" color="neutral" variant="outline" class="rounded-xl") Загрузить документ

    div(class="grid grid-cols-1 md:grid-cols-2 gap-4")
      ui-box(title="Ответы оценены негативно" eyebrow="Дизлайки")
        p(v-if="!report.disliked.length" class="text-sm admin-muted") Негативных оценок за период нет.
        div(v-else class="space-y-2.5 text-xs")
          div.admin-sage-card(
            v-for="q in report.disliked"
            :key="q.question"
            class="flex items-start justify-between gap-3"
          )
            span(class="font-medium text-[var(--admin-ink)] break-anywhere") {{ q.question }}
            span(class="px-2.5 py-0.5 rounded-full admin-pill-warn font-semibold tabular-nums shrink-0") 👎 {{ q.negative }} из {{ q.rated }}

      ui-box(title="Темы вопросов" eyebrow="Распределение")
        p(v-if="!report.topics.length" class="text-sm admin-muted") Тем за период не определено.
        div(v-else class="space-y-2 text-xs")
          div.admin-sage-row(
            v-for="t in report.topics"
            :key="t.topic"
            class="px-3.5 py-2.5 flex items-center justify-between gap-2"
          )
            span(class="font-medium text-[var(--admin-ink)] break-anywhere") {{ t.topic }}
            span(class="px-2.5 py-0.5 rounded-full admin-pill-brand font-bold tabular-nums shrink-0") {{ t.count }}

    ui-box(v-if="report.popular.length" title="Популярные вопросы" eyebrow="Топ запросов")
      div(class="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs")
        div.admin-sage-row(
          v-for="q in report.popular"
          :key="q.question"
          class="px-3.5 py-2.5 flex items-center justify-between gap-2"
        )
          span(class="font-medium text-[var(--admin-ink)] break-anywhere") {{ q.question }}
          span(class="px-2.5 py-0.5 rounded-full admin-pill-brand font-bold tabular-nums shrink-0") {{ q.count }}
</template>
