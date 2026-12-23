import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { PetReminders, VetDate } from "@/lib/api";
import { VetReminderEditor } from "./VetReminderEditor";
import { nextCalendarDate } from "./preventiveCalendar";

const start = (kind: VetDate["kind"], matches = true) => {
  const save = vi.fn();
  const data = {
    today: "2026-02-05",
    pet_id: 1,
    default_grooming_days: null,
    last_service: null,
    plan: {
      last_bath: null,
      bath_days: null,
      last_grooming: null,
      grooming_days: null,
      favourite_name: "",
      favourite_kind: "",
      vet_dates: [],
    },
    upcoming: [],
    vet_history: [],
    guide: {
      young: false,
      wellness_options: true,
      has_weight: true,
      products: [
        {
          code: "example",
          name: "Example product",
          earliest: "2021-01-01",
          source: "https://example.invalid",
          packages: [{ label: "Example package", matches }],
          cycles: ["monthly", "4w"],
          note: "Check your label.",
        },
      ],
    },
  } satisfies PetReminders;
  render(
    <MemoryRouter>
      <VetReminderEditor
        pet={{ id: 1, name: "Example", pet_type: "dog" }}
        data={data}
        initial={{ kind, last: null, name: "", due: "" }}
        busy={false}
        advance={false}
        onSave={save}
        onCancel={() => undefined}
      />
    </MemoryRouter>
  );
  return save;
};
const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));
const fill = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("Preventive reminders", () => {
  it("uses calendar months and exact weeks independently of local time", () => {
    expect(nextCalendarDate("2024-02-29", "annual")).toBe("2025-02-28");
    expect(nextCalendarDate("2025-08-31", "senior")).toBe("2026-02-28");
    expect(nextCalendarDate("2024-01-31", "monthly")).toBe("2024-02-29");
    expect(nextCalendarDate("2024-01-31", "4w")).toBe("2024-02-28");
    expect(nextCalendarDate("2026-01-01", "8w")).toBe("2026-02-26");
    expect(nextCalendarDate("2026-01-01", "12w")).toBe("2026-03-26");
  });
  it("saves a senior checkup only after confirmation", () => {
    const save = start("wellness");
    fill(/last checkup/, "2025-08-31");
    click("Continue");
    click(/Senior/);
    expect(save).not.toHaveBeenCalled();
    click("Confirm & save reminder");
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ cycle: "senior", due: "2026-02-28" })
    );
  });
  it("honours the owner's confirmed package and cycle", () => {
    const save = start("parasite");
    click("Example product");
    fill(/Which package/, "Example package");
    click("Continue");
    fill(/last treatment/, "2026-01-31");
    click("Continue");
    click(/4 weeks/);
    click("Confirm & save reminder");
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        product: "example",
        spec: "Example package",
        cycle: "4w",
        due: "2026-02-28",
      })
    );
  });
  it("suppresses calculated dates on a package mismatch", () => {
    const save = start("parasite", false);
    click("Example product");
    fill(/Which package/, "Example package");
    click("Continue");
    click("Today");
    click("Continue");
    expect(screen.queryByRole("button", { name: /4 weeks/ })).toBeNull();
    click("Remind me to ask my vet");
    fill(/contact your vet/, "2026-02-06");
    click("Review date");
    click("Confirm & save reminder");
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ review_only: true, due: "2026-02-06" })
    );
  });
  it("allows an unlisted brand without proposing a schedule", () => {
    const save = start("parasite");
    click("Other / unsure");
    fill(/Brand and product/, "Clinic product");
    fill(/Package strength/, "Tube");
    click("Continue");
    click("I don’t know the date");
    fill(/Next date from/, "2026-03-01");
    click("Review date");
    click("Confirm & save reminder");
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Clinic product",
        spec: "Tube",
        due: "2026-03-01",
        last: null,
      })
    );
  });
});
