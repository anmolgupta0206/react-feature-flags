"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  FeatureFlagContextValue,
  FlagDefinition,
  FlagMap,
  FlagValue,
  ProviderConfig,
  UserContext,
} from "../types/index.js";
import { evaluateFlag } from "../core/evaluator.js";
import {
  deserializeFlags,
  fetchRemoteFlags,
  serializeFlags,
  startPolling,
  STORAGE_KEY,
} from "../core/remote.js";

// ─── Context ──────────────────────────────────────────────────────────────────

export const FeatureFlagContext = createContext<FeatureFlagContextValue | null>(
  null,
);

FeatureFlagContext.displayName = "FeatureFlagContext";

const EMPTY_FLAGS: FlagDefinition[] = [];
const EMPTY_OVERRIDES: Partial<FlagMap> = {};

/** Low-level hook. Throws if used outside provider. */
export function useFeatureFlagContext(): FeatureFlagContextValue {
  const ctx = useContext(FeatureFlagContext);
  if (!ctx) {
    throw new Error(
      "[react-feature-flagkit] useFeatureFlagContext must be used inside <FeatureFlagProvider>",
    );
  }
  return ctx;
}

// ─── Provider ─────────────────────────────────────────────────────────────────

export interface FeatureFlagProviderProps extends ProviderConfig {
  children: React.ReactNode;
}

export function FeatureFlagProvider({
  children,
  flags: staticFlags = EMPTY_FLAGS,
  remote,
  user: initialUser,
  overrides: initialOverrides = EMPTY_OVERRIDES,
  storage,
  debug = false,
  fallbackFlags = EMPTY_FLAGS,
}: FeatureFlagProviderProps): React.JSX.Element {
  const [flags, setFlags] = useState<FlagDefinition[]>(staticFlags);
  const [user, setUserState] = useState<UserContext | undefined>(initialUser);
  const [overrides, setOverrides] =
    useState<Partial<FlagMap>>(initialOverrides);
  const [isLoading, setIsLoading] = useState(Boolean(remote));
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [error, setError] = useState<Error | null>(null);

  // Keep static flags in sync if parent re-renders
  const prevStaticFlagsRef = useRef(staticFlags);
  useEffect(() => {
    if (prevStaticFlagsRef.current !== staticFlags) {
      prevStaticFlagsRef.current = staticFlags;
      setFlags(staticFlags);
    }
  }, [staticFlags]);

  // ─── Debug logger ─────────────────────────────────────────────────────────
  const log = useCallback(
    (...args: unknown[]) => {
      if (debug && typeof console !== "undefined") {
        console.debug("[react-feature-flagkit]", ...args);
      }
    },
    [debug],
  );

  // ─── Apply remote flags (merges with static, remote wins on conflict) ──────
  const applyRemoteFlags = useCallback(
    (remoteFlags: FlagDefinition[]) => {
      setFlags((prev) => {
        const merged = [...prev];
        for (const rf of remoteFlags) {
          const idx = merged.findIndex((f) => f.key === rf.key);
          if (idx >= 0) {
            merged[idx] = rf;
          } else {
            merged.push(rf);
          }
        }
        return merged;
      });
      setLastUpdated(Date.now());
      setError(null);
      log("Flags updated from remote:", remoteFlags.length, "flags");
    },
    [log],
  );

  // ─── Remote fetch & polling ────────────────────────────────────────────────
  const refresh = useCallback(async () => {
    if (!remote) return;
    setIsLoading(true);
    try {
      const remoteFlags = await fetchRemoteFlags(remote);
      applyRemoteFlags(remoteFlags);
      // Persist to storage
      if (storage) {
        const serialized = serializeFlags(remoteFlags);
        const result = storage.setItem(STORAGE_KEY, serialized);
        if (result instanceof Promise) await result;
      }
    } catch (err) {
      const fetchError = err instanceof Error ? err : new Error(String(err));
      setError(fetchError);
      log("Remote fetch failed:", fetchError.message);
      // Fall back to cached flags if available
      if (storage) {
        const cached = storage.getItem(STORAGE_KEY);
        const resolvedCached =
          cached instanceof Promise ? await cached : cached;
        const cachedFlags = deserializeFlags(resolvedCached);
        if (cachedFlags) {
          log("Using cached flags:", cachedFlags.length);
          applyRemoteFlags(cachedFlags);
        } else if (fallbackFlags.length > 0) {
          log("Using fallback flags:", fallbackFlags.length);
          applyRemoteFlags(fallbackFlags);
        }
      } else if (fallbackFlags.length > 0) {
        log("Using fallback flags:", fallbackFlags.length);
        applyRemoteFlags(fallbackFlags);
      }
    } finally {
      setIsLoading(false);
    }
  }, [remote, storage, fallbackFlags, applyRemoteFlags, log]);

  // Initial fetch + restore from cache
  useEffect(() => {
    if (!remote) return;

    let cancelled = false;

    const init = async () => {
      // Restore from cache first (instant)
      if (storage) {
        const cached = storage.getItem(STORAGE_KEY);
        const resolvedCached =
          cached instanceof Promise ? await cached : cached;
        const cachedFlags = deserializeFlags(resolvedCached);
        if (cachedFlags && !cancelled) {
          log("Restored from cache:", cachedFlags.length, "flags");
          applyRemoteFlags(cachedFlags);
          setIsLoading(false); // Don't block render
        }
      }

      if (!cancelled) {
        await refresh();
      }
    };

    void init();

    // Start polling
    const stopPolling = startPolling(remote, (updatedFlags) => {
      if (!cancelled) {
        applyRemoteFlags(updatedFlags);
        if (storage) {
          const serialized = serializeFlags(updatedFlags);
          const r = storage.setItem(STORAGE_KEY, serialized);
          if (r instanceof Promise) r.catch(() => {});
        }
      }
    });

    return () => {
      cancelled = true;
      stopPolling();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Evaluate ─────────────────────────────────────────────────────────────
  const evaluate = useCallback(
    <T extends FlagValue>(key: string, defaultValue: T) => {
      const result = evaluateFlag(key, defaultValue, flags, user, overrides);
      log(`evaluate("${key}") →`, result.value, `[${result.reason}]`);
      return result;
    },
    [flags, user, overrides, log],
  );

  // ─── Override management ───────────────────────────────────────────────────
  const setOverride = useCallback((key: string, value: FlagValue) => {
    setOverrides((prev) => ({ ...prev, [key]: value }));
  }, []);

  const removeOverride = useCallback((key: string) => {
    setOverrides((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const clearOverrides = useCallback(() => {
    setOverrides({});
  }, []);

  const setUser = useCallback((nextUser: UserContext | undefined) => {
    setUserState(nextUser);
  }, []);

  // ─── Context value ─────────────────────────────────────────────────────────
  const value = useMemo<FeatureFlagContextValue>(
    () => ({
      flags,
      user,
      overrides,
      isLoading,
      lastUpdated,
      error,
      evaluate,
      setOverride,
      removeOverride,
      clearOverrides,
      setUser,
      refresh,
    }),
    [
      flags,
      user,
      overrides,
      isLoading,
      lastUpdated,
      error,
      evaluate,
      setOverride,
      removeOverride,
      clearOverrides,
      setUser,
      refresh,
    ],
  );

  return (
    <FeatureFlagContext.Provider value={value}>
      {children}
    </FeatureFlagContext.Provider>
  );
}
