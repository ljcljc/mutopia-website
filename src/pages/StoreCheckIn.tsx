import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { OrangeButton, BrownOutlineButton } from "@/components/common";
import { useAuthStore } from "@/components/auth/authStore";
import { setAuthToken } from "@/lib/http";
import { getCurrentUser, storeCheckIn, type StoreCheckInOut } from "@/lib/api";

/** 门店扫码后的落地页 —— 美容师填信息 → 创建即时预约 → 跳转体检 */
export default function StoreCheckIn() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const uid = searchParams.get("uid");

  const setUserInfo = useAuthStore((s) => s.setUserInfo);

  const [loading, setLoading] = useState(false);
  const [storeName, setStoreName] = useState("");
  const [groomerEmail, setGroomerEmail] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleStartInspection = async () => {
    if (!uid) {
      setError("Missing user information. Please scan the QR code again.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const result: StoreCheckInOut = await storeCheckIn({
        patient_id: uid,
        // 不传 pet_id → 后端自动选第一个宠物
        groomer_email: groomerEmail.trim() || null,
        store_name: storeName.trim() || null,
      });

      // 如果后端返回了临时 token，自动登录美容师
      if (result.temp_token) {
        await setAuthToken(result.temp_token);
        // 拉取用户信息写入 store
        try {
          const me = await getCurrentUser();
          setUserInfo(me);
        } catch {
          // 即使 getMe 失败，token 已设，继续跳转
        }
      }

      toast.success("Check-in created! Starting health inspection…");
      // 跳转到美容师体检页面
      navigate(`/groomer/bookings/${result.booking_id}/photo-health-inspection`);
    } catch (e: any) {
      const msg =
        e?.response?.data?.error ||
        e?.message ||
        "Failed to create check-in. Please try again.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  // 无 uid → 无效二维码
  if (!uid) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 px-4">
        <h2 className="font-comfortaa font-bold text-[22px] text-[#4a3c2a]">
          Invalid QR Code
        </h2>
        <p className="text-[#64748B] text-[14px] text-center max-w-[360px]">
          This QR code is missing user information. Please ask the pet owner to
          generate a new one.
        </p>
        <BrownOutlineButton onClick={() => navigate("/grooming")}>
          Back to Home
        </BrownOutlineButton>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-6 px-4 py-12">
      <div className="flex flex-col items-center gap-2">
        <h2 className="font-comfortaa font-bold text-[22px] text-[#4a3c2a]">
          Store Check-In
        </h2>
        <p className="text-[#64748B] text-[14px] text-center max-w-[380px]">
          Fill in your store details below to start this pet's grooming and
          health inspection.
        </p>
      </div>

      {/* 门店名称 */}
      <div className="w-full max-w-[400px]">
        <label className="block text-[14px] font-medium text-[#4a3c2a] mb-2">
          Store Name{" "}
          <span className="text-[#94A3B8] font-normal text-[12px]">
            (optional)
          </span>
        </label>
        <input
          type="text"
          value={storeName}
          onChange={(e) => setStoreName(e.target.value)}
          placeholder="e.g. Happy Paws Grooming"
          className="w-full px-4 py-3 rounded-[10px] border border-[rgba(0,0,0,0.1)] text-[15px] text-[#4a3c2a] placeholder:text-[#CBD5E1] outline-none focus:border-[#E8A358] transition-colors"
        />
      </div>

      {/* 美容师邮箱 */}
      <div className="w-full max-w-[400px]">
        <label className="block text-[14px] font-medium text-[#4a3c2a] mb-2">
          Groomer Email{" "}
          <span className="text-[#94A3B8] font-normal text-[12px]">
            (optional — leave blank to auto-create a temp account)
          </span>
        </label>
        <input
          type="email"
          value={groomerEmail}
          onChange={(e) => setGroomerEmail(e.target.value)}
          placeholder="groomer@example.com"
          className="w-full px-4 py-3 rounded-[10px] border border-[rgba(0,0,0,0.1)] text-[15px] text-[#4a3c2a] placeholder:text-[#CBD5E1] outline-none focus:border-[#E8A358] transition-colors"
        />
      </div>

      {error && (
        <div className="w-full max-w-[400px] bg-[#FEF2F2] border border-[#FECACA] rounded-[10px] px-4 py-3 text-[#B91C1C] text-[13px]">
          {error}
        </div>
      )}

      <div className="flex gap-3 pt-2">
        <OrangeButton onClick={handleStartInspection} disabled={loading}>
          {loading ? "Creating Check-In…" : "Start Health Inspection"}
        </OrangeButton>
      </div>
    </div>
  );
}