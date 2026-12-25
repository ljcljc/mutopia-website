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
      <StoreVisitInspection />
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
