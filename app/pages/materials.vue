<script setup lang="ts">
import { useIntervalFn } from "@vueuse/core"

import { materialState, materialType } from "~/services/rag-status"
import {
  checkRagDocuments,
  deleteRagDocuments,
  listRagDocuments,
  updateChangedRagDocuments,
} from "~/services/rag-upload"
import { useRagParserStore } from "~/stores/rag-parser"
import type { RagDocument } from "~/types/rag-upload"

const route = useRoute()
const router = useRouter()
const { showToast } = useJournalToast()
const parserStore = useRagParserStore()

const documents = ref<RagDocument[]>([])
const pageSize = 20
const total = ref(0)
const totalAll = ref(0)
const hasPending = ref(false)
const isLoading = ref(false)
const loadError = ref(false)
const busy = ref(false)
const operationMessages = ref<string[]>([])

const showUploadModal = ref(false)
const diagnosticsDocId = ref<string | null>(null)
const isDiagnosticsOpen = ref(false)
const deletingDoc = ref<RagDocument | null>(null)
const isDeleting = ref(false)

const page = computed({
  get: () => {
    const value = Number(route.query.page ?? 1)
    return Number.isSafeInteger(value) && value > 0 ? value : 1
  },
  set: (nextPage) => {
    router.replace({ query: { ...route.query, page: nextPage > 1 ? nextPage : undefined } })
  },
})

const query = computed({
  get: () => String(route.query.q ?? ""),
  set: (q) => {
    router.replace({ query: { ...route.query, q: q || undefined, page: undefined } })
  },
})

const filter = computed({
  get: () => ["ready", "attention", "unknown"].includes(String(route.query.status)) ? String(route.query.status) : "all",
  set: (status) => {
    router.replace({ query: { ...route.query, status: status === "all" ? undefined : status, page: undefined } })
  },
})

const filterOptions = [
  { value: "all", label: "Все" },
  { value: "ready", label: "Готов" },
  { value: "attention", label: "Проверка" },
  { value: "unknown", label: "Не подтверждён" },
] as const

function stateOf(doc: RagDocument) {
  return materialState(doc)
}

function docTypeLabel(doc: RagDocument) {
  const detected = materialType(doc.url)
  if (detected !== "Неизвестен") {
    return detected
  }
  return doc.url ? "Веб-страница" : "Документ"
}

function canManage(doc: RagDocument) {
  return !doc.proposal_only && doc.import_state !== "queued" && doc.import_state !== "processing"
}

const readyCount = computed(() => documents.value.filter(doc => stateOf(doc).key === "ready").length)
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))

let generation = 0
let searchTimer: ReturnType<typeof setTimeout> | undefined
let controller: AbortController | undefined

function requestKey() {
  return JSON.stringify([page.value, query.value, filter.value])
}

async function fetchDocuments(background = false) {
  clearTimeout(searchTimer)
  const current = ++generation
  const key = requestKey()
  controller?.abort()
  controller = new AbortController()
  isLoading.value = true
  if (!background) {
    loadError.value = false
  }
  try {
    const loaded = await listRagDocuments(
      {
        limit: pageSize,
        offset: (page.value - 1) * pageSize,
        q: query.value,
        state: filter.value,
      },
      controller.signal,
    )
    if (current !== generation || key !== requestKey()) {
      return
    }
    total.value = loaded.total ?? loaded.documents.length
    totalAll.value = loaded.total_all ?? total.value
    hasPending.value = loaded.has_pending ?? false
    const lastPage = Math.max(1, Math.ceil(total.value / pageSize))
    if (page.value > lastPage) {
      page.value = lastPage
      return
    }
    documents.value = loaded.documents
    loadError.value = false
  } catch {
    if (current === generation && key === requestKey() && !background) {
      loadError.value = true
    }
  } finally {
    if (current === generation) {
      isLoading.value = false
    }
  }
}

function resetFilters() {
  const { q: _q, status: _status, page: _page, ...rest } = route.query
  router.replace({ query: rest })
}

watch([page, query, filter], (values, previous) => {
  generation++
  controller?.abort()
  documents.value = []
  clearTimeout(searchTimer)
  if (values[1] !== previous[1]) {
    isLoading.value = true
    searchTimer = setTimeout(() => {
      void fetchDocuments()
    }, 300)
  } else {
    void fetchDocuments()
  }
})

watch(() => parserStore.uploadingFiles, (uploading, wasUploading) => {
  if (wasUploading && !uploading) {
    void fetchDocuments()
  }
})

onMounted(() => {
  void fetchDocuments()
})

useIntervalFn(() => {
  if (hasPending.value && !isLoading.value && !busy.value && !document.hidden) {
    void fetchDocuments(true)
  }
}, 5000)

onBeforeUnmount(() => {
  clearTimeout(searchTimer)
  generation++
  controller?.abort()
})

async function handleCheck(update = false) {
  if (busy.value) {
    return
  }
  busy.value = true
  operationMessages.value = []
  try {
    const result = await (update ? updateChangedRagDocuments() : checkRagDocuments())
    const summary = "updated_count" in result
      ? `Проверено: ${result.checked_count}. Обновлено: ${result.updated_count}.`
      : `Проверено: ${result.checked_count}. Изменено: ${result.changed_count}.`
    operationMessages.value = [
      summary,
      ...result.results.map(item => `${item.title || item.id}: ${item.message || item.status}`),
    ]
    showToast(summary)
    await fetchDocuments()
  } catch {
    showToast("Не удалось проверить источники")
  } finally {
    busy.value = false
  }
}

function openDiagnostics(doc: RagDocument) {
  diagnosticsDocId.value = doc.id
  isDiagnosticsOpen.value = true
}

function askDelete(doc: RagDocument) {
  deletingDoc.value = doc
}

async function confirmDelete() {
  const doc = deletingDoc.value
  if (!doc || isDeleting.value) {
    return
  }
  isDeleting.value = true
  try {
    const results = await deleteRagDocuments([doc.id])
    const res = results[0]
    if (res?.status === "fulfilled") {
      showToast(`Материал «${doc.title || doc.id}» удалён`)
      deletingDoc.value = null
      await fetchDocuments()
    } else {
      showToast("Не удалось удалить материал")
    }
  } catch {
    showToast("Не удалось удалить материал")
  } finally {
    isDeleting.value = false
  }
}

function handleUploadSuccess() {
  void fetchDocuments()
}
</script>

<template>
  <div class="j-card p-5 space-y-4 anim-stagger">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <div class="eyebrow c-brand">
          БАЗА ЗНАНИЙ · LIGHTRAG
        </div>
        <h1 class="text-2xl font-bold editorial-title c-ink mt-0.5">
          Материалы ({{ readyCount }} / {{ totalAll }} готовы)
        </h1>
      </div>

      <div class="flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          class="px-3.5 py-2 rounded-full border c-border c-paper c-ink font-medium cursor-pointer disabled:opacity-50"
          :disabled="busy || isLoading"
          @click="handleCheck(false)"
        >
          {{ busy ? "Проверка…" : "Проверить источники" }}
        </button>
        <button
          type="button"
          class="px-3.5 py-2 rounded-full border c-border c-paper c-ink font-medium cursor-pointer disabled:opacity-50"
          :disabled="busy || isLoading"
          @click="handleCheck(true)"
        >
          Обновить изменённые
        </button>
        <button
          type="button"
          class="px-4 py-2 rounded-full text-xs font-semibold c-brand-btn cursor-pointer"
          @click="showUploadModal = true"
        >
          + Загрузить PDF / URL
        </button>
      </div>
    </div>

    <!-- Search & Filter Toolbar -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <input
        v-model="query"
        type="search"
        placeholder="Найти материал…"
        aria-label="Поиск материалов"
        class="m-input flex-1 min-w-[220px] max-w-md px-3.5 py-2 text-xs"
      >
      <div class="flex flex-wrap items-center gap-1.5 text-xs">
        <button
          v-for="opt in filterOptions"
          :key="opt.value"
          type="button"
          class="px-3 py-1.5 rounded-full border c-border cursor-pointer"
          :class="filter === opt.value ? 'c-brand-soft font-semibold' : 'c-paper c-muted'"
          @click="filter = opt.value"
        >
          {{ opt.label }}
        </button>
        <button
          type="button"
          class="px-3 py-1.5 rounded-full border c-border c-surface c-ink cursor-pointer disabled:opacity-50"
          :disabled="isLoading"
          @click="fetchDocuments()"
        >
          Обновить
        </button>
      </div>
    </div>

    <!-- Operation messages -->
    <details v-if="operationMessages.length" class="p-3.5 rounded-2xl border c-border c-paper text-xs space-y-2">
      <summary class="cursor-pointer font-semibold c-ink">
        Результаты проверки ({{ operationMessages.length }})
      </summary>
      <ul class="space-y-1 pt-2 c-muted">
        <li v-for="(msg, idx) in operationMessages" :key="idx" class="break-anywhere">
          {{ msg }}
        </li>
      </ul>
    </details>

    <!-- Error / Loading / Empty states -->
    <div v-if="loadError" class="p-6 rounded-2xl border c-border c-paper text-center space-y-3 text-xs">
      <div class="font-semibold c-ink">
        Не удалось загрузить материалы
      </div>
      <button
        type="button"
        class="px-4 py-2 rounded-full font-semibold c-brand-btn cursor-pointer"
        @click="fetchDocuments()"
      >
        Повторить
      </button>
    </div>

    <div v-else-if="isLoading && !documents.length" class="p-6 rounded-2xl border c-border c-paper text-center text-xs c-muted">
      Загрузка материалов…
    </div>

    <div v-else-if="!documents.length" class="p-6 rounded-2xl border c-border c-paper text-center space-y-3 text-xs">
      <div class="font-semibold c-ink">
        {{ totalAll ? "Ничего не найдено" : "Материалов пока нет" }}
      </div>
      <button
        v-if="totalAll && (query || filter !== 'all')"
        type="button"
        class="px-3.5 py-1.5 rounded-full border c-border c-surface c-ink cursor-pointer"
        @click="resetFilters"
      >
        Сбросить фильтры
      </button>
    </div>

    <!-- Materials List -->
    <div v-else class="space-y-2.5">
      <div
        v-for="doc in documents"
        :key="doc.id"
        class="p-4 rounded-2xl border c-border c-paper flex flex-wrap items-center justify-between gap-3 text-xs row-hover"
      >
        <div class="min-w-0 flex-1">
          <nuxt-link
            v-if="!doc.proposal_only"
            :to="{ path: `/rag/document/${encodeURIComponent(doc.id)}`, query: route.query }"
            class="font-bold text-sm c-ink hover:underline break-anywhere block"
          >
            {{ doc.title || doc.id }}
          </nuxt-link>
          <nuxt-link
            v-else-if="doc.import_state === 'review'"
            to="/rag/proposals"
            class="font-bold text-sm c-ink hover:underline break-anywhere block"
          >
            {{ doc.title || doc.id }}
          </nuxt-link>
          <div v-else class="font-bold text-sm c-ink break-anywhere">
            {{ doc.title || doc.id }}
          </div>
          <div class="c-muted mt-0.5 break-anywhere">
            {{ docTypeLabel(doc) }} · {{ stateOf(doc).label }}
            <template v-if="doc.last_check_message">
              · {{ doc.last_check_message }}
            </template>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <span
            class="px-2.5 py-1 rounded-full font-semibold"
            :class="stateOf(doc).key === 'ready' ? 'c-brand-soft' : 'c-warn-pill'"
          >
            {{ stateOf(doc).key === "ready" ? "Готов" : stateOf(doc).label }}
          </span>
          <button
            v-if="canManage(doc)"
            type="button"
            class="px-3 py-1 rounded-xl border c-border c-surface c-ink cursor-pointer"
            @click="openDiagnostics(doc)"
          >
            Диагностика
          </button>
          <nuxt-link
            v-if="!doc.proposal_only"
            :to="{ path: `/rag/document/${encodeURIComponent(doc.id)}`, query: route.query }"
            class="px-3 py-1 rounded-xl border c-border c-surface c-ink"
          >
            Открыть
          </nuxt-link>
          <nuxt-link
            to="/rag/inspector"
            class="px-3 py-1 rounded-xl border c-border c-surface c-ink"
          >
            Инспектор
          </nuxt-link>
          <button
            v-if="canManage(doc)"
            type="button"
            class="px-3 py-1 rounded-xl border c-border c-danger-pill font-semibold cursor-pointer"
            @click="askDelete(doc)"
          >
            Удалить
          </button>
        </div>
      </div>
    </div>

    <!-- Pagination -->
    <div v-if="totalAll > 0" class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t c-border text-xs c-muted">
      <span class="tabular">Найдено: {{ total }} из {{ totalAll }}</span>
      <div v-if="totalPages > 1" class="flex items-center gap-2">
        <button
          type="button"
          class="px-3 py-1 rounded-xl border c-border c-paper c-ink cursor-pointer disabled:opacity-40"
          :disabled="page <= 1"
          @click="page = page - 1"
        >
          Назад
        </button>
        <span class="tabular">{{ page }} / {{ totalPages }}</span>
        <button
          type="button"
          class="px-3 py-1 rounded-xl border c-border c-paper c-ink cursor-pointer disabled:opacity-40"
          :disabled="page >= totalPages"
          @click="page = page + 1"
        >
          Вперёд
        </button>
      </div>
    </div>

    <!-- Upload Modal (embeds real rag-parser) -->
    <ui-form-dialog v-model:open="showUploadModal" title="Загрузить PDF / URL" size="wide">
      <template #body>
        <rag-parser @success="handleUploadSuccess" />
      </template>
    </ui-form-dialog>

    <!-- Diagnostics Modal -->
    <rag-diagnostics-modal v-model:open="isDiagnosticsOpen" :doc-id="diagnosticsDocId" />

    <!-- Delete Confirmation Modal -->
    <ui-form-dialog
      :open="deletingDoc !== null"
      title="Удалить материал?"
      size="compact"
      @update:open="(val: boolean) => { if (!val) deletingDoc = null }"
    >
      <template #body>
        <p class="text-xs c-muted break-anywhere">
          Материал «{{ deletingDoc?.title || deletingDoc?.id }}» будет удалён из базы знаний. Это действие нельзя отменить.
        </p>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <button
            type="button"
            class="px-3.5 py-1.5 rounded-xl border c-border c-surface c-ink text-xs cursor-pointer"
            :disabled="isDeleting"
            @click="deletingDoc = null"
          >
            Отмена
          </button>
          <button
            type="button"
            class="px-3.5 py-1.5 rounded-xl c-danger-pill text-xs font-semibold cursor-pointer disabled:opacity-50"
            :disabled="isDeleting"
            @click="confirmDelete"
          >
            {{ isDeleting ? "Удаление…" : "Удалить" }}
          </button>
        </div>
      </template>
    </ui-form-dialog>
  </div>
</template>
