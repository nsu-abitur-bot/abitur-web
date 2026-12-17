<script setup lang="ts">
import type { ScoreItem } from "~/services/admission-scores"
import { getAdmissionScores, importAdmissionScore } from "~/services/admission-scores"
import { educationLevelLabel, getFaculties } from "~/services/faculties"

type ScoreFormFilter = "all" | "budget" | "paid"

const toast = useToast()
const { data: facultiesData, status: facultiesStatus, error: facultiesError } = await useAsyncData("score-faculties", getFaculties)
const { data: scoresData, status: scoresStatus, error: scoresError, refresh } = await useAsyncData("admission-scores", getAdmissionScores)

const faculties = computed(() => Array.isArray(facultiesData.value) ? facultiesData.value : [])
const scores = computed(() => (Array.isArray(scoresData.value) ? [...scoresData.value] : []).sort((a, b) => b.year - a.year || a.faculty_name.localeCompare(b.faculty_name) || a.program_name.localeCompare(b.program_name)))
const formFilter = ref<ScoreFormFilter>("all")
const searchQuery = ref("")
const filterOptions: { label: string, value: ScoreFormFilter }[] = [
  { label: "Все", value: "all" },
  { label: "Бюджет", value: "budget" },
  { label: "Платное", value: "paid" },
]
const filteredScores = computed(() => {
  const query = searchQuery.value.trim().toLowerCase()
  return scores.value.filter((score) => {
    if (formFilter.value !== "all" && score.form !== formFilter.value) {
      return false
    }
    if (!query) {
      return true
    }
    return [score.program_name, score.faculty_name, score.code ?? "", String(score.year)]
      .some(field => field.toLowerCase().includes(query))
  })
})
const facultyOptions = computed(() => faculties.value.map(faculty => ({ label: faculty.name, value: faculty.id })))
const state = reactive({
  faculty_id: "",
  program_id: "",
  year: String(new Date().getFullYear() - 1) as string | number,
  form: "budget",
  passing_score: "" as string | number,
  average_score: "" as string | number,
})
const selectedFaculty = computed(() => faculties.value.find(faculty => faculty.id === state.faculty_id))
const programs = computed(() => selectedFaculty.value?.programs ?? [])
const programOptions = computed(() => programs.value.map(program => ({ label: `${program.name} (${educationLevelLabel(program.level)})`, value: program.id })))
const selectedProgram = computed(() => programs.value.find(program => program.id === state.program_id))
const isSaving = ref(false)
const formOptions = [
  { label: "Бюджет", value: "budget" },
  { label: "Платное", value: "paid" },
]

watch(() => state.faculty_id, () => {
  state.program_id = ""
})

function editScore(score: ScoreItem) {
  const faculty = faculties.value.find(item => item.name === score.faculty_name)
  const matches = faculty?.programs?.filter(item => item.name === score.program_name && (item.code ?? null) === (score.code ?? null)) ?? []
  const program = matches.length === 1 ? matches[0] : undefined
  if (!faculty || !program) {
    toast.add({ title: "Направление не удалось однозначно найти в справочнике", color: "error" })
    return
  }
  state.faculty_id = faculty.id
  nextTick(() => {
    state.program_id = program.id
  })
  state.year = String(score.year)
  state.form = score.form
  state.passing_score = score.passing_score == null ? "" : String(score.passing_score)
  state.average_score = score.average_score == null ? "" : String(score.average_score)
  window.scrollTo({ top: 0, behavior: "smooth" })
}

async function saveScore() {
  const faculty = selectedFaculty.value
  const program = selectedProgram.value
  const year = Number(state.year)
  const passingScore = Number(state.passing_score)
  const averageScore = String(state.average_score).trim() === "" ? null : Number(state.average_score)
  if (!faculty || !program || !/^\d{4}$/.test(String(state.year)) || year < 1900 || year > new Date().getFullYear() || !Number.isInteger(passingScore) || passingScore <= 0 || (averageScore !== null && (!Number.isFinite(averageScore) || averageScore <= 0))) {
    toast.add({ title: "Проверьте направление, год и баллы", color: "error" })
    return
  }

  if (averageScore === null && scores.value.some(score => score.faculty_name === faculty.name && score.program_name === program.name && (score.code ?? null) === (program.code ?? null) && score.year === year && score.form === state.form && score.average_score != null)) {
    toast.add({ title: "Укажите средний балл", description: "Сохранённый средний балл можно заменить, но нельзя удалить.", color: "error" })
    return
  }

  isSaving.value = true
  try {
    const result = await importAdmissionScore({
      faculty_name: faculty.name,
      program_name: program.name,
      code: program.code,
      level: program.level,
      year,
      form: state.form,
      passing_score: passingScore,
      average_score: averageScore,
    })
    if (result.skipped > 0 || result.created + result.updated === 0) {
      toast.add({ title: "Балл не сохранён", description: "Направление не удалось сопоставить со справочником", color: "error" })
      return
    }
    toast.add({ title: result.created ? "Балл добавлен" : "Балл обновлён", color: "success" })
    state.passing_score = ""
    state.average_score = ""
    await refresh()
  } catch {
    toast.add({ title: "Не удалось сохранить балл", color: "error" })
  } finally {
    isSaving.value = false
  }
}
function resetFilters() {
  formFilter.value = "all"
  searchQuery.value = ""
}
</script>

<template lang="pug">
ui-page(title="Проходные баллы прошлых лет" eyebrow="Справочник приёма")
  div(class="space-y-4")
    ui-box(title="Добавить или обновить балл" eyebrow="Редактирование")
      p(class="text-sm admin-muted mb-4") Выберите направление из справочника. Повторная запись для того же года и формы обновит балл.
      ui-empty-state(v-if="facultiesStatus === 'pending'" kind="loading" title="Загружаем направления…")
      ui-empty-state(v-else-if="facultiesError" kind="error" title="Не удалось загрузить направления.")
      u-form(v-else :state="state" class="space-y-4" @submit="saveScore")
        div(class="grid gap-3 md:grid-cols-2")
          u-form-field(label="Факультет" name="faculty_id" required)
            u-select(v-model="state.faculty_id" :items="facultyOptions" value-key="value" label-key="label" placeholder="Выберите факультет" class="w-full")
          u-form-field(label="Направление" name="program_id" required)
            u-select(v-model="state.program_id" :items="programOptions" value-key="value" label-key="label" placeholder="Выберите направление" :disabled="!state.faculty_id" class="w-full")
        div(class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4")
          u-form-field(label="Год приёма" name="year" required)
            u-input(v-model="state.year" type="number" min="1900" :max="new Date().getFullYear()" class="w-full")
          u-form-field(label="Форма" name="form" required)
            u-select(v-model="state.form" :items="formOptions" value-key="value" label-key="label" class="w-full")
          u-form-field(label="Проходной балл" name="passing_score" required)
            u-input(v-model="state.passing_score" type="number" min="1" step="1" class="w-full")
          u-form-field(label="Средний балл" name="average_score")
            u-input(v-model="state.average_score" type="number" min="0" step="any" class="w-full")
        div(class="flex justify-end")
          u-button(type="submit" color="primary" :loading="isSaving") Сохранить балл

    section.admin-panel(class="space-y-4")
      div(class="flex flex-wrap items-center justify-between gap-3")
        div
          p.admin-eyebrow Архив баллов
          h2(class="text-lg font-bold tracking-[-0.03em] mt-0.5") Сохранённые баллы
        div(class="flex flex-wrap items-center gap-2")
          button.admin-pill-filter(
            v-for="opt in filterOptions"
            :key="opt.value"
            type="button"
            :class="{ 'is-active': formFilter === opt.value }"
            @click="formFilter = opt.value"
          ) {{ opt.label }}
          u-input(
            v-model="searchQuery"
            icon="i-lucide-search"
            placeholder="Поиск направления…"
            aria-label="Поиск по баллам"
            class="w-full sm:w-56"
          )

      ui-empty-state(v-if="scoresStatus === 'pending'" kind="loading" title="Загружаем баллы…")
      ui-empty-state(v-else-if="scoresError" kind="error" title="Не удалось загрузить баллы.")
        u-button(variant="outline" @click="() => refresh()") Повторить
      ui-empty-state(v-else-if="scores.length === 0" title="Баллы пока не добавлены.")
      ui-empty-state(v-else-if="filteredScores.length === 0" kind="no-results" title="Ничего не найдено")
        u-button(color="neutral" variant="outline" @click="resetFilters") Сбросить фильтры
      div(v-else class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3")
        article.admin-sage-card(
          v-for="score in filteredScores"
          :key="`${score.faculty_name}-${score.program_name}-${score.code ?? ''}-${score.year}-${score.form}`"
          class="flex flex-col justify-between gap-3"
        )
          div(class="flex items-start justify-between gap-2")
            div(class="min-w-0")
              h3(class="font-bold text-sm leading-snug break-words") {{ score.program_name }}
              p(class="text-xs admin-muted mt-0.5 break-words") {{ score.faculty_name }}
              p(v-if="score.code" class="text-[11px] admin-mono-code mt-1") {{ score.code }}
            span(
              class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0"
              :class="score.form === 'budget' ? 'admin-pill-brand' : 'border border-[var(--admin-rule)] bg-[var(--admin-panel)] admin-muted'"
            ) {{ score.form === "budget" ? "Бюджет" : "Платное" }}
          div(class="flex items-end justify-between gap-2 pt-2.5 border-t border-[var(--admin-rule)]")
            div(class="flex items-baseline gap-2 min-w-0")
              span.admin-kpi-value {{ score.passing_score ?? "—" }}
              span(class="px-2 py-0.5 rounded-full text-[11px] font-semibold admin-muted border border-[var(--admin-rule)] bg-[var(--admin-panel)] tabular-nums") {{ score.year }}
            div(class="flex items-center gap-2 shrink-0")
              span(class="text-xs admin-muted tabular-nums") Ср: {{ score.average_score ?? "—" }}
              u-button(size="xs" variant="ghost" @click="editScore(score)") Изменить
</template>
