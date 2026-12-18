<script setup lang="ts">
import type { components } from "#openapi"
import { formatPassRate } from "~/services/evaluations"

type Dashboard = components["schemas"]["AccuracyDashboard"]
type RunDetails = components["schemas"]["AccuracyRunDetails"]

const { showToast } = useJournalToast()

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

const statusMeta: Record<"running" | "completed" | "failed", { label: string, pillClass: string }> = {
  running: { label: "Выполняется", pillClass: "c-warn-pill" },
  completed: { label: "Завершён", pillClass: "c-brand-soft" },
  failed: { label: "Сбой", pillClass: "c-danger-pill" },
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
  if (busy.value || error.value || status.value === "pending" || !data.value?.dataset) {
    return
  }
  starting.value = true
  runError.value = false
  try {
    await apiFetch("/api/v1/evals/accuracy/run", { method: "POST" })
    awaitingResult.value = true
    offset.value = 0
    showToast("Запущен новый прогон автооценки")
  } catch {
    runError.value = true
    showToast("Не удалось запустить прогон")
  } finally {
    await update()
    starting.value = false
  }
}

async function openRun(id: string) {
  if (selectedId.value === id && details.value) {
    selectedId.value = ""
    return
  }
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
onUnmounted(() => {
  if (timer) {
    clearInterval(timer)
  }
})
</script>

<template>
  <div class="space-y-4 anim-stagger">
    <section class="j-card p-6 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="eyebrow c-brand">
            АВТООЦЕНКА (EVALS)
          </div>
          <h1 class="text-2xl font-bold editorial-title c-ink mt-0.5">
            Эталонный набор: {{ latest ? `${formatPassRate(latest.pass_rate)} точности` : "данные замеров" }}
          </h1>
          <p v-if="data?.dataset" class="text-xs c-muted mt-1">
            {{ data.dataset.total }} фактических вопросов из летних консультаций.
            <template v-if="latest">
              {{ latest.passed }} из {{ latest.total }} точных ответов
              <template v-if="latest.finished_at">
                · {{ runDate.format(new Date(latest.finished_at)) }}
              </template>
            </template>
            <template v-else>
              Для текущей версии набора завершённых замеров пока нет.
            </template>
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="px-3.5 py-2 rounded-full border c-border c-paper text-xs font-semibold c-ink cursor-pointer"
            :disabled="status === 'pending' && !busy"
            @click="update"
          >
            {{ status === 'pending' && !busy ? 'Обновление…' : 'Обновить' }}
          </button>
          <button
            v-if="data?.dataset"
            type="button"
            class="px-4 py-2 rounded-full text-xs font-semibold c-brand-btn cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            :disabled="busy || !!error || status === 'pending'"
            @click="start"
          >
            {{ busy ? 'Выполняется прогон…' : 'Запустить прогон' }}
          </button>
        </div>
      </div>

      <div v-if="busy" role="status" class="p-3.5 rounded-2xl c-brand-soft text-xs font-medium flex items-center gap-2">
        <span class="live-dot shrink-0" />
        <span>Идёт замер точности. История и итоги обновятся автоматически.</span>
      </div>

      <div v-if="runError" role="alert" class="p-3.5 rounded-2xl c-danger-pill text-xs font-medium">
        Не удалось запустить замер. Проверьте статус в истории перед повторным запуском.
      </div>

      <ui-empty-state v-if="status === 'pending' && !data" kind="loading" title="Загрузка замеров точности…" />

      <ui-empty-state v-else-if="error && !data" kind="error" title="Не удалось загрузить историю замеров">
        <button
          type="button"
          class="px-4 py-2 rounded-xl text-xs font-semibold border c-border c-paper c-ink cursor-pointer"
          @click="update"
        >
          Повторить
        </button>
      </ui-empty-state>

      <ui-empty-state
        v-else-if="!data?.dataset"
        kind="empty"
        title="Набор эталонных вопросов не найден"
        description="Проверьте конфигурацию эталонного датасета на сервере."
      />

      <template v-else>
        <div v-if="data.monthly?.length" class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div
            v-for="point in data.monthly"
            :key="point.month"
            class="p-4 rounded-2xl c-paper border c-border"
          >
            <div class="c-muted capitalize">
              {{ monthDate.format(new Date(`${point.month}-01T00:00:00Z`)) }}
            </div>
            <div
              class="text-2xl font-bold mt-1 tabular"
              :class="(point.run.pass_rate ?? 0) >= 0.9 ? 'c-brand' : ''"
              :style="(point.run.pass_rate ?? 0) < 0.9 ? 'color: var(--warn-text);' : ''"
            >
              {{ formatPassRate(point.run.pass_rate) }}
            </div>
            <div class="c-muted mt-1 tabular">
              {{ point.run.passed ?? 0 }} из {{ point.run.total ?? 0 }} точных ответов
            </div>
          </div>
        </div>
        <ui-empty-state
          v-else-if="!latest"
          kind="empty"
          title="Для этой версии набора ещё нет завершённых замеров"
        />
      </template>
    </section>

    <section v-if="data?.dataset" class="j-card p-6 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div class="eyebrow c-muted">
            ИСТОРИЯ ПРОГОНОВ
          </div>
          <h2 class="font-bold text-base c-ink mt-0.5">
            Все запуски оценки
          </h2>
        </div>
        <div v-if="offset || data.has_more" class="flex gap-2 text-xs">
          <button
            type="button"
            class="px-3 py-1.5 rounded-xl border c-border c-paper c-ink font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            :disabled="offset === 0 || status === 'pending'"
            @click="offset = Math.max(0, offset - pageSize)"
          >
            Новее
          </button>
          <button
            type="button"
            class="px-3 py-1.5 rounded-xl border c-border c-paper c-ink font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            :disabled="!data.has_more || status === 'pending'"
            @click="offset += pageSize"
          >
            Старше
          </button>
        </div>
      </div>

      <p v-if="!data.runs?.length" class="text-xs c-muted">
        Прогонов пока нет.
      </p>

      <div v-else class="space-y-2 text-xs">
        <div
          v-for="run in data.runs"
          :key="run.id"
          class="p-3.5 rounded-2xl c-paper border c-border flex flex-wrap items-center justify-between gap-3 row-hover"
        >
          <div class="flex flex-wrap items-center gap-2.5 min-w-0">
            <button
              type="button"
              class="font-bold c-ink hover:underline cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed text-left"
              :disabled="run.status === 'running'"
              :aria-pressed="selectedId === run.id"
              @click="openRun(run.id)"
            >
              {{ runDate.format(new Date(run.started_at)) }}
            </button>
            <span class="px-2.5 py-0.5 rounded-full font-semibold" :class="statusMeta[run.status].pillClass">
              {{ statusMeta[run.status].label }}
            </span>
            <span class="font-mono text-[11px] c-muted" :title="run.dataset_sha256">
              sha: {{ run.dataset_sha256.slice(0, 8) }}
            </span>
          </div>

          <div class="flex items-center gap-3 shrink-0">
            <span class="font-bold c-ink tabular">
              {{ formatPassRate(run.pass_rate) }}
              <span v-if="run.total !== null" class="c-muted font-normal">({{ run.passed }}/{{ run.total }})</span>
            </span>
            <button
              type="button"
              class="px-3 py-1 rounded-xl border c-border c-surface c-ink font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              :disabled="run.status === 'running'"
              @click="openRun(run.id)"
            >
              {{ selectedId === run.id ? 'Скрыть' : 'Подробности' }}
            </button>
          </div>
        </div>
      </div>

      <div v-if="selectedId" class="pt-4 border-t c-border space-y-3" aria-live="polite">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="font-bold text-sm c-ink">
            {{ details ? `Прогон от ${runDate.format(new Date(details.started_at))}` : "Подробности прогона" }}
          </h3>
          <button
            type="button"
            class="px-3 py-1 rounded-xl border c-border c-paper text-xs font-semibold c-ink cursor-pointer"
            @click="selectedId = ''"
          >
            Закрыть подробности
          </button>
        </div>

        <ui-empty-state v-if="detailStatus === 'pending'" kind="loading" title="Загружаем ответы…" />
        <ui-empty-state v-else-if="detailStatus === 'error'" kind="error" title="Не удалось загрузить ответы" />

        <template v-else-if="details">
          <p v-if="details.error" class="p-3.5 rounded-2xl c-danger-pill text-xs font-medium">
            {{ details.error === "Interrupted" ? "Прогон прервался до сохранения результатов." : "Оценка завершилась с ошибкой." }}
          </p>
          <div v-else class="space-y-2 text-xs">
            <details
              v-for="item in details.results"
              :key="item.id"
              class="p-3.5 rounded-2xl c-paper border c-border"
            >
              <summary class="cursor-pointer flex items-start justify-between gap-3">
                <span class="font-semibold c-ink flex-1 break-anywhere">{{ item.question }}</span>
                <span
                  class="px-2 py-0.5 rounded-full font-semibold shrink-0"
                  :class="item.passed ? 'c-brand-soft' : item.error ? 'c-danger-pill' : 'c-warn-pill'"
                >
                  {{ item.passed ? "Точный" : item.error ? "Ошибка" : "Не засчитан" }}
                </span>
              </summary>
              <dl class="mt-3 pt-3 border-t c-border space-y-2">
                <template v-if="item.history?.length">
                  <dt class="font-semibold c-muted">
                    Контекст вопроса
                  </dt>
                  <dd class="c-ink pre-wrap-anywhere">
                    {{ item.history.map(entry => entry.content).join("\n") }}
                  </dd>
                </template>
                <dt class="font-semibold c-muted">
                  Ответ бота
                </dt>
                <dd class="c-ink pre-wrap-anywhere">
                  {{ item.answer || "Ответ не получен" }}
                </dd>
                <dt class="font-semibold c-muted">
                  Эталон
                </dt>
                <dd class="c-ink pre-wrap-anywhere">
                  {{ item.reference_answer }}
                </dd>
                <dd v-if="item.source">
                  <a
                    class="c-brand font-semibold hover:underline"
                    :href="item.source"
                    target="_blank"
                    rel="noopener noreferrer"
                  >Источник эталона</a>
                </dd>
                <template v-if="item.judge_criteria">
                  <dt class="font-semibold c-muted">
                    Критерии оценки
                  </dt>
                  <dd class="c-muted pre-wrap-anywhere">
                    {{ item.judge_criteria }}
                  </dd>
                </template>
                <template v-if="item.judge_score != null">
                  <dt class="font-semibold c-muted">
                    Оценка судьи · {{ item.judge_score }}/5
                  </dt>
                  <dd class="c-muted pre-wrap-anywhere">
                    {{ item.judge_reasoning }}
                  </dd>
                </template>
              </dl>
            </details>
          </div>
        </template>
      </div>
    </section>
  </div>
</template>
