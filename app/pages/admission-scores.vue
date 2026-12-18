<script setup lang="ts">
import type { ScoreItem } from "~/services/admission-scores"
import { getAdmissionScores, importAdmissionScore } from "~/services/admission-scores"
import { educationLevelLabel, getFaculties } from "~/services/faculties"

const { showToast } = useJournalToast()
const { data: facultiesData, status: facultiesStatus, error: facultiesError } = await useAsyncData("score-faculties", getFaculties)
const { data: scoresData, status: scoresStatus, error: scoresError, refresh } = await useAsyncData("admission-scores", getAdmissionScores)

const faculties = computed(() => facultiesData.value ?? [])
const scores = computed(() =>
  [...(scoresData.value ?? [])].sort(
    (a, b) => b.year - a.year || a.faculty_name.localeCompare(b.faculty_name) || a.program_name.localeCompare(b.program_name),
  ),
)

const scoreFilter = ref<"all" | "budget" | "paid">("all")
const search = ref("")
const showForm = ref(false)

const filteredScores = computed(() => {
  const q = search.value.trim().toLocaleLowerCase("ru")
  return scores.value.filter((s) => {
    if (scoreFilter.value !== "all" && s.form !== scoreFilter.value) {
      return false
    }
    if (!q) {
      return true
    }
    return [s.program_name, s.faculty_name, s.code ?? "", String(s.year)]
      .some(part => part.toLocaleLowerCase("ru").includes(q))
  })
})

function getYoYDelta(score: ScoreItem): { text: string, positive: boolean, negative: boolean } | null {
  if (score.passing_score === null || score.passing_score === undefined) {
    return null
  }
  const prev = scores.value.find(item =>
    item.faculty_name === score.faculty_name
    && item.program_name === score.program_name
    && (item.code ?? null) === (score.code ?? null)
    && item.form === score.form
    && item.year === score.year - 1
    && item.passing_score !== null
    && item.passing_score !== undefined,
  )
  if (!prev || prev.passing_score === null || prev.passing_score === undefined) {
    return null
  }
  const diff = score.passing_score - prev.passing_score
  return {
    text: diff > 0 ? `+${diff}` : String(diff),
    positive: diff > 0,
    negative: diff < 0,
  }
}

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

function toggleCreateForm() {
  showForm.value = !showForm.value
}

function editScore(score: ScoreItem) {
  const faculty = faculties.value.find(item => item.name === score.faculty_name)
  const matches = faculty?.programs?.filter(item => item.name === score.program_name && (item.code ?? null) === (score.code ?? null)) ?? []
  const program = matches.length === 1 ? matches[0] : undefined
  if (!faculty || !program) {
    showToast("Направление не удалось однозначно найти в справочнике")
    return
  }
  showForm.value = true
  state.faculty_id = faculty.id
  nextTick(() => {
    state.program_id = program.id
  })
  state.year = String(score.year)
  state.form = score.form
  state.passing_score = score.passing_score == null ? "" : String(score.passing_score)
  state.average_score = score.average_score == null ? "" : String(score.average_score)
  if (import.meta.client) {
    window.scrollTo({ top: 0, behavior: "smooth" })
  }
}

async function saveScore() {
  const faculty = selectedFaculty.value
  const program = selectedProgram.value
  const year = Number(state.year)
  const passingScore = Number(state.passing_score)
  const averageScore = String(state.average_score).trim() === "" ? null : Number(state.average_score)
  if (
    !faculty
    || !program
    || !/^\d{4}$/.test(String(state.year))
    || year < 1900
    || year > new Date().getFullYear()
    || !Number.isInteger(passingScore)
    || passingScore <= 0
    || (averageScore !== null && (!Number.isFinite(averageScore) || averageScore <= 0))
  ) {
    showToast("Проверьте направление, год и баллы")
    return
  }

  if (
    averageScore === null
    && scores.value.some(score =>
      score.faculty_name === faculty.name
      && score.program_name === program.name
      && (score.code ?? null) === (program.code ?? null)
      && score.year === year
      && score.form === state.form
      && score.average_score != null,
    )
  ) {
    showToast("Укажите средний балл: сохранённый средний балл можно заменить, но нельзя удалить.")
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
      showToast("Балл не сохранён: направление не удалось сопоставить со справочником")
      return
    }
    showToast(result.created ? "Балл добавлен" : "Балл обновлён")
    state.passing_score = ""
    state.average_score = ""
    showForm.value = false
    await refresh()
  } catch {
    showToast("Не удалось сохранить балл")
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <div class="j-card p-5 space-y-4 anim-stagger">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <div class="eyebrow c-brand">
          СПРАВОЧНИК ПРИЁМА
        </div>
        <h1 class="text-2xl font-bold editorial-title c-ink mt-0.5">
          Проходные баллы прошлых лет
        </h1>
      </div>

      <div class="flex flex-wrap gap-2 text-xs">
        <button
          v-for="[id, lbl] in ([['all', 'Все'], ['budget', 'Бюджет'], ['paid', 'Платное']] as const)"
          :key="id"
          type="button"
          class="px-3 py-1.5 rounded-full border c-border cursor-pointer"
          :class="scoreFilter === id ? 'c-brand-soft font-semibold' : 'c-paper c-muted'"
          @click="scoreFilter = id"
        >
          {{ lbl }}
        </button>
        <button
          type="button"
          class="px-3.5 py-1.5 rounded-full font-semibold c-brand-btn cursor-pointer"
          @click="toggleCreateForm"
        >
          {{ showForm ? "Скрыть форму" : "+ Добавить" }}
        </button>
      </div>
    </div>

    <!-- Collapsible Add / Edit Form -->
    <div v-if="showForm" class="p-4 rounded-2xl border c-border c-surface-alt space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div class="eyebrow c-brand">
            РЕДАКТИРОВАНИЕ ЗАПИСИ
          </div>
          <p class="text-xs c-muted mt-0.5">
            Выберите направление из справочника. Повторная запись для того же года и формы обновит балл.
          </p>
        </div>
      </div>

      <div v-if="facultiesStatus === 'pending'" class="text-xs c-muted py-3">
        Загружаем направления…
      </div>
      <div v-else-if="facultiesError" class="text-xs c-danger-pill p-3 rounded-xl">
        Не удалось загрузить направления.
      </div>
      <u-form v-else :state="state" class="space-y-3" @submit="saveScore">
        <div class="grid gap-3 md:grid-cols-2">
          <u-form-field label="Факультет" name="faculty_id" required>
            <u-select
              v-model="state.faculty_id"
              :items="facultyOptions"
              value-key="value"
              label-key="label"
              placeholder="Выберите факультет"
              class="w-full"
            />
          </u-form-field>
          <u-form-field label="Направление" name="program_id" required>
            <u-select
              v-model="state.program_id"
              :items="programOptions"
              value-key="value"
              label-key="label"
              placeholder="Выберите направление"
              :disabled="!state.faculty_id"
              class="w-full"
            />
          </u-form-field>
        </div>
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <u-form-field label="Год приёма" name="year" required>
            <u-input
              v-model="state.year"
              type="number"
              min="1900"
              :max="new Date().getFullYear()"
              class="w-full"
            />
          </u-form-field>
          <u-form-field label="Форма" name="form" required>
            <u-select
              v-model="state.form"
              :items="formOptions"
              value-key="value"
              label-key="label"
              class="w-full"
            />
          </u-form-field>
          <u-form-field label="Проходной балл" name="passing_score" required>
            <u-input
              v-model="state.passing_score"
              type="number"
              min="1"
              step="1"
              class="w-full"
            />
          </u-form-field>
          <u-form-field label="Средний балл" name="average_score">
            <u-input
              v-model="state.average_score"
              type="number"
              min="0"
              step="any"
              class="w-full"
            />
          </u-form-field>
        </div>
        <div class="flex justify-end gap-2">
          <button
            type="button"
            class="px-4 py-2 rounded-xl border c-border c-surface c-ink text-xs cursor-pointer"
            @click="showForm = false"
          >
            Отмена
          </button>
          <button
            type="submit"
            class="px-4 py-2 rounded-xl text-xs font-semibold c-brand-btn cursor-pointer disabled:opacity-50"
            :disabled="isSaving"
          >
            {{ isSaving ? "Сохранение…" : "Сохранить балл" }}
          </button>
        </div>
      </u-form>
    </div>

    <!-- Search Toolbar -->
    <div class="flex flex-wrap items-center gap-3">
      <input
        v-model="search"
        type="search"
        placeholder="Поиск по направлению, факультету, коду или году…"
        aria-label="Поиск проходных баллов"
        class="m-input flex-1 min-w-[220px] max-w-md px-3.5 py-2 text-xs"
      >
      <button
        type="button"
        class="px-3.5 py-2 rounded-full border c-border c-paper c-ink text-xs cursor-pointer disabled:opacity-50"
        :disabled="scoresStatus === 'pending'"
        @click="() => refresh()"
      >
        Обновить
      </button>
    </div>

    <!-- Loading / Error / Empty -->
    <div v-if="scoresStatus === 'pending' && !scores.length" class="p-6 rounded-2xl border c-border c-paper text-center text-xs c-muted">
      Загружаем баллы…
    </div>

    <div v-else-if="scoresError" class="p-6 rounded-2xl border c-border c-paper text-center space-y-3 text-xs">
      <div class="font-semibold c-ink">
        Не удалось загрузить баллы
      </div>
      <button
        type="button"
        class="px-4 py-2 rounded-full font-semibold c-brand-btn cursor-pointer"
        @click="() => refresh()"
      >
        Повторить
      </button>
    </div>

    <div v-else-if="!scores.length" class="p-6 rounded-2xl border c-border c-paper text-center text-xs c-muted">
      Баллы пока не добавлены
    </div>

    <div v-else-if="!filteredScores.length" class="p-6 rounded-2xl border c-border c-paper text-center space-y-3 text-xs">
      <div class="c-muted">
        Ничего не найдено
      </div>
      <button
        type="button"
        class="px-3.5 py-1.5 rounded-full border c-border c-surface c-ink cursor-pointer"
        @click="search = ''; scoreFilter = 'all'"
      >
        Сбросить фильтры
      </button>
    </div>

    <!-- 3-Column Magazine Score Card Grid -->
    <div v-else class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
      <div
        v-for="s in filteredScores"
        :key="`${s.faculty_name}-${s.program_name}-${s.code ?? ''}-${s.form}-${s.year}`"
        class="p-4 rounded-2xl border c-border c-paper flex flex-col justify-between gap-2.5 text-xs row-hover"
      >
        <div class="flex justify-between items-start gap-2">
          <div class="min-w-0">
            <div class="font-bold text-sm c-ink break-anywhere">
              {{ s.program_name }}
            </div>
            <div class="c-muted mt-0.5 break-anywhere">
              {{ s.faculty_name }} · {{ s.year }} г.
            </div>
            <div v-if="s.code || s.level" class="flex flex-wrap gap-1.5 mt-1.5 text-[10px]">
              <span class="px-1.5 py-0.5 rounded c-surface border c-border c-muted">
                {{ educationLevelLabel(s.level) }}
              </span>
              <span v-if="s.code" class="px-1.5 py-0.5 rounded c-brand-soft font-mono">
                {{ s.code }}
              </span>
            </div>
          </div>
          <span
            class="px-2 py-0.5 rounded-full font-semibold shrink-0"
            :class="s.form === 'budget' ? 'c-brand-soft' : 'c-surface border c-border c-muted'"
          >
            {{ s.form === "budget" ? "Бюджет" : "Платное" }}
          </span>
        </div>

        <div class="flex items-baseline justify-between gap-2 pt-2 border-t c-border">
          <div>
            <span class="text-2xl font-bold editorial-title tabular c-ink">{{ s.passing_score ?? "—" }}</span>
            <span
              v-if="getYoYDelta(s)"
              class="text-[11px] font-semibold ml-1.5 tabular"
              :class="getYoYDelta(s)!.negative ? 'c-warn-pill px-1.5 py-0.5 rounded-full' : 'c-brand'"
            >
              {{ getYoYDelta(s)!.text }}
            </span>
          </div>
          <div class="flex items-center gap-2">
            <span class="c-muted tabular">Ср: {{ s.average_score ?? "—" }}</span>
            <button
              type="button"
              class="px-2.5 py-1 rounded-lg border c-border c-surface c-ink cursor-pointer"
              @click="editScore(s)"
            >
              Изменить
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
