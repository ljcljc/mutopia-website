import { uiText } from "@/i18n/language";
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

// A dictation may include a final period or a typographic apostrophe. Match
// whole answers only: "no change" and "normal except..." need different paths.
export function checkinChoice(text: string) {
  const reply = text.trim().toLowerCase().replace(/’/g, "'").replace(/\s+/g, " ")
    .replace(/\s*[.!。！]+$/, "").trim();
  if (["skip", "skip this", "passer", "跳过"].includes(reply)) return "skip";
  if ([
    "normal", "usual", "same", "as usual", "no change", "no changes", "unchanged",
    "not changed", "not different", "same as usual", "eating normally", "happy as usual", "good",
    "comme d'habitude", "normale", "aucun changement", "pas de changement", "rien de changé",
    "appétit normal", "heureux comme d'habitude", "bien",
    "正常", "没变", "没变化", "没有变化", "没有改变", "没什么变化", "没什么不同", "和平时一样",
    "跟平时一样", "一切正常", "食欲正常", "排便正常", "便便正常", "心情很好", "很好", "和往常一样",
  ].includes(reply)) return "usual";
  if ([
    "changed", "different", "a change", "different today", "ate less / changed", "softer / changed",
    "not normal", "not as usual", "différent", "différente", "différent aujourd'hui",
    "changement", "ça a changé", "inhabituel", "inhabituelle", "mange moins ou différemment",
    "selles molles ou inhabituelles", "有变化", "有变化了", "变化了", "变了", "有点变化",
    "不正常", "异常", "不一样", "不一样了", "今天不一样了", "和平时不同", "跟平时不一样",
    "吃得少或有变化", "偏软或有变化",
  ].includes(reply)) return "change";
  return "description";
}

// Only accept an explicit total. Keep uncertain ranges and mixed descriptions as notes.
export function movementTotals(input: string, allowBareMinutes = false): { minutes?: number; km?: number } {
  const raw = input.trim().normalize("NFC").toLowerCase().replace(/’/g, "'")
    .replace(/\s+/g, " ").replace(/[。.!！]$/, "").trim();
  let text = raw.replace(/^(?:(?:we |i )?(?:walked|played|ran|hiked)(?: for)? |(?:j'ai |on a |nous avons )?marché(?: pendant)? |(?:散步了?|走了|运动了?)\s*)/, "");

  // Extract the unit-qualified distance before looking for a duration. A comma
  // can separate the two measures or be the decimal mark inside a distance.
  const distance = text.match(/(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:km|kilomet(?:er|re)s?|kilomètres?|公里|千米)$/);
  const km = distance ? Number(distance[1].replace(",", ".")) : undefined;
  if (distance) {
    const before = text.slice(0, distance.index);
    if (/\d[.,]?$/.test(before)) return {}; // Never split a longer numeric value.
    text = before.trim().replace(/(?:and|et|,|，|·|和)?\s*(?:走了)?$/, "").trim();
    if (before && !text) return {};
  }

  let minutes: number | undefined;
  const mins = text.match(/^(\d{1,4})\s*(?:min(?:ute)?s?|分钟)$/);
  const hours = text.match(/^(\d{1,2})\s*(hours?|hrs?|heures?|h|小时)(?:\s*(?:(?:and|et)\s+)?(\d{1,2})\s*(min(?:ute)?s?|分钟)?)?$/);
  if (mins) minutes = Number(mins[1]);
  else if (text === "半小时") minutes = 30;
  else if (hours) {
    const remainder = Number(hours[3] ?? 0);
    // Only the compact "1 h 30" notation permits minutes without a unit.
    if (remainder >= 60 || (hours[3] && !hours[4] && hours[2] !== "h")) return {};
    minutes = Number(hours[1]) * 60 + remainder;
  } else if (allowBareMinutes && /^\d{1,4}$/.test(raw)) minutes = Number(raw);
  else if (text || km === undefined) return {};

  if (minutes !== undefined && minutes > 1440) return {};
  return { minutes, km };
}

function addNote(previous = "", next = "") {
  // Keep existing free-form notes intact. Only de-duplicate the newly added lines.
  const existing = new Set(previous.split("\n"));
  const additions = [...new Set(next.trim().split("\n"))].filter(line => line && !existing.has(line));
  return [previous, ...additions].filter(Boolean).join("\n");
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

type DailyValues = ReturnType<typeof dailyUpdate>;

export function dailyMatches(saved: PetDailyLogOut, next: DailyValues) {
  return (Object.keys(next) as (keyof DailyValues)[]).every(key => {
    const a = saved[key], b = next[key];
    if (key === "activity_distance_km" && a != null && b != null) return Number(a) === Number(b);
    return a === b;
  });
}

// Only values that would actually be replaced need confirmation. Notes are additive.
export function dailyReplacements(saved: PetDailyLogOut, next: DailyValues) {
  const rows: { label: string; before: string; after: string }[] = [];
  const describe = (status: string, detail: string) =>
    [status.charAt(0).toUpperCase() + status.slice(1), detail].filter(Boolean).join(" · ");
  for (const field of ["appetite", "stool", "mood"] as const) {
    const status = `${field}_status` as const;
    const details = `${field}_details` as const;
    if (saved[status] === "unrecorded" || next[status] === "unrecorded") continue;
    if (saved[status] !== next[status] || saved[details] !== next[details]) {
      rows.push({
        label: { appetite: "Appetite", stool: "Stool", mood: "Mood" }[field],
        before: describe(saved[status], saved[details]), after: describe(next[status], next[details]),
      });
    }
  }
  for (const [field, label, unit] of [
    ["activity_minutes", "Activity", "min"], ["activity_distance_km", "Distance", "km"],
  ] as const) {
    if (saved[field] != null && next[field] != null && Number(saved[field]) !== Number(next[field])) {
      rows.push({ label, before: saved[field] + " " + unit, after: next[field] + " " + unit });
    }
  }
  return rows;
}

export function checkDailyRecord(log: PetDailyLogOut | null, petId: number, day: string) {
  if (log === null) return null;
  if (!log || log.pet_id !== petId || log.log_date !== day || typeof log.updated_at !== "string" || !log.updated_at.trim()
    || !["normal", "changed", "unrecorded"].includes(log.appetite_status)
    || !["normal", "changed", "unrecorded"].includes(log.stool_status)
    || !["good", "different", "unrecorded"].includes(log.mood_status)
    || [log.appetite_details, log.mood_details, log.stool_details, log.water_note, log.medication_note, log.notes]
      .some(value => typeof value !== "string")
    || log.activity_minutes === undefined || log.activity_distance_km === undefined) {
    throw new Error("We couldn’t verify this pet’s check-in. Your draft is here. Please try again.");
  }
  return log;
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
      return { text: uiText("{0}’s two-week Care Summary is ready.", pet.name), label: "Read summary",
        to: `/account/reports?pet_id=${pet.id}&end_date=${report[2]}` };
    }
  }
  const low = supplies.find(item => item.is_low && item.remind_when_low && (item.pet_id === pet.id || item.pet_id === null));
  if (low) return { text: `Your last count for ${low.name} was low. Is it time to restock?`, label: "Check supplies", to: supplyLink(low, pet.id) };
  return undefined;
}
