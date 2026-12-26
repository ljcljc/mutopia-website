import type { MessageOut, PetDailyLogOut, PetReminders, PetSupplyItemOut } from "@/lib/api";

export interface CapturedField {
  status: string;
  note?: string;
}

export interface CapturedDaily {
  appetite: CapturedField | null;
  stool: CapturedField | null;
  mood: CapturedField | null;
  activity: CapturedField | null;
  water: string | null;
  medication: string | null;
  extra: string | null;
}

// Only accept an explicit total. Keep uncertain ranges and mixed descriptions as notes.
export function movementTotals(input: string, allowBareMinutes = false) {
  const raw = input.trim().toLowerCase().replace(/[。.!]$/, "");
  const text = raw.replace(/^(?:(?:we |i )?(?:walked|played|ran|hiked)(?: for)? |(?:散步|走了|运动了?)\s*)/, "");
  const match = text.match(/^(?:(\d{1,4})\s*(?:min(?:ute)?s?|分钟))?(?:\s*(?:and|,|，|·)?\s*(\d{1,4}(?:\.\d{1,2})?)\s*(?:km|kilomet(?:er|re)s?|公里|千米))?$/);
  const minutes = match?.[1] ?? (allowBareMinutes && /^\d{1,4}$/.test(raw) ? raw : undefined);
  const km = match?.[2];
  if ((minutes && Number(minutes) > 1440) || (km && Number(km) > 9999.99)) return {};
  return {
    minutes: minutes ? Number(minutes) : undefined,
    km: km ? Number(km) : undefined,
  };
}

function addNote(previous = "", next = "") {
  return [...new Set([previous, next].flatMap(note => note.trim().split("\n")).filter(Boolean))].join("\n");
}

export function dailyUpdate(daily: CapturedDaily, date: string, previous: PetDailyLogOut | null) {
  const old = previous?.log_date === date ? previous : null;
  const movement = daily.activity;
  const totals = movementTotals(movement?.note ?? "");
  const activityNote = movement ? `Movement: ${movement.status}${movement.note ? " (" + movement.note + ")" : ""}` : "";
  const data: Omit<PetDailyLogOut, "id" | "pet_id" | "updated_at"> = {
    log_date: date,
    appetite_status: daily.appetite ? (daily.appetite.status === "Changed" ? "changed" : "normal") : old?.appetite_status ?? "unrecorded",
    appetite_details: daily.appetite ? daily.appetite.note ?? "" : old?.appetite_details ?? "",
    mood_status: daily.mood ? (daily.mood.status === "Different" ? "different" : "good") : old?.mood_status ?? "unrecorded",
    mood_details: daily.mood ? daily.mood.note ?? "" : old?.mood_details ?? "",
    stool_status: daily.stool ? (daily.stool.status === "Changed" ? "changed" : "normal") : old?.stool_status ?? "unrecorded",
    stool_details: daily.stool ? daily.stool.note ?? "" : old?.stool_details ?? "",
    activity_minutes: totals.minutes ?? old?.activity_minutes ?? null,
    activity_distance_km: totals.km ?? old?.activity_distance_km ?? null,
    water_note: addNote(old?.water_note, daily.water ?? ""),
    medication_note: addNote(old?.medication_note, daily.medication ?? ""),
    notes: addNote(old?.notes, addNote(activityNote, daily.extra ?? "")),
  };
  return data;
}

type Suggestion = { text: string; label: string; to: string };
type Notice = Pick<MessageOut, "channel" | "type" | "is_read" | "link_uri" | "sent_at">;

function recentDate(value: string, now: number) {
  const day = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === value
    && day <= now && now - day < 15 * 86400000;
}

export function supplyLink(item: Pick<PetSupplyItemOut, "id">, petId?: number | null) {
  return "/account/supplies?item=" + item.id + (petId ? "&pet_id=" + petId : "");
}

// No message text, arbitrary URLs or other pets' dates are shown or sent to the chat provider.
export function nextCareStep(
  pet: { id: number; name: string }, plan: PetReminders | undefined,
  supplies: PetSupplyItemOut[], messages: Notice[], now = Date.now(),
): Suggestion | undefined {
  const calendar = `/account/reports?pet_id=${pet.id}&reminders=1`;
  const due = plan?.pet_id === pet.id ? plan.upcoming.filter(row => row.remind_on <= plan.today) : [];
  const next = due.find(row => row.vet_index != null) ?? due[0];
  if (next) {
    const salon = next.kind === "grooming_due" && plan?.plan.favourite_kind === "salon";
    return {
      text: `${pet.name}’s calendar · ${next.label} · ${next.due}${salon ? ". Contact your salon directly to arrange a visit." : ""}`,
      label: "Review reminder", to: calendar,
    };
  }
  const reports = messages.filter(message => {
    const age = now - Date.parse(message.sent_at);
    return message.channel === "in_app" && message.type === "benefit" && !message.is_read
      && age >= 0 && age < 14 * 86400000;
  });
  for (const message of reports) {
    const report = message.link_uri?.match(/^\/account\/reports\?pet_id=(\d+)&end_date=(\d{4}-\d{2}-\d{2})$/);
    if (report && report[1] === String(pet.id) && recentDate(report[2], now)) {
      return { text: `${pet.name}’s two-week Care Summary is ready.`, label: "Read summary",
        to: `/account/reports?pet_id=${pet.id}&end_date=${report[2]}` };
    }
  }
  const low = supplies.find(item => item.is_low && item.remind_when_low && (item.pet_id === pet.id || item.pet_id === null));
  if (low) return { text: `Your last count for ${low.name} was low. Is it time to restock?`, label: "Check supplies", to: supplyLink(low, pet.id) };
  return undefined;
}
