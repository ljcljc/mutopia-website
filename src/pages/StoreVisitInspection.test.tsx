import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { InspectionPhotoReviewProps } from "@/modules/groomer/components/InspectionPhotoReview";
import StoreVisitInspection from "./StoreVisitInspection";

const api = vi.hoisted(() => ({
  getStoreVisit: vi.fn(),
  submitStoreVisit: vi.fn(),
  updateStoreVisitPhoto: vi.fn(),
  deleteStoreVisitPhoto: vi.fn(),
  uploadStoreVisitPhoto: vi.fn(),
  updateStoreVisit: vi.fn(),
}));
vi.mock("@/lib/api", () => api);
vi.mock("@/lib/imageCompression", () => ({ compressInspectionImage: async (file: File) => file }));
vi.mock("@/components/layout/AccountContentContainer", () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/common", () => ({
  OrangeButton: "button",
  BrownOutlineButton: "button",
}));
vi.mock("@/modules/groomer/components/InspectionAreaSection", () => ({
  InspectionAreaSection: ({
    onOpen,
    photos,
  }: {
    onOpen: (p: { id: number }) => void;
    photos: { id: number }[];
  }) => <button onClick={() => onOpen(photos[0])}>Edit first photo</button>,
}));
vi.mock("@/modules/groomer/components/InspectionPhotoReview", () => ({
  InspectionPhotoReview: ({
    open,
    activePhotoId,
    onChange,
    onClose,
  }: InspectionPhotoReviewProps) =>
    open &&
    activePhotoId !== null && (
      <div role="dialog">
        <span>Editing {activePhotoId}</span>
        <button onClick={() => {
          onChange(activePhotoId, "ai_scan", [], "First edit");
          onChange(activePhotoId, "ai_scan", [], "Second edit");
          onClose();
        }}>Save twice</button>
        <button
          onClick={() => {
            onChange(activePhotoId, "ai_scan", [], "Brushed today");
            onClose();
          }}
        >
          Save note
        </button>
        <button
          onClick={() => {
            onChange(activePhotoId, "normal", [], "");
            onClose();
          }}
        >
          Archive photo
        </button>
        <button
          onClick={() => {
            onChange(2, "ai_scan", [], "");
            onClose();
          }}
        >
          Select earlier ear in carousel
        </button>
      </div>
    ),
}));

const photo = (area: string, id: number, description?: string) => ({
  id,
  area,
  url: "/sample",
  classification: description === undefined ? "normal" : "ai_scan",
  description: description || "",
  finding_hints: [],
});
const all = [
  "coat_skin",
  "left_ear",
  "right_ear",
  "mouth",
  "left_eye",
  "right_eye",
  "posture",
].map((area, index) => photo(area, index + 1));
const draft = {
  id: 12,
  pet_id: 8,
  status: "draft",
  pet_name: "Maple",
  store_name: "Test salon",
  photos: all,
  overall_professional_impression: "grade_a",
  overall_note: "Prior note",
};
function Screen() {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <>
      <button onClick={() => navigate("?token=second")}>Scan next QR</button>
      <output>{location.pathname}</output>
      {location.pathname === "/grooming/check-in/inspection" && <StoreVisitInspection />}
    </>
  );
}
function open() {
  render(
    <MemoryRouter
      initialEntries={["/grooming/check-in/inspection?token=first"]}
    >
      <Screen />
    </MemoryRouter>
  );
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { resolve, promise };
}
const click = async (name: string | RegExp) =>
  fireEvent.click(await screen.findByRole("button", { name }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("in-store inspection recovery", () => {
  it("resumes at a blank AI note even with all seven areas photographed and opens the exact image", async () => {
    api.getStoreVisit.mockResolvedValue({
      ...draft,
      photos: [...all, photo("left_ear", 8, "  ")],
    });
    open();
    expect(await screen.findByText("Ear inspection")).toBeInTheDocument();
    expect(screen.getByText("4/5 photo steps complete")).toBeInTheDocument();
    expect(screen.getByText(/Left ear · photo 2/)).toBeInTheDocument();
    await click("Review photo");
    expect(screen.getByText("Editing 8")).toBeInTheDocument();
    await click("Save note");
    await waitFor(() =>
      expect(api.updateStoreVisitPhoto).toHaveBeenCalledWith(
        "first",
        8,
        expect.objectContaining({ description: "Brushed today" })
      )
    );
    expect(screen.getByText("5/5 photo steps complete")).toBeInTheDocument();
    await click("Back to notes");
    api.submitStoreVisit.mockResolvedValueOnce({ success: true, visit_id: draft.id });
    await click(/Submit & Generate/);
    expect(api.submitStoreVisit).toHaveBeenCalledWith(
      "first",
      expect.objectContaining({
        overall_note: "Prior note",
        photos: expect.arrayContaining([
          expect.objectContaining({ id: 8, description: "Brushed today" }),
        ]),
      })
    );
  });
  it("applies the two-image limit independently to both eyes", async () => {
    const valid = all.map((p) =>
      p.id === 5 || p.id === 6 ? photo(p.area, p.id, "Checked") : p
    );
    api.getStoreVisit.mockResolvedValue({
      ...draft,
      photos: [
        ...valid,
        photo("left_eye", 8, "Left"),
        photo("right_eye", 9, "Right"),
        photo("right_eye", 10, "Extra"),
      ],
    });
    open();
    expect(await screen.findByText(/Right eye · photo 3/)).toBeInTheDocument();
    await click("Review photo");
    expect(screen.getByText("Editing 10")).toBeInTheDocument();
    await click("Archive photo");
    expect(
      await screen.findByText("5/5 photo steps complete")
    ).toBeInTheDocument();
  });
  it("never skips a required area and opens the missing AI note on Next", async () => {
    api.getStoreVisit.mockResolvedValue({
      ...draft,
      photos: [...all.filter((p) => p.id !== 6), photo("mouth", 8, "")],
    });
    open();
    await click("Next step");
    expect(screen.getByText("Editing 8")).toBeInTheDocument();
    await click("Save note");
    await click("Next step");
    expect(screen.getByText("Eye inspection")).toBeInTheDocument();
    await click("Next step");
    expect(screen.queryByText("Posture")).toBeNull();
    expect(screen.queryByRole("button", { name: "Back to notes" })).toBeNull();
  });
  it("returns to an earlier area edited from the carousel and keeps the final notes", async () => {
    api.getStoreVisit.mockResolvedValue(draft);
    open();
    const note = await screen.findByDisplayValue("Prior note");
    fireEvent.change(note, { target: { value: "Still here" } });
    await click(/Previous/);
    await click("Edit first photo");
    await click("Select earlier ear in carousel");
    await click(/Add Notes/);
    expect(await screen.findByText("Ear inspection")).toBeInTheDocument();
    expect(api.submitStoreVisit).not.toHaveBeenCalled();
    await click("Save note");
    await click("Back to notes");
    expect(screen.getByDisplayValue("Still here")).toBeInTheDocument();
  });
  it("blocks navigation while a photo is being removed and requires its replacement", async () => {
    const removal = deferred<void>();
    api.deleteStoreVisitPhoto.mockReturnValue(removal.promise);
    api.getStoreVisit.mockResolvedValue({
      ...draft,
      photos: all.filter((p) => p.id !== 3),
    });
    open();
    await click("Remove photo");
    expect(screen.getByRole("button", { name: "Next step" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Previous/ })).toBeDisabled();
    await act(async () => removal.resolve());
    expect(screen.queryByText("Remove photo")).toBeNull();
    await click("Next step");
    expect(screen.getByText("Ear inspection")).toBeInTheDocument();
  });
  it("allows retrying a failed load with the same QR", async () => {
    api.getStoreVisit
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValue(draft);
    open();
    await click("Try again");
    expect(await screen.findByDisplayValue("Prior note")).toBeInTheDocument();
    expect(api.getStoreVisit).toHaveBeenLastCalledWith("first");
  });
  it("clears the previous draft synchronously while loading another pet", async () => {
    const next = deferred<typeof draft>();
    api.getStoreVisit
      .mockResolvedValueOnce(draft)
      .mockReturnValueOnce(next.promise);
    open();
    await screen.findByDisplayValue("Prior note");
    await click("Scan next QR");
    expect(screen.queryByDisplayValue("Prior note")).toBeNull();
    expect(screen.queryByText(/Maple/)).toBeNull();
    await act(async () =>
      next.resolve({ ...draft, pet_name: "River", overall_note: "New note" })
    );
    expect(await screen.findByDisplayValue("New note")).toBeInTheDocument();
  });
  it("ignores an earlier QR loading after a second QR", async () => {
    const first = deferred<typeof draft>();
    api.getStoreVisit
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ ...draft, overall_note: "New note" });
    open();
    await click("Scan next QR");
    await screen.findByDisplayValue("New note");
    await act(async () => first.resolve(draft));
    expect(screen.queryByDisplayValue("Prior note")).toBeNull();
    expect(screen.getByDisplayValue("New note")).toBeInTheDocument();
  });
  it("does not open the old completion page when its submission finishes late", async () => {
    const first = deferred<void>();
    api.getStoreVisit
      .mockResolvedValueOnce(draft)
      .mockResolvedValueOnce({ ...draft, overall_note: "New note" });
    api.submitStoreVisit.mockReturnValue(first.promise);
    open();
    await click(/Submit & Generate/);
    await click("Scan next QR");
    await screen.findByDisplayValue("New note");
    await act(async () => first.resolve());
    expect(
      screen.getByText("/grooming/check-in/inspection")
    ).toBeInTheDocument();
  });
});

const report = "/grooming/check-in/complete";
const versioned = {
  ...draft,
  draft_version: "visit-v1",
  handover_note: "Original handover",
  observations: { observation_tags: [] as string[] },
};
function typeHandover(value: string) {
  fireEvent.change(screen.getByLabelText(/Handover note for the owner/), {
    target: { value },
  });
}
function changeSummary(value: string) {
  fireEvent.change(screen.getByLabelText("Note for the grooming report"), {
    target: { value },
  });
}

async function advanceDraftClock(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("salon photo revisions", () => {
  const revision = { ...versioned, photos: [...all, { ...photo("left_ear", 8, ""), photo_version: "p1" }] };

  it("uses the acknowledged revision when saving another note and submitting", async () => {
    api.getStoreVisit.mockResolvedValueOnce(revision);
    api.updateStoreVisitPhoto.mockResolvedValueOnce({ id: 8, photo_version: "p2" })
      .mockResolvedValueOnce({ id: 8, photo_version: "p3" });
    api.submitStoreVisit.mockResolvedValueOnce({ success: true, visit_id: draft.id });
    open();
    await click("Review photo");
    await click("Save twice");
    await waitFor(() => expect(api.updateStoreVisitPhoto).toHaveBeenCalledTimes(2));
    expect(api.updateStoreVisitPhoto.mock.calls.map(call => call[2].expected_photo_version)).toEqual(["p1", "p2"]);
    await click("Back to notes");
    await click(/Submit & Generate/);
    expect(api.submitStoreVisit).toHaveBeenCalledWith("first", expect.objectContaining({
      expected_draft_version: "visit-v1",
      photos: expect.arrayContaining([expect.objectContaining({
        id: 8, description: "Second edit", expected_photo_version: "p3",
      })]),
    }));
  });

  const noteReply = (description: string) => ({
    ...revision,
    photos: [...all, { ...photo("left_ear", 8, description), photo_version: "p2" }],
  });

  it("checks a lost note receipt before sending the next edit and preserves the latest text", async () => {
    api.getStoreVisit.mockResolvedValueOnce(revision).mockResolvedValueOnce(noteReply("First edit"));
    api.updateStoreVisitPhoto.mockRejectedValueOnce(new Error("reply lost"))
      .mockResolvedValueOnce({ id: 8, photo_version: "p3" });
    api.submitStoreVisit.mockResolvedValueOnce({ success: true, visit_id: draft.id });
    open();
    await click("Review photo");
    await click("Save twice");
    await waitFor(() => expect(api.updateStoreVisitPhoto).toHaveBeenCalledTimes(2));
    expect(api.updateStoreVisitPhoto.mock.calls.map(call => call[2].expected_photo_version)).toEqual(["p1", "p2"]);
    expect(api.getStoreVisit).toHaveBeenCalledTimes(2);
    await click("Back to notes");
    await click(/Submit & Generate/);
    expect(await screen.findByText(report)).toBeInTheDocument();
    expect(api.submitStoreVisit).toHaveBeenCalledWith("first", expect.objectContaining({
      photos: expect.arrayContaining([expect.objectContaining({
        id: 8, description: "Second edit", expected_photo_version: "p3",
      })]),
    }));
  });

  it.each([
    ["other note", noteReply("Other screen")],
    ["other tags", { ...revision, photos: [{ ...noteReply("First edit").photos[7], finding_hints: ["different"] }] }],
    ["removed photo", { ...revision, photos: all }],
    ["different area", { ...revision, photos: [{ ...noteReply("First edit").photos[7], area: "right_ear" }] }],
  ])("stops queued changes on %s after a lost reply", async (_reason, current) => {
    api.getStoreVisit.mockResolvedValueOnce(revision).mockResolvedValueOnce(current);
    api.updateStoreVisitPhoto.mockRejectedValueOnce({ status: 504 });
    open();
    await click("Review photo");
    await click("Save twice");
    await screen.findByRole("button", { name: "Reload saved draft" });
    expect(api.updateStoreVisitPhoto).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Second edit")).toBeInTheDocument();
    expect(api.submitStoreVisit).not.toHaveBeenCalled();
  });

  it.each([
    { ...noteReply("First edit"), id: 99 },
    { ...noteReply("First edit"), pet_id: 25 },
  ])("does not reuse another visit or pet's saved note", async current => {
    api.getStoreVisit.mockResolvedValueOnce(revision).mockResolvedValueOnce(current);
    api.updateStoreVisitPhoto.mockRejectedValueOnce(new Error("lost reply"));
    open();
    await click("Review photo");
    await click("Save twice");
    await screen.findByRole("button", { name: "Check again" });
    expect(api.updateStoreVisitPhoto).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Next step" })).toBeDisabled();
  });

  it("holds the queue offline and only reads the saved note on reconnect", async () => {
    api.getStoreVisit.mockResolvedValueOnce(revision).mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(noteReply("First edit"));
    api.updateStoreVisitPhoto.mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ id: 8, photo_version: "p3" });
    open();
    await click("Review photo");
    await click("Save twice");
    await screen.findByRole("button", { name: "Check again" });
    expect(api.updateStoreVisitPhoto).toHaveBeenCalledTimes(1);
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(api.updateStoreVisitPhoto).toHaveBeenCalledTimes(2));
    expect(api.updateStoreVisitPhoto.mock.calls[1][2]).toMatchObject({
      description: "Second edit", expected_photo_version: "p2",
    });
    expect(api.submitStoreVisit).not.toHaveBeenCalled();
  });

  it("opens the receipt without sending the next queued edit when another screen submitted", async () => {
    api.getStoreVisit.mockResolvedValueOnce(revision).mockResolvedValueOnce({ ...revision, status: "submitted" });
    api.updateStoreVisitPhoto.mockRejectedValueOnce({ status: 404 });
    open();
    await click("Review photo");
    await click("Save twice");
    await screen.findByText(report);
    expect(api.updateStoreVisitPhoto).toHaveBeenCalledTimes(1);
    expect(api.submitStoreVisit).not.toHaveBeenCalled();
  });

  it("ignores a late note read after scanning the next QR", async () => {
    const check = deferred<typeof revision>();
    api.getStoreVisit.mockResolvedValueOnce(revision).mockReturnValueOnce(check.promise)
      .mockResolvedValueOnce({ ...draft, id: 13, overall_note: "Next visit" });
    api.updateStoreVisitPhoto.mockRejectedValueOnce({ status: 502 });
    open();
    await click("Review photo");
    await click("Save twice");
    await waitFor(() => expect(api.getStoreVisit).toHaveBeenCalledTimes(2));
    await click("Scan next QR");
    await screen.findByDisplayValue("Next visit");
    await act(async () => check.resolve({ ...revision, status: "submitted" }));
    expect(api.updateStoreVisitPhoto).toHaveBeenCalledTimes(1);
    expect(screen.getByDisplayValue("Next visit")).toBeInTheDocument();
    expect(screen.queryByText(report)).toBeNull();
  });

  it("stops queued edits after another screen saves and keeps local text available to copy", async () => {
    api.getStoreVisit.mockResolvedValueOnce(revision);
    api.updateStoreVisitPhoto.mockRejectedValueOnce({ status: 409 });
    open();
    await click("Review photo");
    await click("Save twice");
    await screen.findByRole("button", { name: "Reload saved draft" });
    expect(api.updateStoreVisitPhoto).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Second edit")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next step" })).toBeDisabled();
    expect(api.submitStoreVisit).not.toHaveBeenCalled();
  });

  it("does not delete again or accept a changed photo after a conflict", async () => {
    api.getStoreVisit.mockResolvedValueOnce({
      ...versioned, photos: all.filter(p => p.id !== 3).map(p => ({ ...p, photo_version: "ear-1" })),
    });
    api.deleteStoreVisitPhoto.mockRejectedValueOnce({ status: 409 });
    open();
    await click("Remove photo");
    await screen.findByRole("button", { name: "Reload saved draft" });
    expect(api.deleteStoreVisitPhoto).toHaveBeenCalledWith("first", 2, "ear-1");
    expect(api.getStoreVisit).toHaveBeenCalledTimes(1);
    expect(api.deleteStoreVisitPhoto).toHaveBeenCalledTimes(1);
    expect(api.submitStoreVisit).not.toHaveBeenCalled();
  });
});

describe("salon final draft", () => {
  it("saves grade, notes and tags as a single edit and resumes on reload without submitting", async () => {
    api.getStoreVisit.mockResolvedValueOnce(versioned);
    api.updateStoreVisit.mockImplementation(async (_token, changes) => ({
      ...versioned,
      ...changes,
      draft_version: "visit-v2",
    }));
    open();
    await screen.findByDisplayValue("Original handover");
    // Only the interval between edits matters, even on a slow test runner.
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /Grade B/ }));
    await advanceDraftClock(400);
    fireEvent.click(screen.getByRole("button", { name: "Paw licking" }));
    await advanceDraftClock(400);
    changeSummary("Coat brushed");
    await advanceDraftClock(400);
    typeHandover("Remember the brush");
    await advanceDraftClock(599);
    expect(api.updateStoreVisit).not.toHaveBeenCalled();
    await advanceDraftClock(1);
    expect(screen.getByText(/Draft saved/)).toBeInTheDocument();
    vi.useRealTimers();
    expect(api.updateStoreVisit).toHaveBeenCalledTimes(1);
    expect(api.updateStoreVisit).toHaveBeenCalledWith("first", {
      expected_draft_version: "visit-v1",
      overall_professional_impression: "grade_b",
      overall_note: "Coat brushed",
      handover_note: "Remember the brush",
      observations: { observation_tags: ["paw_licking"] },
    });
    expect(api.submitStoreVisit).not.toHaveBeenCalled();
    cleanup();
    api.getStoreVisit.mockResolvedValueOnce(
      await api.updateStoreVisit.mock.results[0].value
    );
    open();
    expect(
      await screen.findByDisplayValue("Remember the brush")
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue("Coat brushed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Grade B/ })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: "Paw licking" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(api.updateStoreVisit).toHaveBeenCalledTimes(1);
  });
  it("separates edits after a pause and submits only the last saved version once", async () => {
    api.getStoreVisit.mockResolvedValueOnce(versioned);
    let revision = 1;
    api.updateStoreVisit.mockImplementation(async (_token, changes) => ({
      ...versioned,
      ...changes,
      draft_version: "visit-v" + ++revision,
    }));
    api.submitStoreVisit.mockResolvedValueOnce({ success: true, visit_id: versioned.id });
    open();
    await screen.findByDisplayValue("Original handover");
    vi.useFakeTimers();
    changeSummary("Coat brushed");
    await advanceDraftClock(600);
    expect(api.updateStoreVisit).toHaveBeenCalledTimes(1);
    expect(api.updateStoreVisit).toHaveBeenCalledWith(
      "first",
      expect.objectContaining({
        overall_note: "Coat brushed",
        handover_note: "Original handover",
        expected_draft_version: "visit-v1",
      })
    );
    typeHandover("Remember the brush");
    await advanceDraftClock(600);
    const latest = {
      overall_note: "Coat brushed",
      handover_note: "Remember the brush",
    };
    expect(api.updateStoreVisit).toHaveBeenCalledTimes(2);
    expect(api.updateStoreVisit).toHaveBeenLastCalledWith(
      "first",
      expect.objectContaining({ ...latest, expected_draft_version: "visit-v2" })
    );
    await advanceDraftClock(1200);
    expect(api.submitStoreVisit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Submit & Generate/ }));
    await advanceDraftClock(1200);
    expect(api.updateStoreVisit).toHaveBeenCalledTimes(2);
    expect(api.submitStoreVisit).toHaveBeenCalledTimes(1);
    expect(api.submitStoreVisit).toHaveBeenCalledWith(
      "first",
      expect.objectContaining({ ...latest, expected_draft_version: "visit-v3" })
    );
  });
  it("cancels a pending autosave when the salon scans another QR before the deadline", async () => {
    const next = {
      ...versioned,
      id: 19,
      pet_id: 9,
      pet_name: "Pine",
      handover_note: "Other pet",
      draft_version: "other-v1",
    };
    api.getStoreVisit.mockResolvedValueOnce(versioned).mockResolvedValueOnce(next);
    api.updateStoreVisit.mockImplementation(async (_token, changes) => ({
      ...next,
      ...changes,
      draft_version: "other-v2",
    }));
    open();
    await screen.findByDisplayValue("Original handover");
    vi.useFakeTimers();
    typeHandover("Earlier pet");
    await advanceDraftClock(599);
    fireEvent.click(screen.getByRole("button", { name: "Scan next QR" }));
    await advanceDraftClock(1200);
    expect(screen.getByDisplayValue("Other pet")).toBeInTheDocument();
    expect(api.updateStoreVisit).not.toHaveBeenCalled();
    typeHandover("New pet only");
    await advanceDraftClock(600);
    expect(api.updateStoreVisit).toHaveBeenCalledTimes(1);
    expect(api.updateStoreVisit).toHaveBeenCalledWith(
      "second",
      expect.objectContaining({
        handover_note: "New pet only",
        expected_draft_version: "other-v1",
      })
    );
    expect(screen.getByText(/Draft saved/)).toBeInTheDocument();
    expect(api.submitStoreVisit).not.toHaveBeenCalled();
  });
  it("saves immediately on submit, serializes later changes and submits exactly the last acknowledged version", async () => {
    api.getStoreVisit.mockResolvedValueOnce(versioned);
    api.submitStoreVisit.mockResolvedValueOnce({ success: true, visit_id: versioned.id });
    const first = deferred<typeof versioned>();
    const last = deferred<typeof versioned>();
    api.updateStoreVisit
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(last.promise);
    open();
    await screen.findByDisplayValue("Original handover");
    typeHandover("First change");
    await click("Save draft");
    expect(api.updateStoreVisit).toHaveBeenCalledTimes(1);
    typeHandover("Newer change");
    await click(/Submit & Generate/);
    expect(api.submitStoreVisit).not.toHaveBeenCalled();
    expect(api.updateStoreVisit).toHaveBeenCalledTimes(1);
    await act(async () =>
      first.resolve({
        ...versioned,
        handover_note: "First change",
        draft_version: "v2",
      })
    );
    expect(api.updateStoreVisit).toHaveBeenLastCalledWith(
      "first",
      expect.objectContaining({
        handover_note: "Newer change",
        expected_draft_version: "v2",
      })
    );
    expect(api.submitStoreVisit).not.toHaveBeenCalled();
    await act(async () =>
      last.resolve({
        ...versioned,
        handover_note: "Newer change",
        draft_version: "v3",
      })
    );
    expect(api.submitStoreVisit).toHaveBeenCalledTimes(1);
    expect(api.submitStoreVisit).toHaveBeenCalledWith(
      "first",
      expect.objectContaining({
        handover_note: "Newer change",
        expected_draft_version: "v3",
      })
    );
  });
  it("keeps local edits and lets the salon retry after a lost connection", async () => {
    api.getStoreVisit.mockResolvedValueOnce(versioned);
    api.updateStoreVisit
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({
        ...versioned,
        handover_note: "",
        draft_version: "v2",
      });
    open();
    await screen.findByDisplayValue("Original handover");
    // Submit before the debounce fires, even when the test runner is busy.
    vi.useFakeTimers();
    typeHandover("");
    fireEvent.click(screen.getByRole("button", { name: /Submit & Generate/ }));
    await advanceDraftClock(600);
    expect(api.updateStoreVisit).toHaveBeenCalledTimes(1);
    expect(api.submitStoreVisit).not.toHaveBeenCalled();
    expect(screen.getByText(/Couldn’t save/)).toBeInTheDocument();
    vi.useRealTimers();
    expect(screen.getByLabelText(/Handover note/)).toHaveValue("");
    await click("Try saving again");
    await screen.findByText(/Draft saved/);
    expect(api.updateStoreVisit).toHaveBeenCalledTimes(2);
    expect(api.updateStoreVisit).toHaveBeenLastCalledWith(
      "first",
      expect.objectContaining({
        handover_note: "",
        expected_draft_version: "visit-v1",
      })
    );
  });
  it("does not claim success if the server ignores the edited fields", async () => {
    api.getStoreVisit.mockResolvedValueOnce(versioned);
    api.updateStoreVisit.mockResolvedValueOnce({
      ...versioned,
      draft_version: "v2",
    });
    open();
    await screen.findByDisplayValue("Original handover");
    typeHandover("This changed");
    await click("Save draft");
    await screen.findByText(/Couldn’t save/);
    expect(screen.queryByText(/Draft saved/)).toBeNull();
    expect(screen.getByDisplayValue("This changed")).toBeInTheDocument();
  });
  it("blocks a conflicting draft without losing local text", async () => {
    api.getStoreVisit.mockResolvedValueOnce(versioned);
    api.updateStoreVisit.mockRejectedValueOnce({ status: 409 });
    open();
    await screen.findByDisplayValue("Original handover");
    typeHandover("Retain this");
    await click("Save draft");
    expect(
      await screen.findByRole("button", { name: "Reload saved draft" })
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue("Retain this")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Submit & Generate/ })
    ).toBeDisabled();
    expect(api.submitStoreVisit).not.toHaveBeenCalled();
  });
  it("blocks a version conflict at submit even when no new text is pending", async () => {
    api.getStoreVisit.mockResolvedValueOnce(versioned);
    api.submitStoreVisit.mockRejectedValueOnce({ status: 409 });
    open();
    await click(/Submit & Generate/);
    expect(
      await screen.findByRole("button", { name: "Reload saved draft" })
    ).toBeInTheDocument();
    expect(api.submitStoreVisit).toHaveBeenCalledWith(
      "first",
      expect.objectContaining({ expected_draft_version: "visit-v1" })
    );
  });
  it("rechecks a visible draft every minute without a second scan", async () => {
    vi.useFakeTimers();
    api.getStoreVisit.mockResolvedValueOnce(versioned).mockRejectedValueOnce({ status: 404 });
    open();
    await advanceDraftClock(0);
    expect(screen.getByDisplayValue("Original handover")).toBeInTheDocument();
    await advanceDraftClock(60_000);
    expect(screen.getByText("/grooming/check-in")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Original handover")).toBeNull();
    expect(api.getStoreVisit).toHaveBeenCalledTimes(2);
  });

  it("ignores an old access result after a different QR is scanned", async () => {
    const old = deferred<typeof versioned>();
    api.getStoreVisit.mockResolvedValueOnce(versioned).mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce({ ...versioned, pet_id: 99, id: 23, handover_note: "Second pet" });
    open();
    await screen.findByDisplayValue("Original handover");
    fireEvent.focus(window);
    fireEvent.focus(window);
    expect(api.getStoreVisit).toHaveBeenCalledTimes(2);
    await click("Scan next QR");
    await screen.findByDisplayValue("Second pet");
    await act(async () => old.resolve({ ...versioned, status: "submitted" }));
    expect(screen.getByDisplayValue("Second pet")).toBeInTheDocument();
    expect(screen.queryByText(report)).toBeNull();
  });

  it.each([403, 404, 410])("clears notes and photos on a revoked QR after resume (%i)", async (status) => {
    api.getStoreVisit.mockResolvedValueOnce(versioned).mockRejectedValueOnce({ status });
    open();
    await screen.findByDisplayValue("Original handover");
    fireEvent(document, new Event("visibilitychange"));
    await screen.findByText("/grooming/check-in");
    expect(screen.queryByDisplayValue("Original handover")).toBeNull();
    expect(screen.queryByRole("button", { name: /Submit & Generate/ })).toBeNull();
    expect(api.submitStoreVisit).not.toHaveBeenCalled();
  });

  it("does not display an unrelated visit or open its saved report on resume", async () => {
    api.getStoreVisit.mockResolvedValueOnce(versioned)
      .mockResolvedValueOnce({ ...versioned, status: "submitted", pet_id: 99 });
    open();
    await screen.findByDisplayValue("Original handover");
    fireEvent.focus(window);
    await screen.findByText("/grooming/check-in");
    expect(screen.queryByText(report)).toBeNull();
  });

  it("keeps local work during temporary connection loss and checks again when online", async () => {
    api.getStoreVisit.mockResolvedValueOnce(versioned).mockRejectedValueOnce({ status: 503 })
      .mockResolvedValueOnce({ ...versioned, status: "submitted" });
    open();
    await screen.findByDisplayValue("Original handover");
    fireEvent.focus(window);
    await waitFor(() => expect(api.getStoreVisit).toHaveBeenCalledTimes(2));
    expect(screen.getByDisplayValue("Original handover")).toBeInTheDocument();
    fireEvent(window, new Event("online"));
    await screen.findByText(report);
    expect(api.submitStoreVisit).not.toHaveBeenCalled();
  });

  it("never submits or retries an expired link", async () => {
    api.getStoreVisit.mockResolvedValueOnce(versioned);
    api.updateStoreVisit.mockRejectedValueOnce({ status: 404 });
    open();
    await screen.findByDisplayValue("Original handover");
    typeHandover("Unavailable");
    await click("Save draft");
    await screen.findByText(/no longer editable/);
    expect(screen.queryByRole("button", { name: /Submit & Generate/ })).toBeNull();
    expect(screen.queryByDisplayValue("Unavailable")).toBeNull();
    expect(screen.queryByText("Try saving again")).toBeNull();
    expect(api.submitStoreVisit).not.toHaveBeenCalled();
  });
  it("flushes on backgrounding and discards late responses on another scan", async () => {
    api.getStoreVisit
      .mockResolvedValueOnce(versioned)
      .mockResolvedValueOnce({
        ...versioned,
        id: 19,
        handover_note: "Other pet",
      });
    const first = deferred<typeof versioned>();
    api.updateStoreVisit.mockReturnValueOnce(first.promise);
    open();
    await screen.findByDisplayValue("Original handover");
    typeHandover("Earlier pet");
    act(() => window.dispatchEvent(new Event("pagehide")));
    expect(api.updateStoreVisit).toHaveBeenCalledTimes(1);
    await click("Scan next QR");
    await screen.findByDisplayValue("Other pet");
    await act(async () =>
      first.resolve({
        ...versioned,
        handover_note: "Earlier pet",
        draft_version: "v2",
      })
    );
    expect(screen.queryByDisplayValue("Earlier pet")).toBeNull();
    expect(screen.getByDisplayValue("Other pet")).toBeInTheDocument();
    expect(api.updateStoreVisit).toHaveBeenCalledTimes(1);
  });
});

describe("interrupted salon writes", () => {
  const ear = { ...versioned, photos: all.filter((p) => p.id !== 3) };
  const choose = async (...names: string[]) => {
    const input = await screen.findByLabelText("Choose photos for Right ear");
    fireEvent.change(input, {
      target: { files: names.map((name) => new File(["photo"], name, { type: "image/jpeg" })) },
    });
  };
  it("offers separate camera and library controls for each ear, with a single capture per camera", async () => {
    api.getStoreVisit.mockResolvedValueOnce(ear);
    open();
    for (const side of ["Left ear", "Right ear"]) {
      const camera = await screen.findByLabelText("Take photo for " + side);
      const album = screen.getByLabelText("Choose photos for " + side);
      expect(camera).toHaveAttribute("capture", "environment");
      expect(camera).not.toHaveAttribute("multiple");
      expect(album).not.toHaveAttribute("capture");
      expect(album).toHaveAttribute("multiple");
      expect(album.getAttribute("accept")).toContain("image/heic");
      fireEvent.change(camera, { target: { files: [] } });
    }
    expect(api.uploadStoreVisitPhoto).not.toHaveBeenCalled();
  });

  it("shows which photo is in flight and blocks cross-ear changes until it is confirmed", async () => {
    api.getStoreVisit.mockResolvedValueOnce(ear);
    const pending = deferred<(typeof all)[number]>();
    api.uploadStoreVisitPhoto.mockReturnValueOnce(pending.promise);
    open();
    const camera = await screen.findByLabelText("Take photo for Right ear");
    const file = new File(["photo"], "camera.jpg", { type: "image/jpeg" });
    fireEvent.change(camera, { target: { files: [file] } });
    await screen.findByText(/Right ear · uploading photo 1 of 1/);
    expect(screen.getByLabelText("Choose photos for Left ear")).toBeDisabled();
    expect(api.uploadStoreVisitPhoto).toHaveBeenCalledWith("first", "right_ear", file);
    await act(async () => pending.resolve(all[2]));
    expect(screen.getAllByText("Remove photo")).toHaveLength(2);
    expect(camera).toBeEnabled();
    expect(api.submitStoreVisit).not.toHaveBeenCalled();
  });

  it("does not send a broken image or retry the earlier uploads of a mixed batch", async () => {
    api.getStoreVisit.mockResolvedValueOnce(ear);
    api.uploadStoreVisitPhoto.mockResolvedValueOnce(all[2]);
    open();
    const album = await screen.findByLabelText("Choose photos for Right ear");
    const file = new File(["photo"], "camera.jpg", { type: "image/jpeg" });
    const empty = new File([], "empty.jpg", { type: "image/jpeg" });
    fireEvent.change(album, { target: { files: [file, empty, file] } });
    await screen.findByText(/Right ear · photo 2 of 3/);
    expect(screen.getByText(/1 more photo was not uploaded/)).toBeTruthy();
    expect(api.uploadStoreVisitPhoto).toHaveBeenCalledTimes(1);
    expect(api.getStoreVisit).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText("Remove photo")).toHaveLength(2);
    expect(album).toBeEnabled();
  });

  it("does not finish a pending camera upload on another visit after scanning a new code", async () => {
    api.getStoreVisit
      .mockResolvedValueOnce(ear)
      .mockResolvedValueOnce({
        ...ear,
        id: 99,
        pet_id: 42,
        pet_name: "Another pet",
        photos: [all[0]],
      });
    const pending = deferred<(typeof all)[number]>();
    api.uploadStoreVisitPhoto.mockReturnValueOnce(pending.promise);
    open();
    const image = new File(["photo"], "camera.jpg", { type: "image/jpeg" });
    fireEvent.change(await screen.findByLabelText("Take photo for Right ear"), {
      target: { files: [image] },
    });
    await waitFor(() => expect(api.uploadStoreVisitPhoto).toHaveBeenCalledTimes(1));
    await click("Scan next QR");
    await screen.findByLabelText("Take photo for Right ear");
    await act(async () => pending.resolve(all[2]));
    expect(screen.queryByText("Remove photo")).toBeNull();
    expect(screen.getByLabelText("Take photo for Right ear")).toBeEnabled();
  });

  it.each([0, 404, 504])("opens a saved report after a lost reply (%s) without sending twice", async (status) => {
    api.getStoreVisit.mockResolvedValueOnce(versioned).mockResolvedValueOnce({ ...versioned, status: "submitted" });
    api.submitStoreVisit.mockRejectedValueOnce({ status });
    open();
    await click(/Submit & Generate/);
    expect(await screen.findByText(report)).toBeInTheDocument();
    expect(api.submitStoreVisit).toHaveBeenCalledTimes(1);
  });

  it("double-checks a receipt for a different visit instead of showing success", async () => {
    api.getStoreVisit.mockResolvedValue(versioned);
    api.submitStoreVisit.mockResolvedValueOnce({ success: true, visit_id: 81 });
    open();
    await click(/Submit & Generate/);
    expect(await screen.findByText(/still a draft/)).toBeInTheDocument();
    expect(screen.queryByText(report)).toBeNull();
    expect(api.submitStoreVisit).toHaveBeenCalledTimes(1);
  });
  it("blocks writes while offline and only reads on reconnect", async () => {
    api.getStoreVisit.mockResolvedValueOnce(versioned).mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ ...versioned, status: "submitted" });
    api.submitStoreVisit.mockRejectedValueOnce(new Error("offline"));
    open();
    await click(/Submit & Generate/);
    await screen.findByRole("button", {name: "Check again"});
    expect(screen.getByRole("button", {name: /Submit & Generate/})).toBeDisabled();
    expect(screen.getByDisplayValue("Original handover")).toBeDisabled();
    fireEvent(window, new Event("online"));
    expect(await screen.findByText(report)).toBeInTheDocument();
    expect(api.submitStoreVisit).toHaveBeenCalledTimes(1);
  });

  it("retains a confirmed draft and waits for the groomer to resubmit", async () => {
    api.getStoreVisit.mockResolvedValue(versioned);
    api.submitStoreVisit.mockRejectedValueOnce(new Error("unavailable")).mockResolvedValueOnce({ success: true, visit_id: versioned.id });
    open();
    await click(/Submit & Generate/);
    await screen.findByText(/still a draft/);
    expect(screen.getByDisplayValue("Original handover")).toBeInTheDocument();
    expect(api.submitStoreVisit).toHaveBeenCalledTimes(1);
    await click(/Submit & Generate/);
    expect(await screen.findByText(report)).toBeInTheDocument();
  });

  it("never redirects for a mismatched or expired visit", async () => {
    api.getStoreVisit.mockResolvedValueOnce(versioned)
      .mockResolvedValueOnce({ ...versioned, status: "submitted", pet_id: 99 })
      .mockRejectedValueOnce({ status: 404 });
    api.submitStoreVisit.mockRejectedValueOnce(new Error("lost"));
    open();
    await click(/Submit & Generate/);
    await click("Check again");
    expect(await screen.findByText(/no longer editable/)).toBeInTheDocument();
    expect(screen.queryByText(report)).toBeNull();
    expect(screen.queryByRole("button", {name: /Submit & Generate/})).toBeNull();
    expect(screen.queryByDisplayValue("Original handover")).toBeNull();
  });

  it("does not replace the text of a draft that changed on a second device", async () => {
    api.getStoreVisit.mockResolvedValueOnce(versioned)
      .mockResolvedValueOnce({ ...versioned, draft_version: "other", handover_note: "Other saved note" });
    api.submitStoreVisit.mockRejectedValueOnce({status: 502});
    open();
    await click(/Submit & Generate/);
    await screen.findByRole("button", {name: "Reload saved draft"});
    expect(screen.getByDisplayValue("Original handover")).toBeInTheDocument();
    expect(screen.getByRole("button", {name: /Submit & Generate/})).toBeDisabled();
  });

  it("requires a new photo at the right step after another tab deleted an image", async () => {
    api.getStoreVisit.mockResolvedValueOnce(versioned).mockResolvedValueOnce(ear);
    api.submitStoreVisit.mockRejectedValueOnce({status: 422});
    open();
    await click(/Submit & Generate/);
    expect(await screen.findByText("Ear inspection")).toBeInTheDocument();
    expect(screen.getByText("4/5 photo steps complete")).toBeInTheDocument();
    expect(api.submitStoreVisit).toHaveBeenCalledTimes(1);
  });

  it("checks the saved images after a lost upload reply and preserves earlier notes", async () => {
    api.getStoreVisit.mockResolvedValueOnce({ ...ear, photos: ear.photos.map(p => p.id === 2 ? photo(p.area, 2, "Groomer note") : p) })
      .mockResolvedValueOnce(versioned);
    api.uploadStoreVisitPhoto.mockRejectedValueOnce(new Error("reply lost"));
    open();
    api.submitStoreVisit.mockResolvedValueOnce({ success: true, visit_id: versioned.id });
    await choose("right.jpg");
    await screen.findByText(/Check the saved photos/);
    expect(screen.getAllByText("Remove photo")).toHaveLength(2);
    await click("Back to notes");
    await click(/Submit & Generate/);
    expect(api.uploadStoreVisitPhoto).toHaveBeenCalledTimes(1);
    expect(api.submitStoreVisit).toHaveBeenCalledWith("first", expect.objectContaining({
      photos: expect.arrayContaining([expect.objectContaining({id: 2, description: "Groomer note"}), expect.objectContaining({id: 3})]),
    }));
  });

  it("stops a batch at the interruption and tells the salon about unattempted photos", async () => {
    api.getStoreVisit.mockResolvedValueOnce(ear).mockResolvedValueOnce(versioned);
    api.uploadStoreVisitPhoto.mockResolvedValueOnce(all[2]).mockRejectedValueOnce(new Error("offline"));
    open();
    await choose("one.jpg", "two.jpg", "three.jpg");
    await screen.findByText(/1 more photo was not uploaded/);
    expect(screen.getAllByText("Remove photo")).toHaveLength(2);
    expect(api.uploadStoreVisitPhoto).toHaveBeenCalledTimes(2);
  });

  it("checks a lost removal reply and never repeats the deletion", async () => {
    api.getStoreVisit.mockResolvedValueOnce(ear).mockResolvedValueOnce({ ...ear, photos: ear.photos.filter(p => p.id !== 2) });
    api.deleteStoreVisitPhoto.mockRejectedValueOnce(new Error("reply lost"));
    open();
    await click("Remove photo");
    expect(await screen.findByText(/photo was removed/)).toBeInTheDocument();
    expect(screen.queryByText("Remove photo")).toBeNull();
    expect(api.deleteStoreVisitPhoto).toHaveBeenCalledTimes(1);
  });

  it("ignores a late read after a new QR scan", async () => {
    const check = deferred<typeof versioned>();
    api.getStoreVisit.mockResolvedValueOnce(versioned).mockReturnValueOnce(check.promise)
      .mockResolvedValueOnce({ ...ear, id: 71 });
    api.submitStoreVisit.mockRejectedValueOnce(new Error("lost"));
    open();
    await click(/Submit & Generate/);
    await waitFor(() => expect(api.getStoreVisit).toHaveBeenCalledTimes(2));
    await click("Scan next QR");
    await screen.findByText("Ear inspection");
    await act(async () => check.resolve({ ...versioned, status: "submitted" }));
    expect(screen.queryByText(report)).toBeNull();
    expect(screen.getByText("Ear inspection")).toBeInTheDocument();
  });
});
