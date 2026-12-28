import { uiText } from "@/i18n/language";
import { useCallback, useEffect, useRef, useState } from "react";

interface Page<T> {
  items: T[];
  has_more?: boolean;
  next_before_id?: number | null;
}

function cursor<T extends { id: number }>(page: Page<T>) {
  const id = page.next_before_id;
  return page.has_more && id && id > 0 && Number.isSafeInteger(id) && page.items[page.items.length - 1]?.id === id ? id : null;
}

// A new first page supersedes any outstanding request. A local offer edit, on
// the other hand, must survive the arrival of an older page.
export function useHistoryPage<T extends { id: number }>(
  load: (beforeId: number) => Promise<Page<T>>,
  label: "offers" | "activity",
  initial?: Page<T>,
) {
  const [page, setPage] = useState<Page<T>>(initial ?? { items: [] });
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const request = useRef<symbol | null>(null);
  useEffect(() => () => { request.current = null; }, []);

  const replace = useCallback((next: Page<T>) => {
    request.current = null;
    setPage(next);
    setState("idle");
  }, []);

  function setItems(update: (items: T[]) => T[]) {
    setPage(current => ({ ...current, items: update(current.items) }));
  }

  const before = cursor(page);
  async function loadOlder() {
    if (!before || request.current) return;
    const ticket = Symbol();
    request.current = ticket;
    setState("loading");
    try {
      const next = await load(before);
      if (request.current !== ticket) return;
      const ids = new Set(page.items.map(item => item.id));
      const items: T[] = [];
      for (const item of next.items) {
        if (ids.has(item.id)) continue;
        items.push(item);
        ids.add(item.id);
      }
      const batch = { items, has_more: next.has_more, next_before_id: next.next_before_id };
      if (typeof batch.has_more !== "boolean" || (batch.has_more && !cursor(batch)) || (!items.length && next.items.length)) {
        throw new Error("Unexpected history page");
      }
      setPage(current => {
        const existing = new Set(current.items.map(item => item.id));
        return { ...batch, items: [...current.items, ...items.filter(item => !existing.has(item.id))] };
      });
      setState("idle");
    } catch {
      if (request.current === ticket) setState("error");
    } finally {
      if (request.current === ticket) request.current = null;
    }
  }

  const more = <>
    {(state === "error" || (page.has_more && !before)) && <p role="alert" className="rounded-lg bg-white py-2 text-sm text-red-800">{uiText("Older") + " "}{uiText(label)}{" " + uiText("could not be loaded.")}</p>}
    {before && <button type="button" onClick={loadOlder} disabled={state === "loading"}
      className="mt-2 w-full rounded-xl border border-slate-300 bg-white py-3 text-sm font-semibold text-slate-800">
      {state === "loading" ? uiText("Loading…") : (state === "error" ? (uiText("Retry older") + " ") : (uiText("Load older") + " ")) + label}
    </button>}
  </>;
  return { page, replace, setItems, more };
}
