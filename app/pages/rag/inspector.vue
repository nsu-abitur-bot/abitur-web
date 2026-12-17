<script setup lang="ts">
import { debugRagQuery } from "~/services/rag-debug"
import type { RagDebugMode, RagDebugQueryResponse } from "~/types/rag-debug"
import { RAG_DEBUG_MODES } from "~/types/rag-debug"

const { isAdmin } = useRole()
const toast = useToast()

const route = useRoute()
const question = ref(typeof route.query.q === "string" ? route.query.q : "")
const queryError = ref("")
const mode = ref<RagDebugMode>("hybrid")
const isLoading = ref(false)
const result = ref<RagDebugQueryResponse | null>(null)

const modeOptions: { label: string, value: RagDebugMode }[] = RAG_DEBUG_MODES.map(value => ({
  label: value,
  value,
}))

const handleRun = async () => {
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
    toast.add({ title: "Ошибка", description: "Не удалось выполнить запрос", color: "error" })
  } finally {
    isLoading.value = false
  }
}

const formatScore = (score: number | null | undefined) => {
  if (score === null || score === undefined) {
    return "—"
  }
  return score.toFixed(4)
}

const getChunkLabel = (chunk: RagDebugQueryResponse["chunks"][number]) => {
  return chunk.source_url || chunk.file_path || `Чанк №${chunk.index}`
}

const formatChunkId = (index: number) => `chunk #${String(index).padStart(3, "0")}`
</script>

<template lang="pug">
ui-page(title="Инспектор RAG" eyebrow="Песочница пайплайна" description="Поиск и генерация ответа моделью. Диагностика RAG без полного пути бота; запрос может расходовать токены.")
  u-alert(
    v-if="!isAdmin"
    color="warning"
    variant="soft"
    icon="i-heroicons-lock-closed"
    title="Только для администраторов"
    description="Раздел доступен только администраторам."
  )

  template(v-else)
    ui-box(title="Проверка ответа и поиска" eyebrow="Запрос в LightRAG")
      div(class="space-y-4")
        u-form-field(label="Вопрос")
          u-textarea(
            v-model="question"
            :rows="3"
            placeholder="Введите вопрос для проверки..."
            class="w-full"
            @keydown.ctrl.enter="handleRun"
            @keydown.meta.enter="handleRun"
          )
        div(class="flex items-end gap-3 flex-wrap")
          u-form-field(label="Режим" class="min-w-40")
            u-select(v-model="mode" :items="modeOptions" value-key="value" label-key="label")
          u-button(
            color="primary"
            icon="i-heroicons-play"
            class="rounded-full font-semibold"
            :loading="isLoading"
            :disabled="!question.trim()"
            @click="handleRun"
          ) Выполнить
        p(class="text-xs admin-muted")
          | Сравните, появляются ли чанки документа в разных режимах (например, hybrid и mix).

    ui-empty-state(v-if="queryError" kind="error" :title="queryError")

    ui-empty-state(v-if="isLoading" kind="loading" title="Выполнение запроса…")

    template(v-else-if="result")
      div(class="grid grid-cols-1 md:grid-cols-12 gap-4")
        div(class="md:col-span-5 space-y-4 min-w-0")
          ui-box(title="Ответ модели" eyebrow="Генерация")
            div(class="admin-sage-card pre-wrap-anywhere text-sm leading-relaxed") {{ result.answer || "—" }}

          ui-box(title="Параметры поиска" eyebrow="Конфигурация")
            div(class="grid grid-cols-2 gap-2.5 text-sm")
              div(class="admin-sage-card p-3")
                div(class="text-xs admin-muted") Режим
                div(class="admin-mono-code text-sm mt-0.5") {{ result.settings.mode }}
              div(class="admin-sage-card p-3")
                div(class="text-xs admin-muted") chunk_top_k
                div(class="font-semibold mt-0.5") {{ result.settings.chunk_top_k ?? "—" }}
              div(class="admin-sage-card p-3")
                div(class="text-xs admin-muted") top_k
                div(class="font-semibold mt-0.5") {{ result.settings.top_k ?? "—" }}
              div(class="admin-sage-card p-3")
                div(class="text-xs admin-muted") enable_rerank
                div(class="font-semibold mt-0.5") {{ result.settings.enable_rerank === null ? "—" : (result.settings.enable_rerank ? "да" : "нет") }}
              div(class="admin-sage-card p-3 col-span-2")
                div(class="text-xs admin-muted") min_rerank_score
                div(class="font-semibold mt-0.5") {{ result.settings.min_rerank_score ?? "—" }}

          ui-box(:title="`Сущности (${result.entities.length})`" eyebrow="Граф знаний")
            ui-empty-state(v-if="!result.entities.length" kind="no-results" title="Сущности не найдены")
            div(v-else class="space-y-2.5")
              div(
                v-for="(entity, idx) in result.entities"
                :key="idx"
                class="admin-sage-card space-y-1"
              )
                div(class="flex items-center gap-2 flex-wrap")
                  span(class="text-sm font-bold break-anywhere") {{ entity.name }}
                  span(v-if="entity.type" class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold admin-pill-brand") {{ entity.type }}
                p(v-if="entity.description" class="text-xs admin-muted break-anywhere leading-relaxed") {{ entity.description }}

        div(class="md:col-span-7 space-y-4 min-w-0")
          ui-box(:title="`Найденные чанки (${result.chunks.length})`" eyebrow="Индексированные фрагменты (чанки)")
            ui-empty-state(v-if="!result.chunks.length" kind="no-results" title="Чанки не найдены")
            div(v-else class="space-y-2.5")
              details(
                v-for="chunk in result.chunks"
                :key="chunk.index"
                class="admin-sage-card p-0 overflow-hidden"
              )
                summary(class="cursor-pointer select-none p-4")
                  div(class="flex items-center justify-between gap-2 flex-wrap")
                    div(class="flex items-center gap-2 min-w-0")
                      span(class="admin-mono-code text-[11px] shrink-0") {{ formatChunkId(chunk.index) }}
                      a(
                        v-if="chunk.source_url"
                        :href="chunk.source_url"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="text-xs font-semibold hover:underline break-anywhere min-w-0"
                        :title="chunk.source_url"
                        @click.stop
                      ) {{ chunk.source_url }}
                      span(v-else class="text-xs font-semibold break-anywhere min-w-0" :title="getChunkLabel(chunk)") {{ getChunkLabel(chunk) }}
                    span(class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold admin-pill-brand shrink-0") score {{ formatScore(chunk.rerank_score) }}
                div(class="px-4 pb-4 pt-3 border-t border-default space-y-2")
                  div(v-if="chunk.file_path" class="admin-mono-code text-[11px] break-anywhere") {{ chunk.file_path }}
                  div(class="pre-wrap-anywhere text-xs sm:text-sm leading-relaxed") {{ chunk.content }}

          ui-box(:title="`Связи (${result.relations.length})`" eyebrow="Связи графа")
            ui-empty-state(v-if="!result.relations.length" kind="no-results" title="Связи не найдены")
            div(v-else class="space-y-2.5")
              div(
                v-for="(relation, idx) in result.relations"
                :key="idx"
                class="admin-sage-card space-y-1"
              )
                div(class="flex items-center gap-2 text-sm font-semibold flex-wrap")
                  span(class="break-anywhere") {{ relation.source ?? "—" }}
                  u-icon(name="i-heroicons-arrow-right" class="admin-muted shrink-0")
                  span(class="break-anywhere") {{ relation.target ?? "—" }}
                p(v-if="relation.description" class="text-xs admin-muted break-anywhere leading-relaxed") {{ relation.description }}

          ui-box(:title="`Источники ответа (${result.sources.length})`" eyebrow="Источники")
            ui-empty-state(v-if="!result.sources.length" kind="no-results" title="Источники не найдены")
            div(v-else class="space-y-2.5")
              div(
                v-for="(source, idx) in result.sources"
                :key="idx"
                class="admin-sage-card space-y-1"
              )
                a(
                  :href="source.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-sm font-bold hover:underline break-anywhere block"
                  :title="source.url"
                ) {{ source.title || source.url }}
                div(class="admin-mono-code text-[11px] break-anywhere") {{ source.url }}
                p(v-if="source.snippet" class="text-xs admin-muted break-anywhere leading-relaxed") {{ source.snippet }}

      details(class="admin-panel")
        summary(class="cursor-pointer text-sm font-semibold") Полный ответ диагностики
        pre(class="mt-3 text-xs pre-wrap-anywhere") {{ JSON.stringify(result, null, 2) }}
</template>
