import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import OfferAudienceFields from "./OfferAudienceFields";

const getBreeds = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ getPetBreeds: getBreeds }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function showEditor(petType = "dog") {
  const onChange = vi.fn();
  const onSubmit = vi.fn(event => event.preventDefault());
  render(<form onSubmit={onSubmit}>
    <OfferAudienceFields petType={petType} onPetTypeChange={vi.fn()} breeds={["Westie"]}
      onBreedsChange={onChange} sizes={[]} onSizesChange={vi.fn()} lifeStages={[]} onLifeStagesChange={vi.fn()} />
  </form>);
  return { onChange, onSubmit };
}

it.each([
  { name: "wrapped response", data: { items: [] } },
  { name: "invalid row", data: [null] },
  { name: "empty breed", data: [{ pet_type: "dog", breed: " " }] },
  { name: "missing pet type", data: [{ breed: "Poodle" }] },
  { name: "non-array", data: "<html>" },
])("keeps the offer editable after $name and reloads without submitting", async ({ data }) => {
  getBreeds.mockResolvedValueOnce(data).mockResolvedValueOnce([
    { pet_type: "dog", breed: "Poodle" }, { pet_type: "cat", breed: "Persian" },
  ]);
  const { onChange, onSubmit } = showEditor();
  const retry = await screen.findByRole("button", { name: "Retry" });
  expect((screen.getByLabelText("Westie") as HTMLInputElement).checked).toBe(true);
  fireEvent.click(retry);
  fireEvent.click(await screen.findByLabelText("Poodle"));
  expect(onChange).toHaveBeenCalledExactlyOnceWith(["Westie", "Poodle"]);
  expect(screen.queryByLabelText("Persian")).toBeNull();
  expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  expect(onSubmit).not.toHaveBeenCalled();
  expect(getBreeds).toHaveBeenCalledTimes(2);
});

it("keeps an existing breed visible and removable while offline", async () => {
  getBreeds.mockRejectedValueOnce(new Error("offline"));
  const { onChange } = showEditor();
  await screen.findByRole("button", { name: "Retry" });
  fireEvent.click(screen.getByLabelText("Westie"));
  expect(onChange).toHaveBeenCalledExactlyOnceWith([]);
});
