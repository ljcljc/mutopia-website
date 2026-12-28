import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { completedSalonChecks } from "@/lib/salonReport";
import { SalonVisitNotes } from "./SalonVisitNotes";

const visit = {
  observations: { observation_tags: ["paw_licking"] },
  overall_professional_impression: "grade_b", overall_note: "Brushed gently", handover_note: "Use the soft brush",
  photos: [
    { area: "left_ear", description: "Sensitive", finding_hints: ["redness", "unknown"] },
    { area: "left_ear", description: "Sensitive", finding_hints: ["redness"] },
    { area: "right_ear", description: "Second note" },
    { area: "coat_skin", description: "", finding_hints: ["parasites"] },
    { area: "left_eye", description: "" },
    { area: "other", description: "Unrelated field" },
  ],
  analysis_results: {
    skin: { status: "normal", description: "Visible coat appears smooth" },
    ear: { status: "attention_needed", description: "Ear follow-up" },
    eye: { status: "failed", description: "Unfinished observation" },
    mouth: { status: "normal", description: "  " },
    extra: { status: "normal", description: "Unknown field" },
  },
};

afterEach(cleanup);

describe("Salon report while the AI summary is incomplete", () => {
  it("never labels a failed or missing check as clear in a completed report", () => {
    expect(completedSalonChecks(visit.analysis_results).map(([area]) => area)).toEqual(["skin", "ear"]);
    expect(completedSalonChecks(undefined)).toEqual([]);
  });

  it.each(["running", "pending", "failed"])("uses the groomer's entries while %s", status => {
    render(<SalonVisitNotes visit={{ ...visit, analysis_status: status }} />);
    const notes = within(screen.getByRole("region", {name: "Salon observations"}));
    for (const text of [/5 photos across 4 areas/, "Left ear", "Right ear", "Redness · Sensitive",
      "Second note", "Possible signs of parasites", "Use the soft brush", "Paw licking"]) {
      expect(notes.getByText(text)).toBeVisible();
    }
    expect(notes.queryByText(/Ear follow-up/)).toBeNull();
    const partial = within(screen.getByRole("region", {name: "Partial AI observations"}));
    expect(partial.getByText(/Ear follow-up/)).toBeVisible();
    expect(partial.getByText(/Visible coat/)).toBeVisible();
    expect(screen.queryByText(/Unfinished observation|Unknown field|Unrelated field|No concern flagged/i)).toBeNull();
  });

  it("keeps a photo-only handoff useful without implying successful AI review", () => {
    render(<SalonVisitNotes visit={{
      analysis_status: "failed", overall_note: "", handover_note: "", observations: {},
      overall_professional_impression: "", photos: [{ area: "left_eye", description: "Tear staining" }],
    }} />);
    expect(screen.getByText(/1 photo across 1 area/)).toBeVisible();
    expect(screen.getByText("Tear staining")).toBeVisible();
    expect(screen.queryByText(/Partial AI|No concern|AI summary ready/)).toBeNull();
  });

  it("removes the partial section as soon as the completed report arrives", () => {
    const { rerender } = render(<SalonVisitNotes visit={{ ...visit, analysis_status: "pending" }} />);
    rerender(<SalonVisitNotes visit={{ ...visit, analysis_status: "succeeded" }} />);
    expect(screen.queryByText(/Partial AI|Ear follow-up|Visible coat/)).toBeNull();
    expect(screen.getByText("Brushed gently")).toBeVisible();
  });
});
