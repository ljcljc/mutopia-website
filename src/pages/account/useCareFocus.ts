import { uiText } from "@/i18n/language";
import { useEffect, useRef, useState } from "react";
import { getPetCareGoals, savePetCareGoals, type PetCareGoalKey, type PetCareGoalsOut } from "@/lib/api";

type Focus = Pick<PetCareGoalsOut, "goal_keys" | "notes">;
type Phase = "loading" | "ready" | "saving" | "load-failed" | "compare" | "compare-failed";

function matches(first: Focus, second: Focus) {
  return first.notes.trim() === second.notes.trim()
    && first.goal_keys.length === second.goal_keys.length
    && first.goal_keys.every(key => second.goal_keys.includes(key));
}

function checked(value: PetCareGoalsOut, petId: number) {
  if (value.pet_id !== petId || !Array.isArray(value.goal_keys) || typeof value.notes !== "string"
    || (value.updated_at !== null && (typeof value.updated_at !== "string" || !value.updated_at))) {
    throw new Error("Could not verify the saved care focus.");
  }
  return value;
}

// PetSession is keyed by account and pet. Keep unsaved edits when the drawer closes.
export function useCareFocus(petId: number | null, preview: boolean) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [baseline, setBaseline] = useState<PetCareGoalsOut>();
  const [keys, setKeys] = useState<PetCareGoalKey[]>([]);
  const [notes, setNotes] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const busy = useRef(false);
  const session = useRef<AbortController | null>(null);

  function accept(value: PetCareGoalsOut) {
    setBaseline(value);
    setKeys(value.goal_keys);
    setNotes(value.notes);
    setPhase("ready");
    setError("");
  }

  useEffect(() => {
    if (!petId) return;
    if (preview) {
      setKeys(["daily_routine", "activity", "coat_care"]);
      setPhase("ready");
      return;
    }
    const controller = new AbortController();
    session.current = controller;
    getPetCareGoals(petId, controller.signal)
      .then(value => {
        if (!controller.signal.aborted) accept(checked(value, petId));
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setPhase("load-failed");
        setError(uiText("We couldn’t load this pet’s care focus. Try again before editing."));
      });
    return () => controller.abort();
  }, [petId, preview, attempt]);

  const draft = { goal_keys: keys, notes: notes.trim() };
  const locked = preview || phase !== "ready";
  const changed = !!baseline && !matches(draft, baseline);

  async function checkAndSave(compareOnly = false) {
    const signal = session.current?.signal;
    if (busy.current || !petId || !baseline || !signal || signal.aborted || preview) return;
    if (!compareOnly && (locked || !changed)) return;
    busy.current = true;
    setPhase("saving");
    setNotice("");
    setError("");
    let sent = false;
    try {
      // Also check the previous server, which ignores the optional revision.
      const latest = checked(await getPetCareGoals(petId, signal), petId);
      if (signal.aborted) return;
      if (matches(latest, draft)) {
        accept(latest);
        setNotice(uiText("Saved for this pet."));
        return;
      }
      if (compareOnly || baseline.updated_at !== latest.updated_at || !matches(latest, baseline)) {
        setBaseline(latest);
        setPhase("compare");
        return;
      }
      sent = true;
      const result = await savePetCareGoals(petId, { ...draft, revision: baseline.updated_at });
      if (signal.aborted) return;
      if (!matches(checked(result, petId), draft)) throw new Error("Save not confirmed");
      accept(result);
      setNotice(uiText("Saved for this pet."));
    } catch (err) {
      if (signal.aborted) return;
      if (sent && err && typeof err === "object" && "status" in err && err.status === 409) {
        try {
          const current = checked(await getPetCareGoals(petId, signal), petId);
          if (signal.aborted) return;
          setBaseline(current);
          setPhase("compare");
          return;
        } catch {
          if (signal.aborted) return;
          compareOnly = true;
        }
      }
      setPhase(compareOnly ? "compare-failed" : "ready");
      setError(compareOnly ? uiText("Your draft is here. Reload the latest care focus to compare.")
        : sent ? uiText("We could not confirm the save. Try again to check your draft against the saved version.")
        : uiText("We couldn’t check the saved version. Your draft is here. Please try again."));
    } finally {
      busy.current = false;
    }
  }

  return {
    keys, notes, error, notice, locked, changed,
    saving: phase === "saving", loading: phase === "loading",
    conflict: phase === "compare" ? baseline : undefined,
    retry: phase === "load-failed" ? () => {
      setError("");
      setPhase("loading");
      setAttempt(n => n + 1);
    } : phase === "compare-failed" ? () => void checkAndSave(true) : undefined,
    useSaved: () => { if (baseline) accept(baseline); },
    keepDraft: () => {
      setPhase("ready");
      setNotice(uiText("Save your draft to replace the saved version."));
    },
    toggle: (key: PetCareGoalKey) => {
      setNotice("");
      setError("");
      setKeys(current => current.includes(key) ? current.filter(k => k !== key) : [...current, key]);
    },
    edit: (value: string) => {
      setNotice("");
      setError("");
      setNotes(value);
    },
    save: () => void checkAndSave(),
  };
}
