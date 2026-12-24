<script setup lang="ts">
import type { RateLimitSettings } from "~/services/rate-limits"
import { getRateLimitSettings, updateRateLimitSettings } from "~/services/rate-limits"
import type { LimitDraft } from "~/utils/rate-limits"
import { limitGroups, validateLimits } from "~/utils/rate-limits"

const props = defineProps<{ active: boolean }>()
const toast = useToast()
const draft = ref<LimitDraft>()
const loading = ref(false)
const saving = ref(false)
const loadError = ref("")
const saveError = ref("")
const revision = ref(0)
const validation = computed(() => draft.value && validateLimits(draft.value))

function applySettings(settings: RateLimitSettings) {
  const values = {} as LimitDraft
  for (const { fields } of limitGroups) {
    for (const { key } of fields) {
      values[key] = String(settings[key])
    }
  }
  draft.value = values
}

function errorMessage(error: unknown, fallback: string) {
  const status = (error as { statusCode?: number }).statusCode
  if (status === 403) {
    return "Для работы с лимитами нужны права администратора."
  }
  if (status === 422) {
    return "Сервер отклонил значения. Проверьте лимиты."
  }
  return fallback
}

async function loadSettings() {
  if (loading.value || draft.value) {
    return
  }
  loading.value = true
  loadError.value = ""
  try {
    applySettings(await getRateLimitSettings())
  } catch (error) {
    loadError.value = errorMessage(error, "Не удалось загрузить настройки.")
  } finally {
    loading.value = false
  }
}

watch(() => props.active, (active) => {
  if (active) {
    void loadSettings()
  }
}, { immediate: true })

async function onSubmit() {
  const payload = validation.value?.payload
  if (!payload || saving.value) {
    return
  }
  saving.value = true
  saveError.value = ""
  try {
    applySettings(await updateRateLimitSettings(payload))
    revision.value++
    toast.add({ title: "Лимиты сохранены", color: "success" })
  } catch (error) {
    saveError.value = errorMessage(error, "Не удалось сохранить лимиты. Повторите попытку.")
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="admin-panel space-y-5" aria-label="Лимиты вопросов и токенов">
    <ui-empty-state v-if="loading" kind="loading" title="Загрузка лимитов…" />
    <ui-empty-state v-else-if="loadError" kind="error" :title="loadError">
      <u-button color="neutral" variant="outline" @click="loadSettings">
        Повторить
      </u-button>
    </ui-empty-state>

    <form v-else-if="draft" class="space-y-5" @submit.prevent="onSubmit">
      <fieldset v-for="group in limitGroups" :key="group.label" class="min-w-0" :disabled="saving">
        <legend class="mb-3 text-base font-semibold c-ink">
          {{ group.label }}
        </legend>
        <div class="grid gap-4 sm:grid-cols-2">
          <u-form-field
            v-for="field in group.fields"
            :key="field.key"
            :name="field.key"
            :label="field.label"
            :error="validation?.errors[field.key]"
          >
            <u-input
              v-model="draft[field.key]"
              :name="field.key"
              inputmode="numeric"
              class="w-full"
              @update:model-value="saveError = ''"
            />
          </u-form-field>
        </div>
      </fieldset>
      <p v-if="saveError" role="alert" class="text-sm text-error">
        {{ saveError }}
      </p>
      <div class="flex flex-wrap items-center gap-3">
        <u-button type="submit" :loading="saving" :disabled="!validation?.payload || saving">
          Сохранить лимиты
        </u-button>
        <p class="text-sm admin-muted">
          После сохранения расход и резервы не обнуляются.
        </p>
      </div>
    </form>

    <settings-rate-limit-usage v-if="active" :key="revision" />
  </section>
</template>
