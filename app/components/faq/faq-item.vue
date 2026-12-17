<script setup lang="ts">
import type { FaqItem } from "~/types/faq"

const props = defineProps<{
  item: FaqItem
}>()

const emit = defineEmits<{
  (e: "delete"): void
  (e: "updated"): void
}>()

const isEditing = ref(false)

const handleCancel = () => {
  isEditing.value = false
}

const handleUpdated = () => {
  isEditing.value = false
  emit("updated")
}
</script>

<template lang="pug">
article(class="admin-sage-card p-4 rounded-2xl space-y-2")
  ui-form-dialog(v-model:open="isEditing" title="Редактирование вопроса")
    template(#body)
      faq-form(:initial-data="item" @submit="handleUpdated" @cancel="handleCancel")

  div(class="flex justify-between items-start gap-3")
    div(class="flex flex-wrap items-center gap-2 min-w-0")
      h3(class="text-sm font-bold break-anywhere") {{ props.item.question }}
      span(
        class="px-2.5 py-0.5 rounded-full text-xs font-semibold shrink-0"
        :class="item.verification_status === 'confirmed' ? 'admin-pill-brand' : 'admin-pill-warn'"
      ) {{ item.verification_status === 'confirmed' ? 'Подтверждено' : 'Черновик' }}
    div(class="flex gap-1 shrink-0")
      u-button(
        aria-label="Редактировать"
        icon="i-heroicons-pencil-square"
        color="neutral"
        variant="ghost"
        size="sm"
        class="rounded-full"
        @click="isEditing = true"
      )
      u-modal(
        title="Удаление вопроса"
        description="Вы уверены, что хотите удалить этот вопрос? Это действие нельзя отменить."
      )
        u-button(
          aria-label="Удалить"
          icon="i-heroicons-trash"
          color="error"
          variant="ghost"
          size="sm"
          class="rounded-full"
        )
        template(#footer="{ close }")
          div(class="flex justify-end gap-2 w-full")
            u-button(color="neutral" variant="ghost" class="rounded-full" @click="close") Отмена
            u-button(color="error" class="rounded-full" @click="emit('delete'); close()") Удалить

  // Aliases visually shown
  div(v-if="props.item.aliases && props.item.aliases.length > 0" class="flex flex-wrap gap-1.5")
    u-badge(
      v-for="alias in props.item.aliases"
      :key="alias"
      color="neutral"
      variant="subtle"
      size="sm"
      class="rounded-full font-normal"
    ) {{ alias }}

  // The Answer block
  p(class="admin-muted pre-wrap-anywhere text-xs sm:text-sm leading-relaxed") {{ props.item.answer }}
  div(v-if="item.source_document || item.source_location || item.confirmed_by || item.confirmed_at" class="text-xs admin-muted space-y-0.5 pt-1")
    p(v-if="item.source_document") Документ: {{ item.source_document }}
    p(v-if="item.source_location") Место: {{ item.source_location }}
    p(v-if="item.confirmed_by") Подтвердил: {{ item.confirmed_by }}
    p(v-if="item.confirmed_at") Дата подтверждения: {{ item.confirmed_at }}
</template>
