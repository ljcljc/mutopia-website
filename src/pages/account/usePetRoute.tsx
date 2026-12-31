import { petChoiceLabel } from "./petChoice";
import { useSiteText } from "@/i18n/language";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import type { PetOut } from "@/lib/api";

// A stale notification must never open the first pet instead of its intended pet.
export function usePetRoute(pets: PetOut[]) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { hash } = useLocation();
  const ids = params.getAll("pet_id");
  const activePet = ids.length === 0 ? pets[0] ?? null
    : ids.length === 1 ? pets.find(pet => String(pet.id) === ids[0]) ?? null : null;
  function choosePet(id: number) {
    // A quick-created pet may not be in this render's list yet. Only resolve
    // the new URL against the account's current pets on the next render.
    if (!Number.isSafeInteger(id)) return;
    const next = new URLSearchParams(params);
    next.set("pet_id", String(id));
    const target = activePet?.id !== id && hash.startsWith("#grooming-visit-") ? "#grooming-history" : hash;
    navigate({ search: next.toString(), hash: target }, { replace: true });
  }
  return { activePet, choosePet, unavailable: ids.length > 0 && !activePet };
}

export function ChooseAvailablePet({ pets, choosePet }: { pets: PetOut[]; choosePet: (id: number) => void }) {
  const tx = useSiteText();
  return (
    <section className="mx-auto my-8 max-w-lg rounded-2xl border border-[#D8E8D9] bg-white p-6">
      <h1 className="font-comfortaa text-lg font-bold text-[#315B42]">{tx("This pet profile is unavailable")}</h1>
      <p className="mt-2 text-sm text-[#58715D]">{tx("Choose a pet to continue.")}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {pets.map(pet => <button type="button" key={pet.id} onClick={() => choosePet(pet.id)}
          className="min-h-11 rounded-xl bg-[#EAF4EA] px-4 py-2 font-semibold text-[#315B42]">{petChoiceLabel(pet, pets, tx)}</button>)}
      </div>
    </section>
  );
}
