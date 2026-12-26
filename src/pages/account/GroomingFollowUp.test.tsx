import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PetOut } from "@/lib/api";
import { careDateLabel } from "./carePeriod";
import { CareReminders } from "./CareReminders";

const api = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn(), full: vi.fn() }));
vi.mock("@/lib/api", () => ({
  getReminders: api.load, saveGroomingReminder: api.save, saveReminders: api.full,
}));

const pet = { id: 2, name: "Clover", pet_type: "dog" } as PetOut;
const initial = {
  pet_id: 2, today: "2026-12-24", default_grooming_days: null,
  guide: { young: false, wellness_options: true, has_weight: true, products: [] },
  upcoming: [], vet_history: [],
  plan: {
    revision: "rev1", last_bath: null, bath_days: null, last_grooming: null,
    grooming_days: null, favourite_name: "Previous", favourite_kind: "at_home", vet_dates: [],
  },
  last_service: { date: "2026-12-24", name: "Fixture Salon", kind: "salon" },
};
const saved = {
  ...initial, plan: { ...initial.plan, revision: "rev2", grooming_days: 42,
    favourite_name: "Fixture Salon", favourite_kind: "salon" },
  upcoming: [{ kind: "grooming_due", label: "Grooming", due: "2027-02-04",
    remind_on: "2027-01-28", note: "Contact your salon." }],
};
function show() {
  render(<MemoryRouter><CareReminders pet={pet} startGrooming /></MemoryRouter>);
}
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("Grooming follow-up", () => {
  it("previews both dates and replaces a favourite only on explicit request", async () => {
    api.load.mockResolvedValueOnce(initial);
    api.save.mockResolvedValueOnce(saved);
    show();
    fireEvent.click(await screen.findByText("6 weeks"));
    expect(screen.getByText("Next grooming · " + careDateLabel("2027-02-04"))).toBeTruthy();
    expect(screen.getByText("Inbox reminder · " + careDateLabel("2027-01-28"))).toBeTruthy();
    const box = screen.getByRole("checkbox", { name: /Remember Fixture Salon/ }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    fireEvent.click(button("Save grooming reminder"));
    expect(await screen.findByText(/Grooming reminder saved for Clover/)).toBeTruthy();
    expect(api.save).toHaveBeenCalledWith(2, { anchor: initial.today, revision: "rev1",
      grooming_days: 42, remember_name: "Fixture Salon", remember_kind: "salon" });
    expect(api.full).not.toHaveBeenCalled();
  });

  it("distinguishes future inbox reminders from dates that may already have passed", async () => {
    api.load.mockResolvedValueOnce({
      ...saved, upcoming: [
        ...saved.upcoming,
        { kind: "wellness", label: "Routine checkup", due: "2026-12-30", remind_on: "2026-12-16",
          note: "Check the saved date." },
      ],
    });
    render(<MemoryRouter><CareReminders pet={pet} /></MemoryRouter>);
    await screen.findByText("Routine checkup");
    expect(screen.getByText("Inbox reminder · " + careDateLabel("2027-01-28"))).toBeTruthy();
    expect(screen.queryByText("Inbox reminder · " + careDateLabel("2026-12-16"))).toBeNull();
  });

  it("uses a newer manual date without suggesting the older provider", async () => {
    api.load.mockResolvedValueOnce({ ...initial, today: "2026-12-26",
      plan: { ...initial.plan, last_grooming: "2026-12-25" } });
    api.save.mockResolvedValueOnce(saved);
    show();
    fireEvent.click(await screen.findByText("Custom"));
    expect(screen.queryByRole("checkbox")).toBeNull();
    for (const value of ["", "0", "366", "1.5"]) {
      fireEvent.change(screen.getByRole("spinbutton"), { target: { value } });
      expect(button("Save grooming reminder").disabled).toBe(true);
    }
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "41" } });
    fireEvent.click(button("Save grooming reminder"));
    await screen.findByText(/Grooming reminder saved for Clover/);
    expect(api.save).toHaveBeenCalledWith(2, { anchor: "2026-12-25", revision: "rev1", grooming_days: 41 });
  });

  it("never guesses the date if no previous visit is available", async () => {
    api.load.mockResolvedValueOnce({ ...initial, last_service: null });
    show();
    fireEvent.click(await screen.findByText("Add grooming date"));
    expect(screen.getByLabelText("Last grooming outside Mutopia")).toBeTruthy();
    expect(api.save).not.toHaveBeenCalled();
  });

  it("reloads the saved plan after a conflict, then confirms turning off only grooming", async () => {
    api.load.mockResolvedValueOnce(initial).mockResolvedValueOnce(saved);
    api.save.mockRejectedValueOnce(new Error("Another device changed this reminder."))
      .mockResolvedValueOnce({ ...saved, plan: { ...saved.plan, grooming_days: 0 }, upcoming: [] });
    show();
    fireEvent.click(await screen.findByText("4 weeks"));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(button("Save grooming reminder"));
    expect((await screen.findByRole("alert")).textContent).toContain("Another device");
    fireEvent.click(button("Reload saved reminders"));
    expect((await screen.findByText("6 weeks")).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(button("Turn off grooming reminders"));
    expect(api.save).toHaveBeenCalledTimes(1);
    fireEvent.click(button("Confirm turn off"));
    expect(await screen.findByText("Grooming reminders are off for Clover.")).toBeTruthy();
    expect(api.save).toHaveBeenLastCalledWith(2, { anchor: initial.today, revision: "rev2", grooming_days: 0 });
    expect(api.full).not.toHaveBeenCalled();
  });
});
