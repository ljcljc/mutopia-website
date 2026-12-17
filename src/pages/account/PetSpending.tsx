import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ReceiptText, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import AccountContentContainer from "@/components/layout/AccountContentContainer";
import PetSpendCapture from "@/components/account/PetSpendCapture";
import { deletePetSpend, getPetSpendReceiptBlob, getPets, getPetSpending, type PetOut, type PetSpendOut, type PetSpendingCategory, type PetSpendingSummaryOut } from "@/lib/api";

const categoryLabels: Record<PetSpendingCategory, string> = {
  food: "Food & treats",
  grooming: "Grooming",
  medical: "Medical",
  supplies: "Supplies",
  daycare_training: "Daycare & training",
  other: "Other",
};

const categoryColors: Record<PetSpendingCategory, string> = {
  food: "#6D8F4D",
  grooming: "#A3B98D",
  medical: "#D18B57",
  supplies: "#8C9DB5",
  daycare_training: "#B79A67",
  other: "#B5B9AF",
};

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function currency(value: number | string) {
  return new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(Number(value) || 0);
}

function displayDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" });
}

export default function PetSpending() {
  const [pets, setPets] = useState<PetOut[]>([]);
  const [month, setMonth] = useState(currentMonth());
  const [selectedPetId, setSelectedPetId] = useState<number | null>(null);
  const [summary, setSummary] = useState<PetSpendingSummaryOut | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [previewingId, setPreviewingId] = useState<number | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<{ url: string; name: string } | null>(null);

  useEffect(() => {
    getPets({ page: 1, page_size: 50 })
      .then((response) => setPets(response.items.filter((pet) => !pet.is_memorialized)))
      .catch((error) => toast.error(error instanceof Error ? error.message : "Could not load your pets."));
  }, []);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    try {
      setSummary(await getPetSpending({ month, petId: selectedPetId }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load spending history.");
    } finally {
      setIsLoading(false);
    }
  }, [month, selectedPetId]);

  useEffect(() => { void refresh(); }, [refresh]);

  const petNames = useMemo(() => new Map(pets.map((pet) => [pet.id, pet.name])), [pets]);
  const maxCategoryAmount = Math.max(...(summary?.category_totals ?? []).map((item) => Number(item.amount)), 0);

  useEffect(() => {
    if (!receiptPreview) return;
    return () => URL.revokeObjectURL(receiptPreview.url);
  }, [receiptPreview]);

  const handleViewReceipt = async (item: PetSpendOut) => {
    setPreviewingId(item.id);
    try {
      const blob = await getPetSpendReceiptBlob(item.id);
      setReceiptPreview({ url: URL.createObjectURL(blob), name: item.merchant || categoryLabels[item.category] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load this receipt.");
    } finally {
      setPreviewingId(null);
    }
  };

  const handleDelete = async (item: PetSpendOut) => {
    if (!window.confirm("Delete this spending record? This cannot be undone.")) return;
    setDeletingId(item.id);
    try {
      await deletePetSpend(item.id);
      toast.success("Spending record deleted.");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete this record.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <AccountContentContainer className="px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto w-full max-w-[960px] space-y-6 pb-8">
        <header className="rounded-3xl bg-[#EAF1E4] p-5 sm:p-7">
          <Link to="/account/companion" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#587538] hover:text-[#49652E]"><ArrowLeft className="size-4" /> Pet Companion</Link>
          <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#587538]">Pet Spending</p>
              <h1 className="mt-1 text-2xl font-bold text-[#344331] sm:text-3xl">Know where pet care costs go</h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-[#62705C]">Keep receipts and purchases together, across food, grooming, vet care, and more.</p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:min-w-[330px]">
              <label className="text-xs font-semibold text-[#52634B]">Month<input className="mt-1.5 min-h-11 w-full rounded-xl border border-[#D8E1D0] bg-white px-3 text-sm text-[#344331]" type="month" value={month} onChange={(event) => setMonth(event.target.value || currentMonth())} /></label>
              <label className="text-xs font-semibold text-[#52634B]">Pet<select className="mt-1.5 min-h-11 w-full rounded-xl border border-[#D8E1D0] bg-white px-3 text-sm text-[#344331]" value={selectedPetId ?? ""} onChange={(event) => setSelectedPetId(event.target.value ? Number(event.target.value) : null)}><option value="">All pets</option>{pets.map((pet) => <option value={pet.id} key={pet.id}>{pet.name}</option>)}</select></label>
            </div>
          </div>
        </header>

        <section className="grid gap-4 md:grid-cols-[1fr_1.35fr]">
          <div className="rounded-3xl border border-[#E2E8DD] bg-white p-5 shadow-[0_8px_28px_rgba(42,64,31,0.04)] sm:p-6">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#829078]">Total this month</p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-[#344331]">{currency(summary?.total_amount ?? 0)}</p>
            <p className="mt-1 text-sm text-[#7B8775]">{summary?.items.length ?? 0}{summary?.has_more ? "+" : ""} recorded purchases shown</p>
            <div className="mt-6 flex h-3 overflow-hidden rounded-full bg-[#EEF1EB]" aria-label="Spending by category">
              {(summary?.category_totals ?? []).map((item) => {
                const percent = Number(summary?.total_amount) > 0 ? Number(item.amount) / Number(summary?.total_amount) * 100 : 0;
                return <div key={item.category} title={`${categoryLabels[item.category]}: ${currency(item.amount)}`} style={{ width: `${percent}%`, backgroundColor: categoryColors[item.category] }} />;
              })}
            </div>
            <div className="mt-5 space-y-3">
              {(summary?.category_totals ?? []).length === 0 && !isLoading ? <p className="text-sm text-[#818B7B]">No expenses recorded for this month yet.</p> : null}
              {(summary?.category_totals ?? []).map((item) => (
                <div key={item.category}>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2 text-[#52604C]"><span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: categoryColors[item.category] }} />{categoryLabels[item.category]}</span>
                    <span className="font-semibold text-[#344331]">{currency(item.amount)}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#F0F2EE]"><div className="h-full rounded-full" style={{ width: `${maxCategoryAmount ? Number(item.amount) / maxCategoryAmount * 100 : 0}%`, backgroundColor: categoryColors[item.category] }} /></div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl border border-[#E2E8DD] bg-white p-5 shadow-[0_8px_28px_rgba(42,64,31,0.04)] sm:p-6">
            <div className="mb-4 flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-[#EEF4E8] text-[#587538]"><ReceiptText className="size-5" /></div>
              <div><h2 className="text-lg font-bold text-[#344331]">Add a purchase</h2><p className="mt-1 text-sm text-[#71806B]">Enter a few details or attach a receipt.</p></div>
            </div>
            <PetSpendCapture pets={pets} initialPetId={selectedPetId} onSaved={() => { void refresh(); }} />
          </div>
        </section>

        <section className="rounded-3xl border border-[#E2E8DD] bg-white p-5 shadow-[0_8px_28px_rgba(42,64,31,0.04)] sm:p-7">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div><p className="text-xs font-bold uppercase tracking-[0.12em] text-[#829078]">Your records</p><h2 className="mt-1 text-xl font-bold text-[#344331]">Recent spending</h2></div>
            {summary?.has_more && <p className="text-xs text-[#7B8775]">Showing the latest 100 records for this month.</p>}
          </div>
          {isLoading ? <div className="py-8 text-center text-sm text-[#788273]">Loading spending history…</div> : !summary?.items.length ? (
            <div className="rounded-2xl bg-[#F7F9F5] px-5 py-10 text-center">
              <p className="font-semibold text-[#52604C]">No spending saved for this month</p>
              <p className="mt-1 text-sm text-[#7B8775]">Add your first purchase above, with or without a receipt.</p>
            </div>
          ) : (
            <div className="divide-y divide-[#EEF1EB]">
              {summary.items.map((item) => (
                <article key={item.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-1 size-3 shrink-0 rounded-full" style={{ backgroundColor: categoryColors[item.category] }} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><h3 className="font-semibold text-[#344331]">{item.merchant || categoryLabels[item.category]}</h3><span className="rounded-full bg-[#F0F3ED] px-2.5 py-1 text-[11px] font-medium text-[#62705C]">{categoryLabels[item.category]}</span></div>
                      <p className="mt-1 text-xs text-[#7B8775]">{displayDate(item.spend_date)} · {item.pet_id ? petNames.get(item.pet_id) ?? "Pet" : "Shared / household"}{item.description ? ` · ${item.description}` : ""}</p>
                      {item.receipt_url && <button type="button" onClick={() => void handleViewReceipt(item)} disabled={previewingId === item.id} className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-[#587538] hover:underline disabled:opacity-50">{previewingId === item.id ? "Loading receipt…" : "View receipt"}</button>}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3 pl-6 sm:justify-end sm:pl-0">
                    <span className="font-bold text-[#344331]">{currency(item.amount)}</span>
                    <button type="button" onClick={() => void handleDelete(item)} disabled={deletingId === item.id} className="inline-flex size-9 items-center justify-center rounded-full text-[#879181] transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50" aria-label={`Delete ${item.merchant || categoryLabels[item.category]} record`}><Trash2 className="size-4" /></button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
      {receiptPreview && (
        <div role="presentation" onClick={() => setReceiptPreview(null)} className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4">
          <section role="dialog" aria-modal="true" aria-label={`${receiptPreview.name} receipt`} onClick={(event) => event.stopPropagation()} className="relative max-h-[90vh] w-full max-w-3xl overflow-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-6">
            <div className="mb-3 flex items-center justify-between gap-3"><h2 className="font-semibold text-[#344331]">{receiptPreview.name} receipt</h2><button type="button" onClick={() => setReceiptPreview(null)} className="inline-flex size-9 items-center justify-center rounded-full bg-[#F0F3ED] text-[#52634B]" aria-label="Close receipt"><X className="size-4" /></button></div>
            <img src={receiptPreview.url} alt={`${receiptPreview.name} receipt`} className="mx-auto max-h-[72vh] max-w-full object-contain" />
          </section>
        </div>
      )}
    </AccountContentContainer>
  );
}
