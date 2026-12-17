<script setup lang="ts">
import type { ContentProposal } from "~/services/content-proposals"
import { listContentProposals, reviewContentProposal } from "~/services/content-proposals"

const proposals = ref<ContentProposal[]>([])
const loading = ref(false)
const reviewing = ref<string | null>(null)
const error = ref("")
const toast = useToast()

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
    toast.add({ title: action === "approve" ? (result.status === "approved" ? "Материал обработан" : "Материал в очереди. Статус в «Материалах»") : "Предложение отклонено", color: "success" })
    await refresh()
  } catch {
    error.value = "Не удалось сохранить решение. Обновите очередь и повторите попытку."
  } finally {
    reviewing.value = null
  }
}

onMounted(refresh)
</script>

<template lang="pug">
ui-page(title="Предложения" eyebrow="Автопарсер сайта" description="Материалы модели и парсеров добавляются в базу знаний после проверки редактором.")
  template(#actions)
    u-button(color="neutral" variant="outline" icon="i-lucide-refresh-cw" class="rounded-full" :loading="loading" @click="refresh") Обновить
  u-alert(v-if="error" color="error" title="Ошибка" :description="error" role="alert")
  ui-empty-state(v-if="loading && !proposals.length" kind="loading" title="Загружаем предложения…")
  ui-empty-state(v-else-if="!loading && !proposals.length && !error" title="Новых предложений нет")
  ui-box(v-else-if="proposals.length" :title="`Предложения по обновлению (${proposals.length})`" eyebrow="Очередь на ревью")
    div(class="space-y-3")
      article(v-for="proposal in proposals" :key="proposal.id" class="admin-sage-card space-y-3")
        div(class="flex flex-wrap items-start justify-between gap-3")
          div(class="space-y-1.5 min-w-0 flex-1")
            div(class="flex flex-wrap items-center gap-2")
              h2(class="text-base font-bold break-anywhere") {{ proposal.title }}
              span(class="px-2.5 py-0.5 rounded-full text-xs font-semibold admin-pill-brand shrink-0") {{ proposal.source === 'model' ? 'Модель' : 'Парсер' }}
            a(v-if="proposal.source_url" :href="proposal.source_url" target="_blank" rel="noopener noreferrer" class="admin-mono-code text-xs hover:underline break-all block") {{ proposal.source_url }}
            p(v-else class="admin-muted text-xs") Источник не указан
          div(class="flex flex-wrap items-center gap-2 shrink-0")
            u-button(color="primary" class="rounded-full font-semibold" :loading="reviewing === proposal.id" :disabled="!!reviewing" @click="decide(proposal, 'approve')") Принять
            u-button(color="neutral" variant="ghost" class="rounded-full" :disabled="!!reviewing" @click="decide(proposal, 'reject')") Отклонить
        pre(class="whitespace-pre-wrap break-words max-h-80 overflow-auto text-xs leading-relaxed") {{ proposal.text }}
        p(class="admin-muted text-xs") Получено: {{ new Date(proposal.created_at).toLocaleString('ru-RU') }}
</template>
