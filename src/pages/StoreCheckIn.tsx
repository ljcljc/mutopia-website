import { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { OrangeButton, BrownOutlineButton } from "@/components/common";
import { Spinner } from "@/components/common/Spinner";
import { buildImageUrl } from "@/lib/api";
import {
  createStoreVisit,
  getStoreVisit,
  updateStoreVisit,
  uploadStoreVisitPhoto,
  deleteStoreVisitPhoto,
  listStoreVisitPhotos,
  submitStoreVisit,
  type StoreVisitOut,
  type StoreVisitPhotoOut,
} from "@/lib/api";

const STORAGE_KEY = "mutopia:store-visit-token";

// ── Inspection area config ────────────────────────────────────

const INSPECTION_AREAS = [
  { area: "skin", label: "Skin", hints: ["Redness", "Itching", "Odor", "Dry Patches", "Parasites", "Inflammation"] },
  { area: "left_ear", label: "Left Ear", hints: ["Redness", "Odor", "Scratching/Shaking", "Discharge"] },
  { area: "right_ear", label: "Right Ear", hints: ["Redness", "Odor", "Scratching/Shaking", "Discharge"] },
  { area: "mouth", label: "Mouth", hints: ["Bleeding/Redness", "Odor", "Missing Teeth", "Severe Tartar"] },
  { area: "left_eye", label: "Left Eye", hints: ["Ingrown Lashes", "Tear Stains", "Discharge", "Redness/Cloudiness"] },
  { area: "right_eye", label: "Right Eye", hints: ["Ingrown Lashes", "Tear Stains", "Discharge", "Redness/Cloudiness"] },
  { area: "posture", label: "Posture", hints: [] },
];

// ── Component ──────────────────────────────────────────────────

export default function StoreCheckIn() {
  const [searchParams] = useSearchParams();
  const uid = searchParams.get("uid");

  const [visit, setVisit] = useState<StoreVisitOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<"store-info" | "inspection" | "submitting" | "done">("store-info");
  const [photos, setPhotos] = useState<StoreVisitPhotoOut[]>([]);
  const [uploadingAreas, setUploadingAreas] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState("");
  const [storeName, setStoreName] = useState("");
  const [storeAddress, setStoreAddress] = useState("");
  const [storeEmail, setStoreEmail] = useState("");

  // ── Init: create or restore visit ────────────────────────────

  useEffect(() => {
    if (!uid) { setLoading(false); return; }
    initVisit(uid);
  }, [uid]);

  const initVisit = async (userId: string) => {
    const cachedToken = localStorage.getItem(STORAGE_KEY);
    if (cachedToken) {
      try {
        const existing = await getStoreVisit(cachedToken);
        if (existing.patient_user_id === userId) {
          setVisit(existing);
          setNotes(existing.notes || "");
          setStoreName(existing.store_name || "");
          setStoreAddress(existing.store_address || "");
          setStoreEmail(existing.store_email || "");
          if (existing.status === "submitted") {
            setStep("done");
            setLoading(false);
            return;
          }
          try {
            const existingPhotos = await listStoreVisitPhotos(cachedToken);
            setPhotos(existingPhotos);
          } catch { /* OK, no photos yet */ }
          setStep(existing.store_name ? "inspection" : "store-info");
          setLoading(false);
          return;
        }
      } catch { /* token expired or invalid, create new */ }
    }
    // Create fresh visit
    try {
      const newVisit = await createStoreVisit({ patient_user_id: userId });
      localStorage.setItem(STORAGE_KEY, newVisit.visit_token);
      setVisit(newVisit);
      setStep("store-info");
    } catch (e: any) {
      toast.error(e?.response?.data?.error || "Failed to create visit record");
    } finally {
      setLoading(false);
    }
  };

  // ── Store info step ──────────────────────────────────────────

  const handleSaveStoreInfo = async () => {
    if (!visit) return;
    try {
      const updated = await updateStoreVisit(visit.visit_token, {
        store_name: storeName,
        store_address: storeAddress,
        store_email: storeEmail,
      });
      setVisit(updated);
      setStep("inspection");
    } catch {
      toast.error("Failed to save store info");
    }
  };

  // ── Photo upload ─────────────────────────────────────────────

  const handlePhotoSelect = useCallback(async (area: string, file: File) => {
    if (!visit) return;
    setUploadingAreas((prev) => new Set(prev).add(area));
    try {
      const newPhoto = await uploadStoreVisitPhoto(visit.visit_token, area, file);
      setPhotos((prev) => [...prev, newPhoto]);
    } catch {
      toast.error("Failed to upload photo");
    } finally {
      setUploadingAreas((prev) => {
        const next = new Set(prev);
        next.delete(area);
        return next;
      });
    }
  }, [visit]);

  const handleDeletePhoto = useCallback(async (photoId: number) => {
    if (!visit) return;
    try {
      await deleteStoreVisitPhoto(visit.visit_token, photoId);
      setPhotos((prev) => prev.filter((p) => p.id !== photoId));
    } catch {
      toast.error("Failed to delete photo");
    }
  }, [visit]);

  // ── Submit ───────────────────────────────────────────────────

  const handleSubmit = async () => {
    if (!visit) return;
    setStep("submitting");
    try {
      if (notes) {
        await updateStoreVisit(visit.visit_token, { notes });
      }
      await submitStoreVisit(visit.visit_token);
      toast.success("Inspection submitted!");
      setStep("done");
    } catch {
      toast.error("Failed to submit. Please try again.");
      setStep("inspection");
    }
  };

  // ── Render ───────────────────────────────────────────────────

  if (!uid) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 px-4">
        <h2 className="font-comfortaa font-bold text-[22px] text-[#4a3c2a]">Invalid Link</h2>
        <p className="text-[#64748B] text-[14px] text-center max-w-[360px]">
          This link is missing user information. Please ask the pet owner to generate a new QR code.
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-[60vh]">
        <Spinner />
      </div>
    );
  }

  if (step === "done") {
    return <InviteRegisterPage storeName={storeName} storeEmail={storeEmail} />;
  }

  if (step === "submitting") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 px-4">
        <Spinner />
        <p className="text-[#64748B] text-[14px]">Submitting inspection results…</p>
      </div>
    );
  }

  if (step === "store-info") {
    return (
      <div className="flex flex-col items-center min-h-[60vh] gap-5 px-4 py-12">
        <div className="flex flex-col items-center gap-2">
          <h2 className="font-comfortaa font-bold text-[22px] text-[#4a3c2a]">Store Visit</h2>
          {visit?.pet_name && (
            <p className="text-[#64748B] text-[13px]">
              Inspecting: <span className="font-medium text-[#4a3c2a]">{visit.pet_name}</span>
            </p>
          )}
        </div>
        <p className="text-[#94A3B8] text-[13px] max-w-[380px] text-center">
          Enter your store details below, then continue to the health inspection.
        </p>
        <div className="w-full max-w-[400px] flex flex-col gap-3">
          <div>
            <label className="block text-[13px] font-medium text-[#4a3c2a] mb-1">Store Name</label>
            <input
              type="text" value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              placeholder="e.g. Happy Paws Grooming"
              className="w-full px-4 py-3 rounded-[10px] border border-[rgba(0,0,0,0.1)] text-[15px] text-[#4a3c2a] placeholder:text-[#CBD5E1] outline-none focus:border-[#E8A358]"
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium text-[#4a3c2a] mb-1">Store Address</label>
            <input
              type="text" value={storeAddress}
              onChange={(e) => setStoreAddress(e.target.value)}
              placeholder="123 Main St, Vancouver"
              className="w-full px-4 py-3 rounded-[10px] border border-[rgba(0,0,0,0.1)] text-[15px] text-[#4a3c2a] placeholder:text-[#CBD5E1] outline-none focus:border-[#E8A358]"
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium text-[#4a3c2a] mb-1">
              Email <span className="text-[#94A3B8] font-normal">(for visit records)</span>
            </label>
            <input
              type="email" value={storeEmail}
              onChange={(e) => setStoreEmail(e.target.value)}
              placeholder="groomer@example.com"
              className="w-full px-4 py-3 rounded-[10px] border border-[rgba(0,0,0,0.1)] text-[15px] text-[#4a3c2a] placeholder:text-[#CBD5E1] outline-none focus:border-[#E8A358]"
            />
          </div>
        </div>
        <OrangeButton onClick={handleSaveStoreInfo}>
          Continue to Health Inspection
        </OrangeButton>
      </div>
    );
  }

  // ── Step: Inspection ─────────────────────────────────────────

  const photosByArea = new Map<string, StoreVisitPhotoOut[]>();
  photos.forEach((p) => {
    if (!photosByArea.has(p.area)) photosByArea.set(p.area, []);
    photosByArea.get(p.area)!.push(p);
  });

  return (
    <div className="flex flex-col items-center min-h-[60vh] gap-5 px-4 py-10 max-w-[500px] mx-auto">
      <div className="flex flex-col items-center gap-1 text-center">
        <h2 className="font-comfortaa font-bold text-[20px] text-[#4a3c2a]">Health Inspection</h2>
        {visit?.pet_name && (
          <p className="text-[#64748B] text-[13px]">
            <span className="font-medium">{visit.pet_name}</span>
            {storeName ? ` @ ${storeName}` : ""}
          </p>
        )}
      </div>

      {INSPECTION_AREAS.map((areaConfig) => {
        const areaPhotos = photosByArea.get(areaConfig.area) || [];
        const isUploading = uploadingAreas.has(areaConfig.area);
        return (
          <div key={areaConfig.area} className="w-full">
            <label className="block text-[14px] font-medium text-[#4a3c2a] mb-2">{areaConfig.label}</label>
            <div className="flex flex-wrap gap-2 mb-2">
              {areaPhotos.map((photo) => (
                <div key={photo.id} className="relative group">
                  <img
                    src={buildImageUrl(photo.url)}
                    alt={photo.area}
                    className="w-[80px] h-[80px] object-cover rounded-[8px] border border-[rgba(0,0,0,0.08)]"
                  />
                  <button
                    onClick={() => handleDeletePhoto(photo.id)}
                    className="absolute -top-2 -right-2 w-5 h-5 bg-[#EF4444] text-white rounded-full text-[11px] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    aria-label="Delete photo"
                  >x</button>
                </div>
              ))}
              {isUploading && (
                <div className="w-[80px] h-[80px] bg-[#f4f2ec] rounded-[8px] flex items-center justify-center">
                  <Spinner />
                </div>
              )}
            </div>
            {areaConfig.hints.length > 0 && (
              <p className="text-[11px] text-[#94A3B8] mb-1">Look for: {areaConfig.hints.join(", ")}</p>
            )}
            <input
              type="file" accept="image/*" capture="environment"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handlePhotoSelect(areaConfig.area, file);
                e.target.value = "";
              }}
              className="hidden"
              id={`photo-input-${areaConfig.area}`}
            />
            <label
              htmlFor={`photo-input-${areaConfig.area}`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] border border-dashed border-[#CBD5E1] text-[#94A3B8] text-[13px] cursor-pointer hover:border-[#E8A358] hover:text-[#E8A358] transition-colors"
            >
              + Add Photo
            </label>
          </div>
        );
      })}

      <div className="w-full">
        <label className="block text-[14px] font-medium text-[#4a3c2a] mb-2">Groomer Notes</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Any observations about this pet's condition…"
          rows={3}
          className="w-full px-4 py-3 rounded-[10px] border border-[rgba(0,0,0,0.1)] text-[14px] text-[#4a3c2a] placeholder:text-[#CBD5E1] outline-none focus:border-[#E8A358] resize-none"
        />
      </div>

      <OrangeButton onClick={handleSubmit} className="w-full justify-center">
        Submit Inspection
      </OrangeButton>
    </div>
  );
}

// ── Invite / Registration page ─────────────────────────────────

function InviteRegisterPage(_props: { storeName: string; storeEmail: string }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-6 px-4 py-12 text-center">
      <div className="w-16 h-16 bg-[#ECFDF5] rounded-full flex items-center justify-center">
        <svg className="w-8 h-8 text-[#10B981]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
        </svg>
      </div>

      <div className="flex flex-col items-center gap-2">
        <h2 className="font-comfortaa font-bold text-[22px] text-[#4a3c2a]">Inspection Submitted!</h2>
        <p className="text-[#64748B] text-[14px] max-w-[380px]">
          The pet owner will receive this health report in their Mutopia account.
        </p>
      </div>

      <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-[14px] p-6 w-full max-w-[400px] flex flex-col items-center gap-4">
        <h3 className="font-comfortaa font-bold text-[17px] text-[#4a3c2a]">
          Open Your Free Store Account
        </h3>
        <p className="text-[#64748B] text-[13px] leading-relaxed">
          Create your Mutopia partner account to save client inspection records,
          access detailed pet health history, and build lasting relationships with pet owners.
        </p>

        <div className="flex flex-col gap-2.5 w-full">
          <OrangeButton onClick={() => {}} className="w-full justify-center">
            Continue with Google
          </OrangeButton>
          <BrownOutlineButton onClick={() => {}} className="w-full justify-center">
            Continue with Facebook
          </BrownOutlineButton>
          <button
            onClick={() => {}}
            className="w-full py-3 rounded-[10px] border border-[rgba(0,0,0,0.1)] text-[#4a3c2a] text-[14px] font-medium hover:bg-[#f4f2ec] transition-colors"
          >
            Sign Up with Email
          </button>
        </div>

        <p className="text-[12px] text-[#94A3B8]">
          By creating an account, you agree to our Terms of Service.
        </p>

        <button
          onClick={() => { localStorage.removeItem(STORAGE_KEY); window.close(); }}
          className="text-[13px] text-[#94A3B8] underline hover:text-[#64748B] transition-colors"
        >
          Skip for now
        </button>
      </div>
    </div>
  );
}