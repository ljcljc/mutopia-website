import { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "@/components/auth/authStore";
import { OrangeButton, BrownOutlineButton } from "@/components/common";

/** Lazily load qrcode generator (avoid adding to bundle on every route). */
async function generateQRDataURI(text: string): Promise<string> {
  const QRCode = await import("qrcode");
  return QRCode.toDataURL(text, { width: 280, margin: 2, color: { dark: "#4a3c2a", light: "#ffffff" } });
}

/** Fallback: Google Charts QR (only if npm qrcode isn't available). */
function fallbackQRUrl(text: string): string {
  return `https://chart.googleapis.com/chart?chs=280x280&cht=qr&chl=${encodeURIComponent(text)}&choe=UTF-8`;
}

/** The store visit page — shows a QR code the pet owner presents to the store,
 *  which launches the groomer-facing health inspection flow. */
export default function StoreQR() {
  const navigate = useNavigate();
  const userInfo = useAuthStore((state) => state.userInfo);
  const [qrDataURI, setQrDataURI] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const storeCheckInURL = useMemo(
    () => `https://mutopia.ca/grooming/check-in?uid=${userInfo?.id || ""}`,
    [userInfo?.id],
  );

  const generateQR = useCallback(async () => {
    try {
      const dataURI = await generateQRDataURI(storeCheckInURL);
      setQrDataURI(dataURI);
    } catch {
      // fallback to Google Charts
      setQrDataURI(fallbackQRUrl(storeCheckInURL));
    }
  }, [storeCheckInURL]);

  useEffect(() => {
    if (!userInfo?.id) return;
    generateQR();
  }, [generateQR]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(storeCheckInURL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* ignore */ }
  };

  if (!userInfo?.id) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-6 px-4">
        <h2 className="font-comfortaa font-bold text-[22px] text-[#4a3c2a]">In-Store Visit</h2>
        <p className="text-[#64748B] text-[14px] text-center max-w-[320px]">
          Please log in first so we can link this visit to your pet records.
        </p>
        <OrangeButton onClick={() => navigate("/?login=1")}>Log In / Sign Up</OrangeButton>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-6 px-4 py-12">
      <div className="flex flex-col items-center gap-2">
        <h2 className="font-comfortaa font-bold text-[22px] text-[#4a3c2a]">In-Store Visit</h2>
        <p className="text-[#64748B] text-[14px] text-center max-w-[360px]">
          Show this QR code to your groomer. They can scan it to record today's grooming results and health check.
        </p>
      </div>

      <div className="bg-white border border-[rgba(0,0,0,0.1)] rounded-[16px] p-6 shadow-sm">
        {qrDataURI ? (
          <img src={qrDataURI} alt="Store check-in QR code" className="w-[280px] h-[280px]" />
        ) : (
          <div className="w-[280px] h-[280px] bg-[#f4f2ec] rounded-[8px] animate-pulse" />
        )}
      </div>

      <div className="flex gap-3">
        <BrownOutlineButton onClick={handleCopyLink}>
          {copied ? "Copied!" : "Copy Link"}
        </BrownOutlineButton>
        <OrangeButton onClick={() => navigate("/account/dashboard")}>
          Back to Dashboard
        </OrangeButton>
      </div>
    </div>
  );
}