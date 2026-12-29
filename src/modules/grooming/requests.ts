import { siteLocale } from "@/i18n/language";
import { http, HttpError } from "@/lib/http";
import {
  getPaymentSessionRedirectUrl,
  type PaymentSessionOut,
} from "@/lib/api";
export type Mode = "home" | "van" | "studio" | "salon";
export const names: Record<Mode, string> = {
  home: "In your home",
  van: "Mobile grooming van",
  studio: "Studio",
  salon: "Salon",
};
export type Pet = {
  id: number;
  name: string;
  breed: string;
  pet_type: string;
  weight_value?: string;
  weight_unit: string;
};
export type Rate = {
  pet: string;
  breed: string;
  service: number;
  unit: string;
  low: string;
  high: string | null;
  price: string;
};
export type Extra = { label: string; price: string };
export type Provider = {
  revision: number;
  modes: Mode[];
  location: number | null;
  address: string;
  name: string;
  prices: Rate[];
  extras: Extra[];
};
export type Place = {
  id: number;
  revision?: number;
  name: string;
  city: string;
  favorite: boolean;
  modes: Mode[];
  rating: number | null;
  reviews: number;
};
export type Quote = {
  stars?: number | null;
  reviews?: number;
  id: number;
  name: string;
  time: string;
  note: string;
  totals: Record<string, string>;
  parts: { base: string; extras: Extra[] };
};
export type Job = {
  pet_id?: number;
  id: number;
  mode: Mode;
  location?: string;
  address?: string;
  service: string;
  time: string;
  closes: string;
  city: string;
  state: string;
  // Visits retain their time when the pet details are no longer shared.
  details: Partial<{
    name: string;
    pet_type: string;
    breed: string;
    weight: string;
    unit: string;
    height_cm?: string;
    notes: string;
  }>;
  claim?: { title: string; status: string };
  can_confirm?: boolean;
  quotes: Quote[];
  waiting: number;
  booking?: number;
  suggestion?: string;
  bid?: { amount: string; time: string; status: string };
};
export type Dashboard = {
  home?: {
    address: string;
    postal_code: string;
    service_area_id: number;
  } | null;
  pets: Pet[];
  services: { id: number; name: string }[];
  areas: { id: number; city: string }[];
  mine: Job[];
  inbox: Job[];
  hosting: boolean;
  travel: boolean;
  provider: Provider | null;
  name: string;
  defaults: Mode[];
  claims: {
    id: number;
    target: number;
    title: string;
    pet: number | null;
    expires: string;
  }[];
};
export type Act = (
  task: () => Promise<string>,
  next?: string,
  kind?: "visit-decision" | "refresh"
) => Promise<void>;
export const base = "/api/grooming-requests/";
export const fetchData = async <T>(path: string) =>
  (await http.get<T>(base + path, { cache: "no-store" })).data;
export const submit = async <T>(path: string, data: unknown) =>
  (await http.post<T>(base + path, data)).data;
export function issue(e: unknown) {
  if (e instanceof HttpError) {
    const detail = (e.data as { detail?: unknown; error?: string })?.detail;
    return typeof detail === "string"
      ? detail
      : Array.isArray(detail)
        ? "Check the required fields, amounts and times."
        : (e.data as { error?: string })?.error ||
          "Unable to save. Refresh and try again.";
  }
  return e instanceof Error
    ? e.message
    : "Check your connection and try again.";
}
export async function pay(id: number) {
  const result = await http.post<PaymentSessionOut>(
    "/api/payments/payments/create_deposit_session?booking_id=" +
      id +
      "&choose_payment_method=true",
    undefined
  );
  const url = getPaymentSessionRedirectUrl(result.data);
  if (!url) throw new Error("Check your order status before retrying payment.");
  window.location.assign(url);
  return "Opening secure checkout…";
}
export const price = (s: string | number) => "CA$" + Number(s).toFixed(2);
const pacific = "America/Vancouver";
export const when = (s: string) =>
  new Date(s).toLocaleString(siteLocale(), {
    timeZone: pacific,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
export function localInput(s: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: pacific,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(s));
  const values = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return (
    values.year +
    "-" +
    values.month +
    "-" +
    values.day +
    "T" +
    values.hour +
    ":" +
    values.minute
  );
}
export const card =
  "rounded-2xl border border-[#E3DFD8] bg-white p-5 shadow-sm sm:p-6 space-y-4";
export const action =
  "inline-flex items-center justify-center rounded-xl bg-[var(--accent)] px-5 py-3 text-sm font-bold text-white disabled:opacity-50";
export const plain =
  "inline-flex items-center justify-center rounded-xl border border-[#DBDAD4] bg-white px-4 py-2.5 font-semibold text-sm text-[var(--accent)]";
export const title = "font-comfortaa text-xl font-bold tracking-tight";
export const grid = "grid gap-4 sm:grid-cols-2";
