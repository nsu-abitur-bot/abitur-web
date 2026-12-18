<script setup lang="ts">
import { watchDebounced } from "@vueuse/core"

import type { components } from "#openapi"
import { collectMessageExport } from "~/services/message-export"

type MessagePageResponse = components["schemas"]["MessagePageResponse"]

const { showToast } = useJournalToast()
const nuxtApp = useNuxtApp()

const search = ref("")
const debouncedSearch = ref("")
watchDebounced(search, (value) => {
  debouncedSearch.value = value.trim()
}, { debounce: 300 })

const channel = ref<"all" | "telegram" | "max">("all")
const page = ref(1)
const pageSize = 25

watch([debouncedSearch, channel], () => {
  page.value = 1
}, { flush: "sync" })

const messageQuery = computed(() => ({
  limit: pageSize,
  offset: (page.value - 1) * pageSize,
  search: debouncedSearch.value || undefined,
  channel: channel.value === "all" ? undefined : channel.value,
}))

const { data: messages, refresh, status, error } = await useAsyncData(
  "messages",
  (_app, { signal }) => nuxtApp.runWithContext(() =>
    apiFetch<MessagePageResponse>("/api/v1/messages/page", { query: messageQuery.value, signal }),
  ),
  { watch: [messageQuery] },
)

const items = computed(() => messages.value?.items ?? [])
const total = computed(() => messages.value?.total ?? 0)
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))

watch(messages, (result) => {
  if (result) {
    page.value = Math.min(page.value, Math.max(1, Math.ceil(result.total / pageSize)))
  }
})

const hasFilters = computed(() => Boolean(search.value.trim() || channel.value !== "all"))

function resetFilters() {
  search.value = ""
  debouncedSearch.value = ""
  channel.value = "all"
  page.value = 1
}

function formatDate(dateString: string): string {
  const date = new Date(dateString)
  if (Number.isNaN(date.getTime())) {
    return "—"
  }
  const d = date.getDate().toString().padStart(2, "0")
  const m = (date.getMonth() + 1).toString().padStart(2, "0")
  const y = date.getFullYear()
  const h = date.getHours().toString().padStart(2, "0")
  const min = date.getMinutes().toString().padStart(2, "0")
  return `${d}.${m}.${y} ${h}:${min}`
}

function formatChannelLabel(value?: string | null): string {
  const norm = value?.trim().toLowerCase()
  if (norm === "tg" || norm === "telegram") {
    return "Telegram"
  }
  if (norm === "max") {
    return "MAX"
  }
  if (norm === "vk") {
    return "VK"
  }
  if (norm === "web") {
    return "Web"
  }
  return value?.trim() || "—"
}

const selectedSessionId = ref<string | null>(null)
const isLogsOpen = ref(false)

function openLogs(sessionId: string) {
  selectedSessionId.value = sessionId
  isLogsOpen.value = true
}

const isExporting = ref(false)
const exportError = ref("")
let exportController: AbortController | undefined
onBeforeUnmount(() => exportController?.abort())

async function exportToCsv() {
  if (isExporting.value) {
    return
  }
  isExporting.value = true
  exportError.value = ""
  exportController = new AbortController()
  const query = { ...messageQuery.value }
  try {
    const exported = await collectMessageExport((offset, limit, snapshotId) =>
      nuxtApp.runWithContext(() => apiFetch<MessagePageResponse>("/api/v1/messages/page", {
        query: { ...query, offset, limit, snapshot_id: snapshotId },
        signal: exportController!.signal,
      })), exportController.signal)

    const headers = ["Дата и время", "Идентификатор пользователя", "Имя пользователя", "Мессенджер", "Вопрос", "Ответ"]
    const rows = exported.map(m => [
      formatDate(m.created_at),
      m.user_id,
      m.username || "—",
      m.messenger || "—",
      m.user_text,
      m.bot_response,
    ])

    const csvContent = `\uFEFF${[headers.join(";"), ...rows.map(r => r.map(value => `"${String(value).replaceAll("\"", "\"\"")}"`).join(";"))].join("\n")}`
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.setAttribute("href", url)
    link.setAttribute("download", `messages_${new Date().toISOString().split("T")[0]}.csv`)
    link.style.visibility = "hidden"
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    showToast(`CSV экспортирован (${exported.length})`)
  } catch {
    if (!exportController.signal.aborted) {
      exportError.value = "Не удалось экспортировать сообщения. Попробуйте ещё раз."
      showToast("Не удалось экспортировать CSV")
    }
  } finally {
    isExporting.value = false
  }
}
</script>

<template>
  <div class="j-card p-5 space-y-4 anim-stagger">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <div class="eyebrow c-brand">
          ЖУРНАЛ ДИАЛОГОВ
        </div>
        <h1 class="text-2xl font-bold editorial-title c-ink mt-0.5">
          Сообщения (TG + MAX)
        </h1>
      </div>

      <div class="flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          class="px-3.5 py-2 rounded-full border c-border c-paper font-semibold c-ink cursor-pointer"
          :disabled="status === 'pending'"
          @click="() => refresh()"
        >
          {{ status === 'pending' ? 'Обновление…' : 'Обновить' }}
        </button>
        <button
          type="button"
          class="px-4 py-2 rounded-full border c-border c-paper font-semibold c-ink cursor-pointer disabled:opacity-50"
          :disabled="!total || status === 'pending' || isExporting"
          aria-label="Экспорт в CSV"
          @click="exportToCsv"
        >
          {{ isExporting ? 'Экспорт…' : 'Экспорт CSV' }}
        </button>
        <button
          v-if="isExporting"
          type="button"
          class="px-3 py-2 rounded-full border c-border c-paper font-semibold c-muted cursor-pointer"
          @click="exportController?.abort()"
        >
          Отменить
        </button>
      </div>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex-1 min-w-[220px]">
        <input
          v-model="search"
          type="search"
          maxlength="500"
          placeholder="Поиск по вопросам и ответам…"
          aria-label="Поиск сообщений"
          class="m-input w-full px-3.5 py-2 text-xs"
        >
      </div>
      <div class="flex flex-wrap items-center gap-1.5 text-xs">
        <button
          v-for="[id, lbl] in ([['all', 'Все'], ['telegram', 'Telegram'], ['max', 'MAX']] as const)"
          :key="id"
          type="button"
          class="px-3 py-1.5 rounded-full border c-border cursor-pointer"
          :class="channel === id ? 'c-brand-soft font-bold' : 'c-paper c-muted'"
          @click="channel = id"
        >
          {{ lbl }}
        </button>
        <button
          v-if="hasFilters"
          type="button"
          class="px-3 py-1.5 rounded-full border c-border c-paper c-muted hover:c-ink cursor-pointer"
          @click="resetFilters"
        >
          Сбросить
        </button>
      </div>
    </div>

    <p v-if="exportError" role="alert" class="text-xs font-medium px-3 py-2 rounded-xl c-danger-pill">
      {{ exportError }}
    </p>

    <div v-if="status === 'pending' && !items.length" class="admin-empty" data-state="loading" role="status">
      <p class="admin-empty-title">
        Загрузка сообщений…
      </p>
    </div>

    <div v-else-if="error" class="admin-empty" data-state="error" role="alert">
      <p class="admin-empty-title">
        Не удалось загрузить сообщения
      </p>
      <div class="admin-empty-actions">
        <button type="button" class="px-3.5 py-1.5 rounded-xl border c-border c-paper text-xs font-semibold c-ink cursor-pointer" @click="() => refresh()">
          Повторить
        </button>
      </div>
    </div>

    <div v-else-if="!items.length" class="admin-empty" :data-state="hasFilters ? 'no-results' : 'empty'" role="status">
      <p class="admin-empty-title">
        {{ hasFilters ? 'Ничего не найдено' : 'Сообщений пока нет' }}
      </p>
      <div v-if="hasFilters" class="admin-empty-actions">
        <button type="button" class="px-3.5 py-1.5 rounded-xl border c-border c-paper text-xs font-semibold c-ink cursor-pointer" @click="resetFilters">
          Сбросить фильтры
        </button>
      </div>
    </div>

    <div v-else class="overflow-x-auto messages-table">
      <table class="w-full min-w-[720px] text-left text-xs border-collapse">
        <thead>
          <tr class="border-b c-border c-muted">
            <th class="py-2.5 pr-4 whitespace-nowrap">
              Время
            </th>
            <th class="py-2.5 pr-4 whitespace-nowrap">
              Пользователь
            </th>
            <th class="py-2.5 pr-4 whitespace-nowrap">
              Канал
            </th>
            <th class="py-2.5 pr-4">
              Вопрос абитуриента
            </th>
            <th class="py-2.5 pr-4">
              Ответ бота
            </th>
            <th class="py-2.5 text-right whitespace-nowrap">
              Логи
            </th>
          </tr>
        </thead>
        <tbody class="divide-y c-border">
          <tr v-for="m in items" :key="m.id">
            <td class="py-3 pr-4 tabular c-muted whitespace-nowrap align-top">
              {{ formatDate(m.created_at) }}
            </td>
            <td class="py-3 pr-4 align-top">
              <div class="font-medium c-ink break-anywhere">
                {{ m.username ? `@${m.username}` : 'Без имени' }}
              </div>
              <div class="text-[11px] c-muted tabular">
                ID: {{ m.user_id }}
              </div>
            </td>
            <td class="py-3 pr-4 align-top whitespace-nowrap">
              <span class="px-2 py-0.5 rounded-full c-paper c-ink font-medium">{{ formatChannelLabel(m.messenger) }}</span>
            </td>
            <td class="py-3 pr-4 font-medium c-ink align-top break-anywhere">
              {{ m.user_text }}
            </td>
            <td class="py-3 pr-4 c-muted align-top break-anywhere">
              {{ m.bot_response }}
            </td>
            <td class="py-3 text-right align-top whitespace-nowrap">
              <button
                type="button"
                class="px-2.5 py-1 rounded-full c-brand-soft font-semibold cursor-pointer"
                title="Логи"
                aria-label="Логи"
                @click="openLogs(m.session_id)"
              >
                Логи
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="total > pageSize" class="messages-pagination pt-3 border-t c-border flex flex-wrap items-center justify-between gap-2 text-xs">
      <span class="c-muted tabular">
        Страница {{ page }} из {{ totalPages }} · Всего {{ total.toLocaleString('ru-RU') }}
      </span>
      <div class="flex items-center gap-1.5">
        <button
          type="button"
          class="px-3 py-1.5 rounded-xl border c-border c-paper c-ink font-medium cursor-pointer disabled:opacity-40"
          :disabled="page <= 1 || status === 'pending'"
          @click="page--"
        >
          Назад
        </button>
        <button
          type="button"
          class="px-3 py-1.5 rounded-xl border c-border c-paper c-ink font-medium cursor-pointer disabled:opacity-40"
          :disabled="page >= totalPages || status === 'pending'"
          @click="page++"
        >
          Вперёд
        </button>
        <button
          type="button"
          class="px-2.5 py-1.5 rounded-xl border c-border c-paper c-muted font-medium cursor-pointer disabled:opacity-40"
          aria-label="Последняя страница"
          title="Последняя страница"
          :disabled="page >= totalPages || status === 'pending'"
          @click="page = totalPages"
        >
          »
        </button>
      </div>
    </div>

    <ui-detail-dialog v-model:open="isLogsOpen" title="Детальные логи сессии" :description="selectedSessionId ?? ''">
      <messages-logs-viewer v-if="selectedSessionId" :key="selectedSessionId" :session-id="selectedSessionId" />
    </ui-detail-dialog>
  </div>
</template>
