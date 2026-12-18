<script setup lang="ts">
import { uploadFaqCsv } from "~/services/faq"
import type { FaqItem } from "~/types/faq"

const { showToast } = useJournalToast()
const { data: faqRes, refresh, status, error } = await useApi("/api/v1/faq")

const items = computed(() => faqRes.value?.items ?? [])
const search = ref("")

const filteredItems = computed(() => {
  const q = search.value.trim().toLocaleLowerCase("ru")
  if (!q) {
    return items.value
  }
  return items.value.filter(item =>
    JSON.stringify(item).toLocaleLowerCase("ru").includes(q),
  )
})

const isFormOpen = ref(false)
const editingId = ref<string | null>(null)
const isSaving = ref(false)
const newAlias = ref("")

const formState = reactive<FaqItem>({
  question: "",
  aliases: [],
  answer: "",
  verification_status: "draft",
  source_document: null,
  source_location: null,
  confirmed_by: null,
  confirmed_at: null,
})

function openCreate() {
  editingId.value = null
  formState.question = ""
  formState.aliases = []
  formState.answer = ""
  formState.verification_status = "draft"
  formState.source_document = null
  formState.source_location = null
  formState.confirmed_by = null
  formState.confirmed_at = null
  newAlias.value = ""
  isFormOpen.value = true
}

function openEdit(item: FaqItem) {
  editingId.value = item.id ?? null
  formState.question = item.question ?? ""
  formState.aliases = item.aliases ? [...item.aliases] : []
  formState.answer = item.answer ?? ""
  formState.verification_status = item.verification_status ?? "draft"
  formState.source_document = item.source_document ?? null
  formState.source_location = item.source_location ?? null
  formState.confirmed_by = item.confirmed_by ?? null
  formState.confirmed_at = item.confirmed_at ? item.confirmed_at.slice(0, 16) : null
  newAlias.value = ""
  isFormOpen.value = true
}

function addAlias() {
  const trimmed = newAlias.value.trim()
  if (trimmed && !(formState.aliases ?? []).includes(trimmed)) {
    formState.aliases = [...(formState.aliases ?? []), trimmed]
  }
  newAlias.value = ""
}

function removeAlias(alias: string) {
  formState.aliases = (formState.aliases ?? []).filter(a => a !== alias)
}

async function handleSubmit() {
  if (!formState.question.trim() || !formState.answer.trim() || isSaving.value) {
    return
  }
  isSaving.value = true
  try {
    const isEdit = !!editingId.value
    await apiFetch(
      isEdit ? `/api/v1/faq/${encodeURIComponent(editingId.value!)}` : "/api/v1/faq",
      {
        method: isEdit ? "PUT" : "POST",
        body: {
          question: formState.question.trim(),
          aliases: formState.aliases ?? [],
          answer: formState.answer.trim(),
          verification_status: formState.verification_status,
          source_document: formState.source_document?.trim() || null,
          source_location: formState.source_location?.trim() || null,
          confirmed_by: formState.confirmed_by?.trim() || null,
          confirmed_at: formState.confirmed_at || null,
        },
      },
    )
    isFormOpen.value = false
    showToast(isEdit ? "Готовый ответ обновлён" : "Готовый ответ добавлен в FAQ")
    await refresh()
  } catch {
    showToast("Не удалось сохранить запись FAQ")
  } finally {
    isSaving.value = false
  }
}

const deletingItem = ref<FaqItem | null>(null)
const isDeleting = ref(false)

async function confirmDelete() {
  const item = deletingItem.value
  if (!item?.id || isDeleting.value) {
    return
  }
  isDeleting.value = true
  try {
    await apiFetch(`/api/v1/faq/${encodeURIComponent(item.id)}`, { method: "DELETE" })
    deletingItem.value = null
    showToast("Запись удалена")
    await refresh()
  } catch {
    showToast("Не удалось удалить запись")
  } finally {
    isDeleting.value = false
  }
}

const fileInput = useTemplateRef("fileInput")
const isUploadingCsv = ref(false)

function triggerCsvUpload() {
  fileInput.value?.click()
}

async function handleCsvUpload(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) {
    return
  }
  isUploadingCsv.value = true
  try {
    await uploadFaqCsv(file)
    showToast("Список вопросов обновлён из CSV")
    await refresh()
  } catch {
    showToast("Не удалось загрузить CSV с FAQ")
  } finally {
    isUploadingCsv.value = false
    target.value = ""
  }
}
</script>

<template>
  <div class="j-card p-5 space-y-4 anim-stagger">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <div class="eyebrow c-brand">
          БЫСТРЫЙ СЛОЙ ДО RAG
        </div>
        <h1 class="text-2xl font-bold editorial-title c-ink mt-0.5">
          Готовые ответы (FAQ · {{ items.length }})
        </h1>
      </div>

      <div class="flex flex-wrap items-center gap-2 text-xs">
        <input
          ref="fileInput"
          type="file"
          accept=".csv"
          class="hidden"
          @change="handleCsvUpload"
        >
        <button
          type="button"
          class="px-3.5 py-2 rounded-full border c-border c-paper c-ink font-medium cursor-pointer disabled:opacity-50"
          :disabled="isUploadingCsv"
          @click="triggerCsvUpload"
        >
          {{ isUploadingCsv ? "Загрузка CSV…" : "Загрузить CSV" }}
        </button>
        <button
          type="button"
          class="px-4 py-2 rounded-full text-xs font-semibold c-brand-btn cursor-pointer"
          @click="openCreate"
        >
          + Добавить ответ
        </button>
      </div>
    </div>

    <!-- Search Toolbar -->
    <div class="flex flex-wrap items-center gap-3">
      <input
        v-model="search"
        type="search"
        placeholder="Поиск по вопросам, ответам и синонимам…"
        aria-label="Поиск по справочнику"
        class="m-input flex-1 min-w-[220px] max-w-md px-3.5 py-2 text-xs"
      >
      <button
        type="button"
        class="px-3.5 py-2 rounded-full border c-border c-paper c-ink text-xs cursor-pointer disabled:opacity-50"
        :disabled="status === 'pending'"
        @click="() => refresh()"
      >
        Обновить
      </button>
    </div>

    <!-- Loading / Error / Empty -->
    <div v-if="status === 'pending' && !items.length" class="p-6 rounded-2xl border c-border c-paper text-center text-xs c-muted">
      Загрузка справочника…
    </div>

    <div v-else-if="error" class="p-6 rounded-2xl border c-border c-paper text-center space-y-3 text-xs">
      <div class="font-semibold c-ink">
        Не удалось загрузить справочник
      </div>
      <button
        type="button"
        class="px-4 py-2 rounded-full font-semibold c-brand-btn cursor-pointer"
        @click="() => refresh()"
      >
        Повторить
      </button>
    </div>

    <div v-else-if="!items.length" class="p-6 rounded-2xl border c-border c-paper text-center text-xs c-muted">
      Вопросов пока нет
    </div>

    <div v-else-if="!filteredItems.length" class="p-6 rounded-2xl border c-border c-paper text-center space-y-3 text-xs">
      <div class="c-muted">
        Ничего не найдено
      </div>
      <button
        type="button"
        class="px-3.5 py-1.5 rounded-full border c-border c-surface c-ink cursor-pointer"
        @click="search = ''"
      >
        Сбросить поиск
      </button>
    </div>

    <!-- FAQ Cards -->
    <div v-else class="space-y-3 text-xs">
      <div
        v-for="(f, index) in filteredItems"
        :key="f.id ?? index"
        class="p-4 rounded-2xl border c-border c-paper space-y-2 row-hover"
      >
        <div class="flex flex-wrap justify-between items-start gap-2">
          <span class="font-bold text-sm c-ink break-anywhere">{{ f.question }}</span>
          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <span
              class="px-2.5 py-0.5 rounded-full font-semibold"
              :class="f.verification_status === 'confirmed' ? 'c-brand-soft' : 'c-warn-pill'"
            >
              {{ f.verification_status === "confirmed" ? "Проверен" : "Черновик" }}
            </span>
            <button
              type="button"
              class="px-2.5 py-1 rounded-xl border c-border c-surface c-ink cursor-pointer"
              @click="openEdit(f)"
            >
              Изменить
            </button>
            <button
              v-if="f.id"
              type="button"
              class="px-2.5 py-1 rounded-xl border c-border c-danger-pill font-semibold cursor-pointer"
              @click="deletingItem = f"
            >
              Удалить
            </button>
          </div>
        </div>

        <div v-if="f.aliases?.length" class="flex flex-wrap gap-1.5">
          <span
            v-for="alias in f.aliases"
            :key="alias"
            class="px-2 py-0.5 rounded-full border c-border c-surface c-muted text-[11px]"
          >
            {{ alias }}
          </span>
        </div>

        <div class="c-muted leading-relaxed pre-wrap-anywhere">
          {{ f.answer }}
        </div>

        <div
          v-if="f.source_document || f.source_location || f.confirmed_by || f.confirmed_at"
          class="pt-1.5 border-t c-border text-[11px] c-muted flex flex-wrap gap-x-4 gap-y-1"
        >
          <span v-if="f.source_document">Документ: {{ f.source_document }}</span>
          <span v-if="f.source_location">Место: {{ f.source_location }}</span>
          <span v-if="f.confirmed_by">Подтвердил: {{ f.confirmed_by }}</span>
          <span v-if="f.confirmed_at">Дата: {{ new Date(f.confirmed_at).toLocaleString("ru-RU") }}</span>
        </div>
      </div>
    </div>

    <!-- Create / Edit Modal -->
    <ui-form-dialog v-model:open="isFormOpen" :title="editingId ? 'Редактирование ответа' : 'Новый готовый ответ'">
      <template #body>
        <form id="faq-editor-form" class="space-y-3 text-xs" @submit.prevent="handleSubmit">
          <div class="space-y-1">
            <label for="faq-question" class="font-semibold c-ink block">Вопрос *</label>
            <input
              id="faq-question"
              v-model="formState.question"
              type="text"
              required
              placeholder="Например: Как подать документы?"
              class="m-input w-full px-3.5 py-2 text-xs"
            >
          </div>

          <div class="space-y-1">
            <label for="faq-answer" class="font-semibold c-ink block">Ответ *</label>
            <textarea
              id="faq-answer"
              v-model="formState.answer"
              rows="5"
              required
              placeholder="Напишите официальный ответ..."
              class="m-input w-full px-3.5 py-2 text-xs leading-relaxed"
            />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="space-y-1">
              <label for="faq-status" class="font-semibold c-ink block">Статус подтверждения</label>
              <select
                id="faq-status"
                v-model="formState.verification_status"
                class="m-input w-full px-3 py-2 text-xs"
              >
                <option value="draft">
                  Черновик
                </option>
                <option value="confirmed">
                  Проверен (подтверждён человеком)
                </option>
              </select>
            </div>
            <div class="space-y-1">
              <label for="faq-confirmed-by" class="font-semibold c-ink block">Подтвердил</label>
              <input
                id="faq-confirmed-by"
                v-model="formState.confirmed_by"
                type="text"
                placeholder="Имя сотрудника"
                class="m-input w-full px-3.5 py-2 text-xs"
              >
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="space-y-1">
              <label for="faq-source-doc" class="font-semibold c-ink block">Документ-источник</label>
              <input
                id="faq-source-doc"
                v-model="formState.source_document"
                type="text"
                placeholder="Название или ссылка"
                class="m-input w-full px-3.5 py-2 text-xs"
              >
            </div>
            <div class="space-y-1">
              <label for="faq-source-loc" class="font-semibold c-ink block">Место в документе</label>
              <input
                id="faq-source-loc"
                v-model="formState.source_location"
                type="text"
                placeholder="Раздел, пункт или страница"
                class="m-input w-full px-3.5 py-2 text-xs"
              >
            </div>
          </div>

          <div class="space-y-1">
            <label for="faq-confirmed-at" class="font-semibold c-ink block">Дата подтверждения</label>
            <input
              id="faq-confirmed-at"
              v-model="formState.confirmed_at"
              type="datetime-local"
              class="m-input w-full px-3.5 py-2 text-xs"
            >
          </div>

          <div class="space-y-1.5 pt-1">
            <label for="faq-alias-input" class="font-semibold c-ink block">Другие формулировки (синонимы)</label>
            <div v-if="formState.aliases?.length" class="flex flex-wrap gap-1.5">
              <span
                v-for="alias in formState.aliases"
                :key="alias"
                class="px-2.5 py-1 rounded-full c-brand-soft inline-flex items-center gap-1.5 text-[11px] font-medium"
              >
                <span>{{ alias }}</span>
                <button
                  type="button"
                  :aria-label="`Удалить синоним ${alias}`"
                  class="cursor-pointer font-bold"
                  @click="removeAlias(alias)"
                >
                  ×
                </button>
              </span>
            </div>
            <div class="flex gap-2">
              <input
                id="faq-alias-input"
                v-model="newAlias"
                type="text"
                placeholder="Добавить синоним..."
                class="m-input flex-1 px-3.5 py-2 text-xs"
                @keydown.enter.prevent="addAlias"
              >
              <button
                type="button"
                class="px-3.5 py-2 rounded-xl border c-border c-paper c-ink font-medium cursor-pointer"
                @click="addAlias"
              >
                Добавить
              </button>
            </div>
          </div>
        </form>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <button
            type="button"
            class="px-4 py-2 rounded-xl border c-border c-surface c-ink text-xs cursor-pointer"
            :disabled="isSaving"
            @click="isFormOpen = false"
          >
            Отмена
          </button>
          <button
            type="submit"
            form="faq-editor-form"
            class="px-4 py-2 rounded-xl text-xs font-semibold c-brand-btn cursor-pointer disabled:opacity-50"
            :disabled="isSaving || !formState.question.trim() || !formState.answer.trim()"
          >
            {{ isSaving ? "Сохранение…" : (editingId ? "Сохранить" : "Создать") }}
          </button>
        </div>
      </template>
    </ui-form-dialog>

    <!-- Delete Confirmation Modal -->
    <ui-form-dialog
      :open="deletingItem !== null"
      title="Удалить вопрос?"
      size="compact"
      @update:open="(val: boolean) => { if (!val) deletingItem = null }"
    >
      <template #body>
        <p class="text-xs c-muted break-anywhere">
          Вопрос «{{ deletingItem?.question }}» будет удалён из FAQ. Это действие нельзя отменить.
        </p>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <button
            type="button"
            class="px-3.5 py-1.5 rounded-xl border c-border c-surface c-ink text-xs cursor-pointer"
            :disabled="isDeleting"
            @click="deletingItem = null"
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
