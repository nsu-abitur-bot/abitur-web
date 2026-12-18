<script setup lang="ts">
import { uploadAbbrevCsv } from "~/services/abbrev"
import type { AbbrevItem } from "~/types/abbrev"

const { showToast } = useJournalToast()
const { data: abbrevRes, refresh, status, error } = await useApi("/api/v1/abbrev")

const items = computed(() => abbrevRes.value?.items ?? [])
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

const formState = reactive<AbbrevItem>({
  short: "",
  full: "",
})

function openCreate() {
  editingId.value = null
  formState.short = ""
  formState.full = ""
  isFormOpen.value = true
}

function openEdit(item: AbbrevItem) {
  editingId.value = item.id ?? null
  formState.short = item.short
  formState.full = item.full
  isFormOpen.value = true
}

async function handleSubmit() {
  const short = formState.short.trim()
  const full = formState.full.trim()
  if (!short || !full || isSaving.value) {
    return
  }
  isSaving.value = true
  try {
    const isEdit = !!editingId.value
    await apiFetch(
      isEdit ? `/api/v1/abbrev/${encodeURIComponent(editingId.value!)}` : "/api/v1/abbrev",
      {
        method: isEdit ? "PUT" : "POST",
        body: { short, full },
      },
    )
    isFormOpen.value = false
    showToast(isEdit ? `Сокращение «${short}» обновлено` : `Сокращение «${short}» добавлено`)
    await refresh()
  } catch {
    showToast("Не удалось сохранить сокращение")
  } finally {
    isSaving.value = false
  }
}

const deletingItem = ref<AbbrevItem | null>(null)
const isDeleting = ref(false)

async function confirmDelete() {
  const item = deletingItem.value
  if (!item?.id || isDeleting.value) {
    return
  }
  isDeleting.value = true
  try {
    await apiFetch(`/api/v1/abbrev/${encodeURIComponent(item.id)}`, { method: "DELETE" })
    deletingItem.value = null
    showToast(`Сокращение «${item.short}» удалено`)
    await refresh()
  } catch {
    showToast("Не удалось удалить сокращение")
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
    await uploadAbbrevCsv(file)
    showToast("Список сокращений обновлён из CSV")
    await refresh()
  } catch {
    showToast("Не удалось загрузить CSV с сокращениями")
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
          НОРМАЛИЗАЦИЯ ЗАПРОСОВ
        </div>
        <h1 class="text-2xl font-bold editorial-title c-ink mt-0.5">
          Словарь сокращений ({{ items.length }})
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
          + Добавить
        </button>
      </div>
    </div>

    <!-- Search Toolbar -->
    <div class="flex flex-wrap items-center gap-3">
      <input
        v-model="search"
        type="search"
        placeholder="Поиск по сокращению или расшифровке…"
        aria-label="Поиск по словарю сокращений"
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
        Не удалось загрузить словарь сокращений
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
      Аббревиатур пока нет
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

    <!-- 3-Column Monospace Green Card Grid -->
    <div v-else class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
      <div
        v-for="(a, index) in filteredItems"
        :key="a.id ?? `${a.short}-${index}`"
        class="p-3.5 rounded-2xl border c-border c-paper flex flex-col justify-between gap-2.5 row-hover"
      >
        <div class="flex items-start justify-between gap-2">
          <span class="font-mono font-bold text-sm c-brand shrink-0">{{ a.short }}</span>
          <span class="c-ink text-right break-anywhere">{{ a.full }}</span>
        </div>
        <div class="flex justify-end gap-2 pt-2 border-t c-border text-[11px]">
          <button
            type="button"
            class="px-2.5 py-0.5 rounded-lg border c-border c-surface c-ink cursor-pointer"
            @click="openEdit(a)"
          >
            Изменить
          </button>
          <button
            v-if="a.id"
            type="button"
            class="px-2.5 py-0.5 rounded-lg border c-border c-danger-pill font-semibold cursor-pointer"
            @click="deletingItem = a"
          >
            Удалить
          </button>
        </div>
      </div>
    </div>

    <!-- Create / Edit Modal -->
    <ui-form-dialog v-model:open="isFormOpen" size="compact" :title="editingId ? 'Редактирование сокращения' : 'Новое сокращение'">
      <template #body>
        <form id="abbrev-editor-form" class="space-y-3 text-xs" @submit.prevent="handleSubmit">
          <div class="space-y-1">
            <label for="abbrev-short" class="font-semibold c-ink block">Аббревиатура *</label>
            <input
              id="abbrev-short"
              v-model="formState.short"
              type="text"
              required
              placeholder="Например: ФЕН"
              class="m-input w-full px-3.5 py-2 text-xs font-mono"
            >
          </div>
          <div class="space-y-1">
            <label for="abbrev-full" class="font-semibold c-ink block">Расшифровка *</label>
            <input
              id="abbrev-full"
              v-model="formState.full"
              type="text"
              required
              placeholder="Например: Факультет естественных наук"
              class="m-input w-full px-3.5 py-2 text-xs"
            >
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
            form="abbrev-editor-form"
            class="px-4 py-2 rounded-xl text-xs font-semibold c-brand-btn cursor-pointer disabled:opacity-50"
            :disabled="isSaving || !formState.short.trim() || !formState.full.trim()"
          >
            {{ isSaving ? "Сохранение…" : (editingId ? "Сохранить" : "Создать") }}
          </button>
        </div>
      </template>
    </ui-form-dialog>

    <!-- Delete Confirmation Modal -->
    <ui-form-dialog
      :open="deletingItem !== null"
      title="Удалить сокращение?"
      size="compact"
      @update:open="(val: boolean) => { if (!val) deletingItem = null }"
    >
      <template #body>
        <p class="text-xs c-muted break-anywhere">
          Сокращение «{{ deletingItem?.short }}» ({{ deletingItem?.full }}) будет удалено. Это действие нельзя отменить.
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
