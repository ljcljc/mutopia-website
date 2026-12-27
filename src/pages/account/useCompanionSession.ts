import { useCallback, useEffect, useRef, useState } from "react";
import { http } from "@/lib/http";
import { STORAGE_KEYS } from "@/lib/storageKeys";

type Status = "ready" | "checking" | "unavailable" | "ended";

// Another tab can sign out or replace the account without notifying our React store.
// A routine refresh for the same owner must not erase a draft.
export function useCompanionSession(owner: string | undefined) {
  const [status, setStatus] = useState<Status>("ready");
  const current = useRef<Status>("ready");
  const pending = useRef<AbortController | null>(null);
  const canContinue = useCallback(() => current.current === "ready", []);

  const check = useCallback(async () => {
    if (current.current === "ended") return;
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    current.current = "checking";
    setStatus("checking");
    try {
      const { data } = await http.get<{ id: string }>("/api/auth/me", {
        signal: request.signal, cache: "no-store", retry: 0, timeout: 10000,
      });
      if (request.signal.aborted) return;
      current.current = owner && data.id === owner ? "ready" : "ended";
    } catch {
      if (request.signal.aborted) return;
      current.current = "unavailable";
    }
    setStatus(current.current);
  }, [owner]);

  useEffect(() => {
    if (!owner) return;
    if (current.current === "checking") void check();

    const onStorage = (event: StorageEvent) => {
      if (event.storageArea && event.storageArea !== window.localStorage) return;
      if (event.key !== null && event.key !== STORAGE_KEYS.ACCESS_TOKEN && event.key !== STORAGE_KEYS.USER_INFO) return;
      if (event.newValue === null) {
        // Never reopen this draft, even if an earlier identity check returns later.
        pending.current?.abort();
        current.current = "ended";
        setStatus("ended");
      } else {
        void check();
      }
    };
    const onRestore = (event: PageTransitionEvent) => { if (event.persisted) void check(); };
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", onRestore);
    return () => {
      pending.current?.abort();
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", onRestore);
    };
  }, [check, owner]);

  return { status, check, canContinue };
}
