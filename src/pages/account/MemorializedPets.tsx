import { useSiteText } from "@/i18n/language";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { useAccountStore } from "@/components/account/accountStore";
import AccountContentContainer from "@/components/layout/AccountContentContainer";
import { Icon } from "@/components/common/Icon";
import { OrangeButton } from "@/components/common/OrangeButton";
import { buildImageUrl, deletePet } from "@/lib/api";
import { CustomTextarea } from "@/components/common/CustomTextarea";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog";

function formatBirthday(birthday?: string | null): string {
  if (!birthday) return "-";
  try {
    const date = new Date(birthday);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    return `${year}-${month}`;
  } catch {
    if (birthday.match(/^\d{4}-\d{2}$/)) {
      return birthday;
    }
    return birthday;
  }
}

function formatWeight(weightValue?: number | string | null, weightUnit?: string | null): string {
  if (!weightValue) return "-";
  const unit = weightUnit || "lbs";
  return `${weightValue} ${unit}`;
}

function formatLabel(value?: string | null): string {
  if (!value) return "-";
  return value
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function ReadonlyPhotoGrid({ urls }: { urls: string[] }) {
  const tx = useSiteText();
  if (!urls.length) {
    return (
      <div className="text-[#4A3C2A] text-sm py-2">{tx("No photos yet.")}</div>
    );
  }

  return (
    <div className="flex flex-wrap gap-3">
      {urls.map((url, index) => (
        <div
          key={`${url}-${index}`}
          className="h-20 w-24 overflow-hidden rounded-lg border border-neutral-200 bg-neutral-100"
        >
          <img
            alt={tx("Pet")}
            className="size-full object-cover object-center"
            src={buildImageUrl(url)}
            loading="lazy"
          />
        </div>
      ))}
    </div>
  );
}

export default function MemorializedPets() {
  const tx = useSiteText();
  const [searchParams, setSearchParams] = useSearchParams();
  const { memorializedPets, isLoadingMemorializedPets, fetchMemorializedPets } = useAccountStore();
  const [activePetId, setActivePetId] = useState<number | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  const petIdFromUrl = searchParams.get("pet");

  useEffect(() => {
    fetchMemorializedPets();
  }, [fetchMemorializedPets]);

  useEffect(() => {
    if (memorializedPets.length === 0) {
      setActivePetId(null);
      return;
    }
    if (petIdFromUrl) {
      const id = Number.parseInt(petIdFromUrl, 10);
      if (Number.isFinite(id) && memorializedPets.some((p) => p.id === id)) {
        setActivePetId(id);
        return;
      }
    }
    if (activePetId === null) {
      setActivePetId(memorializedPets[0].id);
    } else if (!memorializedPets.some((pet) => pet.id === activePetId)) {
      setActivePetId(memorializedPets[0].id);
    }
  }, [memorializedPets, petIdFromUrl, activePetId]);

  const handleSelectPet = (id: number) => {
    setActivePetId(id);
    if (petIdFromUrl && Number.parseInt(petIdFromUrl, 10) !== id) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete("pet");
        return next;
      });
    }
  };

  const activePet = useMemo(
    () => memorializedPets.find((pet) => pet.id === activePetId) || null,
    [memorializedPets, activePetId]
  );

  const handleDeletePet = async () => {
    if (!activePet) return;
    const deletedPetId = activePet.id;
    const deletedPetName = activePet.name;
    setIsDeleting(true);
    try {
      await deletePet(deletedPetId);
      toast.success(tx("{0} has been deleted successfully.", deletedPetName));
      await fetchMemorializedPets();
      setIsDeleteOpen(false);
    } catch (error) {
      console.error("Failed to delete pet:", error);
      toast.error(tx("Failed to delete pet. Please try again."));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="flex min-h-full w-full flex-col">
      <AccountContentContainer className="flex-1 px-5 sm:px-6">
      <div className="mb-[-2px] flex flex-col gap-2">
            <div className="flex flex-col gap-4 sm:flex-row sm:justify-between">
            <nav
            aria-label={tx("Breadcrumb")}
            className="flex flex-wrap gap-1.5 font-comfortaa text-[20px] font-bold text-[#4A3C2A]"
          >
            <Link to="/account/pets" className="hover:text-[#DE6A07] transition-colors">
            {tx("My pets")}
            </Link>
            <span aria-hidden="true">{" > "}</span>
            <span>{tx("Memorialized pets")}</span>
          </nav>
              <div className="flex max-w-full items-center justify-end overflow-x-auto px-0.5 sm:max-w-[520px]">
                {memorializedPets.map((pet) => (
                    <button
                      key={pet.id}
                      type="button"
                      onClick={() => handleSelectPet(pet.id)}
                      className="flex min-w-[120px] shrink-0 cursor-default items-center gap-1 rounded-tl-[14px] rounded-tr-[14px] border-2 border-[rgba(0,0,0,0.12)] bg-white px-4 py-2 text-[rgba(0,0,0,0.12)]"
                    >
                      <Icon
                        name={pet.pet_type === "cat" ? "cat" : "dog"}
                        className="text-[rgba(0,0,0,0.12)]"
                        size={24}
                      />
                      <span className="font-comfortaa font-bold text-[14px] leading-[21px]">
                        {pet.name}
                      </span>
                    </button>
                ))}
              </div>
            </div>
          </div>
        <div className="flex flex-col gap-[21px]">
          <div className="rounded-xl rounded-tr-none border-2 border-[rgba(0,0,0,0.12)] bg-white p-5 shadow-[0px_8px_12px_0px_rgba(0,0,0,0.1)]">
            {isLoadingMemorializedPets ? (
              <div className="text-[#4A3C2A] text-sm">{tx("Loading memorialized pets...")}</div>
            ) : activePet ? (
              <div className="flex gap-2 sm:gap-4">
                <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#E5E7EB] bg-[#8B6357]">
                  {activePet.primary_photo ? (
                    <img
                      alt={activePet.name}
                      className="size-full object-cover"
                      src={buildImageUrl(activePet.primary_photo)}
                    />
                  ) : (
                    <Icon name="pet" className="size-6 text-white" />
                  )}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <div className="flex items-start justify-between">
                    <div className="flex min-w-0 flex-col gap-2">
                      <p className="font-comfortaa font-normal text-[14px] leading-[22.75px] text-[#4A3C2A]">
                        {activePet.name}
                      </p>
                      <div className="grid grid-cols-2 gap-x-10 gap-y-4 text-[#4A3C2A] sm:grid-cols-4">
                        <div className="w-20">
                          <p className="font-comfortaa text-[10px] leading-[12px]">{tx("Pet type")}</p>
                          <p className="mt-1 font-comfortaa text-[12px] leading-[16px] font-bold">
                            {formatLabel(activePet.pet_type)}
                          </p>
                        </div>
                        <div className="min-w-[80px] max-w-[180px]">
                          <p className="font-comfortaa text-[10px] leading-[12px]">{tx("Breed")}</p>
                          <p className="mt-1 whitespace-nowrap font-comfortaa text-[12px] leading-[16px] font-bold">
                            {activePet.breed || "-"}
                          </p>
                        </div>
                        <div className="w-20">
                          <p className="font-comfortaa text-[10px] leading-[12px]">{tx("Date of birth")}</p>
                          <p className="mt-1 font-comfortaa text-[12px] leading-[16px] font-bold">
                            {formatBirthday(activePet.birthday)}
                          </p>
                        </div>
                        <div className="w-20">
                          <p className="font-comfortaa text-[10px] leading-[12px]">{tx("Weight")}</p>
                          <p className="mt-1 font-comfortaa text-[12px] leading-[16px] font-bold">
                            {formatWeight(activePet.weight_value, activePet.weight_unit)}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="border-t border-[#E5E7EB] w-full" />
                  <div className="flex items-center justify-between">
                    <div className="w-20">
                      <p className="font-comfortaa text-[10px] leading-[12px]">{tx("Frequency")}</p>
                      <p className="mt-1 font-comfortaa text-[12px] leading-[16px] font-bold">
                        {formatLabel(activePet.grooming_frequency)}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-[#4A3C2A] text-sm">{tx("No memorialized pets yet.")}</div>
            )}
          </div>

          <div className="rounded-xl bg-white p-6 shadow-[0px_8px_12px_0px_rgba(0,0,0,0.1)]">
            <div className="flex flex-col gap-6">
              <div className="flex flex-col gap-2">
                <p className="font-comfortaa font-semibold text-[16px] leading-[28px] text-[#4A3C2A]">
                  {tx("Photos")}
                </p>
                <p className="font-comfortaa font-normal text-[14px] leading-[22.75px] text-[#4A3C2A]">
                  {tx("Pet photos")}
                </p>
                <ReadonlyPhotoGrid urls={activePet?.photos || []} />
              </div>

              <div className="border-t border-[#E5E7EB]" />

              <div className="flex flex-col gap-2">
                <p className="font-comfortaa font-normal text-[14px] leading-[22.75px] text-[#4A3C2A]">
                  {tx("Reference photos")}
                </p>
                <ReadonlyPhotoGrid urls={activePet?.reference_photos || []} />
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-white p-5 shadow-[0px_8px_12px_0px_rgba(0,0,0,0.1)]">
            <div className="flex flex-col gap-3">
              <p className="font-comfortaa font-semibold text-[16px] leading-[28px] text-[#4A3C2A]">
                {tx("Health report")}
              </p>
              <div className="flex max-w-[280px] items-center justify-between rounded-[14px] border border-[#E5E7EB] px-[15px] py-[13px]">
                <div>
                  <p className="font-comfortaa font-normal text-[16px] leading-[28px] text-[#DE6A07]">
                    {activePet?.name || "-"}
                  </p>
                  <p className="font-comfortaa font-normal text-[12.25px] leading-[17.5px] text-[#4A5565]">
                    {tx("2026-04-03 at 10H")}
                  </p>
                </div>
                <div className="flex items-center gap-[7px]">
                  <div className="flex h-6 items-center rounded-xl bg-[#DCFCE7] px-4 py-1">
                    <span className="font-comfortaa font-bold text-[10px] leading-[14px] text-[#016630]">
                      {tx("Ready")}
                    </span>
                  </div>
                  <Icon name="nav-next" className="text-[#99A1AF]" size={16} />
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-white p-5 shadow-[0px_8px_12px_0px_rgba(0,0,0,0.1)]">
            <div className="flex flex-col gap-3">
              <p className="font-comfortaa font-semibold text-[16px] leading-[28px] text-[#4A3C2A]">
                {tx("Special instruments or notes")}
              </p>
              <CustomTextarea
                label=""
                placeholder={tx("Enter your message")}
                value={activePet?.special_notes || ""}
                disabled
                showResizeHandle={false}
              />
            </div>
          </div>
        </div>
      </AccountContentContainer>

      <AccountContentContainer className="px-6 pb-8 pt-5">
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={() => setIsDeleteOpen(true)}
            disabled={!activePet}
            className="flex cursor-pointer items-center gap-2 font-comfortaa text-[12px] leading-[17.5px] text-[#8B6357] transition-colors hover:text-[#DE6A07] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon name="trash" size={16} />
            {tx("Delete pet")}
          </button>
        </div>
      </AccountContentContainer>

      <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <AlertDialogContent className="rounded-[20px] px-0 py-0 max-w-[calc(100%-32px)] sm:max-w-[520px]">
          <div className="flex flex-col gap-4 pb-8 pt-3">
            <AlertDialogHeader className="px-3">
              <div className="flex items-center justify-between w-full">
                <AlertDialogPrimitive.Cancel asChild>
                  <button
                    type="button"
                    className="h-4 w-4 border-0 bg-transparent p-0 text-[#4A3C2A] opacity-70 hover:opacity-100"
                  >
                    <Icon name="close-arrow" size={16} className="text-[#4A3C2A]" />
                  </button>
                </AlertDialogPrimitive.Cancel>
                <AlertDialogTitle className="flex-1 text-center font-comfortaa font-normal text-[14px] leading-[22.75px] text-[#4C4C4C]">
                  {tx("Delete") + " "}{activePet?.name || tx("pet")}
                </AlertDialogTitle>
                <span className="w-4" />
              </div>
            </AlertDialogHeader>
            <div className="h-px bg-[rgba(0,0,0,0.1)]" />
            <div className="px-6">
              <AlertDialogDescription className="font-comfortaa font-bold text-[14px] leading-[22px] text-[#4A5565] m-0">
                {tx("By deleting this pet’s profile, it will no longer appear in your app. Are you sure you want to continue?")}
              </AlertDialogDescription>
            </div>
            <AlertDialogFooter className="px-6">
              <div className="flex w-full items-center justify-end gap-2.5">
                <AlertDialogPrimitive.Cancel asChild>
                  <OrangeButton variant="outline" size="medium">
                    {tx("No, Keep") + " "}{activePet?.name || tx("pet")}
                  </OrangeButton>
                </AlertDialogPrimitive.Cancel>
                <AlertDialogPrimitive.Action asChild>
                  <OrangeButton
                    variant="primary"
                    size="medium"
                    onClick={handleDeletePet}
                    loading={isDeleting}
                  >
                    {tx("Yes, Delete")}
                  </OrangeButton>
                </AlertDialogPrimitive.Action>
              </div>
            </AlertDialogFooter>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
