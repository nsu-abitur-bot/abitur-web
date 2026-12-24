import type { RateLimitSettings, UsageCounter } from "~/services/rate-limits"

export const limitGroups = [
  {
    label: "Один пользователь",
    fields: [
      { key: "user_requests_per_minute", label: "Вопросов за последние 60 секунд", max: 100_000 },
      { key: "user_requests_per_day", label: "Вопросов в сутки на человека", max: 100_000 },
    ],
  },
  {
    label: "Вся система за сутки",
    fields: [
      { key: "system_requests_per_day", label: "Вопросы всех пользователей", max: 10_000_000 },
      { key: "input_tokens_per_day", label: "Входные токены генерации", max: Number.MAX_SAFE_INTEGER },
      { key: "output_tokens_per_day", label: "Выходные токены генерации", max: Number.MAX_SAFE_INTEGER },
      { key: "embedding_tokens_per_day", label: "Токены эмбеддингов", max: Number.MAX_SAFE_INTEGER },
    ],
  },
] as const satisfies readonly { label: string, fields: readonly { key: keyof RateLimitSettings, label: string, max: number }[] }[]

export type LimitDraft = Record<keyof RateLimitSettings, string>

export function validateLimits(draft: LimitDraft) {
  const values = {} as RateLimitSettings
  const errors: Partial<LimitDraft> = {}
  for (const { fields } of limitGroups) {
    for (const { key, max } of fields) {
      const raw = draft[key].trim()
      const value = Number(raw)
      if (!/^\d+$/.test(raw) || value < 1 || value > max) {
        errors[key] = `Введите целое число от 1 до ${max.toLocaleString("ru-RU")}`
      } else {
        values[key] = value
      }
    }
  }
  return { errors, payload: Object.keys(errors).length ? null : values }
}

export function usageProgress({ used, reserved, limit }: UsageCounter) {
  // Calculate before rounding, including at the largest supported limit.
  const occupied = BigInt(used) + BigInt(reserved)
  const percent = Number(occupied * 100n / BigInt(limit))
  if (percent >= 100) {
    return { percent, color: "error", label: "Лимит исчерпан" } as const
  }
  if (percent >= 80) {
    return { percent, color: "warning", label: "Почти исчерпан" } as const
  }
  return { percent, color: "success", label: "В пределах лимита" } as const
}

const novosibirsk = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Asia/Novosibirsk",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
})

export function formatLimitTime(time: string) {
  return novosibirsk.format(new Date(time))
}
