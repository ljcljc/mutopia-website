import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Camera,
  PawPrint,
  Plus,
  Receipt,
  Search,
  ChevronDown,
  X,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { useAccountStore } from "@/components/account/accountStore";
import AccountContentContainer from "@/components/layout/AccountContentContainer";
import {
  createPetSpend,
  updatePetSpend,
  uploadPetSpendReceipt,
  type PetSpendOut,
  type PetSpendingCategory,
} from "@/lib/api";

import { SubmissionConflict } from "@/lib/ownerSubmission";
import { readSpendingMonth } from "./ownerRecordPages";
import { PurchaseReceipt } from "./PurchaseReceipt";

const categoryLabels: Record<PetSpendingCategory, string> = {
  food: "Food & treats",
  medical: "Medical",
  grooming: "Grooming",
  supplies: "Supplies",
  daycare_training: "Daycare & training",
  other: "Other",
};
const categoryColors: Record<PetSpendingCategory, string> = {
  food: "#5F8A67",
  medical: "#80AFC0",
  grooming: "#D6A06A",
  supplies: "#A7B96D",
  daycare_training: "#D18E8E",
  other: "#A89BBE",
};

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function localDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function currency(value: number | string) {
  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
  }).format(Number(value) || 0);
}

const newSpendingSubmissionKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `spend-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export default function PetExpenses() {
  const { pets, fetchPets } = useAccountStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const [expenses, setExpenses] = useState<PetSpendOut[]>([]);
  const [summary, setSummary] = useState<{
    total_amount: number | string;
    category_totals: Array<{
      category: PetSpendingCategory;
      amount: number | string;
      count: number;
    }>;
  } | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [merchant, setMerchant] = useState("");
  const [category, setCategory] = useState<PetSpendingCategory>("supplies");
  const [date, setDate] = useState(localDate);
  const [amount, setAmount] = useState("");
  const [petId, setPetId] = useState("");
  const [note, setNote] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [search, setSearch] = useState("");
  const monthParam = searchParams.get("month") ?? "";
  const selectedMonth = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(monthParam)
    ? monthParam
    : currentMonth();
  const expenseId = Number(searchParams.get("expense")) || null;
  const [editing, setEditing] = useState<PetSpendOut | null>(null);
  const [filter, setFilter] = useState<PetSpendingCategory | "">("");
  const [who, setWho] = useState("");
  const [limit, setLimit] = useState(25);
  const [expanded, setExpanded] = useState<number | null>(expenseId);
  const [reload, setReload] = useState(0);
  const [monthRefreshed, setMonthRefreshed] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const focusRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLElement>(null);
  const openMonth = (month: string, id?: number) => {
    const next = new URLSearchParams(searchParams);
    next.set("month", month);
    next.delete("new");
    if (id) next.set("expense", String(id));
    else next.delete("expense");
    setSearchParams(next, { replace: true });
    setSearch("");
    setWho("");
    setFilter("");
    setExpanded(id || null);
    setSavedMessage("");
    setErrorMessage("");
    if (month === selectedMonth) setReload((r) => r + 1);
  };
  const refresh = () => setReload((r) => r + 1);
  const [savedMessage, setSavedMessage] = useState("");
  const [recordConflict, setRecordConflict] = useState<SubmissionConflict | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const spendingSubmissionKeyRef = useRef("");

  const startEdit = useCallback((expense?: PetSpendOut) => {
    setRecordConflict(null);
    setEditing(expense ?? null);
    spendingSubmissionKeyRef.current = expense
      ? ""
      : newSpendingSubmissionKey();
    setMerchant(expense?.merchant ?? "");
    setNote(expense?.description ?? "");
    setCategory(expense?.category ?? "supplies");
    setDate(expense?.spend_date ?? localDate());
    setAmount(expense ? String(expense.amount) : "");
    setPetId(expense?.pet_id ? String(expense.pet_id) : "");
    setReceipt(null);
    setSavedMessage("");
    setErrorMessage("");
    setFormOpen(true);
  }, []);

  useEffect(() => {
    void fetchPets();
  }, [fetchPets]);
  useEffect(() => {
    if (searchParams.get("new") === "1") {
      startEdit();
      setSearchParams(
        (params) => {
          params.delete("new");
          return params;
        },
        { replace: true }
      );
    }
  }, [searchParams, setSearchParams, startEdit]);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setLoadFailed(false);
    setExpenses([]);
    setSummary(null);
    setMonthRefreshed(false);
    void readSpendingMonth(selectedMonth, () => active)
      .then((result) => {
        if (!active || !result) return;
        setExpenses(result.items);
        setSummary(result.first);
        setMonthRefreshed(result.refreshed);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedMonth, reload]);

  useEffect(() => {
    setLimit(25);
  }, [selectedMonth, search, filter, who]);
  useEffect(() => {
    if (formOpen) formRef.current?.scrollIntoView?.({ block: "center" });
  }, [formOpen, editing]);
  useEffect(() => {
    if (!isLoading && expenseId && !formOpen) {
      setExpanded(expenseId);
      focusRef.current?.scrollIntoView?.({ block: "center" });
    }
  }, [isLoading, expenseId, formOpen]);

  const petNames = useMemo(
    () => new Map(pets.map((pet) => [pet.id, pet.name])),
    [pets]
  );
  const filteredExpenses = useMemo(
    () =>
      expenses.filter((expense) => {
        const text =
          `${expense.merchant} ${categoryLabels[expense.category]} ${petNames.get(expense.pet_id ?? -1) ?? "Household"} ${expense.description}`.toLowerCase();
        return (
          (!filter || filter === expense.category) &&
          (!who ||
            (who === "household"
              ? expense.pet_id === null
              : expense.pet_id === Number(who))) &&
          text.includes(search.trim().toLowerCase())
        );
      }),
    [expenses, petNames, search, filter, who]
  );
  const focused = filteredExpenses.find((item) => item.id === expenseId);
  const ordered = focused
    ? [focused, ...filteredExpenses.filter((item) => item.id !== expenseId)]
    : filteredExpenses;
  const subtotal =
    filteredExpenses.reduce(
      (sum, item) => sum + Math.round(Number(item.amount) * 100),
      0
    ) / 100;
  const filtering = Boolean(search.trim() || filter || who);
  const monthTotal = Number(summary?.total_amount ?? 0);
  const categoryTotals = summary?.category_totals ?? [];
  const monthLabel = new Date(
    `${selectedMonth}-01T12:00:00`
  ).toLocaleDateString("en-CA", { month: "long", year: "numeric" });
  const chartGradient =
    categoryTotals.length && monthTotal > 0
      ? `conic-gradient(${categoryTotals
          .reduce<{ stops: string[]; total: number }>(
            (state, item) => {
              const start = state.total;
              const end = start + (Number(item.amount) / monthTotal) * 100;
              state.stops.push(
                `${categoryColors[item.category]} ${start}% ${end}%`
              );
              state.total = end;
              return state;
            },
            { stops: [], total: 0 }
          )
          .stops.join(", ")})`
      : "conic-gradient(#E7EEE7 0% 100%)";

  const saveExpense = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const numericAmount = Number(amount);
    if (isSaving) return;
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setErrorMessage("Enter a valid amount.");
      return;
    }
    setErrorMessage("");
    setIsSaving(true);
    try {
      const data = {
        spend_date: date,
        category,
        amount: numericAmount,
        merchant: merchant.trim(),
        description: note.trim(),
      };
      const pet_id = petId ? Number(petId) : null;
      const saved = editing
        ? await updatePetSpend(editing.id, {
            ...data,
            revision: editing.revision,
            ...(pet_id !== editing.pet_id ? { pet_id } : {}),
          })
        : await createPetSpend({
            ...data,
            pet_id,
            idempotency_key:
              spendingSubmissionKeyRef.current ||
              (spendingSubmissionKeyRef.current = newSpendingSubmissionKey()),
          });
      let receiptFailed = false;
      const keptReceipt = Boolean(receipt && !editing && saved.receipt_url);
      if (receipt && !editing && !keptReceipt) {
        try {
          await uploadPetSpendReceipt(saved.id, receipt, saved.revision);
        } catch {
          receiptFailed = true;
        }
      }
      openMonth(saved.spend_date.slice(0, 7), saved.id);
      setSavedMessage(
        keptReceipt ? "This purchase already has a receipt. Review it below before replacing it." :
        receiptFailed
          ? "Purchase saved. The image didn’t upload. Select Add receipt below to try again."
          : editing
            ? "Purchase updated. Monthly totals have been refreshed."
            : "Purchase saved."
      );
      spendingSubmissionKeyRef.current = "";
      setFormOpen(false);
      setEditing(null);
      setReceipt(null);
    } catch (error) {
      setRecordConflict(!editing && error instanceof SubmissionConflict ? error : null);
      setErrorMessage(
        error instanceof Error ? error.message : "Could not save this expense."
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="pet-care-theme flex min-h-full w-full flex-col">
      <AccountContentContainer className="flex-1 px-5 pb-8 sm:px-6 sm:pb-10">
        <div className="mb-5 flex flex-col gap-3 sm:mb-7 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-2 flex items-center gap-2 font-comfortaa text-xs font-bold uppercase tracking-[0.13em] text-[#4E8060]">
              <Receipt className="size-4" aria-hidden="true" /> Household record
            </p>
            <h1 className="font-['Comfortaa:Bold',sans-serif] text-2xl font-bold text-[#315B42] sm:text-[30px]">
              Pet Spending
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#66796A]">
              Keep pet-related purchases together, including food, medical,
              grooming, and supplies.
            </p>
          </div>
          <button
            type="button"
            disabled={formOpen || isSaving}
            onClick={() => startEdit()}
            className="inline-flex items-center justify-center gap-2 self-start rounded-lg bg-[#3F7652] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#315F42] sm:self-auto"
          >
            <Plus className="size-4" aria-hidden="true" /> Add expense
          </button>
        </div>

        <div className="mb-5 rounded-xl border border-[#D8E8D9] bg-[#F7FBF7] px-4 py-3 text-sm leading-6 text-[#58715D]">
          Household-level spending: receipts can include more than one pet. Pet
          assignment is optional and can be left blank.
        </div>
        {savedMessage && !expenseId && (
          <div
            role="status"
            className="mb-4 rounded-lg border border-[#D8E8D9] bg-white px-3 py-2 text-sm text-[#4F7156]"
          >
            {savedMessage}
          </div>
        )}
        {!formOpen && errorMessage && (
          <div
            role="alert"
            className="mb-4 rounded-lg bg-[#FFF5F1] px-3 py-2 text-sm text-[#9B4E35]"
          >
            {errorMessage}
          </div>
        )}

        <section
          className="mb-5 rounded-2xl border border-[#D8E8D9] bg-white p-4 shadow-sm sm:p-5"
          aria-labelledby="monthly-breakdown-title"
        >
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#69806D]">
                Monthly overview
              </p>
              <h2
                id="monthly-breakdown-title"
                className="mt-1 font-comfortaa text-lg font-bold text-[#315B42]"
              >
                Spending breakdown
              </h2>
            </div>
            <label className="text-xs font-semibold text-[#58715D]">
              Month
              <input
                type="month"
                value={selectedMonth}
                disabled={formOpen}
                onChange={(event) =>
                  openMonth(event.target.value || currentMonth())
                }
                className="ml-2 rounded-lg border border-[#D8E8D9] bg-white px-3 py-2 text-sm text-[#3D5142]"
              />
            </label>
          </div>
          {monthRefreshed && (
            <p role="status" className="mb-3 text-sm text-[#315B42]">
              Spending changed while you were viewing this month. We refreshed the purchases and totals.
            </p>
          )}
          {isLoading || loadFailed ? (
            <p className="my-3 text-sm text-[#58715D]">
              {isLoading
                ? "Loading totals…"
                : "Totals unavailable. Retry below."}
            </p>
          ) : (
            <>
              <div className="grid items-center gap-6 md:grid-cols-[minmax(210px,.75fr)_minmax(0,1fr)]">
                <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
                  <div
                    role="img"
                    aria-label={`${monthLabel} pet spending total ${currency(monthTotal)} by category`}
                    className="relative size-48 shrink-0 rounded-full"
                    style={{ background: chartGradient }}
                  >
                    <div className="absolute inset-[20%] flex flex-col items-center justify-center rounded-full bg-white text-center">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-[#69806D]">
                        {monthLabel}
                      </span>
                      <strong className="mt-1 font-comfortaa text-xl text-[#315B42]">
                        {currency(monthTotal)}
                      </strong>
                      <span className="text-[10px] text-[#718174]">
                        {expenses.length} records
                      </span>
                    </div>
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {categoryTotals.map((item) => (
                    <button
                      type="button"
                      key={item.category}
                      aria-pressed={item.category === filter}
                      onClick={() => {
                        setFilter(
                          filter === item.category ? "" : item.category
                        );
                        listRef.current?.scrollIntoView?.({ block: "start" });
                      }}
                      className="flex min-h-11 min-w-0 flex-wrap items-center gap-2 rounded-lg border border-transparent bg-[#F8FBF8] px-3 py-2 text-left aria-pressed:border-[#315B42]"
                    >
                      <span
                        className="size-3 shrink-0 rounded-full"
                        style={{
                          backgroundColor: categoryColors[item.category],
                        }}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 text-xs font-semibold text-[#58715D]">
                        {categoryLabels[item.category]}
                      </span>
                      <span className="text-xs tabular-nums text-[#718174]">
                        {monthTotal
                          ? Math.round((Number(item.amount) / monthTotal) * 100)
                          : 0}
                        %
                      </span>
                      <strong className="text-sm tabular-nums text-[#315B42]">
                        {currency(item.amount)}
                      </strong>
                    </button>
                  ))}
                  {categoryTotals.length === 0 && (
                    <p className="text-sm text-[#718174]">
                      {isLoading
                        ? "Loading spending records…"
                        : "No spending recorded for this month yet."}
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-4 grid gap-3 border-t border-[#E8F0E8] pt-4 sm:grid-cols-2">
                <article>
                  <p className="text-xs font-semibold text-[#69806D]">
                    Household records
                  </p>
                  <p className="mt-1 text-sm text-[#526B57]">
                    {expenses.length} purchases in {monthLabel}
                  </p>
                </article>
                <article>
                  <p className="text-xs font-semibold text-[#69806D]">
                    Pet profiles
                  </p>
                  <p className="mt-1 text-sm text-[#526B57]">
                    {pets.length} linked · pet assignment is optional
                  </p>
                </article>
              </div>
            </>
          )}
        </section>

        {formOpen && (
          <form
            ref={formRef}
            key={editing?.id ?? "new"}
            onSubmit={saveExpense}
            className="mb-5 rounded-2xl border border-[#CFE0D0] bg-white p-4 shadow-sm sm:p-5"
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-comfortaa text-base font-bold text-[#315B42]">
                  {editing ? "Edit purchase" : "Add a pet expense"}
                </h2>
                <p className="mt-1 text-xs text-[#718174]">
                  {editing
                    ? "Changes update your monthly totals and keep the receipt."
                    : "Add a receipt now or attach it later."}
                </p>
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  spendingSubmissionKeyRef.current = "";
                  setFormOpen(false);
                  setEditing(null);
                  setErrorMessage("");
                }}
                aria-label="Close expense form"
                className="rounded-full p-2 text-[#748579] hover:bg-[#F2F8F2]"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-xs font-semibold text-[#58715D]">
                Store or provider (optional)
                <input
                  maxLength={160}
                  value={merchant}
                  onChange={(event) => setMerchant(event.target.value)}
                  placeholder="e.g. local pet shop"
                  className="mt-1.5 w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 text-sm font-normal text-[#3D5142] outline-none focus:border-[#77A581]"
                />
              </label>
              <label className="text-xs font-semibold text-[#58715D]">
                Amount
                <input
                  required
                  min="0.01"
                  max="99999999.99"
                  step="0.01"
                  type="number"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="$0.00"
                  className="mt-1.5 w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 text-sm font-normal text-[#3D5142] outline-none focus:border-[#77A581]"
                />
              </label>
              <label className="text-xs font-semibold text-[#58715D]">
                Category
                <select
                  value={category}
                  onChange={(event) =>
                    setCategory(event.target.value as PetSpendingCategory)
                  }
                  className="mt-1.5 w-full rounded-lg border border-[#D8E8D9] bg-white px-3 py-2.5 text-sm font-normal text-[#3D5142]"
                >
                  <option value="supplies">Supplies</option>
                  <option value="food">Food & treats</option>
                  <option value="medical">Medical</option>
                  <option value="grooming">Grooming</option>
                  <option value="daycare_training">Daycare & training</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-[#58715D]">
                Purchase date
                <input
                  required
                  type="date"
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 text-sm font-normal text-[#3D5142]"
                />
              </label>
              <label className="text-xs font-semibold text-[#58715D]">
                Pet (optional)
                <select
                  value={petId}
                  onChange={(event) => setPetId(event.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D8E8D9] bg-white px-3 py-2.5 text-sm font-normal text-[#3D5142]"
                >
                  <option value="">Household / multiple pets</option>
                  {editing?.pet_id && !petNames.has(editing.pet_id) && (
                    <option value={editing.pet_id}>
                      Previously linked pet
                    </option>
                  )}
                  {pets.map((pet) => (
                    <option key={pet.id} value={pet.id}>
                      {pet.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-[#58715D]">
                Short note
                <input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="What was this for?"
                  className="mt-1.5 w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 text-sm font-normal text-[#3D5142]"
                />
              </label>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {!editing && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(event) =>
                      setReceipt(event.target.files?.[0] ?? null)
                    }
                    aria-label="Choose a receipt photo"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#CFE0D0] bg-[#F7FBF7] px-3 py-2 text-sm font-semibold text-[#3F7652] hover:bg-[#EEF6EE]"
                  >
                    <Camera className="size-4" aria-hidden="true" /> Add receipt
                    photo
                  </button>
                  {receipt && (
                    <span className="text-xs text-[#5C715F]">
                      {receipt.name}
                    </span>
                  )}
                </>
              )}
              <button
                disabled={isSaving}
                type="submit"
                className="ml-auto inline-flex items-center gap-2 rounded-lg bg-[#3F7652] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#315F42] disabled:cursor-wait disabled:opacity-60"
              >
                {isSaving
                  ? "Saving…"
                  : editing
                    ? "Save changes"
                    : "Save expense"}
              </button>
            </div>
            {errorMessage && (
              <p className="mt-2 text-sm text-red-800" role="alert">
                {errorMessage}{" "}
                {recordConflict && recordConflict.message === errorMessage && (
                  <button type="button" disabled={isSaving} className="mr-3 min-h-10 underline"
                    onClick={() => {
                      spendingSubmissionKeyRef.current = newSpendingSubmissionKey();
                      setRecordConflict(null);
                      setErrorMessage("");
                    }}>
                    Keep draft as a separate expense
                  </button>
                )}
                <button
                  type="button"
                  className="underline"
                  onClick={() => {
                    setEditing(null);
                    setFormOpen(false);
                    setErrorMessage("");
                    refresh();
                  }}
                >
                  Refresh history
                </button>
              </p>
            )}
          </form>
        )}

        <section
          ref={listRef}
          className="scroll-mt-24 rounded-2xl border border-[#D8E8D9] bg-white p-4 shadow-sm sm:p-5"
        >
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-comfortaa text-base font-bold text-[#315B42]">
                Spending history
              </h2>
              <p className="mt-1 text-xs text-[#718174]">
                Open a purchase to view the receipt or edit details.
              </p>
            </div>
            <label className="relative block sm:w-64">
              <span className="sr-only">Search spending history</span>
              <Search
                className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#829184]"
                aria-hidden="true"
              />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search purchases"
                className="w-full rounded-lg border border-[#D8E8D9] py-2 pl-9 pr-3 text-sm text-[#3D5142] outline-none focus:border-[#77A581]"
              />
            </label>
          </div>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-[#315B42]">
            <select
              className="min-h-10 max-w-full rounded-xl border border-[#D8E8D9] bg-white px-3"
              aria-label="Filter by category"
              value={filter}
              onChange={(e) =>
                setFilter(e.target.value as PetSpendingCategory | "")
              }
            >
              <option value="">All categories</option>
              {Object.entries(categoryLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
            <select
              className="min-h-10 max-w-full rounded-xl border border-[#D8E8D9] bg-white px-3"
              aria-label="Filter by pet"
              value={who}
              onChange={(e) => setWho(e.target.value)}
            >
              <option value="">All purchases</option>
              <option value="household">Household / multiple pets</option>
              {pets.map((pet) => (
                <option key={pet.id} value={pet.id}>
                  {pet.name}
                </option>
              ))}
            </select>
            {filtering && (
              <button
                className="min-h-10 px-2 underline"
                onClick={() => {
                  setSearch("");
                  setWho("");
                  setFilter("");
                }}
              >
                Clear filters
              </button>
            )}
          </div>
          {loadFailed ? (
            <div role="alert" className="py-3 text-sm">
              Couldn’t load the complete month.{" "}
              <button className="underline" onClick={refresh}>
                Retry
              </button>
            </div>
          ) : isLoading ? (
            <p role="status">Loading spending history…</p>
          ) : (
            <>
              {expenseId && !expenses.some((item) => item.id === expenseId) && (
                <p role="status" className="py-2 text-sm">
                  This purchase isn’t in this month. Check the date or refresh
                  your history.
                </p>
              )}
              {filtering && (
                <p
                  role="status"
                  className="mb-2 rounded-xl bg-[#EFF6EF] p-3 text-sm font-semibold text-[#315B42]"
                >
                  {ordered.length} matching · {currency(subtotal)} of{" "}
                  {currency(monthTotal)} this month
                </p>
              )}
              <div className="divide-y divide-[#E4EEE4]">
                {ordered.slice(0, limit).map((expense) => {
                  const open = expanded === expense.id;
                  const pinned = expense.id === expenseId;
                  return (
                    <article
                      key={expense.id}
                      ref={pinned ? focusRef : undefined}
                      className={
                        pinned
                          ? "rounded-xl border border-[#B5D1B9] bg-[#F7FBF6] px-3 py-1"
                          : "py-1"
                      }
                    >
                      {pinned && savedMessage && (
                        <p
                          role="status"
                          className="mt-2 text-xs font-semibold text-[#315B42]"
                        >
                          {savedMessage}
                        </p>
                      )}
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setExpanded(open ? null : expense.id)}
                        className="flex w-full min-w-0 items-start gap-2 py-3 text-left text-[#315B42] sm:gap-3"
                      >
                        <span className="hidden rounded-xl bg-[#EDF6EF] p-2 sm:block">
                          <Receipt aria-hidden className="size-5" />
                        </span>
                        <span className="min-w-0 flex-1 break-words">
                          <span className="block text-sm font-bold">
                            {expense.merchant ||
                              expense.description ||
                              categoryLabels[expense.category]}
                          </span>
                          <span className="mt-1 block text-xs leading-5 text-[#58715D]">
                            {new Date(
                              expense.spend_date + "T12:00:00"
                            ).toLocaleDateString("en-CA", {
                              day: "numeric",
                              month: "short",
                            })}{" "}
                            · {categoryLabels[expense.category]} ·{" "}
                            {expense.pet_id
                              ? (petNames.get(expense.pet_id) ?? "Pet")
                              : "Household"}
                            {expense.receipt_url ? " · Receipt" : ""}
                          </span>
                          {expense.merchant && expense.description && (
                            <span className="block text-xs leading-5 text-[#58715D]">
                              {expense.description}
                            </span>
                          )}
                        </span>
                        <strong className="max-w-[42%] break-all text-sm tabular-nums">
                          {currency(expense.amount)}
                        </strong>
                        <ChevronDown
                          aria-hidden
                          className={
                            "size-4 shrink-0 " + (open ? "rotate-180" : "")
                          }
                        />
                      </button>
                      {open && (
                        <div className="pb-3 sm:pl-12">
                          <button
                            type="button"
                            disabled={formOpen}
                            className="min-h-10 text-sm font-bold text-[#315B42] underline"
                            onClick={() => startEdit(expense)}
                          >
                            Edit purchase
                          </button>
                          <PurchaseReceipt
                            expense={expense}
                            disabled={formOpen}
                            onRefresh={refresh}
                            onChange={(changed) =>
                              setExpenses((current) =>
                                current.map((item) =>
                                  item.id === changed.id ? changed : item
                                )
                              )
                            }
                          />
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
              {ordered.length > limit && (
                <button
                  className="min-h-11 text-sm font-bold text-[#315B42] underline"
                  onClick={() => setLimit((n) => n + 25)}
                >
                  Show more purchases
                </button>
              )}
              {!ordered.length && (
                <p className="py-5 text-center text-sm text-[#58715D]">
                  {expenses.length
                    ? "No matching expenses. Try different filters."
                    : "No spending recorded for this month yet."}
                </p>
              )}
            </>
          )}
        </section>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E1EAE1] bg-white px-4 py-3">
          <p className="flex items-center gap-2 text-xs leading-5 text-[#687B6C]">
            <PawPrint
              className="size-4 shrink-0 text-[#5F8A67]"
              aria-hidden="true"
            />
            Pet medical and grooming reports live in each pet’s Care History.
          </p>
          <Link
            to="/account/reports"
            className="inline-flex shrink-0 items-center gap-1 text-sm font-bold text-[#3F7652]"
          >
            Care History <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </AccountContentContainer>
    </div>
  );
}
