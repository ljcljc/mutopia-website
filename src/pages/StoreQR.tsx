import { petChoiceLabel } from "./account/petChoice";
import { useSiteText } from "@/i18n/language";
import { usePetRoute } from "./account/usePetRoute";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { HttpError } from "@/lib/http";
import { useVisibleVisitRefresh } from "@/hooks/useVisibleVisitRefresh";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { LoginModal } from "@/components/auth/LoginModal";
import { useAuthStore } from "@/components/auth/authStore";
import { useAccountStore } from "@/components/account/accountStore";
import { OrangeButton, BrownOutlineButton } from "@/components/common";
import { createPet, createStoreVisit, getStoreVisit, getPetBreeds, type PetBreedOut, type PetOut, type StoreVisitOut } from "@/lib/api";
import type { Gender, PetType } from "@/components/booking/bookingStore";
import { careToday } from "./account/carePeriod";
import { getPetBreedOptions } from "@/lib/petBreeds";

// WebKit can shrink native selects below min-height on small screens.
const quickPetField =
  "mt-1.5 block h-12 w-full min-w-0 max-w-full rounded-lg border border-[#D8E8D9] bg-white px-3 py-2.5 text-base font-normal lg:text-sm disabled:cursor-not-allowed disabled:bg-[#F4F7F4]";

function getShareableAppOrigin(): string {
  const configuredOrigin = import.meta.env.VITE_PUBLIC_APP_URL?.trim();
  if (configuredOrigin) {
    try {
      return new URL(configuredOrigin).origin;
    } catch {
      // Fall back to the current public host if the optional override is malformed.
    }
  }

  const { hostname, origin } = window.location;
  const isPrivateIpv4 = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/.test(hostname);
  const isLocalHost = hostname === "localhost" || hostname.endsWith(".localhost") || hostname === "0.0.0.0";
  return isLocalHost || isPrivateIpv4 || hostname === "::1" ? "https://mutopia.ca" : origin;
}

async function generateQRDataURI(text: string): Promise<string> {
  const QRCode = await import("qrcode");
  return QRCode.toDataURL(text, {
    width: 280,
    margin: 2,
    color: { dark: "#4a3c2a", light: "#ffffff" },
  });
}

export default function StoreQR() {
  const tx = useSiteText();
  const ownerId = useAuthStore(state => state.isResolvingUserInfo ? null : state.userInfo?.id);
  if (ownerId === null) {
    return <p role="status" className="p-6 text-sm text-[#526B57]">{tx("Checking your sign-in…")}</p>;
  }
  if (!ownerId) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-6 px-4">
        <h2 className="font-comfortaa text-[22px] font-bold text-[#4a3c2a]">{tx("In-Store Grooming Report")}</h2>
        <p className="max-w-[360px] text-center text-[14px] text-[#64748B]">
          {tx("Sign in as the pet owner to create a QR code linked to one of your pets.")}
        </p>
        <LoginModal>
          <button type="button" className="min-h-11 rounded-xl bg-[#3F7652] px-6 py-3 text-sm font-bold text-white">
            {tx("Log In / Sign Up")}
          </button>
        </LoginModal>
      </div>
    );
  }

  return <OwnerStoreQR key={ownerId} ownerId={ownerId} />;
}

function OwnerStoreQR({ ownerId }: { ownerId: string }) {
  const tx = useSiteText();
  const { pets: loadedPets, isLoadingPets, fetchPets, petsOwnerId, petsLoadFailed } = useAccountStore();
  const accountPets = petsOwnerId === ownerId ? loadedPets : [];
  // The router may commit the new pet after the form closes. Until then
  // never expose a QR action for the previous selection, even for one frame.
  const { key: locationKey } = useLocation();
  const [replacingLocation, setReplacingLocation] = useState<string | null>(null);
  // A confirmed profile can be used while the My Pets list catches up.
  const [recentPet, setRecentPet] = useState<PetOut | null>(null);
  const awaitingList = recentPet && !accountPets.some(pet => pet.id === recentPet.id);
  const pets = awaitingList ? [...accountPets, recentPet] : accountPets;
  useEffect(() => {
    if (recentPet && !awaitingList) setRecentPet(null);
  }, [recentPet, awaitingList]);
  const { activePet, unavailable, choosePet } = usePetRoute(pets);
  const selectedPetId = activePet?.id ?? "";
  const [issuedVisit, setVisit] = useState<StoreVisitOut | null>(null);
  const visit = issuedVisit?.pet_id === selectedPetId ? issuedVisit : null;
  const [isCreating, setIsCreating] = useState(false);
  const [createFailed, setCreateFailed] = useState(false);
  const pendingCode = useRef<symbol | null>(null);

  useEffect(() => {
    setIsCreating(false);
    setCreateFailed(false);
    return () => { pendingCode.current = null; };
  }, [selectedPetId]);

  const [showAddPet, setShowAddPet] = useState(false);
  const [newPetName, setNewPetName] = useState("");
  const [newPetType, setNewPetType] = useState<PetType>("dog");
  const [newPetBreed, setNewPetBreed] = useState("");
  const [newPetIsMixedBreed, setNewPetIsMixedBreed] = useState(false);
  const [newPetPreciseType, setNewPetPreciseType] = useState("");
  const [newPetGender, setNewPetGender] = useState<Gender>("unknown");
  const [newPetBirthday, setNewPetBirthday] = useState("");
  const [isSavingPet, setIsSavingPet] = useState(false);
  const [saveUncertain, setSaveUncertain] = useState(false);
  const savingPet = useRef<symbol | null>(null);
  useEffect(() => () => { savingPet.current = null; }, []);
  const [petBreeds, setPetBreeds] = useState<PetBreedOut[]>([]);
  const [isLoadingBreeds, setIsLoadingBreeds] = useState(false);
  const [breedLoadError, setBreedLoadError] = useState(false);
  const [breedAttempt, setBreedAttempt] = useState(0);

  const breedOptions = useMemo(() => getPetBreedOptions(newPetType, petBreeds), [newPetType, petBreeds]);

  useEffect(() => {
    void fetchPets({ force: true });
  }, [ownerId, fetchPets]);

  useEffect(() => {
    let cancelled = false;
    setIsLoadingBreeds(true);
    setBreedLoadError(false);
    void getPetBreeds()
      .then((breeds) => {
        if (cancelled) return;
        // The catalog is optional for a saved pet. A bad response must not
        // take down the QR handoff or discard a new pet's draft.
        const options = Array.isArray(breeds)
          ? breeds.filter(row =>
              typeof row?.pet_type === "string" && row.pet_type.trim() &&
              typeof row.breed === "string" && row.breed.trim()
            )
          : [];
        setPetBreeds(options);
        setBreedLoadError(!Array.isArray(breeds) || (breeds.length > 0 && options.length === 0));
      })
      .catch(() => {
        if (!cancelled) setBreedLoadError(true);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingBreeds(false);
      });
    return () => { cancelled = true; };
  }, [breedAttempt]);

  const createVisitCode = async () => {
    if (typeof selectedPetId !== "number" || pendingCode.current) return;
    const request = Symbol();
    pendingCode.current = request;
    setIsCreating(true);
    setCreateFailed(false);
    // Hold on to the previous handoff until a new one is confirmed. An old
    // response must not take over after switching away from this pet and back.
    try {
      const created = await createStoreVisit({ pet_id: selectedPetId });
      if (pendingCode.current !== request) return;
      if (created.pet_id !== selectedPetId || !created.visit_token || created.status !== "draft" ||
          !Number.isSafeInteger(created.id) || created.id <= 0) throw new Error("Invalid visit");
      setVisit(created);
    } catch {
      if (pendingCode.current === request) setCreateFailed(true);
    } finally {
      if (pendingCode.current === request) {
        pendingCode.current = null;
        setIsCreating(false);
      }
    }
  };

  function resetQuickPet() {
    setShowAddPet(false);
    setSaveUncertain(false);
    setNewPetName("");
    setNewPetType("dog");
    setNewPetBreed("");
    setNewPetIsMixedBreed(false);
    setNewPetPreciseType("");
    setNewPetGender("unknown");
    setNewPetBirthday("");
  }

  async function refreshPetList() {
    try {
      await fetchPets({ force: true });
    } catch {
      toast.error(tx("Could not refresh My Pets. Check your connection and refresh the list."));
    }
  }

  const saveQuickPet = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingPet.current || saveUncertain) return;
    if (!newPetName.trim() || (newPetType !== "other" && !newPetBreed.trim()) || (newPetType === "other" && !newPetPreciseType.trim())) {
      toast.error(newPetType === "other" ? tx("Enter your pet’s name and pet type to continue.") : tx("Enter your pet’s name and choose a breed to continue."));
      return;
    }
    if (newPetType !== "other" && (isLoadingBreeds || breedLoadError || !breedOptions.includes(newPetBreed))) {
      toast.error(tx("Choose a breed from the list before saving."));
      return;
    }
    const request = Symbol();
    savingPet.current = request;
    setIsSavingPet(true);
    try {
      const pet = await createPet({
        name: newPetName.trim(),
        pet_type: newPetType,
        ...(newPetType === "other" ? { precise_type: newPetPreciseType.trim() } : { breed: newPetBreed, mixed_breed: newPetIsMixedBreed }),
        gender: newPetGender,
        birthday: newPetBirthday || null,
      });
      if (savingPet.current !== request) return;
      if (!Number.isSafeInteger(pet.id) || pet.id <= 0 || !pet.name?.trim()) {
        setSaveUncertain(true);
        return;
      }
      setReplacingLocation(locationKey);
      setRecentPet(pet);
      choosePet(pet.id);
      resetQuickPet();
      setVisit(null);
      toast.success(tx("Pet profile saved. You can add more details later in My Pets."));
      await refreshPetList();
    } catch (cause) {
      if (savingPet.current !== request) return;
      if (cause instanceof HttpError && [400, 422].includes(cause.status)) {
        toast.error(tx("Check the pet details and try again."));
      } else {
        setSaveUncertain(true);
      }
    } finally {
      if (savingPet.current === request) {
        savingPet.current = null;
        setIsSavingPet(false);
      }
    }
  };

  return (
    <div className="flex min-h-[60vh] flex-col items-center gap-6 px-4 py-10">
      <div className="flex max-w-[460px] flex-col items-center gap-2 text-center">
        <h2 className="font-comfortaa text-[22px] font-bold text-[#4a3c2a]">{tx("In-Store Grooming Report")}</h2>
        <p className="text-[14px] text-[#64748B]">
          {tx("Choose the pet. The salon can scan this one-visit code and complete the grooming report without creating an account.")}
        </p>
      </div>

      {replacingLocation === locationKey || petsOwnerId !== ownerId || (isLoadingPets && !awaitingList) ? (
        <p role="status" className="text-[14px] text-[#64748B]">{tx("Loading your pets…")}</p>
      ) : petsLoadFailed && !awaitingList && !saveUncertain ? (
        <div role="alert" className="max-w-[420px] rounded-xl bg-[#F2F7F0] p-4 text-sm leading-6 text-[#315B42]">
          <p>{tx("We couldn’t load My Pets. Check your connection and try again before adding a pet.")}</p>
          <button type="button" className="mt-1 min-h-11 font-semibold underline" onClick={() => void refreshPetList()}>
            {tx("Retry loading pets")}
          </button>
        </div>
      ) : (
        <div className="flex w-full max-w-[420px] flex-col gap-4">
          {saveUncertain && (
            <div role="alert" className="space-y-3 rounded-xl border border-[#D8E8D9] bg-white p-4 text-sm leading-6 text-[#315B42]">
              <p>{tx("We couldn’t confirm the save. Check My Pets before adding this pet again.")}</p>
              <div className="flex flex-wrap gap-3">
                <Link to="/account/pets" className="py-2 font-semibold underline">{tx("Check My Pets")}</Link>
                <button type="button" className="py-2 font-semibold underline" onClick={() => setSaveUncertain(false)}>{tx("Back to details")}</button>
              </div>
            </div>
          )}
          {awaitingList && selectedPetId === recentPet.id && !showAddPet && !visit && (
            <div role="status" className="text-sm leading-6 text-[#315B42]">
              {tx("{0} is saved. You can continue while My Pets updates.", petChoiceLabel(recentPet, pets, tx))}{" "}
              <button type="button" className="font-semibold underline" disabled={isLoadingPets} onClick={() => void refreshPetList()}>{tx("Refresh My Pets")}</button>
            </div>
          )}
          {pets.length > 0 && !showAddPet && !saveUncertain && (
            <>
              <label className="flex flex-col gap-2 text-[13px] font-medium text-[#4a3c2a]">
                {tx("Pet")}
                <select
                  value={selectedPetId}
                  onChange={(event) => {
                    choosePet(Number(event.target.value));
                    setVisit(null);
                  }}
                  className="h-12 w-full rounded-[10px] border border-[rgba(0,0,0,0.15)] bg-white px-4 py-2 text-base lg:text-[15px] outline-none focus:border-[#82AA7B]"
                >
                  {unavailable && <option value="" disabled>{tx("Choose another pet")}</option>}
                  {pets.map((pet) => (
                    <option key={pet.id} value={pet.id}>{petChoiceLabel(pet, pets, tx)}</option>
                  ))}
                </select>
              </label>
              {unavailable && <p role="alert" className="text-sm text-[#9B4E35]">{tx("This pet profile is unavailable. Choose another pet or add a new one.")}</p>}
              <button type="button" disabled={isSavingPet} onClick={() => setShowAddPet(true)} className="min-h-11 self-start text-sm font-semibold text-[#3F7652] hover:underline">
                {tx("+ Add a new pet")}
              </button>
            </>
          )}

          {!saveUncertain && (pets.length === 0 || showAddPet) && (
            <form onSubmit={(event) => void saveQuickPet(event)} className="rounded-[16px] border border-[#D8E8D9] bg-white p-5 shadow-sm">
              <h3 className="font-comfortaa text-base font-bold text-[#315B42]">{pets.length === 0 ? tx("Create a quick pet profile") : tx("Add another pet")}</h3>
              <p className="mt-1 text-xs leading-5 text-[#718174]">{tx("This saves to the same My Pets list. You can fill in the rest of the profile later.")}</p>
              {pets.length === 0 && (
                <button type="button" disabled={isSavingPet} className="mt-2 text-sm font-semibold text-[#315B42] underline" onClick={() => void refreshPetList()}>
                  {tx("Already have a profile? Refresh My Pets")}
                </button>
              )}
              <fieldset disabled={isSavingPet} className="mt-4 grid min-w-0 grid-cols-1 gap-3">
                <label className="min-w-0 text-xs font-semibold text-[#45634D]">{tx("Pet name *")}
                  <input required maxLength={120} value={newPetName} onChange={(event) => setNewPetName(event.target.value)} className={quickPetField} placeholder={tx("e.g. Coco")} />
                </label>
                <label className="min-w-0 text-xs font-semibold text-[#45634D]">{tx("Pet type *")}
                  <select value={newPetType} onChange={(event) => { setNewPetType(event.target.value as PetType); setNewPetBreed(""); }} className={quickPetField}>
                    <option value="dog">{tx("Dog")}</option><option value="cat">{tx("Cat")}</option><option value="other">{tx("Other")}</option>
                  </select>
                </label>
                {newPetType === "other" ? (
                  <label className="min-w-0 text-xs font-semibold text-[#45634D]">{tx("Pet type details *")}
                    <input required maxLength={100} value={newPetPreciseType} onChange={(event) => setNewPetPreciseType(event.target.value)} className={quickPetField} placeholder={tx("e.g. Rabbit")} />
                  </label>
                ) : (
                  <>
                    <label className="min-w-0 text-xs font-semibold text-[#45634D]">{newPetIsMixedBreed ? tx("Primary breed *") : tx("Breed *")}
                      <select required value={newPetBreed} onChange={(event) => setNewPetBreed(event.target.value)} disabled={isLoadingBreeds || breedLoadError || breedOptions.length === 0} className={quickPetField}>
                        <option value="">{isLoadingBreeds ? tx("Loading breeds…") : breedLoadError ? tx("Breed list unavailable") : tx("Select a breed")}</option>
                        {breedOptions.map((breed) => <option key={breed} value={breed}>{breed}</option>)}
                      </select>
                    </label>
                    <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-[#45634D]">
                      <input type="checkbox" checked={newPetIsMixedBreed} onChange={(event) => setNewPetIsMixedBreed(event.target.checked)} className="size-4 accent-[#3F7652]" />
                      {tx("Mixed breed")}
                    </label>
                    {!isLoadingBreeds && (breedLoadError || breedOptions.length === 0) && (
                      <div role="alert" className="text-xs leading-5 text-[#7C4330]">
                        <p>{breedLoadError ? tx("We couldn’t load the breed list. Your details are still here.") : tx("No breeds are listed for this pet type yet.")}</p>
                        <button type="button" className="min-h-11 font-semibold text-[#315B42] underline" onClick={() => setBreedAttempt(value => value + 1)}>
                          {tx("Retry breed list")}
                        </button>
                      </div>
                    )}
                  </>
                )}
                <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="min-w-0 text-xs font-semibold text-[#45634D]">{tx("Sex")}
                    <select value={newPetGender} onChange={(event) => setNewPetGender(event.target.value as Gender)} className={quickPetField}>
                      <option value="unknown">{tx("Unknown")}</option><option value="female">{tx("Female")}</option><option value="male">{tx("Male")}</option>
                    </select>
                  </label>
                  <label className="min-w-0 text-xs font-semibold text-[#45634D]">{tx("Birthday") + " "}<span className="font-normal text-[#829184]">{tx("(optional)")}</span>
                    <input type="date" max={careToday()} value={newPetBirthday} onChange={(event) => setNewPetBirthday(event.target.value)} className={quickPetField} />
                  </label>
                </div>
              </fieldset>
              <div className="mt-4 flex flex-wrap gap-3">
                <button type="submit" disabled={isSavingPet || (newPetType !== "other" && (isLoadingBreeds || breedLoadError || breedOptions.length === 0))} className="rounded-lg bg-[#3F7652] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">{isSavingPet ? tx("Saving…") : tx("Save pet and continue")}</button>
                {pets.length > 0 && <button type="button" disabled={isSavingPet} onClick={resetQuickPet} className="rounded-lg border border-[#D8E8D9] px-4 py-2.5 text-sm font-semibold text-[#58715D]">{tx("Cancel")}</button>}
              </div>
            </form>
          )}

          {createFailed && activePet && !showAddPet && (
            <p role="alert" className="text-sm leading-5 text-[#9B4E35]">
              {visit
                ? tx("We couldn’t confirm a new code. The previous visit is shown below. Check with the salon before trying again.")
                : tx("We couldn’t create a code. Check your connection and try again.")}
            </p>
          )}
          {activePet && !showAddPet && !saveUncertain && !visit ? (
            <OrangeButton onClick={() => void createVisitCode()} loading={isCreating}>
              {tx("Create Store QR Code")}
            </OrangeButton>
          ) : pets.length > 0 && !showAddPet && !saveUncertain && visit ? (
            <OwnerVisitCode key={visit.id} visit={visit} replacing={isCreating}
              petLabel={activePet ? petChoiceLabel(activePet, pets, tx) : visit.pet_name}
              createNew={() => void createVisitCode()} />
          ) : null}
        </div>
      )}
    </div>
  );
}

function OwnerVisitCode({ visit, petLabel, replacing, createNew }: {
  petLabel: string;
  visit: StoreVisitOut;
  replacing: boolean;
  createNew: () => void;
}) {
  const tx = useSiteText();
  const navigate = useNavigate();
  const [image, setImage] = useState("");
  const [qrError, setQrError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [checking, setChecking] = useState(false);
  const [state, setState] = useState<"waiting" | "draft" | "offline" | "submitted" | "inactive">("waiting");
  const read = useRef<AbortController | null>(null);
  const [started] = useState(Date.now);
  const created = Date.parse(visit.created_at);
  const expires = (Number.isFinite(created) ? created : started) + 24 * 60 * 60 * 1000;
  const token = visit.visit_token ?? "";
  const active = state !== "inactive" && state !== "submitted";
  const history = `/account/reports?pet_id=${visit.pet_id}`;
  const visitURL = useMemo(() => {
    const url = new URL("/grooming/check-in", getShareableAppOrigin());
    url.searchParams.set("token", token);
    return url.toString();
  }, [token]);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    void generateQRDataURI(visitURL).then(uri => {
      if (!cancelled) setImage(uri);
    }).catch(() => { if (!cancelled) setQrError(true); });
    return () => { cancelled = true; };
  }, [active, visitURL]);

  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => {
      read.current?.abort();
      setState("inactive");
    }, Math.max(0, expires - Date.now()));
    return () => { window.clearTimeout(timer); read.current?.abort(); };
  }, [active, expires]);

  const check = useCallback(async () => {
    if (read.current || !active || !token) return;
    if (Date.now() >= expires) { setState("inactive"); return; }
    const controller = new AbortController();
    read.current = controller;
    setChecking(true);
    try {
      const result = await getStoreVisit(token, controller.signal);
      if (controller.signal.aborted) return;
      if (result.id !== visit.id || result.pet_id !== visit.pet_id ||
          (result.status !== "draft" && result.status !== "submitted")) {
        setState("inactive");
      } else {
        setState(result.status);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setState(error instanceof HttpError && [403, 404, 410].includes(error.status) ? "inactive" : "offline");
      }
    } finally {
      read.current = null;
      if (!controller.signal.aborted) setChecking(false);
    }
  }, [active, expires, token, visit.id, visit.pet_id]);

  // A handoff normally takes minutes. Don't poll an unattended code all day.
  const [watching, setWatching] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setWatching(false), 10 * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, []);
  useVisibleVisitRefresh(active ? check : null, watching && !checking ? (state === "offline" ? 30000 : 15000) : null);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const copyLink = async () => {
    if (!active || Date.now() >= expires) { setState("inactive"); return; }
    try {
      await navigator.clipboard.writeText(visitURL);
      setCopied(true);
    } catch { toast.error(tx("Could not copy the link.")); }
  };

  // Keep the report check and expiry clock mounted, but do not let the
  // groomer scan a code the owner is in the process of replacing.
  if (replacing) return <p role="status" className="py-4 text-center text-sm text-[#45634D]">{tx("Creating a new code…")}</p>;

  return <>
    <section className="flex max-w-full flex-col items-center gap-3 break-words rounded-2xl border border-[#D8E8D9] bg-white p-4 text-center text-sm leading-6 text-[#45634D] shadow-sm">
      {state === "submitted" ? <>
        <h3 role="status" className="font-comfortaa text-lg font-bold text-[#315B42]">{tx("Report received for") + " "}{petLabel}</h3>
        <p>{tx("The salon’s notes and photos are in Care History. You can view them while the AI summary is being prepared.")}</p>
        <Link to={`${history}#grooming-visit-${visit.id}`} className="rounded-lg bg-[#3F7652] px-4 py-3 font-semibold text-white">{tx("View grooming report")}</Link>
      </> : state === "inactive" ? <>
        <p role="alert">{tx("This code is no longer active. Check Care History before creating a new one.")}</p>
        <Link className="font-semibold underline" to={`${history}#grooming-history`}>{tx("Care History")}</Link>
      </> : <>
        {image ? <img src={image} alt={tx("Store visit QR code for {0}", petLabel)} className="aspect-square h-auto w-full max-w-[280px]" />
          : qrError ? <p role="alert">{tx("The QR image couldn’t load. Copy the link to share this visit with your salon.")}</p>
          : <div className="aspect-square w-full max-w-[280px] animate-pulse rounded-lg bg-[#F4F2EC]" />}
        <p>{tx("Show this code to {0}’s groomer. It expires 24 hours after creation.", petLabel)}</p>
        <p role="status" className="text-xs">
          {state === "offline" ? tx("We couldn’t check for a report. Keep this code and check again when connected.")
            : state === "draft" ? tx("The salon hasn’t submitted this report yet.")
            : watching ? tx("We’ll check for the report while this page is open for the next 10 minutes.")
            : tx("Check here when the salon finishes the report.")}
        </p>
        <button type="button" className="min-h-11 font-bold underline disabled:opacity-60" disabled={checking} onClick={() => void check()}>
          {checking ? tx("Checking…") : tx("Check for report")}
        </button>
      </>}
    </section>
    <div className="flex flex-wrap justify-center gap-3">
      {active && <BrownOutlineButton onClick={() => void copyLink()}>{copied ? tx("Copied!") : tx("Copy Link")}</BrownOutlineButton>}
      <BrownOutlineButton onClick={createNew}>{tx("Create New Code")}</BrownOutlineButton>
      <OrangeButton onClick={() => navigate("/account/dashboard")}>{tx("Back to Dashboard")}</OrangeButton>
    </div>
  </>;
}
