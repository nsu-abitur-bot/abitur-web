<script setup lang="ts">
import { onKeyStroke } from "@vueuse/core"

import { listContentProposals } from "~/services/content-proposals"
import { listFeedbackReports } from "~/services/feedback"
import { resolveBrandMedia } from "~/utils/branding"

interface NavItem {
  to: string
  label: string
}

interface NavGroup {
  id: string
  label: string
  badge: number
  items: NavItem[]
}

const route = useRoute()
const router = useRouter()
const colorMode = useColorMode()
const token = useAuthToken()
const { isAdmin, isSuperadmin } = useRole()
const { data: university } = useBranding()
const apiBase = useApiBaseUrl()
const { toastMessage, toastVisible } = useJournalToast()

const universityName = computed(() => university.value?.short_name?.trim() || university.value?.full_name?.trim() || "Инфовуз")
const universityTitle = computed(() => university.value?.full_name?.trim() || universityName.value)
const universityInitial = computed(() => Array.from(universityName.value)[0]?.toLocaleUpperCase() || "И")
const logoUrl = computed(() => resolveBrandMedia(university.value?.logo_url, apiBase))
const logoFailed = ref(false)
watch(logoUrl, () => {
  logoFailed.value = false
})

const isDark = computed(() => colorMode.value === "dark")
const roleLabel = computed(() => (isSuperadmin.value ? "Суперадмин" : isAdmin.value ? "Администратор" : "Наблюдатель"))

const mobileMenuOpen = ref(false)
const menuButtonRef = ref<HTMLButtonElement | null>(null)
onKeyStroke("Escape", () => {
  if (mobileMenuOpen.value) {
    mobileMenuOpen.value = false
    menuButtonRef.value?.focus()
  }
})
watch(mobileMenuOpen, (open) => {
  if (import.meta.client) {
    document.documentElement.style.overflow = open ? "hidden" : ""
  }
})
onBeforeUnmount(() => {
  if (import.meta.client) {
    document.documentElement.style.overflow = ""
  }
})
watch(() => route.fullPath, () => {
  mobileMenuOpen.value = false
})

const { data: navCounts } = useAsyncData(
  "journal-nav-counts",
  async () => {
    if (!token.value) {
      return { openFeedback: 0, pendingProposals: 0 }
    }
    const [fb, prop] = await Promise.allSettled([
      listFeedbackReports({ status: "open", limit: 1, offset: 0 }),
      isAdmin.value ? listContentProposals() : Promise.resolve([]),
    ])
    const openFeedback = fb.status === "fulfilled" ? (fb.value.total ?? fb.value.reports.length) : 0
    const pendingProposals = prop.status === "fulfilled"
      ? prop.value.filter(p => p.status !== "approved" && p.status !== "rejected").length
      : 0
    return { openFeedback, pendingProposals }
  },
  { lazy: true, default: () => ({ openFeedback: 0, pendingProposals: 0 }) },
)

const openFeedbackCount = computed(() => navCounts.value.openFeedback)
const pendingProposalsCount = computed(() => navCounts.value.pendingProposals)

const navGroups = computed<NavGroup[]>(() => {
  const all: NavGroup[] = [
    {
      id: "overview",
      label: "Обзор",
      badge: 0,
      items: [
        ...(isAdmin.value ? [{ to: "/", label: "Пульс кампании" }] : []),
        { to: "/stats", label: "Статистика" },
        { to: "/messages", label: "Сообщения" },
      ],
    },
    {
      id: "knowledge",
      label: "Знания",
      badge: 0,
      items: isAdmin.value
        ? [
            { to: "/materials", label: "Материалы" },
            { to: "/rag/proposals", label: pendingProposalsCount.value > 0 ? `Предложения (${pendingProposalsCount.value})` : "Предложения" },
            { to: "/rag/inspector", label: "Инспектор RAG" },
            { to: "/faq", label: "Готовые ответы" },
            { to: "/abbrev", label: "Сокращения" },
          ]
        : [],
    },
    {
      id: "admission",
      label: "Приём",
      badge: 0,
      items: isAdmin.value
        ? [
            { to: "/admission-scores", label: "Проходные баллы" },
            { to: "/faculties", label: "Факультеты и программы" },
          ]
        : [],
    },
    {
      id: "quality",
      label: "Качество",
      badge: openFeedbackCount.value,
      items: [
        { to: "/feedback", label: openFeedbackCount.value > 0 ? `Обратная связь (${openFeedbackCount.value})` : "Обратная связь" },
        ...(isAdmin.value
          ? [
              { to: "/gaps", label: "Пробелы в знаниях" },
              { to: "/testing", label: "Проверка ответа" },
              { to: "/evals", label: "Автооценка (Evals)" },
            ]
          : []),
      ],
    },
    {
      id: "settings",
      label: "Настройки",
      badge: 0,
      items: isAdmin.value
        ? [
            { to: "/settings", label: "Подключения, лимиты и темы" },
            ...(isSuperadmin.value ? [{ to: "/team", label: "Команда" }] : []),
            { to: "/system-logs", label: "Системные логи" },
          ]
        : [],
    },
  ]
  return all.filter(g => g.items.length > 0)
})

function isItemActive(to: string) {
  if (to === "/") {
    return route.path === "/"
  }
  if (to === "/materials") {
    return route.path === "/materials" || route.path.startsWith("/rag/document/")
  }
  return route.path === to || route.path.startsWith(`${to}/`)
}

const activeGroup = computed(() =>
  navGroups.value.find(g => g.items.some(i => isItemActive(i.to))) ?? navGroups.value[0],
)

function toggleTheme() {
  colorMode.preference = isDark.value ? "light" : "dark"
}

async function logout() {
  await navigateTo("/login")
  if (router.currentRoute.value.path === "/login") {
    document.cookie = "abitur-token=; Max-Age=0; Path=/"
    token.value = null
  }
}
</script>

<template>
  <div class="journal-root flex flex-col">
    <a class="admin-skip" href="#main-content">К содержимому</a>

    <!-- Top Sticky Bar (exact 1:1 from http://127.0.0.1:7868) -->
    <header class="sticky top-0 z-40 c-surface border-b c-border px-4 py-2.5">
      <div class="max-w-[1440px] mx-auto flex items-center justify-between gap-3">
        <nuxt-link
          :to="isAdmin ? '/' : '/feedback'"
          class="admin-brand flex items-center gap-2.5 min-w-0"
          :title="universityTitle"
          :aria-label="`${universityTitle} — Панель управления`"
        >
          <span
            class="admin-brand-mark w-8 h-8 rounded-xl flex items-center justify-center font-bold text-sm text-white c-brand-bg shrink-0 overflow-hidden"
            :class="{ 'has-logo': logoUrl && !logoFailed }"
            aria-hidden="true"
          >
            <img
              v-if="logoUrl && !logoFailed"
              :src="logoUrl"
              alt=""
              class="w-full h-full object-contain"
              fetchpriority="high"
              decoding="sync"
              @error="logoFailed = true"
            >
            <span v-else>{{ universityInitial }}</span>
          </span>
          <span class="min-w-0">
            <span class="admin-brand-name block font-bold text-sm leading-tight c-ink truncate">{{ universityName }}</span>
            <small class="block text-[11px] c-muted truncate">Панель управления</small>
          </span>
        </nuxt-link>

        <div class="hidden md:flex items-center gap-2 shrink-0">
          <button
            type="button"
            class="px-3 py-1.5 rounded-xl border c-border c-paper text-xs font-semibold c-ink flex items-center gap-1.5 cursor-pointer"
            :aria-label="isDark ? 'Переключиться на светлый режим' : 'Переключиться на тёмный режим'"
            @click="toggleTheme"
          >
            <span aria-hidden="true">{{ isDark ? '☀' : '☾' }}</span>
            <span>{{ isDark ? 'Светлая тема' : 'Тёмная тема' }}</span>
          </button>
          <button
            v-if="token"
            type="button"
            class="px-3 py-1.5 rounded-xl border c-border c-paper text-xs font-semibold c-ink cursor-pointer"
            @click="logout"
          >
            Выйти
          </button>
        </div>

        <button
          ref="menuButtonRef"
          type="button"
          class="md:hidden px-3 py-2 rounded-xl border c-border c-paper text-xs font-semibold c-ink cursor-pointer min-h-[44px]"
          aria-label="Меню"
          :aria-expanded="mobileMenuOpen"
          aria-controls="journal-mobile-nav"
          @click="mobileMenuOpen = !mobileMenuOpen"
        >
          {{ mobileMenuOpen ? 'Закрыть' : 'Меню' }}
        </button>
      </div>
    </header>

    <!-- Mobile Navigation Drawer -->
    <aside
      v-if="mobileMenuOpen"
      id="journal-mobile-nav"
      class="md:hidden fixed inset-x-0 top-[61px] bottom-0 z-30 c-surface border-t c-border overflow-y-auto p-4 space-y-4"
    >
      <nav aria-label="Мобильная навигация" class="space-y-4">
        <div v-for="group in navGroups" :key="group.id" class="space-y-1">
          <div class="eyebrow c-muted px-2">
            {{ group.label }}
          </div>
          <nuxt-link
            v-for="item in group.items"
            :key="item.to"
            :to="item.to"
            class="block px-3 py-2.5 rounded-xl text-sm font-medium min-h-[44px]"
            :class="isItemActive(item.to) ? 'c-brand-soft font-semibold' : 'c-ink'"
            :aria-current="isItemActive(item.to) ? 'page' : undefined"
          >
            {{ item.label }}
          </nuxt-link>
        </div>
      </nav>
      <div class="pt-3 border-t c-border grid gap-2">
        <button
          type="button"
          class="w-full px-3 py-2.5 rounded-xl border c-border c-paper text-xs font-semibold c-ink text-left min-h-[44px] cursor-pointer"
          :aria-label="isDark ? 'Переключиться на светлый режим' : 'Переключиться на тёмный режим'"
          @click="toggleTheme"
        >
          <span aria-hidden="true">{{ isDark ? '☀' : '☾' }}</span> {{ isDark ? 'Светлая тема' : 'Тёмная тема' }}
        </button>
        <button
          v-if="token"
          type="button"
          class="w-full px-3 py-2.5 rounded-xl border c-border c-paper text-xs font-semibold c-ink text-left min-h-[44px] cursor-pointer"
          @click="logout"
        >
          Выйти
        </button>
      </div>
    </aside>

    <!-- Main Workspace -->
    <main id="main-content" tabindex="-1" class="flex-1 p-4 sm:p-6">
      <div class="max-w-[1440px] mx-auto space-y-4">
        <!-- 2-Level Magazine Masthead Card (Desktop — exact 1:1 from http://127.0.0.1:7868) -->
        <div class="hidden md:block j-card p-4 sm:p-5 space-y-3.5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-1.5" role="navigation" aria-label="Разделы панели">
              <nuxt-link
                v-for="group in navGroups"
                :key="group.id"
                :to="group.items[0]!.to"
                class="group-btn"
                :class="{ active: activeGroup?.id === group.id }"
              >
                {{ group.label }}
                <span v-if="group.badge > 0" class="ml-1.5 px-1.5 rounded-full text-[10px] c-warn-pill">{{ group.badge }}</span>
              </nuxt-link>
            </div>
            <div class="flex items-center gap-2 text-xs">
              <span class="px-2.5 py-1 rounded-full font-semibold c-brand-soft inline-flex items-center gap-1.5 max-w-[240px]" :title="`${universityName} · TG + MAX`">
                <span class="live-dot shrink-0" />
                <span class="truncate">{{ universityName }} · TG + MAX</span>
              </span>
              <span class="c-muted hidden sm:inline">{{ roleLabel }}</span>
            </div>
          </div>

          <nav v-if="activeGroup" class="flex items-center gap-1.5 overflow-x-auto pt-3 border-t c-border" aria-label="Основная навигация">
            <nuxt-link
              v-for="item in activeGroup.items"
              :key="item.to"
              :to="item.to"
              class="sub-btn"
              :class="{ active: isItemActive(item.to) }"
              :aria-current="isItemActive(item.to) ? 'page' : undefined"
            >
              {{ item.label }}
            </nuxt-link>
          </nav>
        </div>

        <!-- Page Slot -->
        <div class="space-y-4">
          <slot />
        </div>
      </div>
    </main>

    <!-- Floating Toast Notification -->
    <div
      class="fixed bottom-5 right-5 z-50 pointer-events-none transition-all duration-200"
      :class="toastVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'"
    >
      <div class="px-4 py-2.5 rounded-2xl c-brand-btn text-xs font-semibold flex items-center gap-2" style="box-shadow: var(--shadow-brand);">
        ✓ {{ toastMessage }}
      </div>
    </div>
  </div>
</template>
