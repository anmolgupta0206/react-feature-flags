import type { FlagDefinition, RemoteConfig } from "../types/index.js";

const STORAGE_KEY = "rff:cache";

/**
 * Fetches flag definitions from a remote URL.
 * Handles timeout, custom headers, response transformation, and error reporting.
 */
export async function fetchRemoteFlags(config: RemoteConfig): Promise<FlagDefinition[]> {
  const { url, headers = {}, timeout = 5000, transform, onSuccess, onError } = config;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { "Content-Type": "application/json", ...headers },
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const raw: unknown = await response.json();
    const flags = transform ? transform(raw) : (raw as FlagDefinition[]);

    if (!Array.isArray(flags)) {
      throw new Error("Remote response is not an array of flag definitions");
    }

    onSuccess?.(flags);
    return flags;
  } catch (err) {
    clearTimeout(timer);
    const error = err instanceof Error ? err : new Error(String(err));
    onError?.(error);
    throw error;
  }
}

/**
 * Starts a polling loop. Returns a cleanup function.
 */
export function startPolling(
  config: RemoteConfig,
  onUpdate: (flags: FlagDefinition[]) => void
): () => void {
  const interval = config.pollingInterval ?? 0;
  if (interval <= 0) return () => {};

  const id = setInterval(async () => {
    try {
      const flags = await fetchRemoteFlags(config);
      onUpdate(flags);
    } catch {
      // Error already handled by onError callback in fetchRemoteFlags
    }
  }, interval);

  return () => clearInterval(id);
}

// ─── Cache helpers (storage-adapter-agnostic) ─────────────────────────────────

export function serializeFlags(flags: FlagDefinition[]): string {
  return JSON.stringify({ flags, ts: Date.now() });
}

export function deserializeFlags(raw: string | null): FlagDefinition[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { flags: FlagDefinition[]; ts: number };
    if (Array.isArray(parsed.flags)) return parsed.flags;
  } catch {
    // ignore malformed cache
  }
  return null;
}

export { STORAGE_KEY };
