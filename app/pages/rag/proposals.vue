<script setup lang="ts">
import type { ContentProposal } from "~/services/content-proposals"
import { listContentProposals, reviewContentProposal } from "~/services/content-proposals"

const { showToast } = useJournalToast()

const proposals = ref<ContentProposal[]>([])
const loading = ref(false)
const reviewing = ref<string | null>(null)
const error = ref("")

async function refresh() {
  loading.value = true
  error.value = ""
  try {
    proposals.value = await listContentProposals()
  } catch {
    error.value = "Не удалось загрузить очередь предложений. Повторите попытку."
  } finally {
    loading.value = false
  }
}

async function decide(proposal: ContentProposal, action: "approve" | "reject") {
  if (reviewing.value) {
    return
  }
  reviewing.value = proposal.id
  error.value = ""
  try {
    const result = await reviewContentProposal(proposal.id, action)
    const msg = action === "approve"
      ? (result.status === "approved" ? "Материал обработан" : "Материал в очереди. Статус в «Материалах»")
      : "Предложение отклонено"
    showToast(msg)
    await Promise.all([refresh(), refreshNuxtData("journal-nav-counts")])
  } catch {
    error.value = "Не удалось сохранить решение. Обновите очередь и повторите попытку."
    showToast("Не удалось сохранить решение")
  } finally {
    reviewing.value = null
  }
}

onMounted(() => {
  void refresh()
})
</script>

<template>
  <div class="j-card p-5 space-y-4 anim-stagger">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <div class="eyebrow c-brand">
          АВТОПАРСЕР САЙТА
        </div>
        <h1 class="text-2xl font-bold editorial-title c-ink mt-0.5">
          Предложения по обновлению
        </h1>
      </div>
      <button
        type="button"
        class="px-3.5 py-2 rounded-full border c-border c-paper c-ink text-xs font-medium cursor-pointer disabled:opacity-50"
        :disabled="loading"
        @click="refresh"
      >
        {{ loading ? "Обновление…" : "Обновить" }}
      </button>
    </div>

    <div v-if="error" role="alert" class="p-4 rounded-2xl border c-border c-danger-pill flex flex-wrap items-center justify-between gap-3 text-xs">
      <span>{{ error }}</span>
      <button
        type="button"
        class="px-3 py-1 rounded-xl border c-border c-surface c-ink font-semibold cursor-pointer"
        @click="refresh"
      >
        Повторить
      </button>
    </div>

    <div v-if="loading && !proposals.length" class="p-6 rounded-2xl border c-border c-paper text-center text-xs c-muted">
      Загружаем предложения…
    </div>

    <div v-else-if="!loading && !proposals.length && !error" class="p-6 rounded-2xl border c-border c-paper text-center text-xs c-muted">
      Новых предложений нет
    </div>

    <div v-else class="space-y-3">
      <div
        v-for="p in proposals"
        :key="p.id"
        class="p-4 rounded-2xl border c-border c-paper flex flex-wrap items-start justify-between gap-3 text-xs row-hover"
      >
        <div class="space-y-1.5 max-w-3xl min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <h2 class="font-bold text-sm c-ink break-anywhere">
              {{ p.title }}
            </h2>
            <span class="px-2 py-0.5 rounded-full font-semibold" :class="p.source === 'model' ? 'c-warn-pill' : 'c-brand-soft'">
              {{ p.source === "model" ? "Модель" : "Парсер" }}
            </span>
          </div>

          <a
            v-if="p.source_url"
            :href="p.source_url"
            target="_blank"
            rel="noopener noreferrer"
            class="font-mono font-bold c-brand hover:underline break-all block"
          >
            {{ p.source_url }}
          </a>
          <div v-else class="c-muted">
            Источник не указан
          </div>

          <pre class="c-ink font-sans leading-relaxed whitespace-pre-wrap break-words max-h-60 overflow-auto p-3 rounded-xl c-surface border c-border">{{ p.text }}</pre>

          <div class="c-muted">
            Получено: {{ new Date(p.created_at).toLocaleString("ru-RU") }}
          </div>
        </div>

        <div v-if="p.status === 'pending'" class="flex gap-2 shrink-0">
          <button
            type="button"
            class="px-3.5 py-1.5 rounded-xl font-semibold c-brand-btn cursor-pointer disabled:opacity-50"
            :disabled="!!reviewing"
            @click="decide(p, 'approve')"
          >
            {{ reviewing === p.id ? "Сохранение…" : "Принять" }}
          </button>
          <button
            type="button"
            class="px-3.5 py-1.5 rounded-xl border c-border c-surface c-muted cursor-pointer disabled:opacity-50"
            :disabled="!!reviewing"
            @click="decide(p, 'reject')"
          >
            Отклонить
          </button>
        </div>
        <span
          v-else
          class="px-3 py-1 rounded-full font-semibold shrink-0"
          :class="p.status === 'approved' ? 'c-brand-soft' : 'c-danger-pill'"
        >
          {{ p.status === "approved" ? "Принято в индекс" : "Отклонено" }}
        </span>
      </div>
    </div>
  </div>
</template>
