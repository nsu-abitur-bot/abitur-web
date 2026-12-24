<script setup lang="ts">
const { isSuperadmin, isAdmin } = useRole()
const route = useRoute()

const section = computed(() =>
  typeof route.query.section === "string" && ["connections", "rules", "topics", "team"].includes(route.query.section)
    ? route.query.section
    : isSuperadmin.value ? "connections" : "rules",
)

const sections = computed(() => [
  ...(isSuperadmin.value ? [{ value: "connections", label: "Подключения" }] : []),
  ...(isAdmin.value ? [{ value: "rules", label: "Правила и лимиты" }] : []),
  { value: "topics", label: "Темы сообщений" },
  ...(isSuperadmin.value ? [{ value: "team", label: "Команда" }] : []),
])

const title = computed(() => sections.value.find(item => item.value === section.value)?.label ?? "Настройки")
</script>

<template>
  <div class="space-y-4 anim-stagger settings-magazine">
    <section class="j-card p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="eyebrow c-brand">
            НАСТРОЙКИ СИСТЕМЫ
          </div>
          <h1 class="text-2xl font-bold editorial-title c-ink mt-0.5">
            {{ title }}
          </h1>
        </div>

        <nav class="flex flex-wrap items-center gap-1.5" aria-label="Разделы настроек">
          <nuxt-link
            v-for="item in sections"
            :key="item.value"
            :to="{ path: '/settings', query: { section: item.value } }"
            class="sub-btn"
            :class="{ active: section === item.value }"
            :aria-current="section === item.value ? 'page' : undefined"
          >
            {{ item.label }}
          </nuxt-link>
        </nav>
      </div>
    </section>

    <div v-if="isSuperadmin" v-show="section === 'connections'" class="j-card p-5 space-y-3 min-w-0">
      <div class="eyebrow c-brand">
        КАНАЛЫ, МОДЕЛИ И БРЕНДИНГ
      </div>
      <settings-instance-settings />
    </div>

    <div v-if="isSuperadmin && section === 'team'" class="space-y-4 min-w-0">
      <div class="j-card p-5 space-y-3">
        <div class="eyebrow c-brand">
          УЧАСТНИКИ
        </div>
        <admin-list />
      </div>
      <div class="j-card p-5 space-y-3">
        <div class="eyebrow c-muted">
          ПРИГЛАШЕНИЯ
        </div>
        <admin-invite />
      </div>
    </div>

    <div v-if="isAdmin" v-show="section === 'rules'" class="space-y-4 min-w-0">
      <div class="j-card p-5 space-y-3">
        <div class="eyebrow c-brand">
          ЛИМИТЫ НАГРУЗКИ
        </div>
        <settings-rate-limit-settings :active="section === 'rules'" />
      </div>
      <div class="j-card p-5 space-y-3">
        <div class="eyebrow c-brand">
          ПРОВЕРКА ОТВЕТОВ (CRAG)
        </div>
        <settings-crag-settings />
      </div>
      <div class="j-card p-5 space-y-3">
        <div class="eyebrow c-muted">
          ПОРОГ СРАБАТЫВАНИЯ FAQ
        </div>
        <settings-faq-settings />
      </div>
    </div>

    <div v-show="section === 'topics'" class="j-card p-5 space-y-3 min-w-0">
      <div class="eyebrow c-brand">
        КЛАССИФИКАЦИЯ ОБРАЩЕНИЙ
      </div>
      <settings-topics-settings />
    </div>
  </div>
</template>

<style scoped>
.settings-magazine :deep(.admin-panel) {
  border: 0;
  border-radius: 0;
  padding: 0;
  background: transparent;
}
</style>
