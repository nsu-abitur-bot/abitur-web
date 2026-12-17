<template lang="pug">
ui-page(title="Статистика" eyebrow="Аналитика кампании")
  template(#actions)
    nuxt-link(to="/gaps" class="text-sm font-medium underline underline-offset-4 hover:opacity-80" style="color: var(--admin-primary)") Отчёт о пробелах →
  div(class="grid grid-cols-1 lg:grid-cols-2 gap-4")
    request-block
    token-block
    topics-block
    new-users-block
    parsing-stats-block
  question-block
</template>
