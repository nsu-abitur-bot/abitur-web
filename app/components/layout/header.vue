<script setup lang="ts">
import { onKeyStroke } from "@vueuse/core"

import { resolveBrandMedia } from "~/utils/branding"

type NavItem = [label: string, to: string, icon: string]
interface NavGroup {
  id: string
  title: string
  items: NavItem[]
}

const route = useRoute()
const router = useRouter()
const token = useAuthToken()
const { isAdmin, isSuperadmin } = useRole()
const { data: university } = useBranding()
const apiBase = useApiBaseUrl()
const universityName = computed(() => university.value?.short_name?.trim() || university.value?.full_name?.trim() || "Университет")
const universityTitle = computed(() => university.value?.full_name?.trim() || universityName.value)
const universityInitial = computed(() => Array.from(universityName.value)[0]?.toLocaleUpperCase() || "?")
const logoUrl = computed(() => resolveBrandMedia(university.value?.logo_url, apiBase))
const logoFailed = ref(false)
watch(logoUrl, () => {
  logoFailed.value = false
})

const open = ref(false)
const menuButton = ref<{ $el: HTMLButtonElement } | null>(null)
onKeyStroke("Escape", () => {
  if (open.value) {
    open.value = false
    menuButton.value?.$el.focus()
  }
})
watch(() => route.fullPath, () => {
  open.value = false
})

const groups = computed<NavGroup[]>(() => [
  {
    id: "overview",
    title: "Обзор",
    items: [
      ...(isAdmin.value ? [["Пульс кампании", "/overview", "i-lucide-activity"] as NavItem] : []),
      ["Статистика", "/stats", "i-lucide-chart-no-axes-combined"],
      ["Сообщения", "/messages", "i-lucide-message-circle"],
    ],
  },
  {
    id: "knowledge",
    title: "Знания",
    items: isAdmin.value
      ? [
          ["Материалы", "/", "i-lucide-files"],
          ["Предложения", "/rag/proposals", "i-lucide-list-checks"],
          ["Готовые ответы", "/faq", "i-lucide-messages-square"],
          ["Сокращения", "/abbrev", "i-lucide-text"],
        ]
      : [],
  },
  {
    id: "admission",
    title: "Приём",
    items: isAdmin.value
      ? [
          ["Проходные баллы", "/admission-scores", "i-lucide-chart-column"],
          ["Факультеты", "/faculties", "i-lucide-graduation-cap"],
        ]
      : [],
  },
  {
    id: "quality",
    title: "Качество",
    items: [
      ["Обратная связь", "/feedback", "i-lucide-inbox"],
      ...(isAdmin.value
        ? [
            ["Пробелы", "/gaps", "i-lucide-radar"] as NavItem,
            ["Проверка ответа", "/rag/inspector", "i-lucide-search"] as NavItem,
            ["Автооценка", "/testing", "i-lucide-flask-conical"] as NavItem,
          ]
        : []),
    ],
  },
  {
    id: "settings",
    title: "Настройки",
    items: isAdmin.value
      ? [
          ...(isSuperadmin.value ? [["Подключения", "/settings?section=connections", "i-lucide-plug"] as NavItem] : []),
          ["Правила и лимиты", "/settings?section=rules", "i-lucide-settings-2"],
          ["Темы", "/settings?section=topics", "i-lucide-tags"],
          ...(isSuperadmin.value ? [["Команда", "/settings?section=team", "i-lucide-users"] as NavItem] : []),
          ["Системные логи", "/system-logs", "i-lucide-scroll-text"],
        ]
      : [],
  },
])

const visibleGroups = computed(() =>
  groups.value
    .filter((group): group is NavGroup & { items: [NavItem, ...NavItem[]] } => group.items.length > 0)
    .map(group => ({ ...group, firstTo: group.items[0][1] })),
)

function active(to: string) {
  const [path, query] = to.split("?")
  if (path === "/") {
    return route.path === "/" || route.path.startsWith("/rag/document/")
  }
  if (query) {
    const section = new URLSearchParams(query).get("section")
    return route.path === path && (route.query.section || (isSuperadmin.value ? "connections" : "rules")) === section
  }
  return route.path === path || route.path.startsWith(`${path}/`)
}

const activeGroup = computed(() =>
  visibleGroups.value.find(group => group.items.some(item => active(item[1]))) ?? visibleGroups.value[0],
)
const roleLabel = computed(() => (isSuperadmin.value ? "Суперадмин" : isAdmin.value ? "Администратор" : "Наблюдатель"))

async function logout() {
  await navigateTo("/login")
  if (router.currentRoute.value.path === "/login") {
    // The header is unmounted after navigation, so its cookie watcher has stopped.
    document.cookie = "abitur-token=; Max-Age=0; Path=/"
    token.value = null
  }
}
</script>

<template lang="pug">
header.admin-masthead
  .admin-top-bar
    .admin-top-bar-inner
      nuxt-link.admin-brand(to="/" :title="universityTitle" :aria-label="`${universityTitle} — Панель управления`")
        span.admin-brand-mark(aria-hidden="true" :class="{ 'has-logo': logoUrl && !logoFailed }")
          img(v-if="logoUrl && !logoFailed" :src="logoUrl" alt="" fetchpriority="high" decoding="sync" @error="logoFailed = true")
          span(v-else) {{ universityInitial }}
        span.admin-brand-copy
          span.admin-brand-name {{ universityName }}
          small Панель управления
      .admin-masthead-actions
        u-color-mode-button.admin-masthead-action(label="Переключить тему" :square="false")
        u-button.admin-masthead-action(v-if="token" color="neutral" variant="ghost" icon="i-lucide-log-out" @click="logout") Выйти
      u-button.admin-menu(ref="menuButton" icon="i-lucide-menu" color="neutral" variant="ghost" aria-label="Меню" :aria-expanded="open" aria-controls="admin-navigation" @click="open = !open")
  .admin-nav-wrap
    .admin-masthead-card
      .admin-masthead-top
        .admin-masthead-groups(role="navigation" aria-label="Разделы панели")
          nuxt-link.admin-group-pill(
            v-for="group in visibleGroups"
            :key="group.id"
            :to="group.firstTo"
            :class="{ 'is-active': activeGroup?.id === group.id }"
          ) {{ group.title }}
        .admin-masthead-meta
          span.admin-live-pill(:title="`${universityName} · TG + MAX`")
            span.admin-live-dot(aria-hidden="true")
            span.admin-live-text {{ universityName }} · TG + MAX
          span.admin-role-label {{ roleLabel }}
      nav.admin-masthead-sub(v-if="activeGroup" aria-label="Основная навигация")
        nuxt-link.admin-sub-link(
          v-for="item in activeGroup.items"
          :key="item[1]"
          :to="item[1]"
          :aria-current="active(item[1]) ? 'page' : undefined"
        ) {{ item[0] }}
aside#admin-navigation.admin-mobile-drawer(:class="{ 'is-open': open }")
  nav(aria-label="Основная навигация")
    template(v-for="group in visibleGroups" :key="group.id")
      .admin-nav-group
        .admin-nav-title {{ group.title }}
        nuxt-link(v-for="item in group.items" :key="item[1]" :to="item[1]" :aria-current="active(item[1]) ? 'page' : undefined")
          u-icon(:name="item[2]")
          span {{ item[0] }}
  .admin-drawer-actions
    u-color-mode-button.admin-drawer-action(label="Переключить тему" :square="false")
    u-button.admin-drawer-action(v-if="token" color="neutral" variant="ghost" icon="i-lucide-log-out" @click="logout") Выйти
</template>

<style scoped>
.admin-masthead-action {
  min-height: 36px;
  padding: 6px 12px;
  border: 1px solid var(--admin-rule);
  border-radius: 12px;
  background: var(--admin-canvas);
  color: var(--admin-ink);
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
}

.admin-masthead-action:hover {
  border-color: color-mix(in srgb, var(--admin-primary) 40%, var(--admin-rule));
  background: var(--admin-selection);
}

.admin-masthead-action :deep(.iconify) {
  width: 16px;
  height: 16px;
}

.admin-drawer-actions {
  display: grid;
  gap: 4px;
  padding: 12px 0 0;
  border-top: 1px solid var(--admin-rule);
}

.admin-drawer-action {
  justify-content: flex-start;
  gap: 10px;
  width: 100%;
  min-height: 44px;
  padding: 10px 12px;
  border-radius: 7px;
  color: var(--admin-ink);
  font-size: 13px;
  font-weight: 400;
}

.admin-drawer-action:hover {
  background: var(--admin-rule);
}

.admin-drawer-action :deep(.iconify) {
  width: 17px;
  height: 17px;
}
</style>
