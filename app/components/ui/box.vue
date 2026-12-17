<script setup lang="ts">
defineProps<{ title?: string, eyebrow?: string }>()
</script>

<template lang="pug">
section.admin-panel
  .admin-section-header(v-if="title || eyebrow || $slots.right")
    div(v-if="title || eyebrow")
      p.admin-eyebrow(v-if="eyebrow") {{ eyebrow }}
      h2(v-if="title") {{ title }}
    div(v-if="$slots.right")
      slot(name="right")
  slot
</template>
