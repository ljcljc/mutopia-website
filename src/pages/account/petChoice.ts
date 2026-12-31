import type { PetOut } from "@/lib/api";
import type { useSiteText } from "@/i18n/language";

function normalize(value: string) {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

function species(pet: PetOut, tx: ReturnType<typeof useSiteText>) {
  const kind = normalize(pet.pet_type ?? "");
  if (kind === "dog") return tx("Dog");
  if (kind === "cat") return tx("Cat");
  return pet.precise_type?.trim() || (kind && kind !== "other" ? pet.pet_type : tx("Other"));
}

// These are display labels only. The selected value always remains the profile ID.
export function petChoiceLabel(pet: PetOut, pets: PetOut[], tx: ReturnType<typeof useSiteText>) {
  const name = normalize(pet.name);
  const others = pets.filter(other => other.id !== pet.id && normalize(other.name) === name);
  if (!others.length) return pet.name;

  const kind = species(pet, tx);
  const label = `${pet.name.trim()} · ${kind}`;
  const sameKind = others.filter(other => normalize(species(other, tx)) === normalize(kind));
  if (!sameKind.length) return label;

  const breed = pet.breed?.trim();
  if (breed && !sameKind.some(other => normalize(other.breed ?? "") === normalize(breed))) {
    return `${label} · ${breed}`;
  }
  return `${label} #${pet.id}`;
}
