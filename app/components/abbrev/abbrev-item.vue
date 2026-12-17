<script setup lang="ts">
import type { AbbrevItem } from "~/types/abbrev"

const props = defineProps<{
  item: AbbrevItem
}>()

const emit = defineEmits<{
  (e: "delete"): void
  (e: "updated"): void
}>()

const isEditing = ref(false)

const handleUpdated = () => {
  isEditing.value = false
  emit("updated")
}
</script>

<template lang="pug">
div(class="admin-sage-card p-3.5 rounded-2xl flex items-center justify-between gap-2 min-w-0")
  ui-form-dialog(v-model:open="isEditing" size="compact" title="Редактирование аббревиатуры")
    template(#body)
      abbrev-form(:initial-data="item" @submit="handleUpdated" @cancel="isEditing = false")

  span(class="admin-mono-code text-sm shrink-0") {{ props.item.short }}
  div(class="flex items-center justify-end gap-1.5 min-w-0 flex-1")
    span(class="text-xs text-right break-anywhere min-w-0") {{ props.item.full }}
    div(class="flex gap-0.5 shrink-0")
      u-button(
        aria-label="Редактировать"
        icon="i-heroicons-pencil-square"
        color="neutral"
        variant="ghost"
        size="xs"
        class="rounded-full"
        @click="isEditing = true"
      )
      u-modal(
        title="Удаление аббревиатуры"
        description="Вы уверены, что хотите удалить эту аббревиатуру? Это действие нельзя отменить."
      )
        u-button(
          aria-label="Удалить"
          icon="i-heroicons-trash"
          color="error"
          variant="ghost"
          size="xs"
          class="rounded-full"
        )
        template(#footer="{ close }")
          div(class="flex justify-end gap-2 w-full")
            u-button(color="neutral" variant="ghost" class="rounded-full" @click="close") Отмена
            u-button(color="error" class="rounded-full" @click="emit('delete'); close()") Удалить
</template>
