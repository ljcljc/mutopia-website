import { useState, useEffect, useCallback } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { OrangeButton, BrownOutlineButton } from "@/components/common";
import { Spinner } from "@/components/common/Spinner";
import {
  createStoreVisit,
  getStoreVisit,
  updateStoreVisit,
  submitStoreVisit,
  type StoreVisitOut,
} from "@/lib/api";

const STORAGE_KEY = "mutopia:store-visit-token";

type Step = "store-info" | "submitting" | "done";

export default function StoreCheckIn() {
  const [searchParams] = useSearchParams();
  const uid = searchParams.get("uid");
  const navigate = useNavigate();

  const [visit, setVisit] = useState<StoreVisitOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<Step>("store-info");

  // store info fields
  const [storeName, setStoreName] = useState("");
  const [storeAddress, setStoreAddress] = useState("");
  const [storeEmail, setStoreEmail] = useState("");

  // ── Init / resume ─────────────────────────────────────────────

  const initVisit = useCallback(
    async (userId: string) => {
      const cachedToken = localStorage.getItem(STORAGE_KEY);
      if (cachedToken) {
        try {
          const existing = await getStoreVisit(cachedToken);
          if (existing.patient_user_id === userId) {
            setVisit(existing);
            setStoreName(existing.store_name || "");
            setStoreAddress(existing.store_address || "");
            setStoreEmail(existing.store_email || "");
            setStep("store-info");
            return;
          }
        } catch {
          localStorage.removeItem(STORAGE_KEY);
        }
      }
      try {
        const v = await createStoreVisit({ patient_user_id: userId });
        localStorage.setItem(STORAGE_KEY, v.visit_token);
        setVisit(v);
        setStep("store-info");
      } catch {
        toast.error("Failed to create visit. Please try again.");
        setStep("done");
      }
    },
    []
  );

  useEffect(() => {
    if (!uid) {
      setLoading(false);
      return;
    }
    initVisit(uid).finally(() => setLoading(false));
  }, [uid, initVisit]);

  // ── Store info ────────────────────────────────────────────────

  const handleSaveStoreInfo = async () => {
    if (!visit) return;
    try {
      await updateStoreVisit(visit.visit_token, {
        store_name: storeName,
        store_address: storeAddress,
        store_email: storeEmail,
      });
      setVisit({ ...visit, store_name: storeName, store_address: storeAddress, store_email: storeEmail });
      // Proceed directly to submit — this creates the Booking + inspection
      handleSubmit();
    } catch {
      toast.error("Failed to save store info.");
    }
  };

  // ── Submit → create Booking + inspection → redirect ───────────

  const handleSubmit = async () => {
    if (!visit) return;
    setStep("submitting");
    try {
      const result = await submitStoreVisit(visit.visit_token);
      if (result.booking_id) {
        toast.success("Redirecting to health inspection…");
        navigate(`/grooming/check-in/${result.booking_id}/inspection`);
      } else {
        toast.success("Inspection submitted!");
        setStep("done");
      }
    } catch {
      toast.error("Failed to start inspection. Please try again.");
      setStep("store-info");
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
        <p className="text-[#64748B] text-[14px]">Creating health inspection…</p>
      </div>
    );
  }

  // ── Step: Store Info ──────────────────────────────────────────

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
        Enter your store details, then proceed to the full AI-powered health inspection.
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
        Continue to AI Health Inspection
      </OrangeButton>
    </div>
  );
}

// ── Invite / Registration page (fallback — shown only if no booking_id returned) ──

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
          The pet owner will receive the health report in their Mutopia account.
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