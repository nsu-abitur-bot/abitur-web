import type { components } from "#openapi"

export type RateLimitSettings = components["schemas"]["RateLimitSettings"]
export type RateLimitSettingsUpdate = components["schemas"]["RateLimitSettingsUpdate"]
export type RateLimitUsage = components["schemas"]["RateLimitUsage"]
export type UsageCounter = components["schemas"]["UsageCounter"]

export async function getRateLimitUsage(): Promise<RateLimitUsage> {
  return await apiFetch<RateLimitUsage>("/api/v1/settings/rate-limit/usage")
}

export async function getRateLimitSettings(): Promise<RateLimitSettings> {
  return await apiFetch<RateLimitSettings>("/api/v1/settings/rate-limit")
}

export async function updateRateLimitSettings(payload: RateLimitSettingsUpdate): Promise<RateLimitSettings> {
  return await apiFetch<RateLimitSettings>("/api/v1/settings/rate-limit", {
    method: "PUT",
    body: payload,
  })
}
