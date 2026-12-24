import { describe, expect, it } from "vitest"

import { formatLimitTime, usageProgress, validateLimits } from "./rate-limits"

const draft = {
  system_requests_per_day: "50",
  user_requests_per_day: "5",
  user_requests_per_minute: "2",
  input_tokens_per_day: "400000",
  output_tokens_per_day: "20000",
  embedding_tokens_per_day: "20000",
}

describe("rate limits", () => {
  it("submits all six validated integers", () => {
    expect(validateLimits(draft).payload).toEqual({
      system_requests_per_day: 50,
      user_requests_per_day: 5,
      user_requests_per_minute: 2,
      input_tokens_per_day: 400000,
      output_tokens_per_day: 20000,
      embedding_tokens_per_day: 20000,
    })
  })

  it.each(["", " ", "0", "-1", "3.5", "1e2", "abc", "100001"])("rejects %j without clamping", (value) => {
    const { payload, errors } = validateLimits({ ...draft, user_requests_per_minute: value })
    expect(payload).toBeNull()
    expect(errors.user_requests_per_minute).toBeTruthy()
  })

  it("accepts the boundaries and rejects overflows", () => {
    const maximums = {
      ...draft,
      system_requests_per_day: "10000000",
      user_requests_per_day: "100000",
      user_requests_per_minute: "1",
      input_tokens_per_day: String(Number.MAX_SAFE_INTEGER),
    }
    expect(validateLimits(maximums).payload).not.toBeNull()
    const { errors } = validateLimits({
      ...maximums,
      system_requests_per_day: "10000001",
      user_requests_per_day: "100001",
      input_tokens_per_day: "9007199254740992",
    })
    expect(Object.keys(errors).sort()).toEqual(["input_tokens_per_day", "system_requests_per_day", "user_requests_per_day"])
  })

  it.each([
    [0, 0, 0, "success"],
    [790, 0, 79, "success"],
    [799, 0, 79, "success"],
    [790, 10, 80, "warning"],
    [999, 0, 99, "warning"],
    [800, 200, 100, "error"],
    [1200, 30, 123, "error"],
  ] as const)("counts usage %i and reserve %i", (used, reserved, percent, color) => {
    expect(usageProgress({ used, reserved, limit: 1000, remaining: Math.max(0, 1000 - used - reserved) })).toMatchObject({ percent, color })
  })

  it("does not round up at the maximum safe limit", () => {
    const limit = Number.MAX_SAFE_INTEGER
    expect(usageProgress({ used: limit - 1, reserved: 0, limit, remaining: 1 }).percent).toBe(99)
  })

  it("displays UTC midnight in Novosibirsk regardless of the browser location", () => {
    expect(formatLimitTime("2026-12-25T00:00:00Z")).toMatch(/25.*07:00/)
  })
})
