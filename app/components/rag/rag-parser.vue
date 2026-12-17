<script setup lang="ts">
import { useIntervalFn } from "@vueuse/core"
import { storeToRefs } from "pinia"

import { confirmRagUpload, preprocessRagDocument, previewCsvDocuments, uploadRagDocuments } from "~/services/rag-upload"
import { useRagParserStore } from "~/stores/rag-parser"
import { RAG_ACCEPTED_EXTENSIONS } from "~/types/rag-upload"
import { ragUploadStatusLabel, validateRagFiles } from "~/utils/rag-upload"

const emit = defineEmits<{
  (e: "success"): void
}>()

const store = useRagParserStore()
const {
  fileResults,
  indexingStats,
  isCsvUploading,
  isUploading,
  parsingStats,
  pendingItems,
  selectedIndices,
  uploadingFiles,
  url,
} = storeToRefs(store)

const selectedIndicesSet = computed(() => new Set(selectedIndices.value))
const selectedCount = computed(() => selectedIndices.value.length)

const editingIndex = ref<number | null>(null)
const isManualMode = ref(false)
const isManualProcessing = ref(false)
const manualTitle = ref("")
const manualUrl = ref("")
const manualText = ref("")
const uploadInput = useTemplateRef("uploadInput")
async function handleFiles(event: Event) {
  if (uploadingFiles.value) {
    return
  }
  const target = event.target as HTMLInputElement
  const { validFiles, rejectedFiles } = validateRagFiles(Array.from(target.files ?? []))
  fileResults.value = rejectedFiles.map(item => `${item.file.name}: ${item.reason}`)
  target.value = ""
  if (!validFiles.length) {
    return
  }
  uploadingFiles.value = true
  try {
    const result = await uploadRagDocuments({ files: validFiles })
    fileResults.value.push(...result.results.map(item => `${item.filename}: ${ragUploadStatusLabel(item.status)}. ${item.message}`))
  } catch {
    fileResults.value.push(...validFiles.map(file => `${file.name}: Не удалось загрузить файл. Результат неизвестен — проверьте список материалов перед повторной загрузкой.`))
  } finally {
    uploadingFiles.value = false
  }
}
const fileInput = useTemplateRef("fileInput")
const toast = useToast()

onMounted(() => {
  store.init()
})

useIntervalFn(async () => {
  if (await store.refreshImports()) {
    emit("success")
  }
}, 5000)

const triggerCsvUpload = () => {
  fileInput.value?.click()
}

const handleCsvUpload = async (event: Event) => {
  const target = event.target as HTMLInputElement
  if (!target.files?.length) {
    return
  }
  const file = target.files[0]
  if (!file) {
    return
  }

  isCsvUploading.value = true
  try {
    const result = await previewCsvDocuments(file)
    toast.add({
      title: "CSV прочитан",
      description: `Найдено ссылок: ${result.total_found}. Ссылки добавлены в очередь.`,
      color: "info",
    })

    store.addCsvItems(result.results)
  } catch (err: any) {
    toast.add({
      title: "Ошибка",
      description: err?.data?.detail || err.message || "Не удалось прочитать CSV",
      color: "error",
    })
  } finally {
    isCsvUploading.value = false
    target.value = ""
  }
}

const handleAdd = () => {
  const nextUrl = url.value.trim()
  if (!nextUrl) {
    return
  }

  url.value = ""
  store.addUrlItem(nextUrl)
}

const toggleSelection = (index: number) => {
  store.toggleSelection(index)
}

const toggleAll = () => {
  store.toggleAll()
}

const removeItem = (index: number) => {
  store.removeItem(index)
}

const handleConfirmUpload = async () => {
  const { successCount, totalCount } = await store.confirmSelectedUpload()
  if (totalCount === 0) {
    return
  }

  toast.add({
    title: "Готово",
    description: `Принято сервером: ${successCount} из ${totalCount}`,
    color: successCount === totalCount ? "success" : "warning",
  })

  setTimeout(() => {
    store.cleanupIndexedItems()
    emit("success")
  }, 3000)
}

const resetManualForm = () => {
  isManualMode.value = false
  isManualProcessing.value = false
  manualTitle.value = ""
  manualUrl.value = ""
  manualText.value = ""
}

const handleManualPreprocess = async () => {
  const text = manualText.value.trim()
  if (!text || isManualProcessing.value || isUploading.value) {
    return
  }

  isManualProcessing.value = true
  try {
    const result = await preprocessRagDocument(text)
    manualText.value = result.text
    toast.add({
      title: "Текст обработан",
      description: `Символов после обработки: ${result.chars}`,
      color: "success",
    })
  } catch (err: any) {
    toast.add({
      title: "Ошибка",
      description: err?.data?.detail || "Не удалось обработать текст",
      color: "error",
    })
  } finally {
    isManualProcessing.value = false
  }
}

const handleManualUpload = async () => {
  if (!manualTitle.value || !manualText.value || isManualProcessing.value || isUploading.value) {
    return
  }

  isUploading.value = true
  try {
    const result = await confirmRagUpload({
      title: manualTitle.value,
      url: manualUrl.value || "",
      text: manualText.value,
      documents: [],
    })
    if (result.job_id) {
      pendingItems.value.push({
        title: manualTitle.value,
        url: manualUrl.value,
        text: manualText.value,
        documents: [],
        jobId: result.job_id,
        status: "queued",
      })
    }
    toast.add({
      title: "Успех",
      description: result.job_id ? "Материал в очереди на обработку" : "Материал загружен",
      color: "success",
    })
    resetManualForm()
    emit("success")
  } catch (err: any) {
    toast.add({
      title: "Ошибка",
      description: err?.data?.detail || "Ошибка при добавлении в базу знаний",
      color: "error",
    })
  } finally {
    isUploading.value = false
  }
}

const openEditor = (index: number) => {
  if (pendingItems.value[index]?.status !== "success" && pendingItems.value[index]?.status !== "error") {
    return
  }
  editingIndex.value = index
}

const closeEditor = () => {
  editingIndex.value = null
}

const currentEditingItem = computed(() => editingIndex.value !== null ? pendingItems.value[editingIndex.value] : null)
const editingTitle = computed({
  get: () => currentEditingItem.value?.title ?? "",
  set: (value: string) => {
    if (currentEditingItem.value) {
      currentEditingItem.value.title = value
    }
  },
})
const editingText = computed({
  get: () => currentEditingItem.value?.text ?? "",
  set: (value: string) => {
    if (currentEditingItem.value) {
      currentEditingItem.value.text = value
    }
  },
})
</script>

<template lang="pug">
div(class="space-y-4")
  div(class="admin-sage-card space-y-3")
    p.admin-eyebrow Файлы
    .admin-actions
      input(ref="uploadInput" type="file" multiple :accept="RAG_ACCEPTED_EXTENSIONS.join(',')" class="hidden" @change="handleFiles")
      u-button(color="neutral" variant="outline" icon="i-lucide-upload" class="rounded-full" :loading="uploadingFiles" @click="uploadInput?.click()") Загрузить файлы
    p(class="text-xs admin-muted") До 10 МБ на файл. После обработки материал ожидает проверки редактором; CSV загружается как текст.
    div(v-if="fileResults.length" role="status" class="mt-3 space-y-2 text-xs")
      ul(class="space-y-1.5")
        li(v-for="(result, index) in fileResults" :key="index" class="break-anywhere") {{ result }}
      p.admin-muted Проверьте результаты каждого файла. Материалы со статусом «Ожидает проверки» появятся в очереди.
      nuxt-link(to="/rag/proposals" class="admin-mono-code text-xs hover:underline inline-block") Открыть очередь предложений
  // Main Logic View
  div(class="admin-sage-card space-y-4")
    p.admin-eyebrow Ссылки и текст
    // CSV Upload
    details(class="rag-csv space-y-3")
      summary(class="cursor-pointer text-sm admin-muted") Импорт ссылок из CSV
      div(class="flex flex-wrap items-center justify-between gap-2")
        div(class="flex items-center gap-2")
          input(ref="fileInput" type="file" accept=".csv,text/csv" class="hidden" @change="handleCsvUpload")
          u-button(
            icon="i-heroicons-arrow-up-tray"
            color="neutral"
            variant="outline"
            class="rounded-full"
            :loading="isCsvUploading"
            @click="triggerCsvUpload"
          ) Открыть CSV

      p(class="text-xs admin-muted") Формат CSV: Название, Ссылка, Комментарий

    // URL Input
    u-form-field(label="Ссылка — предпросмотр перед добавлением" class="w-full")
      div(class="flex gap-2 w-full")
        u-input(
          v-model="url"
          class="flex-1"
          placeholder="https://university.example/document.pdf"
          icon="i-heroicons-globe-alt"
          @keyup.enter="handleAdd"
        )
        u-button(
          color="neutral"
          variant="outline"
          class="rounded-full"
          :disabled="!url"
          @click="handleAdd"
        ) Загрузить

    div(class="pt-1")
      u-button(
        color="neutral"
        variant="outline"
        icon="i-heroicons-document-plus"
        class="rounded-full"
        @click="isManualMode = !isManualMode"
      ) {{ isManualMode ? "Скрыть ручное добавление" : "Добавить текст вручную" }}

    ui-form-dialog(v-model:open="isManualMode" title="Новый документ")
      template(#body)
        u-form-field(label="Название" class="w-full" required)
          u-input(
            v-model="manualTitle"
            class="w-full"
            placeholder="Введите название документа..."
          )

        u-form-field(label="Ссылка на источник (опционально)" class="w-full")
          u-input(
            v-model="manualUrl"
            class="w-full"
            placeholder="https://..."
            icon="i-heroicons-link"
          )

        u-form-field(label="Содержимое" class="w-full" required)
          u-textarea(
            v-model="manualText"
                  :rows="8"
            class="w-full font-mono text-sm"
              placeholder="Скопируйте или напишите текст документа здесь..."
          )

      template(#footer)
        div(class="space-y-3 w-full")
          p(class="text-xs admin-muted") Обработка текста отправит запрос к модели и может расходовать токены.
        div(class="flex flex-wrap justify-end gap-3 w-full")
          u-button(
            variant="ghost"
            color="neutral"
            class="rounded-full"
            :disabled="isManualProcessing"
            @click="resetManualForm"
          ) Отмена
          u-button(
            color="neutral"
            variant="outline"
            icon="i-heroicons-sparkles"
            class="rounded-full"
            :loading="isManualProcessing"
            :disabled="!manualText || isManualProcessing || isUploading"
            @click="handleManualPreprocess"
          ) Обработать текст
          u-button(
            color="primary"
            icon="i-heroicons-cloud-arrow-up"
            class="rounded-full font-semibold"
            :loading="isUploading"
            :disabled="!manualTitle || !manualText || isUploading || isManualProcessing"
            @click="handleManualUpload"
          ) Добавить в базу знаний

    // Pending List
    div(v-if="pendingItems.length > 0" class="space-y-4 border-t border-default pt-4")
      div(class="flex items-center justify-between")
        div(class="text-sm font-semibold admin-muted") Очередь документов ({{ pendingItems.length }})
        u-button(variant="ghost" size="xs" color="neutral" class="rounded-full" @click="toggleAll") {{ selectedCount === pendingItems.length ? 'Снять выделение' : 'Выделить все' }}

      // Parsing Progress Bar
      div(v-if="parsingStats.done < parsingStats.total" class="admin-sage-card space-y-1.5")
        div(class="flex justify-between text-xs font-medium")
          span Предварительная обработка моделью (идет параллельная загрузка)...
          span {{ parsingStats.done }} / {{ parsingStats.total }}
        u-progress(:model-value="parsingStats.done" :max="parsingStats.total" color="primary" size="sm")

      // Indexing Progress Bar
      div(v-if="indexingStats.total > 0 && indexingStats.done < indexingStats.total" class="admin-sage-card space-y-1.5")
        div(class="flex justify-between text-xs font-medium admin-mono-code")
          span Загрузка обработанных документов в базу знаний...
          span {{ indexingStats.done }} / {{ indexingStats.total }}
        u-progress(:model-value="indexingStats.done" :max="indexingStats.total" color="primary" size="sm")

      div(class="space-y-2 max-h-[400px] overflow-y-auto pr-1")
        div(
          v-for="(item, index) in pendingItems"
          :key="index"
          class="admin-sage-card flex flex-col gap-2"
          :class="[selectedIndicesSet.has(index) ? 'border-l-4 border-l-primary-500' : '']"
        )
          div(class="flex items-center gap-3")
            u-checkbox(
              :model-value="selectedIndicesSet.has(index)"
              :disabled="item.status === 'idle' || item.status === 'parsing' || item.status === 'indexing' || item.status === 'queued'"
              @update:model-value="toggleSelection(index)"
            )

            div(class="flex-1 min-w-0 flex items-center gap-2")
              // Status Icons mapping
              u-icon(v-if="item.status === 'idle'" name="i-heroicons-clock" size="lg" class="text-gray-400 shrink-0" title="Ожидает очереди")
              u-icon(v-else-if="item.status === 'parsing'" name="i-heroicons-arrow-path" size="lg" class="animate-spin text-primary-500 shrink-0" title="Препроцессинг")
              u-icon(v-else-if="item.status === 'success'" name="i-heroicons-check-circle" size="lg" class="text-success-500 shrink-0" title="Готово к загрузке")
              u-icon(v-else-if="item.status === 'error'" name="i-heroicons-exclamation-circle" size="lg" class="text-error-500 shrink-0" title="Ошибка")
              u-icon(v-else-if="item.status === 'indexing'" name="i-heroicons-arrow-path" size="lg" class="animate-spin text-warning-500 shrink-0" title="Загрузка в базу знаний")
              u-icon(v-else-if="item.status === 'queued'" name="i-heroicons-clock" size="lg" class="text-warning-500 shrink-0" title="В очереди на обработку")
              u-icon(v-else-if="item.status === 'indexed'" name="i-heroicons-check-badge" size="lg" class="text-success-600 shrink-0" title="В базе знаний")
              u-icon(v-else-if="item.status === 'index_error'" name="i-heroicons-x-circle" size="lg" class="text-error-600 shrink-0" title="Ошибка загрузки")

              div(class="min-w-0 flex-1")
                div(class="text-sm font-semibold truncate flex items-center gap-2")
                  | {{ item.title }}
                  span(v-if="item.status === 'success'" class="admin-pill-brand text-[10px] px-2 py-0.5 rounded-full font-semibold shrink-0") Ожидает загрузки
                  span(v-if="item.status === 'queued'" class="admin-pill-warn text-[10px] px-2 py-0.5 rounded-full font-semibold shrink-0") В очереди
                  span(v-if="item.status === 'indexed'" class="admin-pill-brand text-[10px] px-2 py-0.5 rounded-full font-semibold shrink-0") Загружено
                div(class="text-[11px] admin-mono-code truncate" :title="item.url") {{ item.url }}

            div(class="flex items-center gap-1 shrink-0")
              u-button(
                v-if="item.status === 'success' || item.status === 'error'"
                icon="i-heroicons-magnifying-glass"
                variant="ghost"
                size="lg"
                color="neutral"
                class="rounded-full"
                title="Посмотреть результат"
                @click="openEditor(index)"
              )
              u-button(
                icon="i-heroicons-trash"
                variant="ghost"
                size="lg"
                color="error"
                class="rounded-full"
                @click="removeItem(index)"
              )

          div(v-if="item.error" class="text-[11px] text-error-600 dark:text-error-400 font-medium")
            | {{ item.error }}

    // Action Button
    div(v-if="pendingItems.length" class="pt-4 border-t border-default flex justify-end")
      u-button(
        color="primary"
        variant="solid"
        size="md"
        class="rounded-full font-semibold"
        :loading="isUploading"
        :disabled="selectedCount === 0 || isUploading"
        @click="handleConfirmUpload"
      ) Добавить выбранные

  // Editor View
  ui-form-dialog(:open="editingIndex !== null" title="Редактирование результата" @update:open="value => { if (!value) closeEditor() }")
    template(#body)
      div(class="space-y-4")
        u-form-field(label="Название")
          u-input(v-model="editingTitle" class="w-full")

        u-form-field(label="Источник")
          u-input(:model-value="currentEditingItem?.url" disabled class="w-full")

        u-form-field(label="Предобработанный текст")
          u-textarea(
            v-model="editingText"
                  :rows="14"
            class="w-full font-mono text-xs"
          )

        div(v-if="currentEditingItem?.error" class="p-3 bg-error-50 dark:bg-error-900/10 border border-error-100 dark:border-error-900/50 text-error-600 dark:text-error-400 rounded-md text-sm")
          span(class="font-semibold block mb-1") Ошибка препроцессинга:
          | {{ currentEditingItem.error }}

    template(#footer)
      div(class="flex justify-end gap-3 w-full")
        u-button(variant="ghost" color="neutral" class="rounded-full" @click="closeEditor") Назад к списку
</template>
