import { useCallback, useLayoutEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { getStoreVisit, type StoreVisitOut } from "@/lib/api";
import { isVisitAccessDenied } from "@/lib/salonReport";
import { useVisibleVisitRefresh } from "./useVisibleVisitRefresh";

// A salon can leave a tab open while the owner archives the pet or the QR
// expires. Recheck on resume and while visible. Never restore this response
// into the form: it can be older than the groomer's unsaved edits.
export function useSalonDraftAccess(token: string | null, visit: StoreVisitOut | null) {
  const navigate = useNavigate();
  const pending = useRef<AbortController | null>(null);
  const id = visit?.id;
  const petId = visit?.pet_id;
  const active = !!token && visit?.status === "draft";

  const check = useCallback(async () => {
    if (!token || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const close = () => navigate("/grooming/check-in", { replace: true });
    try {
      const fresh = await getStoreVisit(token, controller.signal);
      if (controller.signal.aborted) return;
      if (fresh.id !== id || fresh.pet_id !== petId) {
        close();
      } else if (fresh.status === "submitted") {
        navigate(`/grooming/check-in/complete?token=${encodeURIComponent(token)}`, { replace: true });
      } else if (fresh.status !== "draft") {
        close();
      }
    } catch (error) {
      // A connection failure is not a revocation. Keep local edits and let
      // the online event retry the read. The server checks each write.
      if (!controller.signal.aborted && isVisitAccessDenied(error)) close();
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }, [id, petId, navigate, token]);

  // Cancel the previous visit before installing the next resume listener.
  useLayoutEffect(() => () => {
    pending.current?.abort();
    pending.current = null;
  }, [active, check]);

  useVisibleVisitRefresh(active ? check : null, 60_000);
}
