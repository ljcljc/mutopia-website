import { describe, it, expect } from "vitest";
import { confirmedPurchase, confirmedVisit, SubmissionConflict } from "./ownerSubmission";

const purchase = {
  pet_id: 1, category: "food" as const, spend_date: "2026-01-05", amount: 21,
  merchant: "Store", description: "Treats", idempotency_key: "fixture-one"
};
const saved = { ...purchase, id: 12, amount: "21.00", currency: "CAD", receipt_url: null };
const visit = {
  visit_date: "2026-01-09", reason: "Checkup", clinic_name: "Clinic", treatment: "Note",
  cost_amount: null, idempotency_key: "fixture-two"
};
const history = { ...visit, pet_id: 1, pet_name: "Maple", id: 12, documents: [], summary: "Note", created_at: "" };
const result = <T,>(data:T) => Promise.resolve({data});

describe("owner record confirmation", () => {
  it("accepts normalized identical retries with the original record", async () => {
    expect(await confirmedPurchase({...purchase, merchant:" Store "}, result(saved))).toBe(saved);
    expect(await confirmedVisit(1, {...visit, reason:" Checkup "}, result(history))).toBe(history);
  });

  it.each([{pet_id:null},{amount:"12"},{merchant:"Other"},{description:"Toy"},{spend_date:"2026-01-02"},{category:"other" as const}])(
    "does not give a stale purchase to the upload step (%o)", async patch => {
      await expect(confirmedPurchase(purchase, result({...saved,...patch}))).rejects.toBeInstanceOf(SubmissionConflict);
    }
  );
  it.each([{cost_amount:0},{reason:"Other"},{clinic_name:"Another"},{visit_date:"2026-01-11"},
    {observed_signs:"Other"},{clinic_findings:"Other"},{treatment:"New"},{follow_up:"Next week"}])(
    "does not give an edited visit to the upload step (%o)", async patch => {
      await expect(confirmedVisit(1, visit, result({...history,...patch}))).rejects.toBeInstanceOf(SubmissionConflict);
    }
  );
  it("does not offer a duplicate save for an invalid or unrelated response",async()=>{
    await expect(confirmedVisit(2, visit, result(history))).rejects.toThrow(/confirm this pet/);
    await expect(confirmedPurchase(purchase, result({...saved,id:0}))).rejects.toThrow(/confirm the saved/);
    const error={status:409,data:{code:"unrelated"}};
    await expect(confirmedPurchase(purchase, Promise.reject(error))).rejects.toBe(error);
  });
  it("recognizes the server conflict on both creation routes", async () => {
    const error={status:409,data:{code:"idempotency_conflict"}};
    await expect(confirmedPurchase(purchase, Promise.reject(error))).rejects.toMatchObject({kind:"expense"});
    await expect(confirmedVisit(1,visit, Promise.reject(error))).rejects.toMatchObject({kind:"visit"});
  });
});
