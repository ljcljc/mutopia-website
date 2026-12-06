// 使用占位图片替换 figma:asset 导入
const imgImageWithFallback = "/images/grooming-hero.png";
import { useNavigate } from "react-router-dom";
import { OrangeButton } from "@/components/common";
import { Icon } from "@/components/common/Icon";
import heroWave from "@/assets/icons/hero-wave.svg";
import heroEllipse from "@/assets/icons/hero-ellipse.svg";

function BetaBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#fef3c7] border border-[#fcd34d] text-[#92400e] font-comfortaa text-[12px] font-medium leading-none">
      <span className="inline-block w-2 h-2 rounded-full bg-[#f59e0b] animate-pulse" />
      Beta in Metro Vancouver
    </span>
  );
}

// ── Main Hero ───────────────────────────────────────────────────

export default function Hero() {
  const navigate = useNavigate();

  const handleBookAppointment = () => navigate("/booking");
  const handleInStoreVisit = () => navigate("/grooming/store-qr");

  // ── Shared content ─────────────────────────────────────────────

  const title = (
    <div className="flex flex-col items-start w-full">
      <p className="font-comfortaa leading-[1.15] text-[56px] text-[#8b6357]">
        More Than a Groom.
      </p>
      <p className="font-comfortaa leading-[1.15] text-[56px]">
        <span className="text-[#8b6357]">Smart Pet Records for </span>
        <span className="text-[#de6a07]">Lifelong Well-Being.</span>
      </p>
    </div>
  );

  const description = (
    <p className="font-comfortaa font-normal leading-[28px] text-[16px] text-[rgba(74,60,42,0.7)] max-w-[520px]">
      Every visit pairs standard grooming with a routine coat, skin, and ear
      check, recorded into your pet's lifelong wellness log. You'll get a
      Care Summary after every session to help spot subtle changes early
      and unlock better care recommendations over time.
    </p>
  );

  const buttons = (
    <div className="flex flex-wrap gap-x-[14px] gap-y-2 items-start">
      <div className="flex flex-col items-center gap-1">
        <OrangeButton className="w-[230px]" onClick={handleBookAppointment}>
          At-Your-Door Grooming
        </OrangeButton>
        <span className="font-comfortaa text-[11px] text-[rgba(74,60,42,0.5)]">
          Mobile Van or In-Home
        </span>
      </div>
      <div className="flex flex-col items-center gap-1">
        <OrangeButton variant="outline" className="w-[210px]" onClick={handleInStoreVisit}>
          In-Store Grooming
        </OrangeButton>
        <span className="font-comfortaa text-[11px] text-[rgba(74,60,42,0.5)]">
          Visit a Partner Salon
        </span>
      </div>
    </div>
  );

  const mobileButtons = (
    <div className="flex flex-col gap-[14px] w-full">
      <div className="flex flex-col items-center gap-1">
        <OrangeButton fullWidth onClick={handleBookAppointment}>
          At-Your-Door Grooming
        </OrangeButton>
        <span className="font-comfortaa text-[11px] text-[rgba(74,60,42,0.5)]">
          Mobile Van or In-Home
        </span>
      </div>
      <div className="flex flex-col items-center gap-1">
        <OrangeButton variant="outline" fullWidth onClick={handleInStoreVisit}>
          In-Store Grooming
        </OrangeButton>
        <span className="font-comfortaa text-[11px] text-[rgba(74,60,42,0.5)]">
          Visit a Partner Salon
        </span>
      </div>
    </div>
  );

  const features = (
    <div className="flex flex-wrap gap-[24px] items-start">
      <div className="flex gap-[7px] items-center">
        <Icon name="easy-booking" aria-label="Easy booking" className="size-[20px] text-[#de6a07]" />
        <p className="font-comfortaa leading-[20px] text-[14px] text-[rgba(74,60,42,0.8)]">Easy booking</p>
      </div>
      <div className="flex gap-[7px] items-center">
        <Icon name="pet-friendly" aria-label="Pet-friendly" className="size-[20px] text-[#de6a07]" />
        <p className="font-comfortaa leading-[20px] text-[14px] text-[rgba(74,60,42,0.8)]">Pet-friendly</p>
      </div>
      <div className="flex gap-[7px] items-center">
        <Icon name="professional-service" aria-label="Professional service" className="size-[20px] text-[#de6a07]" />
        <p className="font-comfortaa leading-[20px] text-[14px] text-[rgba(74,60,42,0.8)]">Health check included</p>
      </div>
    </div>
  );
  return (
    <div
      className="relative w-full bg-linear-to-b from-[#fdf8f3] to-[#f9f1e8] overflow-hidden"
      data-name="Hero"
    >
      {/* Glow Effect */}
      <div className="absolute right-[10%] md:right-[15%] top-[50px] md:top-[69px] mix-blend-lighten size-[80px] md:size-[109px] pointer-events-none opacity-60">
        <img
          src={heroEllipse}
          alt=""
          className="block size-full"
          style={{ mixBlendMode: "lighten" }}
        />
      </div>

      {/* Main Content Container */}
      <div className="relative z-10 w-full max-w-7xl mx-auto">
        {/* Desktop & Tablet: Flexbox layout */}
        <div className="hidden md:flex items-start justify-between gap-[78px] px-8 lg:px-[57.5px] pt-[100px] pb-[180px]">
          {/* Left Content */}
          <div className="flex flex-col gap-[28px] items-start shrink-0 max-w-[567px]">
            <BetaBadge />
            {title}
            {description}
            {features}
            {buttons}
          </div>

          {/* Right Image */}

          <div className="group relative shrink-0 w-[497px] h-[482.258px]">
            <div className="flex-none h-[499.182px] rotate-[4deg] w-[360.779px] group-hover:rotate-0 transition-transform duration-500 ease-out">
              <img
                alt="Happy pet with its companion"
                className="inset-0 max-w-none object-50%-50% object-contain pointer-events-none size-full"
                src={imgImageWithFallback}
                {...({ fetchpriority: "high" } as React.ImgHTMLAttributes<HTMLImageElement>)}
                loading="eager"
              />
            </div>
          </div>
        </div>

        {/* Mobile: Stacked layout */}
        <div className="md:hidden flex flex-col gap-[28px] px-4 pt-[60px] pb-[140px]">
          <BetaBadge />
          <div className="flex flex-col items-start w-full">
            <p className="font-comfortaa leading-[1.17] text-[32px] text-[#8b6357]">
              More Than a Groom.
              <br />
              Smart Pet Records for
              <br />
              <span className="text-[#de6a07]">Lifelong Well-Being.</span>
            </p>
          </div>

          {description}

          {features}

          {mobileButtons}
        </div>
      </div>

      {/* Wave Decoration */}
      <div
        className="absolute bottom-0 left-0 right-0 w-full overflow-hidden pointer-events-none"
        style={{ height: "139px" }}
      >
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[2674px] h-[139px] rotate-180 -scale-y-100">
          <img
            src={heroWave}
            alt=""
            className="block size-full object-cover"
            style={{ width: "100%", height: "100%" }}
          />
        </div>
      </div>
    </div>
  );
}
