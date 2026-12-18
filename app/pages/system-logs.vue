<script setup lang="ts">
import { downloadSystemLogs, getSystemLogs, listLogFiles } from "~/services/system-logs"

type LogLevelFilter = "ALL" | "INFO" | "WARN" | "ERROR"
type ParsedLogLevel = "INFO" | "WARN" | "ERROR"

interface ParsedLogLine {
  id: number
  ts: string
  lvl: ParsedLogLevel
  src: string
  msg: string
  raw: string
}

const { showToast } = useJournalToast()

const files = ref<string[]>([])
const selectedFile = ref("")
const lines = ref(100)
const logLines = ref<string[]>([])
const logFilter = ref<LogLevelFilter>("ALL")
const loadingFiles = ref(false)
const isLoading = ref(false)
const isDownloading = ref(false)
const filesError = ref(false)
const loadError = ref("")
let requestVersion = 0

const linesOptions = [50, 100, 200, 500, 1000]

function normalizeLevel(rawLevel: string): ParsedLogLevel {
  const upper = rawLevel.toUpperCase()
  if (upper === "WARN" || upper === "WARNING") {
    return "WARN"
  }
  if (upper === "ERROR" || upper === "CRITICAL" || upper === "FATAL" || upper === "EXCEPTION") {
    return "ERROR"
  }
  return "INFO"
}

function parseLogLine(line: string, index: number, previousLevel: ParsedLogLevel): ParsedLogLine {
  const trimmed = line.trimEnd()
  if (!trimmed) {
    return { id: index, ts: "", lvl: previousLevel, src: "", msg: "", raw: line }
  }

  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>
      const ts = typeof parsed.timestamp === "string"
        ? parsed.timestamp
        : typeof parsed.time === "string"
          ? parsed.time
          : typeof parsed.asctime === "string"
            ? parsed.asctime
            : ""
      const rawLvl = typeof parsed.level === "string"
        ? parsed.level
        : typeof parsed.levelname === "string"
          ? parsed.levelname
          : ""
      const src = typeof parsed.logger === "string"
        ? parsed.logger
        : typeof parsed.name === "string"
          ? parsed.name
          : typeof parsed.module === "string"
            ? parsed.module
            : ""
      const msg = typeof parsed.message === "string"
        ? parsed.message
        : typeof parsed.msg === "string"
          ? parsed.msg
          : typeof parsed.event === "string"
            ? parsed.event
            : trimmed
      return {
        id: index,
        ts,
        lvl: rawLvl ? normalizeLevel(rawLvl) : previousLevel,
        src,
        msg,
        raw: line,
      }
    } catch {
      // Fall through to text log patterns.
    }
  }

  const tsRe = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?Z?$/
  const lvlRe = /^(?:DEBUG|INFO|WARN|WARNING|ERROR|CRITICAL|FATAL)$/i

  // Pattern 1: "2026-12-18 04:00:47,123 - module.name - INFO - message"
  const dashParts = trimmed.split(" - ")
  if (dashParts.length >= 4 && tsRe.test(dashParts[0]!.trim()) && lvlRe.test(dashParts[2]!.trim())) {
    return {
      id: index,
      ts: dashParts[0]!.trim(),
      src: dashParts[1]!.trim(),
      lvl: normalizeLevel(dashParts[2]!.trim()),
      msg: dashParts.slice(3).join(" - "),
      raw: line,
    }
  }

  // Pattern 2: "2026-12-18 04:00:47.123 | INFO | module:func:12 - message"
  const pipeParts = trimmed.split("|")
  if (pipeParts.length >= 3 && tsRe.test(pipeParts[0]!.trim()) && lvlRe.test(pipeParts[1]!.trim())) {
    const tail = pipeParts.slice(2).join("|").trim()
    const sepIdx = tail.indexOf(" - ")
    return {
      id: index,
      ts: pipeParts[0]!.trim(),
      lvl: normalizeLevel(pipeParts[1]!.trim()),
      src: sepIdx >= 0 ? tail.slice(0, sepIdx).trim() : "",
      msg: sepIdx >= 0 ? tail.slice(sepIdx + 3) : tail,
      raw: line,
    }
  }

  // Pattern 3: "[2026-12-18 04:00:47] [INFO] [src] msg" or "2026-12-18T04:00:47Z INFO src: msg"
  const genericMatch = trimmed.match(/^\[?(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?Z?)\]?\s+\[?(DEBUG|INFO|WARN|WARNING|ERROR|CRITICAL|FATAL)\]?\s+(\S.*)$/i)
  if (genericMatch) {
    let src = ""
    let msg = genericMatch[3] ?? ""
    const bracketSrc = msg.match(/^\[([^\]]+)\]\s+(\S.*)$/)
    const colonSrc = msg.match(/^([\w.-]+):\s+(\S.*)$/)
    if (bracketSrc) {
      src = bracketSrc[1] ?? ""
      msg = bracketSrc[2] ?? ""
    } else if (colonSrc) {
      src = colonSrc[1] ?? ""
      msg = colonSrc[2] ?? ""
    }
    return {
      id: index,
      ts: genericMatch[1] ?? "",
      lvl: normalizeLevel(genericMatch[2] ?? "INFO"),
      src,
      msg,
      raw: line,
    }
  }

  // Pattern 4: Uvicorn "INFO:     127.0.0.1 - ..."
  const uvicornMatch = trimmed.match(/^(DEBUG|INFO|WARN|WARNING|ERROR|CRITICAL|FATAL):\s+(\S.*)$/i)
  if (uvicornMatch) {
    return {
      id: index,
      ts: "",
      lvl: normalizeLevel(uvicornMatch[1] ?? "INFO"),
      src: "uvicorn",
      msg: uvicornMatch[2] ?? "",
      raw: line,
    }
  }

  return {
    id: index,
    ts: "",
    lvl: previousLevel,
    src: "",
    msg: trimmed,
    raw: line,
  }
}

const parsedLogs = computed<ParsedLogLine[]>(() => {
  const result: ParsedLogLine[] = []
  let previousLevel: ParsedLogLevel = "INFO"
  for (let i = 0; i < logLines.value.length; i++) {
    const entry = parseLogLine(logLines.value[i] ?? "", i, previousLevel)
    previousLevel = entry.lvl
    if (entry.raw.trim()) {
      result.push(entry)
    }
  }
  return result
})

const filteredLogs = computed(() =>
  parsedLogs.value.filter(entry => logFilter.value === "ALL" || entry.lvl === logFilter.value),
)

async function refreshFiles() {
  loadingFiles.value = true
  filesError.value = false
  try {
    files.value = await listLogFiles()
    if (!files.value.includes(selectedFile.value)) {
      selectedFile.value = files.value[0] ?? ""
    }
  } catch {
    filesError.value = true
    showToast("Не удалось получить список файлов логов")
  } finally {
    loadingFiles.value = false
  }
}

async function refreshLogs() {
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

async function handleRefresh() {
  if (filesError.value || !files.value.length) {
    await refreshFiles()
  } else {
    await refreshLogs()
  }
  if (!filesError.value && !loadError.value) {
    showToast("Логи обновлены")
  }
}

async function handleDownload() {
  if (!selectedFile.value) {
    return
  }
  isDownloading.value = true
  try {
    await downloadSystemLogs(selectedFile.value)
    showToast(`Файл ${selectedFile.value} скачан`)
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Не удалось скачать файл"
    showToast(msg)
  } finally {
    isDownloading.value = false
  }
}

onMounted(async () => {
  await refreshFiles()
})

watch([selectedFile, lines], () => {
  void refreshLogs()
})
</script>

<template>
  <div class="j-card p-5 space-y-4 anim-stagger">
    <div class="flex flex-wrap justify-between items-center gap-3">
      <div>
        <div class="eyebrow c-brand">
          ДИАГНОСТИКА
        </div>
        <h1 class="text-2xl font-bold editorial-title c-ink mt-0.5">
          Системные логи
        </h1>
      </div>

      <div class="flex flex-wrap items-center gap-2 text-xs">
        <div class="flex gap-1.5">
          <button
            v-for="lvl in (['ALL', 'INFO', 'WARN', 'ERROR'] as const)"
            :key="lvl"
            type="button"
            class="px-2.5 py-1 rounded-lg border c-border cursor-pointer"
            :class="logFilter === lvl ? 'c-brand-soft font-bold' : 'c-paper c-muted'"
            @click="logFilter = lvl"
          >
            {{ lvl }}
          </button>
        </div>
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-2 text-xs">
      <select
        v-model="selectedFile"
        aria-label="Файл логов"
        class="m-input px-3 py-1.5 min-w-[200px] flex-1 sm:flex-initial"
        :disabled="loadingFiles || !files.length"
      >
        <option v-if="!files.length" value="">
          Нет доступных файлов
        </option>
        <option v-for="file in files" :key="file" :value="file">
          {{ file }}
        </option>
      </select>

      <select
        v-model.number="lines"
        aria-label="Количество строк"
        class="m-input px-3 py-1.5 tabular"
      >
        <option v-for="opt in linesOptions" :key="opt" :value="opt">
          {{ opt }} строк
        </option>
      </select>

      <button
        type="button"
        class="px-3.5 py-1.5 rounded-xl border c-border c-paper font-semibold c-ink cursor-pointer disabled:opacity-50"
        :disabled="loadingFiles || isLoading"
        @click="handleRefresh"
      >
        {{ loadingFiles || isLoading ? 'Обновление…' : 'Обновить' }}
      </button>

      <button
        type="button"
        class="px-3.5 py-1.5 rounded-xl font-semibold c-brand-btn cursor-pointer disabled:opacity-50"
        :disabled="!selectedFile || isDownloading"
        @click="handleDownload"
      >
        {{ isDownloading ? 'Скачивание…' : 'Скачать файл' }}
      </button>
    </div>

    <div v-if="loadingFiles || isLoading" class="admin-empty" data-state="loading" role="status">
      <p class="admin-empty-title">
        Загрузка логов…
      </p>
    </div>

    <div v-else-if="filesError || loadError" class="admin-empty" data-state="error" role="alert">
      <p class="admin-empty-title">
        {{ filesError ? 'Не удалось получить список файлов' : loadError }}
      </p>
      <div class="admin-empty-actions">
        <button type="button" class="px-3.5 py-1.5 rounded-xl border c-border c-paper text-xs font-semibold c-ink cursor-pointer" @click="filesError ? refreshFiles() : refreshLogs()">
          Повторить
        </button>
      </div>
    </div>

    <div v-else-if="!logLines.length" class="admin-empty" data-state="empty" role="status">
      <p class="admin-empty-title">
        {{ files.length ? 'Файл пуст' : 'Файлов логов пока нет' }}
      </p>
    </div>

    <div v-else-if="!filteredLogs.length" class="admin-empty" data-state="no-results" role="status">
      <p class="admin-empty-title">
        Нет записей с уровнем {{ logFilter }}
      </p>
    </div>

    <div v-else class="space-y-2 font-mono text-[11px] max-h-[70vh] overflow-y-auto pr-1">
      <div
        v-for="x in filteredLogs"
        :key="x.id"
        class="p-3 rounded-xl c-paper border c-border flex flex-wrap gap-2 items-baseline"
      >
        <span v-if="x.ts" class="c-muted tabular">{{ x.ts }}</span>
        <span
          class="px-1.5 py-0.5 rounded font-bold"
          :class="x.lvl === 'ERROR' ? 'c-danger-pill' : x.lvl === 'WARN' ? 'c-warn-pill' : 'c-brand-soft'"
        >{{ x.lvl }}</span>
        <span v-if="x.src" class="c-brand break-anywhere">{{ x.src }}</span>
        <span class="c-ink pre-wrap-anywhere min-w-0 flex-1">{{ x.msg }}</span>
      </div>
    </div>
  </div>
</template>
