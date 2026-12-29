import { useSiteText, uiText } from "@/i18n/language";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertTriangle, Bell, Check, Package, Plus, Trash2, X } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import HouseholdSession, { type HouseholdPageProps } from "./HouseholdSession";
import { supplyLink } from "./companionDaily";
import { useAccountStore } from "@/components/account/accountStore";
import AccountContentContainer from "@/components/layout/AccountContentContainer";
import { archivePetSupplyItem, createPetSupplyItem, getPetSupplyItems, updatePetSupplyItem, type PetSupplyCategory, type PetSupplyItemIn, type PetSupplyItemOut } from "@/lib/api";

const categories: Array<{ value: PetSupplyCategory; label: string }> = [
  { value: "food", label: "Food & treats" },
  { value: "medication", label: "Medication" },
  { value: "supplies", label: "Care supplies" },
];

const emptyForm: PetSupplyItemIn = {
  name: "",
  category: "food",
  quantity: 0,
  unit: "bags",
  low_stock_at: 1,
  pet_id: null,
  remind_when_low: true,
};

function positiveId(query: URLSearchParams, key: string) {
  const values = query.getAll(key);
  if (values.length !== 1 || !/^[1-9]\d*$/.test(values[0])) return null;
  const id = Number(values[0]);
  return Number.isSafeInteger(id) ? id : null;
}

function supplyDetails(item: PetSupplyItemIn, pet: string) {
  const category = categories.find(entry => entry.value === item.category)?.label || "Care supplies";
  const reminder = item.remind_when_low ? "Remind at " + item.low_stock_at : "Reminders off";
  return [item.name, pet, category, item.quantity + " " + item.unit, reminder].join(" · ");
}

function StockCheck({ item, petId, saving, onSave }: {
  item: PetSupplyItemOut;
  petId: number | null;
  saving: boolean;
  onSave: (amount: number) => void;
}) {
  const tx = useSiteText();
  const [amount, setAmount] = useState(String(item.quantity));
  const valid = /^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(amount) && Number(amount) <= 999999.99;
  return (
    <section aria-label={tx("Check supply")} className="mb-5 rounded-2xl border border-[#CFE0D0] bg-[#F6FBF5] p-4 text-[#315B42]">
      <p className="break-all text-xs font-semibold">{item.pet_name || tx("Household")} · {item.is_low ? tx("Running low") : item.remind_when_low ? tx("Above the reminder level") : tx("Reminders off")}</p>
      <h2 className="mt-1 break-all font-comfortaa text-lg font-bold">{item.name}</h2>
      <p className="mt-1 text-sm">{tx("Last count ·") + " "}{item.quantity} {item.unit}</p>
      <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={event => {
        event.preventDefault();
        if (valid && !saving && Number(amount) !== Number(item.quantity)) onSave(Number(amount));
      }}>
        <label className="min-w-0 flex-1 text-xs font-semibold">{tx("New amount left in") + " "}{item.unit}
          <input required type="number" inputMode="decimal" min="0" max="999999.99" step="0.01"
            disabled={saving} value={amount} onChange={event => setAmount(event.target.value)}
            className="mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-[#CFE0D0] bg-white px-3 text-base" />
        </label>
        <button disabled={!valid || saving || Number(amount) === Number(item.quantity)}
          className="min-h-11 rounded-xl bg-[#3F7652] px-4 text-sm font-bold text-white disabled:opacity-60">
          {saving ? tx("Saving…") : tx("Save amount")}
        </button>
      </form>
      <p className="mt-2 text-xs">{tx("Enter the total you have now. This only updates your supply count.")}</p>
      <Link to={petId ? "/account/companion?pet_id=" + petId : "/account/companion"}
        className="mt-3 inline-block text-sm font-semibold underline">{tx("Back to Pet Companion")}</Link>
    </section>
  );
}

export default function PetSupplies() {
  const tx = useSiteText();
  return <HouseholdSession page={SupplyPage} path="/account/supplies" label={tx("Reopen supplies")} />;
}

function SupplyPage({ owner, canContinue, guardDraftError }: HouseholdPageProps) {
  const tx = useSiteText();
  const { pets: householdPets, petsOwnerId, fetchPets } = useAccountStore();
  const pets = petsOwnerId === owner ? householdPets : [];
  const [items, setItems] = useState<PetSupplyItemOut[]>([]);
  const [query, setQuery] = useSearchParams();
  const linkedItem = positiveId(query, "item");
  const linkedPet = positiveId(query, "pet_id");
  const target = items.find(item => item.id === linkedItem && (!query.has("pet_id") ||
    (linkedPet !== null && (item.pet_id === null || item.pet_id === linkedPet))));
  const [removing, setRemoving] = useState<PetSupplyItemOut | null>(null);
  const [comparison, setComparison] = useState<{ id: number; draft: string; latest: string } | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [form, setForm] = useState<PetSupplyItemIn>(emptyForm);
  const [draftKey, setDraftKey] = useState("");
  const [saveState, setSaveState] = useState<"new" | "uncertain" | "conflict">("new");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadItems = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    setError("");
    try {
      setItems(await getPetSupplyItems());
    } catch (loadError) {
      setLoadFailed(true);
      setError(loadError instanceof Error ? loadError.message : uiText("Could not load your supply list."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void fetchPets(); }, [fetchPets]);
  useEffect(() => { void loadItems(); }, [loadItems]);

  const lowItems = useMemo(() => items.filter((item) => item.is_low), [items]);
  // Recheck before retrying even when a network error hid the response.
  // The server also checks the original revision inside the write transaction.
  const recheck = async (item: PetSupplyItemOut, draft: string | null) => {
    const latest = await getPetSupplyItems();
    if (!canContinue()) return false;
    const current = latest.find(entry => entry.id === item.id);
    setItems(latest);
    if (current && current.updated_at === item.updated_at) return true;
    setRemoving(null);
    setFormOpen(false);
    setEditingId(null);
    if (!current) {
      setError(tx("This supply is no longer available. Your list has been refreshed."));
    } else {
      const details = supplyDetails({ ...current, quantity: Number(current.quantity), low_stock_at: Number(current.low_stock_at) }, current.pet_name || "Household");
      if (draft) setComparison({ id: item.id, draft, latest: details });
      setError(draft
        ? tx("This supply changed since you opened it. Review the latest details before saving.")
        : tx("This supply changed since you opened it. Nothing was removed. Review the latest amount before confirming again."));
    }
    return false;
  };

  const handleWriteError = async (err: unknown, item: PetSupplyItemOut, draft: string | null) => {
    const status = (err as { status?: number } | null)?.status;
    setRemoving(null);
    if (status === 409 || status === 404) {
      try {
        if (!await recheck(item, draft)) return;
      } catch {
        setError(tx("Couldn’t refresh this supply. Reconnect and check your list before trying again."));
        return;
      }
    }
    setError(!status || status === 408 || status >= 500
      ? tx("Couldn’t confirm this change. Reconnect and check the latest amount before trying again.")
      : err instanceof Error ? err.message : tx("Could not update this supply."));
  };

  const saveAmount = async (item: PetSupplyItemOut, quantity: number) => {
    if (saving || !canContinue()) return;
    setSaving(true);
    setError("");
    setNotice("");
    setRemoving(null);
    setComparison(null);
    const draft = [item.name, item.pet_name || "Household", quantity + " " + item.unit].join(" · ");
    try {
      if (!await recheck(item, draft)) return;
      const saved = await updatePetSupplyItem(item.id, { quantity }, item.updated_at);
      setItems(rows => rows.map(entry => entry.id === saved.id ? saved : entry));
      setNotice("Amount updated · " + saved.name + " · " + saved.quantity + " " + saved.unit);
    } catch (err) {
      await handleWriteError(err, item, draft);
    } finally {
      setSaving(false);
    }
  };

  const closeForm = () => {
    setFormOpen(false);
    setError("");
    // A lost response can hide an item already on the server.
    if (saveState !== "new") void loadItems();
  };
  const openNewForm = () => {
    setDraftKey(typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : "stock-" + Date.now() + "-" + Math.random().toString(36).slice(2));
    setSaveState("new");
    setRemoving(null);
    setEditingId(null);
    setComparison(null);
    setForm({ ...emptyForm, pet_id: null });
    setError("");
    setNotice("");
    setFormOpen(true);
  };
  const editItem = (item: PetSupplyItemOut) => {
    setSaveState("new");
    setRemoving(null);
    setEditingId(item.id);
    if (comparison?.id !== item.id) setComparison(null);
    setForm({
      name: item.name,
      category: item.category,
      quantity: Number(item.quantity),
      unit: item.unit,
      low_stock_at: Number(item.low_stock_at),
      pet_id: item.pet_id,
      remind_when_low: item.remind_when_low,
    });
    setError("");
    setNotice("");
    setFormOpen(true);
  };

  const saveItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || !canContinue() || saveState === "conflict") return;
    const payload = { ...form, name: form.name.trim(), unit: form.unit.trim() };
    if (!payload.name || !payload.unit || !Number.isFinite(payload.quantity) || payload.quantity < 0 || !Number.isFinite(payload.low_stock_at) || payload.low_stock_at < 0) {
      setError(tx("Add a name, unit, and valid non-negative quantity and low-stock amount."));
      return;
    }
    setSaving(true);
    setError("");
    const original = items.find(entry => entry.id === editingId);
    const draft = supplyDetails(payload, pets.find(pet => pet.id === payload.pet_id)?.name || "Household");
    try {
      if (editingId && !original) {
        setError(tx("This supply is unavailable. Close the editor and refresh your list."));
        return;
      }
      if (original && !await recheck(original, draft)) return;
      const saved = original
        ? await updatePetSupplyItem(original.id, payload, original.updated_at)
        : await createPetSupplyItem({ ...payload, idempotency_key: draftKey }, owner);
      if (!original && (!Number.isSafeInteger(saved?.id) || saved.id <= 0)) {
        throw new Error("Invalid supply response");
      }
      // Keep the acknowledgement in this owner's hidden view while a same-account
      // refresh is pending. Changing owners unmounts the entire keyed view.
      setComparison(null);
      setItems(current => current.some(entry => entry.id === saved.id)
        ? current.map(entry => entry.id === saved.id ? saved : entry)
        : [saved, ...current]);
      setSaveState("new");
      setFormOpen(false);
      setNotice(editingId ? tx("Supply details updated.") : tx("Supply added to your list."));
      setEditingId(null);
      setForm({ ...emptyForm });
    } catch (saveError) {
      if (original) await handleWriteError(saveError, original, draft);
      else if (guardDraftError(saveError)) setError(tx("Your sign-in was refreshed. Check the details and save again."));
      else {
        const failure = saveError as { status?: number; data?: { code?: string } } | null;
        if (failure?.status === 409 && failure.data?.code === "idempotency_conflict") {
          setSaveState("conflict");
          setError(tx("An earlier version was saved. Check your list before adding this item again."));
        } else if (!failure?.status || failure.status === 408 || failure.status >= 500) {
          setSaveState("uncertain");
          setError(tx("We couldn’t confirm the save. Retry here or check your list."));
        } else {
          setError(saveError instanceof Error ? saveError.message : tx("Could not save this supply."));
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const removeItem = async (item: PetSupplyItemOut) => {
    if (saving || !canContinue() || removing?.id !== item.id) return;
    setNotice("");
    setComparison(null);
    setError("");
    setSaving(true);
    try {
      if (!await recheck(item, null)) return;
      await archivePetSupplyItem(item.id, item.updated_at);
      if (!canContinue()) return;
      setRemoving(null);
      if (linkedItem === item.id) setQuery({}, { replace: true });
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      setNotice(tx("{0} removed from your supply list.", item.name));
    } catch (removeError) {
      await handleWriteError(removeError, item, null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pet-care-theme flex min-h-full w-full flex-col">
      <AccountContentContainer className="flex-1 px-5 pb-8 sm:px-6 sm:pb-10">
        <header className="mb-5 flex flex-col gap-3 sm:mb-7 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-2 flex items-center gap-2 font-comfortaa text-xs font-bold uppercase tracking-[0.13em] text-[#4E8060]"><Package className="size-4" aria-hidden="true" />{" " + tx("Food, medication & care items")}</p>
            <h1 className="font-['Comfortaa:Bold',sans-serif] text-2xl font-bold text-[#315B42] sm:text-[30px]">{tx("Pet Supplies")}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#66796A]">{tx("Keep a simple stock note and choose when you want a reminder. This is a household list; it does not track purchases automatically.")}</p>
          </div>
          <button type="button" disabled={saving || formOpen || loading || loadFailed} onClick={openNewForm} className="inline-flex items-center justify-center gap-2 self-start rounded-lg bg-[#3F7652] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#315F42] sm:self-auto"><Plus className="size-4" aria-hidden="true" />{" " + tx("Add an item")}</button>
        </header>

        <div className="mb-5 flex items-start gap-3 rounded-xl border border-[#D8E8D9] bg-[#F7FBF7] px-4 py-3 text-sm leading-6 text-[#58715D]"><Bell className="mt-0.5 size-4 shrink-0 text-[#4E8060]" aria-hidden="true" /><p>{tx("When enabled, low-stock reminders appear in Updates once a week. Set the remaining amount and threshold yourself; Mutopia does not infer stock from receipts.")}</p></div>
        {notice && <div role="status" className="mb-4 flex break-all items-center gap-2 rounded-lg border border-[#D8E8D9] bg-white px-3 py-2 text-sm text-[#4F7156]"><Check className="size-4" aria-hidden="true" />{tx(notice)}</div>}
        {error && !formOpen && <div role="alert" className="mb-4 rounded-lg bg-[#FFF5F1] px-3 py-2 text-sm text-[#9B4E35]">{tx(error)}</div>}

        {comparison && <section aria-label={tx("Review supply changes")} className="mb-4 space-y-2 rounded-xl border border-[#D8E8D9] bg-white p-4 text-sm text-[#315B42] [overflow-wrap:anywhere]">
          <p><strong>{tx("Latest on file")}</strong><br />{comparison.latest}</p>
          <p><strong>{tx("Your draft")}</strong><br />{comparison.draft}</p>
          <button type="button" className="text-xs font-bold underline" onClick={() => setComparison(null)}>{tx("Dismiss draft")}</button>
        </section>}
        {loadFailed && <button type="button" onClick={() => void loadItems()} className="mb-4 text-sm font-bold underline">{tx("Retry")}</button>}
        {!formOpen && !loading && !loadFailed && query.has("item") && (
          target ? <StockCheck key={target.id + ":" + target.updated_at} item={target} petId={linkedPet ?? target.pet_id}
            saving={saving} onSave={quantity => void saveAmount(target, quantity)} />
          : <p role="status" className="mb-4 rounded-xl bg-[#F7FBF7] p-3 text-sm">{tx("This supply link is no longer available. Choose an item below.")}</p>
        )}
        {formOpen && <form onSubmit={saveItem} className="mb-5 rounded-2xl border border-[#CFE0D0] bg-white p-4 shadow-sm sm:p-5">
          <fieldset disabled={saving} className="min-w-0">
          <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="font-comfortaa text-base font-bold text-[#315B42]">{editingId ? tx("Update supply") : tx("Add a supply")}</h2><p className="mt-1 text-xs text-[#718174]">{tx("You can change the amount whenever you restock or use an item.")}</p></div><button type="button" onClick={closeForm} aria-label={tx("Close supply form")} className="rounded-full p-2 text-[#748579] hover:bg-[#F2F8F2]"><X className="size-4" /></button></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-xs font-semibold text-[#58715D]">{tx("Item name")}<input required maxLength={120} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder={tx("e.g. kibble")} className="mt-1.5 w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 text-sm font-normal text-[#3D5142]" /></label>
            <label className="text-xs font-semibold text-[#58715D]">{tx("Category")}<select value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value as PetSupplyCategory }))} className="mt-1.5 w-full rounded-lg border border-[#D8E8D9] bg-white px-3 py-2.5 text-sm font-normal text-[#3D5142]">{categories.map((category) => <option key={category.value} value={category.value}>{tx(category.label)}</option>)}</select></label>
            <label className="text-xs font-semibold text-[#58715D]">{tx("For pet (optional)")}<select value={form.pet_id ?? ""} onChange={(event) => setForm((current) => ({ ...current, pet_id: event.target.value ? Number(event.target.value) : null }))} className="mt-1.5 w-full rounded-lg border border-[#D8E8D9] bg-white px-3 py-2.5 text-sm font-normal text-[#3D5142]"><option value="">{tx("Household / shared")}</option>{pets.map((pet) => <option key={pet.id} value={pet.id}>{pet.name}</option>)}</select></label>
            <label className="text-xs font-semibold text-[#58715D]">{tx("Amount left")}<input required type="number" min="0" max="999999.99" step="0.01" value={Number.isFinite(form.quantity) ? form.quantity : ""} onChange={(event) => setForm((current) => ({ ...current, quantity: event.target.valueAsNumber }))} className="mt-1.5 w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 text-sm font-normal text-[#3D5142]" /></label>
            <label className="text-xs font-semibold text-[#58715D]">{tx("Unit")}<input required maxLength={24} value={form.unit} onChange={(event) => setForm((current) => ({ ...current, unit: event.target.value }))} placeholder={tx("bags, cans, tablets")} className="mt-1.5 w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 text-sm font-normal text-[#3D5142]" /></label>
            <label className="text-xs font-semibold text-[#58715D]">{tx("Remind me when at or below")}<input required type="number" min="0" max="999999.99" step="0.01" value={Number.isFinite(form.low_stock_at) ? form.low_stock_at : ""} onChange={(event) => setForm((current) => ({ ...current, low_stock_at: event.target.valueAsNumber }))} className="mt-1.5 w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 text-sm font-normal text-[#3D5142]" /></label>
          </div>
          <label className="mt-4 inline-flex items-center gap-2 text-sm text-[#526B57]"><input type="checkbox" checked={form.remind_when_low} onChange={(event) => setForm((current) => ({ ...current, remind_when_low: event.target.checked }))} className="size-4 accent-[#3F7652]" />{tx("Send a weekly low-stock reminder")}</label>
          {error && <p role="alert" className="mt-3 rounded-lg bg-[#FFF5F1] px-3 py-2 text-sm text-[#9B4E35]">{tx(error)}</p>}
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" onClick={closeForm} className="min-h-11 rounded-lg border border-[#D8E8D9] px-4 py-2.5 text-sm font-semibold text-[#58715D]">
              {saveState === "new" ? tx("Cancel") : tx("Review supply list")}
            </button>
            {saveState !== "conflict" && <button disabled={saving} type="submit" className="min-h-11 rounded-lg bg-[#3F7652] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">
              {saving ? tx("Saving…") : editingId ? tx("Save changes") : saveState === "uncertain" ? tx("Retry save") : tx("Add to list")}
            </button>}
          </div>
          </fieldset>
        </form>}

        {!formOpen && !loading && !loadFailed && lowItems.length > 0 && <section className="mb-5 rounded-2xl border border-[#E9D4A7] bg-[#FFF9EB] p-4"><div className="flex items-start gap-3"><AlertTriangle className="mt-0.5 size-5 shrink-0 text-[#A66A19]" aria-hidden="true" /><div><h2 className="text-sm font-bold text-[#76511F]">{tx("Running low")}</h2><p className="mt-1 flex flex-wrap gap-2 text-xs leading-5 text-[#80683F]">
            {lowItems.map(item => <Link key={item.id} to={supplyLink(item, item.pet_id)}
              className="inline-flex min-h-10 max-w-full items-center break-all font-semibold underline"
              onClick={() => { setError(""); setNotice(""); setRemoving(null); setComparison(null); }}>
              {item.name} · {item.pet_name || tx("Household")} · {item.quantity} {item.unit}
            </Link>)}
          </p></div></div></section>}

        <section className="rounded-2xl border border-[#D8E8D9] bg-white p-4 shadow-sm sm:p-5"><div className="mb-4"><h2 className="font-comfortaa text-base font-bold text-[#315B42]">{tx("Your supply list")}</h2><p className="mt-1 text-xs text-[#718174]">{tx("Stock levels belong to your household and are private to your account.")}</p></div>
          {loadFailed ? null : loading ? <p className="rounded-xl bg-[#F7FBF7] p-8 text-center text-sm text-[#718174]">{tx("Loading supplies…")}</p> : items.length ? <div className="space-y-2">{items.map((item) => <article key={item.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E7EEE7] p-3 sm:p-4"><span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${item.is_low ? "bg-[#FFF2D8] text-[#A66A19]" : "bg-[#F2F8F2] text-[#4E8060]"}`}><Package className="size-5" aria-hidden="true" /></span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="break-all text-sm font-bold text-[#385A42]">{item.name}</h3><span className="rounded-full bg-[#F1F8F1] px-2 py-0.5 text-[10px] font-semibold text-[#5C765F]">{categories.find((category) => category.value === item.category)?.label ?? item.category}</span>{item.is_low && <span className="rounded-full bg-[#FFF2D8] px-2 py-0.5 text-[10px] font-semibold text-[#8C5D19]">{tx("Low")}</span>}</div><p className="mt-1 break-words text-xs text-[#718174]">{item.quantity} {item.unit}{" " + tx("left · reminder at") + " "}{item.low_stock_at} {item.unit}{item.pet_name ? ` · ${item.pet_name}` : (" " + tx("· Household"))}{item.remind_when_low ? (" " + tx("· weekly reminder on")) : (" " + tx("· reminders off"))}</p></div>
            {removing?.id === item.id ? (
              <div className="flex w-full flex-wrap items-center gap-3 text-sm">
                <p className="break-all">{tx("Remove") + " "}{removing.name}{" " + tx("for") + " "}{removing.pet_name || tx("Household")}? · {removing.quantity} {removing.unit}{" " + tx("left")}</p>
                <button type="button" disabled={saving} onClick={() => setRemoving(null)} className="min-h-10 underline">{tx("Keep item")}</button>
                <button type="button" disabled={saving} onClick={() => void removeItem(removing)} className="min-h-10 font-bold text-[#9B4E35]">{tx("Confirm removal")}</button>
              </div>
            ) : (
              <div className="flex w-full items-center justify-end gap-1 sm:w-auto">
                <button type="button" disabled={saving || formOpen} onClick={() => editItem(item)}
                  className="rounded-lg border border-[#CFE0D0] px-3 py-2 text-xs font-semibold text-[#3F7652]">{tx("Update")}</button>
                <button type="button" disabled={saving || formOpen} onClick={() => { setRemoving(item); setComparison(null); setError(""); setNotice(""); }}
                  aria-label={(tx("Remove") + " ") + item.name + (" " + tx("for") + " ") + (item.pet_name || tx("Household"))}
                  className="flex size-10 items-center justify-center rounded-lg text-[#8B6B60]"><Trash2 className="size-4" aria-hidden="true" /></button>
              </div>
            )}
          </article>)}</div> : <div className="rounded-xl bg-[#F7FBF7] p-8 text-center"><Package className="mx-auto size-7 text-[#6B9573]" aria-hidden="true" /><p className="mt-2 text-sm font-semibold text-[#526B57]">{tx("Your list is empty.")}</p><p className="mt-1 text-xs text-[#718174]">{tx("Add food, medication, or a care item to keep an eye on stock.")}</p><button type="button" onClick={openNewForm} className="mt-4 rounded-lg bg-[#3F7652] px-4 py-2.5 text-sm font-bold text-white">{tx("Add an item")}</button></div>}
        </section>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E1EAE1] bg-white px-4 py-3"><p className="text-xs leading-5 text-[#687B6C]">{tx("Need to log a purchase? Pet Companion can start a receipt or expense record.")}</p><Link to="/account/companion?scenario=spending" className="text-sm font-bold text-[#3F7652]">{tx("Open Pet Companion")}</Link></div>
      </AccountContentContainer>
    </div>
  );
}
