<script setup lang="ts">
const periods = [
  { label: "7д", value: 7 },
  { label: "30д", value: 30 },
  { label: "90д", value: 90 },
]

const days = ref(30)
const query = computed(() => ({ days: days.value, limit: 10 }))

const { data, refresh, status, error } = await useApi("/api/v1/reports/gaps", {
  query,
  lazy: true,
})

function share(value: number | null | undefined) {
  return typeof value === "number" ? `${Math.round(value * 100)}%` : "—"
}

const report = computed(() => {
  const value = data.value
  if (!value) {
    return null
  }
  const hasAnything
    = value.quality.questions > 0
      || value.topics.length > 0
      || value.popular.length > 0
      || value.unanswered.length > 0
      || value.disliked.length > 0
  return hasAnything ? value : null
})
</script>

<template>
  <div class="space-y-4 anim-stagger">
    <section class="j-card p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="eyebrow c-brand">
            АНАЛИЗ ПРОБЕЛОВ
          </div>
          <h1 class="text-2xl font-bold editorial-title c-ink mt-0.5">
            Кластеры вопросов без уверенного ответа
          </h1>
        </div>
        <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Период отчёта">
          <button
            v-for="p in periods"
            :key="p.value"
            type="button"
            class="sub-btn"
            :class="{ active: days === p.value }"
            :aria-pressed="days === p.value"
            @click="days = p.value"
          >
            {{ p.label }}
          </button>
          <button
            type="button"
            class="px-3 py-1.5 rounded-xl border c-border c-paper text-xs font-semibold c-ink cursor-pointer ml-1"
            :disabled="status === 'pending'"
            @click="() => refresh()"
          >
            {{ status === 'pending' ? 'Обновление…' : 'Обновить' }}
          </button>
        </div>
      </div>

      <ui-empty-state v-if="status === 'pending' && !data" kind="loading" title="Загрузка отчёта…" />

      <ui-empty-state
        v-else-if="error && !data"
        kind="error"
        title="Не удалось загрузить отчёт о пробелах"
        description="Проверьте доступность API и повторите попытку."
      >
        <button
          type="button"
          class="px-4 py-2 rounded-xl text-xs font-semibold border c-border c-paper c-ink cursor-pointer"
          @click="() => refresh()"
        >
          Повторить
        </button>
      </ui-empty-state>

      <ui-empty-state
        v-else-if="!report"
        kind="empty"
        title="Нет данных за период"
        description="За выбранный период вопросов от абитуриентов не было."
      />

      <template v-else>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div class="p-3.5 rounded-2xl border c-border c-paper">
            <div class="c-muted">
              Вопросов / ответов модели
            </div>
            <div class="text-lg font-bold c-ink mt-1 tabular">
              {{ report.quality.questions }} / {{ report.quality.answers }}
            </div>
          </div>
          <div class="p-3.5 rounded-2xl border c-border c-paper">
            <div class="c-muted">
              Честных «не нашёл»
            </div>
            <div class="text-lg font-bold c-brand mt-1 tabular">
              {{ report.quality.no_answer }} ({{ share(report.quality.no_answer_share) }})
            </div>
          </div>
          <div class="p-3.5 rounded-2xl border c-border c-paper">
            <div class="c-muted">
              Ошибок пайплайна
            </div>
            <div class="text-lg font-bold mt-1 tabular" :style="report.quality.errors > 0 ? 'color: var(--warn-text);' : ''">
              {{ report.quality.errors }} ({{ share(report.quality.error_share) }})
            </div>
          </div>
        </div>

        <ui-empty-state
          v-if="!report.unanswered.length"
          kind="empty"
          title="Неотвеченных кластеров за период нет"
          description="Все частые вопросы получили ответ модели или сработал FAQ."
        />

        <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <article
            v-for="item in report.unanswered"
            :key="item.question"
            class="p-4 rounded-2xl border c-border c-paper space-y-2.5 flex flex-col justify-between"
          >
            <div class="space-y-2">
              <div class="flex justify-between items-start gap-2">
                <span class="font-bold text-sm c-ink break-anywhere">{{ item.question }}</span>
                <span class="font-bold c-brand shrink-0 tabular">{{ item.count }} вопр.</span>
              </div>
              <p v-if="item.variants?.length" class="c-muted break-anywhere">
                Варианты формулировок: {{ item.variants.slice(0, 3).join(" · ") }}
              </p>
              <p v-else class="c-muted">
                В базе знаний не найдено уверенного ответа. Добавьте FAQ или загрузите документ.
              </p>
            </div>
            <div class="flex flex-wrap gap-2 pt-1">
              <nuxt-link
                :to="{ path: '/faq', query: { q: item.question } }"
                class="inline-block px-3 py-1.5 rounded-xl font-semibold c-brand-btn"
              >
                Создать FAQ
              </nuxt-link>
              <nuxt-link
                to="/materials"
                class="inline-block px-3 py-1.5 rounded-xl font-semibold border c-border c-surface c-ink"
              >
                Загрузить документ
              </nuxt-link>
            </div>
          </article>
        </div>
      </template>
    </section>

    <section v-if="report && report.disliked.length" class="j-card p-5 space-y-3">
      <div>
        <div class="eyebrow c-muted">
          НЕГАТИВНЫЕ ОЦЕНКИ
        </div>
        <h2 class="font-bold text-base c-ink mt-0.5">
          Ответы с дизлайками
        </h2>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <article
          v-for="item in report.disliked"
          :key="item.question"
          class="p-4 rounded-2xl border c-border c-paper space-y-2"
        >
          <div class="flex justify-between items-start gap-2">
            <span class="font-bold c-ink break-anywhere">{{ item.question }}</span>
            <span class="px-2 py-0.5 rounded-full c-warn-pill font-semibold shrink-0 tabular">
              👎 {{ item.negative }} из {{ item.rated }}
            </span>
          </div>
          <div class="flex flex-wrap gap-2">
            <nuxt-link
              :to="{ path: '/faq', query: { q: item.question } }"
              class="inline-block px-3 py-1.5 rounded-xl font-semibold c-brand-btn"
            >
              Создать FAQ
            </nuxt-link>
            <nuxt-link
              :to="{ path: '/testing', query: { q: item.question } }"
              class="inline-block px-3 py-1.5 rounded-xl font-semibold border c-border c-surface c-ink"
            >
              Проверить в песочнице
            </nuxt-link>
          </div>
        </article>
      </div>
    </section>

    <div v-if="report && (report.topics.length || report.popular.length)" class="grid grid-cols-1 md:grid-cols-2 gap-4">
      <section v-if="report.topics.length" class="j-card p-5 space-y-3 text-xs">
        <div>
          <div class="eyebrow c-muted">
            ТЕМАТИКА
          </div>
          <h2 class="font-bold text-base c-ink mt-0.5">
            Темы вопросов
          </h2>
        </div>
        <div class="space-y-2">
          <div
            v-for="topic in report.topics"
            :key="topic.topic"
            class="p-3 rounded-xl c-paper border c-border flex justify-between items-center gap-2"
          >
            <span class="font-medium c-ink">{{ topic.topic }}</span>
            <span class="px-2 py-0.5 rounded-full c-brand-soft font-semibold tabular">{{ topic.count }}</span>
          </div>
        </div>
      </section>

      <section v-if="report.popular.length" class="j-card p-5 space-y-3 text-xs">
        <div>
          <div class="eyebrow c-muted">
            ЧАСТЫЕ ОБРАЩЕНИЯ
          </div>
          <h2 class="font-bold text-base c-ink mt-0.5">
            Популярные вопросы
          </h2>
        </div>
        <div class="space-y-2">
          <div
            v-for="item in report.popular"
            :key="item.question"
            class="p-3 rounded-xl c-paper border c-border flex justify-between items-center gap-2"
          >
            <span class="font-medium c-ink break-anywhere">{{ item.question }}</span>
            <span class="px-2 py-0.5 rounded-full c-brand-soft font-semibold shrink-0 tabular">{{ item.count }}</span>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
