<script setup lang="ts">
import type { components } from "#openapi"
import { formatPassRate } from "~/services/evaluations"

type Dashboard = components["schemas"]["AccuracyDashboard"]
type RunDetails = components["schemas"]["AccuracyRunDetails"]

const pageSize = 10
const offset = ref(0)
const { data, status, error, refresh } = await useAsyncData("answer-accuracy", () =>
  apiFetch<Dashboard>("/api/v1/evals/accuracy", {
    query: { limit: pageSize, offset: offset.value },
  }), { watch: [offset] })

const latest = computed(() => data.value?.monthly?.[0]?.run)
const starting = ref(false)
const awaitingResult = ref(false)
const runError = ref(false)
const selectedId = ref("")
const details = ref<RunDetails>()
const detailStatus = ref<"idle" | "pending" | "error">("idle")
const busy = computed(() => starting.value || awaitingResult.value)
const statusLabels = {
  running: "Выполняется",
  completed: "Завершён",
  failed: "Сбой",
}
const runDate = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Novosibirsk",
})
const monthDate = new Intl.DateTimeFormat("ru-RU", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
})

watch([data, status], () => {
  if (status.value === "success") {
    awaitingResult.value = !!data.value?.active_id
  }
}, { immediate: true })

async function update() {
  await refresh({ dedupe: "defer" })
}

async function start() {
  starting.value = true
  runError.value = false
  try {
    await apiFetch("/api/v1/evals/accuracy/run", { method: "POST" })
    awaitingResult.value = true
    offset.value = 0
  } catch {
    runError.value = true
  } finally {
    await update()
    starting.value = false
  }
}

async function openRun(id: string) {
  selectedId.value = id
  details.value = undefined
  detailStatus.value = "pending"
  try {
    const result = await apiFetch<RunDetails>(`/api/v1/evals/accuracy/runs/${id}`)
    if (selectedId.value === id) {
      details.value = result
      detailStatus.value = "idle"
    }
  } catch {
    if (selectedId.value === id) {
      detailStatus.value = "error"
    }
  }
}

let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  timer = setInterval(() => {
    if (awaitingResult.value) {
      void update()
    }
  }, 3000)
})
onUnmounted(() => clearInterval(timer))
</script>

<template lang="pug">
section.admin-panel(v-if="error || data?.dataset")
  p.admin-eyebrow(class="mb-1") Эталонный набор
  .admin-section-header(class="flex-wrap")
    h2 Точность ответов на реальные вопросы
    div(class="flex flex-wrap gap-2")
      u-button(color="neutral" variant="outline" class="rounded-full" :loading="status === 'pending' && !busy" @click="update") Обновить историю
      u-button(v-if="data?.dataset" icon="i-lucide-play" class="rounded-full" :disabled="busy || !!error || status === 'pending'" :loading="busy" @click="start") Запустить замер

  ui-empty-state(v-if="error" kind="error" title="Не удалось загрузить историю замеров")
  template(v-else-if="data?.dataset")
    p(class="admin-muted text-sm") {{ data.dataset.total }} фактических вопросов из летних консультаций НГУ. Ответ засчитывается при оценке судьи от 4 из 5 по эталону. Ошибки и таймауты входят в число проверенных вопросов.
    p(v-if="busy" role="status" class="mt-3 text-sm") Идёт замер. История обновится автоматически.
    u-alert(v-if="runError" class="mt-3" color="error" title="Не удалось запустить замер" description="Проверьте статус в истории перед повторным запуском.")

    div(v-if="latest" class="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-5 text-xs")
      div.admin-sage-card
        p(class="admin-muted") Последний завершённый замер
        p(class="admin-kpi-value mt-1 text-[var(--admin-primary)]") {{ formatPassRate(latest.pass_rate) }}
        p(class="admin-muted mt-1") Для текущей версии набора
      div.admin-sage-card
        p(class="admin-muted") Точные ответы
        p(class="admin-kpi-value mt-1") {{ latest.passed }} / {{ latest.total }}
        p(class="admin-muted mt-1") {{ latest.passed }} из {{ latest.total }} точных ответов
      div.admin-sage-card
        p(class="admin-muted") Завершён
        p(class="text-base font-bold tracking-tight mt-2 tabular-nums") {{ latest.finished_at ? runDate.format(new Date(latest.finished_at)) : '—' }}
        p(class="admin-muted mt-1") Набор: {{ data.dataset.total }} вопросов
    ui-empty-state(v-else title="Для этой версии набора ещё нет завершённых замеров")

    div(v-if="data.monthly?.length" class="mt-6")
      h3(class="font-semibold") Динамика по месяцам
      p(class="admin-muted mt-1 text-sm") Последний завершённый замер каждого месяца по новосибирскому времени. Месяцы без замеров пропущены.
      div.admin-sage-card(class="mt-3")
        table(class="w-full text-sm")
          thead(class="sr-only")
            tr
              th(scope="col") Месяц
              th(scope="col") Доля точных ответов
              th(scope="col") Точные ответы
          tbody(class="divide-y divide-[var(--admin-rule)]")
            tr(v-for="point in data.monthly" :key="point.month")
              th(scope="row" class="py-2.5 pr-2 text-left font-medium") {{ monthDate.format(new Date(`${point.month}-01T00:00:00Z`)) }}
              td(class="py-2.5 pr-2")
                progress(class="mr-2 hidden w-20 align-middle accent-(--ui-primary) sm:inline-block" :value="point.run.pass_rate ?? 0" max="1" aria-hidden="true")
                span(class="tabular-nums font-semibold") {{ formatPassRate(point.run.pass_rate) }}
              td(class="py-2.5 text-right tabular-nums admin-muted") {{ point.run.passed }} из {{ point.run.total }}

    div(class="mt-6")
      h3(class="font-semibold") История прогонов
      p(v-if="!data.runs?.length" class="admin-muted mt-2 text-sm") Прогонов пока нет.
      div(v-else class="mt-2 overflow-x-auto")
        table(class="w-full text-left text-sm")
          thead
            tr(class="border-b border-[var(--admin-rule)]")
              th(scope="col" class="py-2 pr-3 font-medium admin-muted text-xs") Запуск
              th(scope="col" class="py-2 pr-3 font-medium admin-muted text-xs") Статус
              th(scope="col" class="py-2 pr-3 font-medium admin-muted text-xs") Точность
              th(scope="col" class="py-2 pr-3 font-medium admin-muted text-xs") Версия набора
          tbody(class="divide-y divide-[var(--admin-rule)]")
            tr(v-for="run in data.runs" :key="run.id")
              td(class="py-2.5 pr-3")
                u-button(size="sm" variant="link" class="p-0 text-left" :disabled="run.status === 'running'" :aria-pressed="selectedId === run.id" @click="openRun(run.id)") {{ runDate.format(new Date(run.started_at)) }}
              td(class="py-2.5 pr-3")
                span(
                  class="px-2 py-0.5 rounded-full text-xs font-semibold"
                  :class="run.status === 'completed' ? 'admin-pill-brand' : run.status === 'failed' ? 'admin-pill-danger' : 'admin-pill-warn'"
                ) {{ statusLabels[run.status] }}
              td(class="py-2.5 pr-3 tabular-nums") {{ formatPassRate(run.pass_rate) }}
                span(v-if="run.total !== null" class="admin-muted")  ({{ run.passed }}/{{ run.total }})
              td(class="py-2.5 pr-3 admin-mono-code text-xs" :title="run.dataset_sha256") {{ run.dataset_sha256.slice(0, 8) }}
      div(v-if="offset || data.has_more" class="mt-3 flex gap-2")
        u-button(size="sm" color="neutral" variant="outline" class="rounded-xl" :disabled="offset === 0 || status === 'pending'" @click="offset -= pageSize") Новее
        u-button(size="sm" color="neutral" variant="outline" class="rounded-xl" :disabled="!data.has_more || status === 'pending'" @click="offset += pageSize") Старше

    div(v-if="selectedId" class="mt-6 border-t border-[var(--admin-rule)] pt-4" aria-live="polite")
      div(class="flex flex-wrap items-center justify-between gap-2")
        h3(class="font-semibold") {{ details ? `Прогон от ${runDate.format(new Date(details.started_at))}` : 'Подробности прогона' }}
        u-button(size="sm" variant="ghost" color="neutral" class="rounded-xl" @click="selectedId = ''") Закрыть подробности
      p(v-if="detailStatus === 'pending'" class="mt-2 text-sm") Загружаем ответы…
      u-alert(v-else-if="detailStatus === 'error'" class="mt-3" color="error" title="Не удалось загрузить ответы")
      template(v-else-if="details")
        p(v-if="details.error" class="mt-2 text-sm") {{ details.error === 'Interrupted' ? 'Прогон прервался до сохранения результатов.' : 'Оценка завершилась с ошибкой.' }}
        div(v-else class="space-y-2.5 mt-3")
          details.admin-sage-card(v-for="item in details.results" :key="item.id" class="text-sm")
            summary(class="cursor-pointer flex flex-wrap items-center justify-between gap-2")
              span(class="font-medium") {{ item.question }}
              span(
                class="px-2.5 py-0.5 rounded-full text-xs font-semibold shrink-0"
                :class="item.passed ? 'admin-pill-brand' : item.error ? 'admin-pill-danger' : 'admin-pill-warn'"
              ) {{ item.passed ? 'Точный' : item.error ? 'Ошибка' : 'Не засчитан' }}
            dl(class="mt-3 pt-3 border-t border-[var(--admin-rule)] grid gap-1")
              dt(v-if="item.history?.length" class="font-medium") Контекст вопроса
              dd(v-if="item.history?.length" class="pre-wrap-anywhere") {{ item.history.map(entry => entry.content).join('\n') }}
              dt(class="font-medium") Ответ бота
              dd(class="pre-wrap-anywhere") {{ item.answer || 'Ответ не получен' }}
              dt(class="mt-2 font-medium") Эталон
              dd(class="pre-wrap-anywhere") {{ item.reference_answer }}
              dd
                a(class="text-primary underline" :href="item.source" target="_blank" rel="noopener noreferrer") Источник эталона
              dt(v-if="item.judge_criteria" class="mt-2 font-medium") Критерии оценки
              dd(v-if="item.judge_criteria" class="pre-wrap-anywhere") {{ item.judge_criteria }}
              dt(v-if="item.judge_score != null" class="mt-2 font-medium") Оценка судьи · {{ item.judge_score }}/5
              dd(v-if="item.judge_score != null" class="pre-wrap-anywhere") {{ item.judge_reasoning }}
</template>
