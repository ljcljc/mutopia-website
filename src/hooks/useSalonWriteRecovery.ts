import { useCallback, useEffect, useState } from "react";
import { getStoreVisit, type StoreVisitOut } from "@/lib/api";
import { useVisibleVisitRefresh } from "./useVisibleVisitRefresh";

// A lost reply does not tell us whether the write was committed. Until a
// fresh read resolves that uncertainty, keep the draft and block new writes.
type PendingRead = {
  visit: StoreVisitOut;
  onRead: (current: StoreVisitOut) => void;
};
export function useSalonWriteRecovery(token: string | null, onClosed: (error: unknown) => boolean) {
  const [pending, setPending] = useState<PendingRead | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!pending || failed || !token) return;
    const controller = new AbortController();
    const { visit, onRead } = pending;
    getStoreVisit(token, controller.signal).then((current) => {
      if (controller.signal.aborted) return;
      if (current.id !== visit.id || current.pet_id !== visit.pet_id ||
          !["draft", "submitted"].includes(current.status) || !Array.isArray(current.photos)) {
        setFailed(true);
        return;
      }
      onRead(current);
      setPending(null);
    }).catch((error) => {
      if (controller.signal.aborted) return;
      if (onClosed(error)) setPending(null);
      else setFailed(true);
    });
    return () => controller.abort();
  }, [pending, failed, token, onClosed]);

  const retry = useCallback(() => setFailed(false), []);
  useVisibleVisitRefresh(failed ? retry : null, null);

  return {
    checking: !!pending,
    failed,
    retry,
    check: (visit: StoreVisitOut, onRead: PendingRead["onRead"]) => {
      setPending({ visit, onRead });
      setFailed(false);
    },
  };
}
