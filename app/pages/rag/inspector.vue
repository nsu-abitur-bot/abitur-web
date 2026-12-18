<script setup lang="ts">
import { debugRagQuery } from "~/services/rag-debug"
import type { RagDebugMode, RagDebugQueryResponse } from "~/types/rag-debug"
import { RAG_DEBUG_MODES } from "~/types/rag-debug"

const { isAdmin, loading: roleLoading } = useRole()
const { showToast } = useJournalToast()

const route = useRoute()
const question = ref(typeof route.query.q === "string" ? route.query.q : "")
const queryError = ref("")
const mode = ref<RagDebugMode>("hybrid")
const isLoading = ref(false)
const result = ref<RagDebugQueryResponse | null>(null)

async function handleRun() {
  if (!question.value.trim() || !isAdmin.value || isLoading.value) {
    return
  }

  queryError.value = ""
  result.value = null
  isLoading.value = true
  try {
    result.value = await debugRagQuery({
      question: question.value.trim(),
      mode: mode.value,
    })
  } catch {
    queryError.value = "Не удалось выполнить запрос. Вопрос сохранён; попробуйте ещё раз."
    showToast("Не удалось выполнить запрос к инспектору RAG")
  } finally {
    isLoading.value = false
  }
}

function formatScore(score: number | null | undefined) {
  if (score === null || score === undefined) {
    return "—"
  }
  return score.toFixed(4)
}

function getChunkLabel(chunk: RagDebugQueryResponse["chunks"][number]) {
  return chunk.source_url || chunk.file_path || `Чанк №${chunk.index}`
}
</script>

<template>
  <div class="space-y-4 anim-stagger">
    <!-- Query Card -->
    <div class="j-card p-5 space-y-3">
      <div>
        <div class="eyebrow c-brand">
          ИНСПЕКТОР RAG
        </div>
        <h1 class="text-2xl font-bold editorial-title c-ink mt-0.5">
          Отладка поиска по базе знаний
        </h1>
        <p class="text-xs c-muted mt-1">
          Поиск и генерация ответа моделью LightRAG без полного пути бота; запрос может расходовать токены.
        </p>
      </div>

      <div v-if="!roleLoading && !isAdmin" class="p-3.5 rounded-2xl border c-border c-warn-pill text-xs font-medium">
        Раздел доступен только администраторам.
      </div>

      <form v-else class="space-y-3" @submit.prevent="handleRun">
        <textarea
          v-model="question"
          rows="3"
          placeholder="Введите вопрос для проверки (например: Сколько баллов нужно на ПМИ ММФ?)…"
          aria-label="Вопрос для инспектора RAG"
          class="m-input w-full px-4 py-2.5 text-xs leading-relaxed"
          @keydown.ctrl.enter.prevent="handleRun"
          @keydown.meta.enter.prevent="handleRun"
        />
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <label for="rag-debug-mode" class="c-muted font-medium">Режим:</label>
            <select
              id="rag-debug-mode"
              v-model="mode"
              class="m-input px-3 py-1.5 text-xs font-mono"
            >
              <option v-for="m in RAG_DEBUG_MODES" :key="m" :value="m">
                {{ m }}
              </option>
            </select>
            <span class="c-muted hidden sm:inline">Сравните выдачу в режимах hybrid и mix.</span>
          </div>
          <button
            type="submit"
            class="px-5 py-2 rounded-full text-xs font-semibold c-brand-btn cursor-pointer disabled:opacity-50"
            :disabled="!question.trim() || isLoading || !isAdmin"
          >
            {{ isLoading ? "Выполнение…" : "Выполнить" }}
          </button>
        </div>
      </form>
    </div>

    <!-- Error / Loading -->
    <div v-if="queryError" role="alert" class="j-card p-5 c-danger-pill text-xs font-medium flex flex-wrap items-center justify-between gap-3">
      <span>{{ queryError }}</span>
      <button
        type="button"
        class="px-3.5 py-1.5 rounded-xl border c-border c-surface c-ink cursor-pointer"
        @click="handleRun"
      >
        Повторить
      </button>
    </div>

    <div v-else-if="isLoading" class="j-card p-6 text-center text-xs c-muted">
      Выполнение запроса к LightRAG…
    </div>

    <!-- 1-to-1 Magazine Split Card Layout -->
    <div v-else-if="result" class="grid grid-cols-1 md:grid-cols-12 gap-4">
      <!-- Left 5 cols: Diagnostics, Answer, Entities & Relations -->
      <div class="md:col-span-5 j-card p-5 space-y-3">
        <div class="eyebrow c-brand">
          ДИАГНОСТИКА И СУЩНОСТИ
        </div>
        <h2 class="font-bold text-base c-ink break-anywhere">
          {{ result.question }}
        </h2>
        <div class="text-xs c-muted">
          Диагностика: <b class="c-brand">{{ result.settings.mode }}</b> · {{ result.chunks.length }} фрагментов · {{ result.entities.length }} сущностей
        </div>

        <!-- Retrieval settings -->
        <div class="grid grid-cols-2 gap-2 text-[11px]">
          <div class="p-2.5 rounded-xl c-paper border c-border">
            <div class="c-muted">
              chunk_top_k
            </div>
            <div class="font-mono font-bold c-ink tabular">
              {{ result.settings.chunk_top_k ?? "—" }}
            </div>
          </div>
          <div class="p-2.5 rounded-xl c-paper border c-border">
            <div class="c-muted">
              top_k
            </div>
            <div class="font-mono font-bold c-ink tabular">
              {{ result.settings.top_k ?? "—" }}
            </div>
          </div>
          <div class="p-2.5 rounded-xl c-paper border c-border">
            <div class="c-muted">
              enable_rerank
            </div>
            <div class="font-mono font-bold c-ink">
              {{ result.settings.enable_rerank === null || result.settings.enable_rerank === undefined ? "—" : (result.settings.enable_rerank ? "да" : "нет") }}
            </div>
          </div>
          <div class="p-2.5 rounded-xl c-paper border c-border">
            <div class="c-muted">
              min_rerank_score
            </div>
            <div class="font-mono font-bold c-ink tabular">
              {{ result.settings.min_rerank_score ?? "—" }}
            </div>
          </div>
        </div>

        <!-- Answer -->
        <div class="space-y-1.5 pt-1">
          <div class="eyebrow c-muted">
            ОТВЕТ МОДЕЛИ
          </div>
          <div class="p-3.5 rounded-2xl c-paper border c-border text-xs c-ink pre-wrap-anywhere leading-relaxed">
            {{ result.answer || "—" }}
          </div>
        </div>

        <!-- Entities -->
        <div class="space-y-2 pt-1">
          <div class="eyebrow c-muted">
            СУЩНОСТИ ({{ result.entities.length }})
          </div>
          <div v-if="!result.entities.length" class="text-xs c-muted">
            Сущности не найдены
          </div>
          <div v-else class="flex flex-wrap gap-1.5 text-[11px]">
            <span
              v-for="(entity, idx) in result.entities"
              :key="idx"
              class="px-2.5 py-1 rounded-full c-brand-soft font-medium break-anywhere"
              :title="entity.description || entity.type || ''"
            >
              {{ entity.name }}<template v-if="entity.type"> ({{ entity.type }})</template>
            </span>
          </div>
        </div>

        <!-- Relations -->
        <div v-if="result.relations.length" class="space-y-2 pt-1">
          <div class="eyebrow c-muted">
            СВЯЗИ ({{ result.relations.length }})
          </div>
          <div class="space-y-1.5 max-h-60 overflow-auto">
            <div
              v-for="(rel, idx) in result.relations"
              :key="idx"
              class="p-2.5 rounded-xl c-paper border c-border text-[11px]"
            >
              <div class="font-semibold c-ink break-anywhere">
                {{ rel.source ?? "—" }} → {{ rel.target ?? "—" }}
              </div>
              <div v-if="rel.description" class="c-muted mt-0.5 break-anywhere">
                {{ rel.description }}
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Right 7 cols: Chunks & Sources -->
      <div class="md:col-span-7 j-card p-5 space-y-4 text-xs">
        <div class="space-y-3">
          <div class="eyebrow c-muted">
            ИНДЕКСИРОВАННЫЕ ФРАГМЕНТЫ (ЧАНКИ · {{ result.chunks.length }})
          </div>
          <div v-if="!result.chunks.length" class="p-4 rounded-2xl c-paper border c-border c-muted text-center">
            Чанки не найдены
          </div>
          <div
            v-for="ch in result.chunks"
            :key="ch.index"
            class="p-3.5 rounded-2xl c-paper border c-border space-y-1.5"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="font-mono text-[10px] c-brand tabular">
                chunk #{{ ch.index }} · rerank {{ formatScore(ch.rerank_score) }}
              </div>
              <a
                v-if="ch.source_url"
                :href="ch.source_url"
                target="_blank"
                rel="noopener noreferrer"
                class="font-mono text-[11px] c-brand hover:underline break-anywhere"
              >
                {{ ch.source_url }}
              </a>
              <span v-else class="font-mono text-[11px] c-muted break-anywhere">
                {{ getChunkLabel(ch) }}
              </span>
            </div>
            <div v-if="ch.file_path && ch.source_url" class="font-mono text-[10px] c-muted break-anywhere">
              {{ ch.file_path }}
            </div>
            <div class="c-ink leading-relaxed pre-wrap-anywhere">
              {{ ch.content }}
            </div>
          </div>
        </div>

        <div class="space-y-2.5 pt-2 border-t c-border">
          <div class="eyebrow c-muted">
            ИСТОЧНИКИ ОТВЕТА ({{ result.sources.length }})
          </div>
          <div v-if="!result.sources.length" class="p-4 rounded-2xl c-paper border c-border c-muted text-center">
            Источники не найдены
          </div>
          <div
            v-for="(source, idx) in result.sources"
            :key="idx"
            class="p-3.5 rounded-2xl c-paper border c-border space-y-1"
          >
            <a
              :href="source.url"
              target="_blank"
              rel="noopener noreferrer"
              class="font-bold c-brand hover:underline break-anywhere block"
            >
              {{ source.title || source.url }}
            </a>
            <div class="font-mono text-[10px] c-muted break-anywhere">
              {{ source.url }}
            </div>
            <p v-if="source.snippet" class="c-muted leading-relaxed break-anywhere">
              {{ source.snippet }}
            </p>
          </div>
        </div>

        <details class="p-3 rounded-2xl c-paper border c-border">
          <summary class="cursor-pointer font-semibold c-muted">
            Полный ответ диагностики (JSON)
          </summary>
          <pre class="mt-3 text-[11px] c-ink pre-wrap-anywhere overflow-auto max-h-80">{{ JSON.stringify(result, null, 2) }}</pre>
        </details>
      </div>
    </div>

    <div v-else class="j-card p-6 text-center text-xs c-muted">
      Введите вопрос выше и нажмите «Выполнить», чтобы увидеть извлечённые сущности, чанки и источники LightRAG.
    </div>
  </div>
</template>
