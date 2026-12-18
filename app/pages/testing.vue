<script setup lang="ts">
import { debugRagQuery } from "~/services/rag-debug"
import type { RagDebugMode, RagDebugQueryResponse } from "~/types/rag-debug"
import { RAG_DEBUG_MODES } from "~/types/rag-debug"

const route = useRoute()
const { isAdmin } = useRole()
const { showToast } = useJournalToast()

const query = ref(typeof route.query.q === "string" ? route.query.q : "")
const mode = ref<RagDebugMode>("hybrid")
const isLoading = ref(false)
const queryError = ref("")
const latencyMs = ref<number | null>(null)
const result = ref<RagDebugQueryResponse | null>(null)

const tracePills = computed(() => {
  if (!result.value) {
    return []
  }
  const pills: Array<{ text: string, highlight: boolean }> = [
    { text: `Режим: ${result.value.mode}`, highlight: true },
    { text: `Чанков: ${result.value.chunks.length}`, highlight: true },
    ...(latencyMs.value !== null ? [{ text: `Задержка: ${(latencyMs.value / 1000).toFixed(2)} сек`, highlight: true }] : []),
    { text: `Сущностей: ${result.value.entities.length}`, highlight: false },
    { text: `Связей: ${result.value.relations.length}`, highlight: false },
    { text: `Источников: ${result.value.sources.length}`, highlight: false },
  ]
  if (result.value.settings.enable_rerank !== null) {
    pills.push({
      text: `Rerank: ${result.value.settings.enable_rerank ? "вкл" : "выкл"}`,
      highlight: false,
    })
  }
  return pills
})

async function runSandbox() {
  const q = query.value.trim()
  if (!q || !isAdmin.value || isLoading.value) {
    return
  }

  queryError.value = ""
  isLoading.value = true
  const startedAt = performance.now()
  try {
    result.value = await debugRagQuery({
      question: q,
      mode: mode.value,
    })
    latencyMs.value = Math.round(performance.now() - startedAt)
  } catch {
    queryError.value = "Не удалось выполнить запрос к пайплайну. Попробуйте ещё раз."
    showToast("Не удалось выполнить проверку")
  } finally {
    isLoading.value = false
  }
}

function formatScore(score: number | null | undefined) {
  if (score === null || score === undefined) {
    return "—"
  }
  return score.toFixed(3)
}
</script>

<template>
  <div class="j-card p-6 space-y-4 anim-stagger">
    <div>
      <div class="eyebrow c-brand">
        ПЕСОЧНИЦА ПАЙПЛАЙНА
      </div>
      <h1 class="text-2xl font-bold editorial-title c-ink mt-0.5">
        Проверка ответа бота
      </h1>
      <p class="text-xs c-muted mt-1">
        Живой запрос к базе знаний через RAG-диагностику с трассировкой чанков, сущностей и задержки.
      </p>
    </div>

    <div v-if="!isAdmin" class="p-4 rounded-2xl c-paper border c-border text-xs c-muted">
      Раздел доступен только администраторам.
    </div>

    <template v-else>
      <form class="flex flex-wrap gap-2" @submit.prevent="runSandbox">
        <input
          v-model="query"
          type="text"
          placeholder="Введите вопрос абитуриента для проверки…"
          aria-label="Вопрос для проверки"
          class="m-input flex-1 min-w-[220px] px-4 py-2.5 text-xs"
        >
        <select
          v-model="mode"
          aria-label="Режим поиска"
          class="m-input px-3 py-2.5 text-xs font-medium cursor-pointer"
        >
          <option v-for="item in RAG_DEBUG_MODES" :key="item" :value="item">
            {{ item }}
          </option>
        </select>
        <button
          type="submit"
          class="px-5 py-2.5 rounded-xl text-xs font-semibold c-brand-btn cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          :disabled="isLoading || !query.trim()"
        >
          {{ isLoading ? 'Проверка…' : 'Проверить' }}
        </button>
      </form>

      <div v-if="queryError" role="alert" class="p-3.5 rounded-2xl c-danger-pill text-xs font-medium">
        {{ queryError }}
      </div>

      <ui-empty-state v-if="isLoading" kind="loading" title="Выполнение запроса к базе знаний…" />

      <div v-else-if="result" class="space-y-3 text-xs">
        <div class="flex flex-wrap gap-2">
          <span
            v-for="pill in tracePills"
            :key="pill.text"
            class="px-2.5 py-1 rounded-full tabular"
            :class="pill.highlight ? 'c-brand-soft font-semibold' : 'c-paper border c-border c-muted'"
          >{{ pill.text }}</span>
        </div>

        <div class="p-4 rounded-2xl c-paper border c-border leading-relaxed c-ink pre-wrap-anywhere">
          {{ result.answer || "Ответ не сформирован." }}
        </div>

        <details v-if="result.sources.length" class="p-4 rounded-2xl c-paper border c-border space-y-2">
          <summary class="cursor-pointer font-semibold c-ink">
            Источники ответа ({{ result.sources.length }})
          </summary>
          <div class="space-y-2 pt-2">
            <div
              v-for="(source, idx) in result.sources"
              :key="idx"
              class="p-3 rounded-xl c-surface border c-border space-y-1"
            >
              <a
                :href="source.url"
                target="_blank"
                rel="noopener noreferrer"
                class="font-semibold c-brand hover:underline break-anywhere"
              >{{ source.title || source.url }}</a>
              <p v-if="source.snippet" class="c-muted break-anywhere">
                {{ source.snippet }}
              </p>
            </div>
          </div>
        </details>

        <details v-if="result.chunks.length" class="p-4 rounded-2xl c-paper border c-border space-y-2">
          <summary class="cursor-pointer font-semibold c-ink">
            Извлечённые фрагменты ({{ result.chunks.length }})
          </summary>
          <div class="space-y-2 pt-2">
            <div
              v-for="chunk in result.chunks"
              :key="chunk.index"
              class="p-3 rounded-xl c-surface border c-border space-y-1.5"
            >
              <div class="flex flex-wrap justify-between gap-2 font-mono text-[11px] c-brand">
                <span class="break-anywhere">{{ chunk.source_url || chunk.file_path || `Чанк #${chunk.index}` }}</span>
                <span class="tabular shrink-0">rerank: {{ formatScore(chunk.rerank_score) }}</span>
              </div>
              <div class="c-ink leading-relaxed pre-wrap-anywhere">
                {{ chunk.content }}
              </div>
            </div>
          </div>
        </details>
      </div>

      <div v-else class="p-4 rounded-2xl c-paper border c-border text-xs c-muted">
        Введите вопрос абитуриента и нажмите «Проверить», чтобы получить реальный ответ из базы знаний и диагностику поиска.
      </div>
    </template>
  </div>
</template>
