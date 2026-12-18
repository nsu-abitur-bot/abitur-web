<script setup lang="ts">
const props = defineProps<{
  letter: string
}>()

const glyph = computed(() => Array.from(props.letter.trim())[0]?.toLocaleUpperCase() || "И")
const isInfovuzLetter = computed(() => glyph.value === "И")
</script>

<template>
  <svg
    viewBox="0 0 100 100"
    class="brand-mark-svg"
    aria-hidden="true"
  >
    <path
      fill="currentColor"
      d="M24 4H76Q98 4 98 26V64Q98 86 76 86H42L20 98Q16 100 16 95V85Q2 81 2 64V26Q2 4 24 4Z"
    />
    <path
      v-if="isInfovuzLetter"
      fill="#ffffff"
      d="M24 20H38V51L62 20H76V70H62V39L38 70H24Z"
    />
    <text
      v-else
      x="50"
      y="64"
      text-anchor="middle"
      fill="#ffffff"
      font-size="54"
      font-weight="800"
      font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif"
    >{{ glyph }}</text>
  </svg>
</template>
