<script setup lang="ts">
import type { EducationLevel, FacultyItem } from "~/services/faculties"
import {
  createProgram,
  deleteFaculty,
  EDUCATION_LEVELS,
  updateFaculty,
} from "~/services/faculties"

const props = defineProps<{
  faculty: FacultyItem
}>()

const emit = defineEmits<{
  (e: "changed"): void
}>()

const programs = computed(() => props.faculty.programs ?? [])

function programsLabel(count: number): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) {
    return "программа"
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) {
    return "программы"
  }
  return "программ"
}

const toast = useToast()

const isEditing = ref(false)
const isSavingFaculty = ref(false)

const facultyState = reactive({
  name: props.faculty.name,
  aliases: (props.faculty.aliases ?? []).join(", "),
  is_active: props.faculty.is_active,
})

const startEdit = () => {
  facultyState.name = props.faculty.name
  facultyState.aliases = (props.faculty.aliases ?? []).join(", ")
  facultyState.is_active = props.faculty.is_active
  isEditing.value = true
}

const parseAliases = (value: string): string[] =>
  value
    .split(",")
    .map(a => a.trim())
    .filter(Boolean)

const onSaveFaculty = async () => {
  const name = facultyState.name.trim()
  if (!name || isSavingFaculty.value) {
    return
  }
  isSavingFaculty.value = true
  try {
    await updateFaculty(props.faculty.id, {
      name,
      aliases: parseAliases(facultyState.aliases),
      is_active: facultyState.is_active,
    })
    toast.add({ title: "Факультет обновлён", color: "success" })
    isEditing.value = false
    emit("changed")
  } catch {
    toast.add({
      title: "Ошибка",
      description: "Не удалось обновить факультет",
      color: "error",
    })
  } finally {
    isSavingFaculty.value = false
  }
}

const onDeleteFaculty = async () => {
  try {
    await deleteFaculty(props.faculty.id)
    toast.add({ title: "Факультет удалён", color: "success" })
    emit("changed")
  } catch {
    toast.add({
      title: "Ошибка",
      description: "Не удалось удалить факультет",
      color: "error",
    })
  }
}

// --- Добавление направления ---
const isAddingProgram = ref(false)
const isSavingProgram = ref(false)
const programState = reactive({
  name: "",
  code: "",
  level: "bachelor" as EducationLevel,
})

const resetProgramForm = () => {
  programState.name = ""
  programState.code = ""
  programState.level = "bachelor"
}

const onCreateProgram = async () => {
  const name = programState.name.trim()
  if (!name || isSavingProgram.value) {
    return
  }
  isSavingProgram.value = true
  try {
    await createProgram(props.faculty.id, {
      name,
      code: programState.code.trim() || null,
      level: programState.level,
      is_active: true,
    })
    toast.add({ title: "Направление добавлено", color: "success" })
    resetProgramForm()
    isAddingProgram.value = false
    emit("changed")
  } catch {
    toast.add({
      title: "Ошибка",
      description: "Не удалось добавить направление",
      color: "error",
    })
  } finally {
    isSavingProgram.value = false
  }
}
</script>

<template lang="pug">
article(class="admin-panel p-5 flex flex-col gap-3" :class="{ 'opacity-70': !faculty.is_active }")
  ui-form-dialog(v-model:open="isEditing" title="Редактирование факультета")
    template(#body)
      u-form(:state="facultyState" class="space-y-3" @submit="onSaveFaculty")
        div(class="flex flex-wrap items-end gap-3")
          u-form-field(label="Название факультета" name="name" required class="flex-1 min-w-56")
            u-input(v-model="facultyState.name" class="w-full")
          u-form-field(label="Аббревиатуры (через запятую)" name="aliases" class="flex-1 min-w-48")
            u-input(v-model="facultyState.aliases" placeholder="ФИТ, Факультет ИТ" class="w-full")
        div.admin-modal-form-actions(class="flex items-center justify-between gap-3")
          div(class="flex items-center gap-2")
            u-switch(v-model="facultyState.is_active")
            span(class="text-xs admin-muted") Активен
          div(class="flex gap-2")
            u-button(color="neutral" variant="soft" :disabled="isSavingFaculty" @click="isEditing = false") Отмена
            u-button(type="submit" color="primary" :loading="isSavingFaculty") Сохранить

  div(class="flex items-start justify-between gap-2")
    div(class="flex-1 min-w-0")
      p.admin-eyebrow {{ programs.length }} {{ programsLabel(programs.length) }}
      h3(class="font-bold text-base leading-snug mt-1 break-words") {{ faculty.name }}
      div(v-if="!faculty.is_active || faculty.aliases?.length" class="flex flex-wrap gap-1.5 mt-2")
        span(v-if="!faculty.is_active" class="px-2 py-0.5 rounded-full text-[11px] font-semibold admin-pill-warn") Выключен
        span(
          v-for="alias in faculty.aliases"
          :key="alias"
          class="px-2 py-0.5 rounded-full text-[11px] admin-pill-brand admin-mono-code"
        ) {{ alias }}
    div(class="flex gap-1 shrink-0")
      u-button(aria-label="Редактировать" icon="i-heroicons-pencil-square" color="neutral" variant="ghost" size="sm" @click="startEdit")
      u-modal(
        title="Удаление факультета"
        description="Факультет будет удалён вместе со всеми его направлениями. Это действие нельзя отменить."
      )
        u-button(aria-label="Удалить" icon="i-heroicons-trash" color="error" variant="ghost" size="sm")
        template(#footer="{ close }")
          div(class="flex justify-end gap-2 w-full")
            u-button(color="neutral" variant="ghost" @click="close") Отмена
            u-button(color="error" @click="onDeleteFaculty(); close()") Удалить

  div(class="space-y-2 pt-3 border-t border-[var(--admin-rule)]")
    div(class="flex items-center justify-between gap-2")
      span(class="text-xs font-medium admin-muted") Направления подготовки
      u-button(
        icon="i-heroicons-plus"
        color="primary"
        variant="soft"
        size="xs"
        @click="isAddingProgram = true"
      ) Добавить направление

    ui-empty-state(v-if="!programs.length && !isAddingProgram" title="Направлений пока нет")

    div(v-else class="space-y-1.5")
      faculties-program-row(
        v-for="program in programs"
        :key="program.id"
        :program="program"
        @changed="emit('changed')"
      )

    ui-form-dialog(v-model:open="isAddingProgram" title="Новое направление")
      template(#body)
        u-form(:state="programState" class="space-y-3" @submit="onCreateProgram")
          div(class="flex flex-wrap items-end gap-3")
            u-form-field(label="Название" name="name" required class="flex-1 min-w-48")
              u-input(v-model="programState.name" placeholder="Например: Программная инженерия" class="w-full")
            u-form-field(label="Код" name="code" class="w-32")
              u-input(v-model="programState.code" placeholder="09.03.04" class="w-full")
            u-form-field(label="Уровень" name="level" class="w-44")
              u-select(v-model="programState.level" :items="EDUCATION_LEVELS" value-key="value" label-key="label" class="w-full")
          div.admin-modal-form-actions(class="flex justify-end gap-2")
            u-button(color="neutral" variant="soft" :disabled="isSavingProgram" @click="isAddingProgram = false") Отмена
            u-button(type="submit" color="primary" :loading="isSavingProgram") Добавить
</template>
