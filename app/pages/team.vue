<script setup lang="ts">
import type { components } from "#openapi"
import { authErrorMessage } from "~/services/auth-errors"

type AdminResponse = components["schemas"]["AdminResponse"]
type AdminRole = components["schemas"]["AdminRole"]
type ChangeRoleRequest = components["schemas"]["ChangeRoleRequest"]
type InviteCodeResponse = components["schemas"]["InviteCodeResponse"]

const { isSuperadmin } = useRole()
const { showToast } = useJournalToast()

const { data: adminsRes, refresh, status, error } = await useApi("/api/v1/auth/admins")
const { data: meRes } = await useApi("/api/v1/auth/me")

const admins = computed(() => adminsRes.value ?? [])
const currentUserId = computed(() => meRes.value?.id)

const roleLabel: Record<AdminRole, string> = {
  superadmin: "Суперадмин",
  admin: "Администратор",
  viewer: "Просмотр",
}

const roleOptions: Array<{ label: string, value: AdminRole }> = [
  { label: "Администратор", value: "admin" },
  { label: "Просмотр", value: "viewer" },
  { label: "Суперадмин", value: "superadmin" },
]

const savingRoleId = ref<string | null>(null)
const deactivateTarget = ref<AdminResponse | null>(null)

async function handleChangeRole(admin: AdminResponse, nextRole: AdminRole) {
  if (nextRole === admin.role || savingRoleId.value !== null) {
    return
  }
  savingRoleId.value = admin.id
  try {
    await apiFetch<AdminResponse>(`/api/v1/auth/admins/${admin.id}/role`, {
      method: "PATCH",
      body: { role: nextRole } satisfies ChangeRoleRequest,
    })
    admin.role = nextRole
    showToast(`${admin.username}: ${roleLabel[nextRole]}`)
  } catch (err) {
    showToast(authErrorMessage(err, "Не удалось изменить роль"))
    await refresh()
  } finally {
    savingRoleId.value = null
  }
}

async function confirmDeactivate() {
  const admin = deactivateTarget.value
  if (!admin || savingRoleId.value !== null) {
    return
  }
  savingRoleId.value = admin.id
  try {
    await apiFetch(`/api/v1/auth/admins/${admin.id}/deactivate`, { method: "PATCH" })
    deactivateTarget.value = null
    showToast(`Пользователь ${admin.username} деактивирован`)
    await refresh()
  } catch {
    showToast("Не удалось деактивировать пользователя")
  } finally {
    savingRoleId.value = null
  }
}

const inviteOpen = ref(false)
const inviteRole = ref<AdminRole>("admin")
const expiresInHours = ref<number | null>(null)
const inviteLoading = ref(false)
const inviteError = ref("")
const generatedCode = ref<string | null>(null)
const generatedExpiry = ref<string | null>(null)

function openInviteModal() {
  inviteError.value = ""
  generatedCode.value = null
  generatedExpiry.value = null
  inviteOpen.value = true
}

async function handleCreateInvite() {
  if (inviteLoading.value) {
    return
  }
  if (
    expiresInHours.value !== null
    && expiresInHours.value !== undefined
    && expiresInHours.value !== 0
    && (!Number.isInteger(expiresInHours.value) || expiresInHours.value < 1)
  ) {
    inviteError.value = "Укажите срок целым числом часов больше нуля."
    return
  }
  inviteLoading.value = true
  inviteError.value = ""
  generatedCode.value = null

  try {
    const response = await apiFetch<InviteCodeResponse>("/api/v1/auth/invite", {
      method: "POST",
      body: {
        role: inviteRole.value,
        expires_in_hours: expiresInHours.value || undefined,
      },
    })
    generatedCode.value = response.code
    generatedExpiry.value = response.expires_at
    showToast("Код приглашения создан")
  } catch {
    inviteError.value = "Не удалось создать инвайт-код."
    showToast("Не удалось создать инвайт-код")
  } finally {
    inviteLoading.value = false
  }
}

async function copyCode() {
  if (!generatedCode.value) {
    return
  }
  try {
    await navigator.clipboard.writeText(generatedCode.value)
    showToast("Код приглашения скопирован")
  } catch {
    showToast("Скопируйте код вручную")
  }
}
</script>

<template>
  <div class="j-card p-5 space-y-4 anim-stagger">
    <div class="flex flex-wrap justify-between items-center gap-3">
      <div>
        <div class="eyebrow c-brand">
          ДОСТУП
        </div>
        <h1 class="text-2xl font-bold editorial-title c-ink mt-0.5">
          Команда приёмной
        </h1>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="px-3.5 py-2 rounded-full border c-border c-paper text-xs font-semibold c-ink cursor-pointer"
          :disabled="status === 'pending'"
          @click="() => refresh()"
        >
          {{ status === 'pending' ? 'Обновление…' : 'Обновить' }}
        </button>
        <button
          v-if="isSuperadmin"
          type="button"
          class="px-4 py-2 rounded-full text-xs font-semibold c-brand-btn cursor-pointer"
          @click="openInviteModal"
        >
          + Пригласить
        </button>
      </div>
    </div>

    <ui-empty-state v-if="status === 'pending' && !admins.length" kind="loading" title="Загрузка участников…" />

    <ui-empty-state v-else-if="error && !admins.length" kind="error" title="Не удалось загрузить команду">
      <button
        type="button"
        class="px-4 py-2 rounded-xl text-xs font-semibold border c-border c-paper c-ink cursor-pointer"
        @click="() => refresh()"
      >
        Повторить
      </button>
    </ui-empty-state>

    <ui-empty-state v-else-if="!admins.length" title="Участников пока нет" />

    <div v-else class="space-y-2 text-xs">
      <div
        v-for="admin in admins"
        :key="admin.id"
        class="p-3.5 rounded-2xl c-paper border c-border flex flex-wrap justify-between items-center gap-3 row-hover"
      >
        <div class="min-w-0 space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-bold c-ink">{{ admin.username }}</span>
            <span v-if="admin.id === currentUserId" class="px-2 py-0.5 rounded-full c-brand-soft font-semibold">
              Вы
            </span>
            <span
              class="px-2 py-0.5 rounded-full font-semibold"
              :class="admin.is_active ? 'c-brand-soft' : 'c-warn-pill'"
            >
              {{ admin.is_active ? 'Активен' : 'Деактивирован' }}
            </span>
          </div>
          <div class="c-muted tabular">
            Добавлен: {{ new Date(admin.created_at).toLocaleDateString("ru-RU") }}
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <select
            v-if="isSuperadmin && admin.is_active && admin.id !== currentUserId"
            :aria-label="`Роль ${admin.username}`"
            :value="admin.role"
            :disabled="savingRoleId !== null"
            class="m-input px-3 py-1.5 text-xs font-semibold cursor-pointer"
            @change="handleChangeRole(admin, ($event.target as HTMLSelectElement).value as AdminRole)"
          >
            <option v-for="opt in roleOptions" :key="opt.value" :value="opt.value">
              {{ opt.label }}
            </option>
          </select>
          <span v-else class="px-2.5 py-1 rounded-full c-brand-soft font-semibold">
            {{ roleLabel[admin.role] ?? admin.role }}
          </span>

          <button
            v-if="isSuperadmin && admin.is_active && admin.id !== currentUserId"
            type="button"
            class="px-3 py-1.5 rounded-xl border c-border c-surface c-muted font-semibold cursor-pointer disabled:opacity-45"
            :disabled="savingRoleId !== null"
            @click="deactivateTarget = admin"
          >
            Деактивировать
          </button>
        </div>
      </div>
    </div>

    <details class="pt-3 border-t c-border text-xs">
      <summary class="cursor-pointer font-semibold c-muted">
        Права ролей
      </summary>
      <dl class="grid grid-cols-1 md:grid-cols-3 gap-3 mt-3">
        <div class="p-3 rounded-xl c-paper border c-border">
          <dt class="font-bold c-ink">
            Просмотр
          </dt>
          <dd class="c-muted mt-1">
            Сообщения, статистика и обработка обратной связи.
          </dd>
        </div>
        <div class="p-3 rounded-xl c-paper border c-border">
          <dt class="font-bold c-ink">
            Администратор
          </dt>
          <dd class="c-muted mt-1">
            Материалы, справочники, проверки, правила ответа и лимиты.
          </dd>
        </div>
        <div class="p-3 rounded-xl c-paper border c-border">
          <dt class="font-bold c-ink">
            Суперадмин
          </dt>
          <dd class="c-muted mt-1">
            Все разделы, подключения, секреты и управление командой.
          </dd>
        </div>
      </dl>
    </details>

    <ui-form-dialog v-model:open="inviteOpen" size="compact" title="Новое приглашение">
      <template #body>
        <div class="space-y-4">
          <u-form-field label="Роль" class="w-full">
            <u-select
              v-model="inviteRole"
              class="w-full"
              :items="roleOptions"
              value-key="value"
              label-key="label"
            />
          </u-form-field>

          <u-form-field label="Срок действия (часов)" class="w-full">
            <u-input
              v-model.number="expiresInHours"
              class="w-full"
              type="number"
              placeholder="Без ограничений"
              :min="1"
            />
          </u-form-field>

          <p v-if="inviteError" role="alert" class="text-xs font-medium" style="color: var(--danger-text);">
            {{ inviteError }}
          </p>

          <div v-if="generatedCode" class="p-3.5 rounded-xl c-paper border c-border space-y-2 text-xs">
            <p class="font-bold c-ink">
              Приглашение создано
            </p>
            <div class="flex items-center gap-2">
              <code class="flex-1 font-mono text-sm c-brand break-all">{{ generatedCode }}</code>
              <button
                type="button"
                class="px-3 py-1 rounded-lg border c-border c-surface c-ink font-semibold cursor-pointer"
                aria-label="Скопировать код приглашения"
                @click="copyCode"
              >
                Копировать
              </button>
            </div>
            <p v-if="generatedExpiry" class="c-muted">
              Действует до: {{ new Date(generatedExpiry).toLocaleString("ru-RU") }}
            </p>
            <p v-else class="c-muted">
              Без ограничения по времени
            </p>
          </div>
        </div>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <u-button color="neutral" variant="ghost" :disabled="inviteLoading" @click="inviteOpen = false">
            Закрыть
          </u-button>
          <u-button color="primary" :loading="inviteLoading" @click="handleCreateInvite">
            Создать приглашение
          </u-button>
        </div>
      </template>
    </ui-form-dialog>

    <ui-form-dialog
      :open="!!deactivateTarget"
      size="compact"
      :title="deactivateTarget ? `Деактивировать ${deactivateTarget.username}?` : 'Деактивировать?'"
      @update:open="open => { if (!open) deactivateTarget = null }"
    >
      <template #body>
        <p class="text-sm c-muted">
          Пользователь потеряет доступ к системе. Восстановление доступа через этот интерфейс недоступно.
        </p>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <u-button color="neutral" variant="ghost" :disabled="savingRoleId !== null" @click="deactivateTarget = null">
            Отмена
          </u-button>
          <u-button color="error" :loading="savingRoleId !== null" @click="confirmDeactivate">
            Деактивировать
          </u-button>
        </div>
      </template>
    </ui-form-dialog>
  </div>
</template>
