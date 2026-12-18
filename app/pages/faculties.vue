<script setup lang="ts">
import type { EducationLevel, FacultyItem, ProgramItem } from "~/services/faculties"
import {
  createFaculty,
  createProgram,
  deleteFaculty,
  deleteProgram,
  EDUCATION_LEVELS,
  educationLevelLabel,
  getFaculties,
  updateFaculty,
  updateProgram,
} from "~/services/faculties"

const { showToast } = useJournalToast()
const { data, status, error, refresh } = await useAsyncData("faculties", getFaculties)

const faculties = computed(() => data.value ?? [])

function parseAliases(value: string): string[] {
  return value
    .split(",")
    .map(a => a.trim())
    .filter(Boolean)
}

function programsCountLabel(count: number): string {
  const mod100 = count % 100
  const mod10 = count % 10
  if (mod100 >= 11 && mod100 <= 14) {
    return `${count} НАПРАВЛЕНИЙ`
  }
  if (mod10 === 1) {
    return `${count} НАПРАВЛЕНИЕ`
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return `${count} НАПРАВЛЕНИЯ`
  }
  return `${count} НАПРАВЛЕНИЙ`
}

// --- Faculty create / edit ---
const showFacultyModal = ref(false)
const editingFaculty = ref<FacultyItem | null>(null)
const isSavingFaculty = ref(false)
const facultyState = reactive({
  name: "",
  aliases: "",
  is_active: true,
})

function openCreateFaculty() {
  editingFaculty.value = null
  facultyState.name = ""
  facultyState.aliases = ""
  facultyState.is_active = true
  showFacultyModal.value = true
}

function openEditFaculty(faculty: FacultyItem) {
  editingFaculty.value = faculty
  facultyState.name = faculty.name
  facultyState.aliases = (faculty.aliases ?? []).join(", ")
  facultyState.is_active = faculty.is_active
  showFacultyModal.value = true
}

async function saveFaculty() {
  const name = facultyState.name.trim()
  if (!name || isSavingFaculty.value) {
    return
  }
  isSavingFaculty.value = true
  try {
    if (editingFaculty.value) {
      await updateFaculty(editingFaculty.value.id, {
        name,
        aliases: parseAliases(facultyState.aliases),
        is_active: facultyState.is_active,
      })
      showToast("Факультет обновлён")
    } else {
      await createFaculty({
        name,
        aliases: parseAliases(facultyState.aliases),
        is_active: facultyState.is_active,
      })
      showToast("Факультет добавлен")
    }
    showFacultyModal.value = false
    await refresh()
  } catch {
    showToast(editingFaculty.value ? "Не удалось обновить факультет" : "Не удалось добавить факультет")
  } finally {
    isSavingFaculty.value = false
  }
}

// --- Faculty delete ---
const deletingFaculty = ref<FacultyItem | null>(null)
const isDeletingFaculty = ref(false)

async function confirmDeleteFaculty() {
  const faculty = deletingFaculty.value
  if (!faculty || isDeletingFaculty.value) {
    return
  }
  isDeletingFaculty.value = true
  try {
    await deleteFaculty(faculty.id)
    deletingFaculty.value = null
    showToast("Факультет удалён")
    await refresh()
  } catch {
    showToast("Не удалось удалить факультет")
  } finally {
    isDeletingFaculty.value = false
  }
}

// --- Program create / edit ---
const showProgramModal = ref(false)
const targetFacultyId = ref<string | null>(null)
const editingProgram = ref<ProgramItem | null>(null)
const isSavingProgram = ref(false)
const programState = reactive({
  name: "",
  code: "",
  level: "bachelor" as EducationLevel,
  is_active: true,
})

function openCreateProgram(faculty: FacultyItem) {
  editingProgram.value = null
  targetFacultyId.value = faculty.id
  programState.name = ""
  programState.code = ""
  programState.level = "bachelor"
  programState.is_active = true
  showProgramModal.value = true
}

function openEditProgram(program: ProgramItem) {
  editingProgram.value = program
  targetFacultyId.value = program.faculty_id
  programState.name = program.name
  programState.code = program.code ?? ""
  programState.level = program.level
  programState.is_active = program.is_active
  showProgramModal.value = true
}

async function saveProgram() {
  const name = programState.name.trim()
  if (!name || isSavingProgram.value) {
    return
  }
  isSavingProgram.value = true
  try {
    if (editingProgram.value) {
      await updateProgram(editingProgram.value.id, {
        name,
        code: programState.code.trim() || null,
        level: programState.level,
        is_active: programState.is_active,
      })
      showToast("Направление обновлено")
    } else if (targetFacultyId.value) {
      await createProgram(targetFacultyId.value, {
        name,
        code: programState.code.trim() || null,
        level: programState.level,
        is_active: true,
      })
      showToast("Направление добавлено")
    }
    showProgramModal.value = false
    await refresh()
  } catch {
    showToast(editingProgram.value ? "Не удалось обновить направление" : "Не удалось добавить направление")
  } finally {
    isSavingProgram.value = false
  }
}

// --- Program delete ---
const deletingProgram = ref<ProgramItem | null>(null)
const isDeletingProgram = ref(false)

async function confirmDeleteProgram() {
  const program = deletingProgram.value
  if (!program || isDeletingProgram.value) {
    return
  }
  isDeletingProgram.value = true
  try {
    await deleteProgram(program.id)
    deletingProgram.value = null
    showToast("Направление удалено")
    await refresh()
  } catch {
    showToast("Не удалось удалить направление")
  } finally {
    isDeletingProgram.value = false
  }
}
</script>

<template>
  <div class="space-y-4 anim-stagger">
    <!-- Header card -->
    <div class="j-card p-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <div class="eyebrow c-brand">
          СПРАВОЧНИК ПРИЁМА
        </div>
        <h1 class="text-2xl font-bold editorial-title c-ink mt-0.5">
          Факультеты и направления
        </h1>
      </div>

      <div class="flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          class="px-3.5 py-2 rounded-full border c-border c-paper c-ink font-medium cursor-pointer disabled:opacity-50"
          :disabled="status === 'pending'"
          @click="() => refresh()"
        >
          Обновить
        </button>
        <button
          type="button"
          class="px-4 py-2 rounded-full text-xs font-semibold c-brand-btn cursor-pointer"
          @click="openCreateFaculty"
        >
          + Добавить факультет
        </button>
      </div>
    </div>

    <!-- Loading / Error / Empty -->
    <div v-if="status === 'pending' && !faculties.length" class="j-card p-6 text-center text-xs c-muted">
      Загрузка факультетов…
    </div>

    <div v-else-if="error" class="j-card p-6 text-center space-y-3 text-xs">
      <div class="font-semibold c-ink">
        Не удалось загрузить факультеты
      </div>
      <button
        type="button"
        class="px-4 py-2 rounded-full font-semibold c-brand-btn cursor-pointer"
        @click="() => refresh()"
      >
        Повторить
      </button>
    </div>

    <div v-else-if="!faculties.length" class="j-card p-6 text-center text-xs c-muted">
      Факультетов пока нет
    </div>

    <!-- 3-Column Magazine Faculty Cards -->
    <div v-else class="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div
        v-for="f in faculties"
        :key="f.id"
        class="j-card p-5 space-y-3 flex flex-col justify-between"
        :class="{ 'opacity-70': !f.is_active }"
      >
        <div class="space-y-3">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="eyebrow c-brand">{{ programsCountLabel((f.programs ?? []).length) }}</span>
                <span v-if="!f.is_active" class="px-2 py-0.5 rounded-full text-[10px] font-semibold c-warn-pill">
                  Выключен
                </span>
              </div>
              <h2 class="font-bold text-base c-ink leading-snug mt-1 break-anywhere">
                {{ f.name }}
              </h2>
            </div>

            <div class="flex items-center gap-1 shrink-0 text-[11px]">
              <button
                type="button"
                aria-label="Редактировать факультет"
                class="px-2 py-1 rounded-lg border c-border c-paper c-ink cursor-pointer"
                @click="openEditFaculty(f)"
              >
                Изменить
              </button>
              <button
                type="button"
                aria-label="Удалить факультет"
                class="px-2 py-1 rounded-lg border c-border c-danger-pill font-semibold cursor-pointer"
                @click="deletingFaculty = f"
              >
                Удалить
              </button>
            </div>
          </div>

          <div v-if="f.aliases?.length" class="flex flex-wrap gap-1.5">
            <span
              v-for="alias in f.aliases"
              :key="alias"
              class="px-2 py-0.5 rounded-full font-mono text-[11px] font-semibold c-brand-soft"
            >
              {{ alias }}
            </span>
          </div>

          <div class="space-y-1.5 pt-2 border-t c-border text-xs">
            <div v-if="!(f.programs ?? []).length" class="p-2.5 rounded-xl c-paper c-muted text-center">
              Направлений пока нет
            </div>
            <div
              v-for="p in (f.programs ?? [])"
              :key="p.id"
              class="p-2.5 rounded-xl c-paper border c-border flex items-start justify-between gap-2 row-hover"
              :class="{ 'opacity-60': !p.is_active }"
            >
              <div class="min-w-0">
                <div class="font-medium c-ink break-anywhere">
                  {{ p.name }}
                </div>
                <div class="flex flex-wrap items-center gap-1.5 mt-1 text-[10px]">
                  <span class="px-1.5 py-0.5 rounded c-surface border c-border c-muted">
                    {{ educationLevelLabel(p.level) }}
                  </span>
                  <span v-if="p.code" class="px-1.5 py-0.5 rounded c-brand-soft font-mono">
                    {{ p.code }}
                  </span>
                  <span v-if="!p.is_active" class="px-1.5 py-0.5 rounded c-warn-pill font-semibold">
                    Выключено
                  </span>
                </div>
              </div>

              <div class="flex items-center gap-1 shrink-0 text-[11px]">
                <button
                  type="button"
                  aria-label="Редактировать"
                  class="px-2 py-0.5 rounded-lg border c-border c-surface c-ink cursor-pointer"
                  @click="openEditProgram(p)"
                >
                  Изменить
                </button>
                <button
                  type="button"
                  aria-label="Удалить направление"
                  class="px-2 py-0.5 rounded-lg border c-border c-danger-pill font-semibold cursor-pointer"
                  @click="deletingProgram = p"
                >
                  ×
                </button>
              </div>
            </div>
          </div>
        </div>

        <button
          type="button"
          class="w-full py-2 rounded-xl border c-border c-paper c-ink text-xs font-semibold cursor-pointer row-hover"
          @click="openCreateProgram(f)"
        >
          Добавить направление
        </button>
      </div>
    </div>

    <!-- Faculty Create / Edit Modal -->
    <ui-form-dialog v-model:open="showFacultyModal" :title="editingFaculty ? 'Редактирование факультета' : 'Новый факультет'">
      <template #body>
        <u-form :state="facultyState" class="space-y-3" @submit="saveFaculty">
          <div class="flex flex-wrap items-end gap-3">
            <u-form-field label="Название факультета" name="name" required class="flex-1 min-w-56">
              <u-input v-model="facultyState.name" placeholder="Например: Факультет информационных технологий" class="w-full" />
            </u-form-field>
            <u-form-field label="Аббревиатуры (через запятую)" name="aliases" class="flex-1 min-w-48">
              <u-input v-model="facultyState.aliases" placeholder="ФИТ, Факультет ИТ" class="w-full" />
            </u-form-field>
          </div>
          <div class="admin-modal-form-actions flex items-center justify-between gap-3">
            <div class="flex items-center gap-2">
              <u-switch v-model="facultyState.is_active" />
              <span class="text-xs c-muted">Активен</span>
            </div>
            <div class="flex gap-2">
              <u-button color="neutral" variant="soft" :disabled="isSavingFaculty" @click="showFacultyModal = false">
                Отмена
              </u-button>
              <u-button type="submit" color="primary" :loading="isSavingFaculty">
                {{ editingFaculty ? "Сохранить" : "Добавить факультет" }}
              </u-button>
            </div>
          </div>
        </u-form>
      </template>
    </ui-form-dialog>

    <!-- Program Create / Edit Modal -->
    <ui-form-dialog v-model:open="showProgramModal" :title="editingProgram ? 'Редактирование направления' : 'Новое направление'">
      <template #body>
        <u-form :state="programState" class="space-y-3" @submit="saveProgram">
          <div class="flex flex-wrap items-end gap-3">
            <u-form-field label="Название" name="name" required class="flex-1 min-w-48">
              <u-input v-model="programState.name" placeholder="Например: Программная инженерия" class="w-full" />
            </u-form-field>
            <u-form-field label="Код" name="code" class="w-32">
              <u-input v-model="programState.code" placeholder="09.03.04" class="w-full" />
            </u-form-field>
            <u-form-field label="Уровень" name="level" class="w-44">
              <u-select
                v-model="programState.level"
                :items="EDUCATION_LEVELS"
                value-key="value"
                label-key="label"
                class="w-full"
              />
            </u-form-field>
          </div>
          <div class="admin-modal-form-actions flex items-center justify-between gap-3">
            <div v-if="editingProgram" class="flex items-center gap-2">
              <u-switch v-model="programState.is_active" />
              <span class="text-xs c-muted">Активно</span>
            </div>
            <div v-else />
            <div class="flex gap-2">
              <u-button color="neutral" variant="soft" :disabled="isSavingProgram" @click="showProgramModal = false">
                Отмена
              </u-button>
              <u-button type="submit" color="primary" :loading="isSavingProgram">
                {{ editingProgram ? "Сохранить" : "Добавить" }}
              </u-button>
            </div>
          </div>
        </u-form>
      </template>
    </ui-form-dialog>

    <!-- Delete Faculty Modal -->
    <ui-form-dialog
      :open="deletingFaculty !== null"
      title="Удаление факультета"
      size="compact"
      @update:open="(val: boolean) => { if (!val) deletingFaculty = null }"
    >
      <template #body>
        <p class="text-xs c-muted break-anywhere">
          Факультет «{{ deletingFaculty?.name }}» будет удалён вместе со всеми его направлениями. Это действие нельзя отменить.
        </p>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <button
            type="button"
            class="px-3.5 py-1.5 rounded-xl border c-border c-surface c-ink text-xs cursor-pointer"
            :disabled="isDeletingFaculty"
            @click="deletingFaculty = null"
          >
            Отмена
          </button>
          <button
            type="button"
            class="px-3.5 py-1.5 rounded-xl c-danger-pill text-xs font-semibold cursor-pointer disabled:opacity-50"
            :disabled="isDeletingFaculty"
            @click="confirmDeleteFaculty"
          >
            {{ isDeletingFaculty ? "Удаление…" : "Удалить" }}
          </button>
        </div>
      </template>
    </ui-form-dialog>

    <!-- Delete Program Modal -->
    <ui-form-dialog
      :open="deletingProgram !== null"
      title="Удаление направления"
      size="compact"
      @update:open="(val: boolean) => { if (!val) deletingProgram = null }"
    >
      <template #body>
        <p class="text-xs c-muted break-anywhere">
          Направление «{{ deletingProgram?.name }}» будет удалено. Это действие нельзя отменить.
        </p>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <button
            type="button"
            class="px-3.5 py-1.5 rounded-xl border c-border c-surface c-ink text-xs cursor-pointer"
            :disabled="isDeletingProgram"
            @click="deletingProgram = null"
          >
            Отмена
          </button>
          <button
            type="button"
            class="px-3.5 py-1.5 rounded-xl c-danger-pill text-xs font-semibold cursor-pointer disabled:opacity-50"
            :disabled="isDeletingProgram"
            @click="confirmDeleteProgram"
          >
            {{ isDeletingProgram ? "Удаление…" : "Удалить" }}
          </button>
        </div>
      </template>
    </ui-form-dialog>
  </div>
</template>
