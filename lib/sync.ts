export interface SyncApiOptions extends RequestInit {
  retries?: number
}

export interface SyncApiResult<T = any> {
  ok: boolean
  data?: T
  error?: string
}

/**
 * Reliable fetch wrapper for database mutations:
 * - Automatically sends JSON Content-Type when body is present
 * - Sets keepalive: true for payloads < 60KB so closing/backgrounding PWA does not abort in-flight saves
 * - Retries transient network / 5xx failures
 * - Verifies HTTP status and `{ success }` JSON flag
 */
export async function syncApi<T = any>(
  url: string,
  options: SyncApiOptions = {}
): Promise<SyncApiResult<T>> {
  const { retries = 1, headers, body, keepalive, ...rest } = options
  const mergedHeaders: HeadersInit = {
    ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    ...(headers || {}),
  }

  const canKeepAlive =
    keepalive !== undefined
      ? keepalive
      : typeof body === "string"
      ? body.length < 60000
      : body === undefined

  let lastError = "Koneksi ke database terputus."

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...rest,
        headers: mergedHeaders,
        body,
        keepalive: canKeepAlive,
      })

      let parsed: any = null
      try {
        parsed = await res.json()
      } catch {
        parsed = null
      }

      if (res.ok && parsed?.success !== false) {
        return { ok: true, data: parsed }
      }

      lastError = parsed?.error || parsed?.message || `Server error (${res.status})`
      // Only retry on 5xx server/DB errors, not 4xx validation errors
      if (res.status < 500) {
        return { ok: false, error: lastError }
      }
    } catch (err: any) {
      lastError = err?.message || "Gagal terhubung ke server."
    }

    if (attempt < retries) {
      await new Promise((r) => setTimeout(r, 450))
    }
  }

  return { ok: false, error: lastError }
}
