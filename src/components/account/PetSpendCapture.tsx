import { useState } from "react";
import { toast } from "sonner";
import { createPetSpend, uploadPetSpendReceipt, type PetOut, type PetSpendingCategory } from "@/lib/api";

const categoryOptions: Array<{ value: PetSpendingCategory; label: string }> = [
  { value: "food", label: "Food & treats" },
  { value: "grooming", label: "Grooming" },
  { value: "medical", label: "Medical" },
  { value: "supplies", label: "Supplies" },
  { value: "daycare_training", label: "Daycare & training" },
  { value: "other", label: "Other" },
];

function todayLocal() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

interface PetSpendCaptureProps {
  pets: PetOut[];
  initialPetId?: number | null;
  onSaved?: () => void;
}

export default function PetSpendCapture({ pets, initialPetId, onSaved }: PetSpendCaptureProps) {
  const [amount, setAmount] = useState("");
  const [spendDate, setSpendDate] = useState(todayLocal());
  const [category, setCategory] = useState<PetSpendingCategory>("food");
  const [petId, setPetId] = useState(initialPetId ? String(initialPetId) : "");
  const [merchant, setMerchant] = useState("");
  const [description, setDescription] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast.error("Enter an amount greater than zero.");
      return;
    }
    if (receipt && receipt.size > 10 * 1024 * 1024) {
      toast.error("Receipt images must be 10 MB or smaller.");
      return;
    }

    setIsSaving(true);
    try {
      const record = await createPetSpend({
        spend_date: spendDate,
        category,
        amount: numericAmount,
        pet_id: petId ? Number(petId) : null,
        merchant: merchant.trim(),
        description: description.trim(),
      });
      if (receipt) {
        try {
          await uploadPetSpendReceipt(record.id, receipt);
          toast.success("Expense and receipt saved.");
        } catch {
          toast.error("Expense saved, but the receipt could not be uploaded.");
        }
      } else {
        toast.success("Pet expense saved.");
      }
      setAmount("");
      setSpendDate(todayLocal());
      setCategory("food");
      setPetId(initialPetId ? String(initialPetId) : "");
      setMerchant("");
      setDescription("");
      setReceipt(null);
      const input = formElement.querySelector<HTMLInputElement>('input[type="file"]');
      if (input) input.value = "";
      onSaved?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save this expense.");
    } finally {
      setIsSaving(false);
    }
  };

  const fieldClass = "mt-1.5 min-h-11 w-full rounded-xl border border-[#D8E1D0] bg-white px-3.5 py-2.5 text-sm text-[#344331] outline-none transition focus:border-[#587538] focus:ring-2 focus:ring-[#587538]/15";
  const labelClass = "text-xs font-semibold text-[#52634B]";

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={labelClass}>
          Amount (CAD)
          <input className={fieldClass} type="number" min="0.01" step="0.01" inputMode="decimal" required value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" />
        </label>
        <label className={labelClass}>
          Date
          <input className={fieldClass} type="date" required value={spendDate} onChange={(event) => setSpendDate(event.target.value)} />
        </label>
        <label className={labelClass}>
          Category
          <select className={fieldClass} value={category} onChange={(event) => setCategory(event.target.value as PetSpendingCategory)}>
            {categoryOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <label className={labelClass}>
          Pet <span className="font-normal text-[#788273]">(optional)</span>
          <select className={fieldClass} value={petId} onChange={(event) => setPetId(event.target.value)}>
            <option value="">Shared / not sure</option>
            {pets.map((pet) => <option key={pet.id} value={pet.id}>{pet.name}</option>)}
          </select>
        </label>
        <label className={labelClass}>
          Store or provider <span className="font-normal text-[#788273]">(optional)</span>
          <input className={fieldClass} maxLength={160} value={merchant} onChange={(event) => setMerchant(event.target.value)} placeholder="e.g. local pet shop" />
        </label>
        <label className={labelClass}>
          What was it for?
          <input className={fieldClass} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Food, check-up, new leash…" />
        </label>
      </div>
      <label className={`block ${labelClass}`}>
        Receipt or order screenshot <span className="font-normal text-[#788273]">(optional · JPG, PNG, WebP · up to 10 MB)</span>
        <input className="mt-2 block w-full text-sm text-[#5F6C59] file:mr-3 file:rounded-full file:border-0 file:bg-[#EEF4E8] file:px-4 file:py-2 file:text-xs file:font-semibold file:text-[#587538]" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setReceipt(event.target.files?.[0] ?? null)} />
      </label>
      <div className="flex justify-end">
        <button type="submit" disabled={isSaving} className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#587538] px-6 text-sm font-semibold text-white transition hover:bg-[#49652E] disabled:cursor-not-allowed disabled:opacity-60">
          {isSaving ? "Saving…" : "Save expense"}
        </button>
      </div>
    </form>
  );
}
