import { describe, expect, it } from "vitest";
import type { PetDailyLogOut, PetReminders, PetSupplyItemOut } from "@/lib/api";
import { checkinChoice, dailyMatches, dailyReplacements, dailyUpdate, movementTotals, nextCareStep, type CapturedDaily } from "./companionDaily";

const day = "2026-12-24";
const pet = { id: 7, name: "Clover" };
const now = Date.parse("2026-12-24T18:00:00Z");
const notice = { type: "benefit", channel: "in_app", is_read: false, sent_at: "2026-12-21T16:00:00Z",
  link_uri: "/account/reports?pet_id=7&end_date=2026-12-20" };
const low = { id: 23, name: "Kibble", is_low: true, remind_when_low: true, pet_id: 7 } as PetSupplyItemOut;
const draft: CapturedDaily = { appetite: null, stool: null, mood: null, activity: null, water: null, medication: null, extra: null };

describe("Companion suggestions", () => {
  it("links only to the selected pet’s recent unread report", () => {
    for (const change of [
      { is_read: true }, { sent_at: "2026-12-07T15:00:00Z" }, { channel: "email" }, { type: "service" },
      { link_uri: notice.link_uri.replace("id=7", "id=17") }, { link_uri: notice.link_uri + "&next=https://example.org" },
      { link_uri: notice.link_uri.replace("12-20", "12-30") }, { link_uri: "https://example.org" },
    ]) {
      expect(nextCareStep(pet, undefined, [], [{ ...notice, ...change }], now)).toBeUndefined();
    }
    expect(nextCareStep(pet, undefined, [low], [notice], now)?.to).toBe(notice.link_uri);
  });

  it("prioritises a scheduled reminder without offering a salon booking", () => {
    const plan = { pet_id: 7, today: day, plan: { favourite_kind: "salon" }, upcoming: [
      { kind: "grooming_due", due: "2026-12-26", remind_on: day, label: "Grooming" },
    ] } as PetReminders;
    const action = nextCareStep(pet, plan, [low], [notice], now);
    expect(action?.to).toBe("/account/reports?pet_id=7&reminders=1");
    expect(action?.text).toContain("Contact your salon");
    expect(nextCareStep(pet, { ...plan, pet_id: 8 }, [], [notice], now)?.to).toBe(notice.link_uri);
    expect(nextCareStep(pet, { ...plan, today: "2026-12-23" }, [], [], now)).toBeUndefined();
  });

  it("respects supply reminder preferences and pet boundaries", () => {
    expect(nextCareStep(pet, undefined, [low], [], now)?.to).toBe("/account/supplies?item=23&pet_id=7");
    expect(nextCareStep(pet, undefined, [{ ...low, pet_id: null }], [], now)?.to).toBe("/account/supplies?item=23&pet_id=7");
    expect(nextCareStep(pet, undefined, [{ ...low, pet_id: 9 }, { ...low, remind_when_low: false }], [], now)).toBeUndefined();
  });
});

describe("Companion daily records", () => {
  it.each([
    ["30 min, 2,5 km", 30, 2.5],
    ["On a marché 1 h 15 et 3,25 kilomètres.", 75, 3.25],
    ["1h30", 90, undefined],
    ["1 h 30 et 0,25 km", 90, 0.25],
    ["1 heure 5 minutes", 65, undefined],
    ["J’ai marché pendant 25 minutes", 25, undefined],
    ["2,05 km", undefined, 2.05],
    ["We walked for 1 hour and 10 minutes, 2.5 km", 70, 2.5],
    ["1 hr 30 min", 90, undefined],
    ["散步了1小时20分钟，走了2.5公里。", 80, 2.5],
    ["走了半小时", 30, undefined],
    ["散步了 0 分钟，0 公里", 0, 0],
    ["24 h", 1440, undefined],
  ] as const)("preserves the explicit walking total in %s", (reply, minutes, km) => {
    expect(movementTotals(reply, true)).toEqual({ minutes, km });
  });

  it.each([
    "1 h 30,250 km", "1 hour 10", "1 hr 20 mins 10000 km", "10 000 km",
    "1,250 km", "1.234 km", "24h01", "1 h 65 min", "1-2 h", "1 h to 2 h", "2 h 30 min 5 km 7 km",
    "90 min, 2 km and 3 km", "1 h 20 min plus 10 minutes", "environ 15 min",
    "walked for -5 minutes", "1,5 h", "睡了2小时", "运动了10到15分钟", "30 min, -2 km",
  ])("does not assume a walking total for %s", reply => {
    expect(movementTotals(reply, true).minutes).toBeUndefined();
    expect(movementTotals(reply, true).km).toBeUndefined();
  });

  it("keeps the other same-day measure when only distance is provided in French", () => {
    const saved: PetDailyLogOut = { ...dailyUpdate(draft, day, null), id: 8, pet_id: pet.id, updated_at: day,
      activity_minutes: 45, activity_distance_km: "1.50" };
    const next = dailyUpdate({ ...draft, activity: { status: "Movement", note: "2,75 kilomètres" } }, day, saved);
    expect(next).toMatchObject({ activity_minutes: 45, activity_distance_km: 2.75 });
    expect(dailyMatches({ ...saved, ...next, activity_distance_km: "2.75" }, next)).toBe(true);
    expect(dailyMatches(saved, next)).toBe(false);
  });

  it("recognises clear totals and leaves uncertain answers as notes", () => {
    expect(movementTotals("walked for 30 minutes, 2.5 km")).toEqual({ minutes: 30, km: 2.5 });
    expect(movementTotals("散步20分钟，1.25公里")).toEqual({ minutes: 20, km: 1.25 });
    expect(movementTotals("0 min").minutes).toBe(0);
    expect(movementTotals("10", true).minutes).toBe(10);
    for (const text of ["10", "10-15 minutes", "1500 min", "30 km and 20 km", "slept for 40 minutes", "-2 km"]) {
      expect(movementTotals(text).minutes).toBeUndefined();
      expect(movementTotals(text).km).toBeUndefined();
    }
  });

  it("compares actual answers and precise distances without asking about skipped fields or appended notes", () => {
    const saved: PetDailyLogOut = { ...dailyUpdate(draft, day, null), id: 8, pet_id: pet.id, updated_at: day,
      activity_minutes: 40, activity_distance_km: "2.50", stool_status: "changed", stool_details: "Soft",
      mood_status: "different", mood_details: "Quiet", water_note: "Normal" };
    const next = dailyUpdate({ ...draft, water: "More", stool: { status: "Changed", note: "Hard" },
      activity: { status: "Movement", note: "0 min and 2.5 km" } }, day, saved);
    expect(dailyReplacements(saved, next)).toEqual([
      { label: "Stool", before: "Changed · Soft", after: "Changed · Hard" },
      { label: "Activity", before: "40 min", after: "0 min" },
    ]);
    expect(next.water_note).toBe("Normal\nMore");
    expect(dailyMatches(saved, next)).toBe(false);
    const prior = { ...saved, notes: "First\n\nSecond\nFirst" };
    expect(dailyUpdate(draft, day, prior).notes).toBe(prior.notes);
    expect(dailyMatches({ ...saved, ...next, activity_distance_km: "2.50" }, next)).toBe(true);
    expect(dailyMatches({ ...saved, ...next, activity_minutes: null }, next)).toBe(false);
  });

  it("preserves fields on a partial update and never borrows a different date", () => {
    const old: PetDailyLogOut = { ...dailyUpdate(draft, day, null), id: 1, pet_id: pet.id, updated_at: day,
      activity_minutes: 40, activity_distance_km: "2.50", stool_status: "changed", stool_details: "Soft",
      medication_note: "Morning", notes: "First note" };
    const entry = { ...draft, water: "Refilled", activity: { status: "Movement", note: "0 min" } };
    const combined = dailyUpdate(entry, day, old);
    expect(combined).toMatchObject({ activity_minutes: 0, activity_distance_km: "2.50", stool_status: "changed",
      stool_details: "Soft", medication_note: "Morning", water_note: "Refilled" });
    expect(combined.notes).toContain("First note");
    expect(dailyUpdate(entry, day, { ...old, ...combined })).toEqual(combined);
    expect(dailyUpdate(entry, "2026-12-23", old).stool_details).toBe("");
  });
});

describe("spoken check-in answers", () => {
  it.each(["没有变化。", "No changes!", "Comme d’habitude.", "pas de changement"])(
    "recognizes only a clear usual answer: %s", text => expect(checkinChoice(text)).toBe("usual"));
  it.each(["Différent !", "有变化。", "A change", "not normal", "changed."])(
    "requests details for %s", text => expect(checkinChoice(text)).toBe("change"));
  it.each(["No change except lunch", "没变化但是睡得晚", "Selles plus claires", "Normal?", "not sure"])(
    "does not guess what %s means", text => expect(checkinChoice(text)).toBe("description"));
  it.each(["Passer.", "跳过。", "skip!"])(
    "allows skipping by voice: %s", text => expect(checkinChoice(text)).toBe("skip"));
});
