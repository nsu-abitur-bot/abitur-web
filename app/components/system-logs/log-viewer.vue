<script setup lang="ts">
import { downloadSystemLogs, getSystemLogs, listLogFiles } from "~/services/system-logs"

type LogLevel = "ALL" | "INFO" | "WARN" | "ERROR"

interface ParsedLogEntry {
  index: number
  timestamp: string
  level: "INFO" | "WARN" | "ERROR" | null
  source: string
  message: string
}

const files = ref<string[]>([])
const selectedFile = ref<string>("")
const lines = ref<number>(100)
const logLines = ref<string[]>([])
const levelFilter = ref<LogLevel>("ALL")
const isLoading = ref(false)
const loadError = ref("")
const filesError = ref(false)
const loadingFiles = ref(false)
let requestVersion = 0
const isDownloading = ref(false)
const toast = useToast()

const linesOptions = [50, 100, 200, 500, 1000]
const levelOptions: LogLevel[] = ["ALL", "INFO", "WARN", "ERROR"]

function normalizeLevel(raw: string): "INFO" | "WARN" | "ERROR" | null {
  const upper = raw.toUpperCase()
  if (upper === "ERROR" || upper === "CRITICAL" || upper === "FATAL") {
    return "ERROR"
  }
  if (upper === "WARN" || upper === "WARNING") {
    return "WARN"
  }
  if (upper === "INFO") {
    return "INFO"
  }
  return null
}

function isTimestamp(token: string): boolean {
  return /^(?:\d{4}-\d{2}-\d{2}[T ])?\d{2}:\d{2}:\d{2}(?:[.,]\d+)?$/.test(token)
}

function parseLogLine(line: string, index: number): ParsedLogEntry {
  const pipeParts = line.split("|")
  if (pipeParts.length >= 3) {
    const tsCandidate = (pipeParts[0] ?? "").trim()
    const levelCandidate = normalizeLevel((pipeParts[1] ?? "").trim())
    if (isTimestamp(tsCandidate) && levelCandidate) {
      const rest = pipeParts.slice(2).join("|").trim()
      const dashIndex = rest.indexOf(" - ")
      return {
        index,
        timestamp: tsCandidate,
        level: levelCandidate,
        source: dashIndex >= 0 ? rest.slice(0, dashIndex).trim() : "",
        message: dashIndex >= 0 ? rest.slice(dashIndex + 3) : rest,
      }
    }
  }

  const dashParts = line.split(" - ")
  if (dashParts.length >= 4) {
    const tsCandidate = (dashParts[0] ?? "").trim()
    const levelCandidate = normalizeLevel((dashParts[2] ?? "").trim())
    if (isTimestamp(tsCandidate) && levelCandidate) {
      return {
        index,
        timestamp: tsCandidate,
        level: levelCandidate,
        source: (dashParts[1] ?? "").trim(),
        message: dashParts.slice(3).join(" - "),
      }
    }
  }

  const tsMatch = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?/.exec(line) ?? /^\d{2}:\d{2}:\d{2}(?:[.,]\d+)?/.exec(line)
  const timestamp = tsMatch ? tsMatch[0] : ""
  const rest = timestamp ? line.slice(timestamp.length).trimStart() : line
  const levelMatch = /\b(ERROR|CRITICAL|FATAL|WARNING|WARN|INFO)\b/i.exec(rest)
  return {
    index,
    timestamp,
    level: levelMatch ? normalizeLevel(levelMatch[1] ?? "") : null,
    source: "",
    message: rest,
  }
}

const parsedLogs = computed(() => logLines.value.map((line, index) => parseLogLine(line, index)))
const filteredLogs = computed(() =>
  levelFilter.value === "ALL"
    ? parsedLogs.value
    : parsedLogs.value.filter(entry => entry.level === levelFilter.value),
)

const refreshFiles = async () => {
  loadingFiles.value = true
  filesError.value = false
  try {
    files.value = await listLogFiles()
    if (!files.value.includes(selectedFile.value)) {
      selectedFile.value = files.value[0] ?? ""
    }
  } catch {
    filesError.value = true
    toast.add({ title: "Ошибка", description: "Не удалось получить список файлов логов", color: "error" })
  } finally {
    loadingFiles.value = false
  }
}

const refreshLogs = async () => {
  if (!selectedFile.value) {
    ++requestVersion
    logLines.value = []
    isLoading.value = false
    return
  }
  const version = ++requestVersion
  isLoading.value = true
  loadError.value = ""
  logLines.value = []
  try {
    const result = await getSystemLogs(selectedFile.value, lines.value)
    if (version === requestVersion) {
      logLines.value = result
    }
  } catch {
    if (version === requestVersion) {
      loadError.value = "Не удалось загрузить логи. Повторите запрос."
    }
  } finally {
    if (version === requestVersion) {
      isLoading.value = false
    }
  }
}

const handleDownload = async () => {
  if (!selectedFile.value) {
    return
  }
  isDownloading.value = true
  try {
    await downloadSystemLogs(selectedFile.value)
  } catch (err: any) {
    toast.add({ title: "Ошибка", description: err?.message || "Не удалось скачать файл", color: "error" })
  } finally {
    isDownloading.value = false
  }
}

onMounted(async () => {
  await refreshFiles()
})

watch([selectedFile, lines], () => {
  refreshLogs()
})
</script>

<template lang="pug">
div(class="space-y-4")
  div(class="admin-toolbar")
    u-form-field(label="Файл" class="flex-1 min-w-40")
      u-select(
        v-model="selectedFile"
        :items="files"
        placeholder="Выберите файл"
        class="w-full"
      )
    u-button(color="neutral" variant="ghost" icon="i-lucide-folder-sync" aria-label="Обновить список файлов" :loading="loadingFiles" @click="refreshFiles")
    u-form-field(label="Последних строк")
      u-select(
        v-model="lines"
        :items="linesOptions"
        class="w-32"
      )
    u-button(
      icon="i-heroicons-arrow-path"
      color="neutral"
      variant="soft"
      class="rounded-full"
      :loading="isLoading"
      @click="filesError ? refreshFiles() : refreshLogs()"
    ) Обновить
    u-button(
      icon="i-heroicons-document-arrow-down"
      color="primary"
      variant="subtle"
      class="rounded-full"
      :loading="isDownloading"
      :disabled="!selectedFile"
      @click="handleDownload"
    ) Скачать файл

  div(v-if="logLines.length" class="flex flex-wrap items-center gap-1.5")
    button.admin-pill-filter(
      v-for="lvl in levelOptions"
      :key="lvl"
      type="button"
      :class="{ 'is-active': levelFilter === lvl }"
      @click="levelFilter = lvl"
    ) {{ lvl }}

  ui-empty-state(v-if="loadingFiles || isLoading" kind="loading" title="Загрузка логов…")
  ui-empty-state(v-else-if="filesError || loadError" kind="error" :title="filesError ? 'Не удалось получить список файлов' : loadError")
    u-button(color="neutral" variant="outline" @click="filesError ? refreshFiles() : refreshLogs()") Повторить
  ui-empty-state(v-else-if="!logLines.length" :title="files.length ? 'Файл пуст' : 'Файлов логов пока нет'")
  ui-empty-state(v-else-if="!filteredLogs.length" kind="no-results" title="Нет записей с выбранным уровнем")
    u-button(color="neutral" variant="outline" @click="levelFilter = 'ALL'") Показать все

  div(v-else class="space-y-2 font-mono text-[11px] max-h-[70vh] overflow-y-auto pr-1")
    div.admin-sage-card(
      v-for="entry in filteredLogs"
      :key="entry.index"
      class="flex flex-wrap gap-2 items-baseline"
    )
      span(v-if="entry.timestamp" class="admin-muted tabular-nums shrink-0") {{ entry.timestamp }}
      span(
        v-if="entry.level"
        class="px-1.5 py-0.5 rounded font-bold shrink-0"
        :class="entry.level === 'ERROR' ? 'admin-pill-danger' : entry.level === 'WARN' ? 'admin-pill-warn' : 'admin-pill-brand'"
      ) {{ entry.level }}
      span(v-if="entry.source" class="text-[var(--admin-primary)] font-semibold break-anywhere") {{ entry.source }}
      span(class="text-[var(--admin-ink)] pre-wrap-anywhere min-w-0 flex-1") {{ entry.message }}
</template>
