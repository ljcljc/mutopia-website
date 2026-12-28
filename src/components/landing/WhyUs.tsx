import { useSiteText } from "@/i18n/language";
import { useRef } from "react";
import Slider from "react-slick";
import svgPaths from "@/assets/icons/svg-s9drboz5og";
import svgPathsMobile from "@/assets/icons/svg-ne441427l6";
import { Icon } from "@/components/common/Icon";
// 使用占位图片替换 figma:asset 导入
const imgImageWithFallback = "/images/happy-dog-grooming.png";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

// Feature Card Components for Desktop
function FeatureCard1() {
  const tx = useSiteText();
  return (
    <Card className="border-0 shadow-none bg-transparent gap-[16px] p-0 w-full lg:w-[238px]">
      <CardContent className="p-0 flex flex-col gap-[16px]">
        <div className="flex gap-[10.5px] h-[42px] items-center">
          <Badge
            iconSize="custom"
            className="bg-[rgba(222,106,7,0.8)] rounded-[12px] size-[42px] p-0 hover:bg-[rgba(222,106,7,0.8)] flex items-center justify-center"
          >
            <Icon
              name="certified-professionals"
              aria-label={tx("Verified Professionals")}
              className="size-[24px] text-white"
            />
          </Badge>
          <h3 className="font-comfortaa leading-[20px] text-[#de6a07] text-[14px] text-nowrap whitespace-pre">
            {tx("Verified Professionals")}
          </h3>
        </div>
        <p className="font-comfortaa font-normal leading-[22.75px] text-[14px] text-[rgba(74,60,42,0.7)]">
          {tx("All our groomers are certified, insured, and background-checked for your peace of mind.")}
        </p>
      </CardContent>
    </Card>
  );
}

function FeatureCard2() {
  const tx = useSiteText();
  return (
    <Card className="border-0 shadow-none bg-transparent gap-[16px] p-0 w-full lg:w-[238px]">
      <CardContent className="p-0 flex flex-col gap-[16px]">
        <div className="flex gap-[10.5px] h-[42px] items-center">
          <Badge
            iconSize="custom"
            className="bg-[rgba(222,106,7,0.8)] rounded-[12px] size-[42px] p-0 hover:bg-[rgba(222,106,7,0.8)] flex items-center justify-center"
          >
            <Icon
              name="convenient-scheduling"
              aria-label={tx("Convenient Scheduling")}
              className="size-[24px] text-white"
            />
          </Badge>
          <h3 className="font-comfortaa leading-[20px] text-[#de6a07] text-[14px] text-nowrap whitespace-pre">
            {tx("Convenient Scheduling")}
          </h3>
        </div>
        <p className="font-comfortaa font-normal leading-[22.75px] text-[14px] text-[rgba(74,60,42,0.7)]">
          {tx("Book appointments online 24/7. We work around your schedule, not the other way around.")}
        </p>
      </CardContent>
    </Card>
  );
}

function FeatureCard3() {
  const tx = useSiteText();
  return (
    <Card className="border-0 shadow-none bg-transparent gap-[16px] p-0 w-full lg:w-[238px]">
      <CardContent className="p-0 flex flex-col gap-[16px]">
        <div className="flex gap-[10.5px] h-[42px] items-center">
          <Badge
            iconSize="custom"
            className="bg-[rgba(222,106,7,0.8)] rounded-[12px] size-[42px] p-0 hover:bg-[rgba(222,106,7,0.8)] flex items-center justify-center"
          >
            <Icon
              name="personalized-care"
              aria-label={tx("Lifelong Wellness Log")}
              className="size-[24px] text-white"
            />
          </Badge>
          <h3 className="font-comfortaa leading-[20px] text-[#de6a07] text-[14px] text-nowrap whitespace-pre">
            {tx("Lifelong Wellness Log")}
          </h3>
        </div>
        <p className="font-comfortaa font-normal leading-[22.75px] text-[14px] text-[rgba(74,60,42,0.7)]">
          {tx("Every visit updates one continuous profile, helping you spot subtle changes early over time.")}
        </p>
      </CardContent>
    </Card>
  );
}

function FeatureCard4() {
  const tx = useSiteText();
  return (
    <Card className="border-0 shadow-none bg-transparent gap-[16px] p-0 w-full lg:w-[238px]">
      <CardContent className="p-0 flex flex-col gap-[16px]">
        <div className="flex gap-[10.5px] h-[42px] items-center">
          <Badge
            iconSize="custom"
            className="bg-[rgba(222,106,7,0.8)] rounded-[12px] size-[42px] p-0 hover:bg-[rgba(222,106,7,0.8)] flex items-center justify-center"
          >
            <Icon
              name="premium-quality"
              aria-label={tx("Post-Session Check")}
              className="size-[24px] text-white"
            />
          </Badge>
          <h3 className="font-comfortaa leading-[20px] text-[#de6a07] text-[14px] text-nowrap whitespace-pre">
            {tx("Post-Session Check")}
          </h3>
        </div>
        <p className="font-comfortaa font-normal leading-[22.75px] text-[14px] text-[rgba(74,60,42,0.7)]">
          {tx("Once clean and dry, groomers check coat, skin, eyes, ears, nose, mouth, and body.")}
        </p>
      </CardContent>
    </Card>
  );
}

function FeatureCard5() {
  const tx = useSiteText();
  return (
    <Card className="border-0 shadow-none bg-transparent gap-[16px] p-0 w-full lg:w-[238px]">
      <CardContent className="p-0 flex flex-col gap-[16px]">
        <div className="flex gap-[10.5px] h-[42px] items-center">
          <Badge
            iconSize="custom"
            className="bg-[rgba(222,106,7,0.8)] rounded-[12px] size-[42px] p-0 hover:bg-[rgba(222,106,7,0.8)] flex items-center justify-center"
          >
            <Icon
              name="stress-free-experience"
              aria-label={tx("Comfort Your Way")}
              className="size-[24px] text-white"
            />
          </Badge>
          <h3 className="font-comfortaa leading-[20px] text-[#de6a07] text-[14px] text-nowrap whitespace-pre">
            {tx("Comfort Your Way")}
          </h3>
        </div>
        <p className="font-comfortaa font-normal leading-[22.75px] text-[14px] text-[rgba(74,60,42,0.7)]">
          {tx("Choose calm At-Your-Door grooming at home or an easy In-Store visit built around comfort.")}
        </p>
      </CardContent>
    </Card>
  );
}

function FeatureCard6() {
  const tx = useSiteText();
  return (
    <Card className="border-0 shadow-none bg-transparent gap-[16px] p-0 w-full lg:w-[238px]">
      <CardContent className="p-0 flex flex-col gap-[16px]">
        <div className="flex gap-[10.5px] h-[42px] items-center">
          <Badge
            iconSize="custom"
            className="bg-[rgba(222,106,7,0.8)] rounded-[12px] size-[42px] p-0 hover:bg-[rgba(222,106,7,0.8)] flex items-center justify-center"
          >
            <Icon
              name="real-time-updates"
              aria-label={tx("Digital Care Summary")}
              className="size-[24px] text-white"
            />
          </Badge>
          <h3 className="font-comfortaa leading-[20px] text-[#de6a07] text-[14px] text-nowrap whitespace-pre">
            {tx("Digital Care Summary")}
          </h3>
        </div>
        <p className="font-comfortaa font-normal leading-[22.75px] text-[14px] text-[rgba(74,60,42,0.7)]">
          {tx("Get session photos, a Care Summary, and tailored care tips via our mobile app.")}
        </p>
      </CardContent>
    </Card>
  );
}

// Mobile Image Section Component
function MobileImageSection() {
  const tx = useSiteText();
  return (
    <div className="relative w-full max-w-[393px] mx-auto" data-name="Img">
      <div className="relative h-[349px]" data-name="Container">
        <div
          className="absolute bg-[rgba(255,255,255,0)] flex flex-col h-[324px] items-start left-[2px] right-[2px] overflow-clip rounded-[21px] shadow-[0px_20px_25px_-5px_rgba(0,0,0,0.1),0px_8px_10px_-6px_rgba(0,0,0,0.1)] top-[-9px]"
          data-name="Container"
        >
          <div
            className="h-[324px] relative shrink-0 w-full"
            data-name="ImageWithFallback"
          >
            <img
              alt={tx("Pet care decoration")}
              className="absolute inset-0 max-w-none object-50%-50% object-cover pointer-events-none size-full"
              src={imgImageWithFallback}
            />
          </div>
        </div>
        <div
          className="absolute bg-[rgba(99,52,121,0.78)] flex flex-col items-start left-[2px] right-[2px] p-[12px] rounded-[16px] shadow-[0px_10px_15px_-3px_rgba(0,0,0,0.1),0px_4px_6px_-4px_rgba(0,0,0,0.1)] top-[279px]"
          data-name="Container"
        >
          <div className="relative shrink-0 w-full">
            <div className="flex flex-row items-center size-full">
              <div className="content-center flex gap-[12px] sm:gap-[20px] items-center justify-between px-[12px] sm:px-[36px] py-0 relative w-full">
                <div
                  className="flex flex-col h-[45.5px] items-center relative shrink-0 text-center text-nowrap text-white whitespace-pre"
                  data-name="Container"
                >
                  <p className="font-comfortaa leading-[28px] relative shrink-0 text-[20px]">
                    100%
                  </p>
                  <p className="font-comfortaa font-normal leading-[17.5px] relative shrink-0 text-[12px]">
                    {tx("Verified groomer")}
                  </p>
                </div>
                <div
                  className="flex flex-col h-[45.5px] items-center relative shrink-0 text-center text-nowrap text-white whitespace-pre"
                  data-name="Container"
                >
                  <p className="font-comfortaa leading-[28px] relative shrink-0 text-[20px]">
                    {tx("Quick")}
                  </p>
                  <p className="font-comfortaa font-normal leading-[17.5px] relative shrink-0 text-[12px]">
                    {tx("Availability")}
                  </p>
                </div>
                <div
                  className="flex flex-col h-[45.5px] items-center relative shrink-0 text-center text-nowrap text-white whitespace-pre"
                  data-name="Container"
                >
                  <p className="font-comfortaa leading-[28px] relative shrink-0 text-[20px]">
                    {tx("Care")}
                  </p>
                  <p className="font-comfortaa font-normal leading-[17.5px] relative shrink-0 text-[12px]">
                    {tx("Summary")}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div
        className="absolute h-[40px] right-[16px] top-[17px] w-[46px]"
        data-name="Vector"
      >
        <div className="absolute inset-[-7.5%_-6.52%]">
          <svg
            className="block size-full"
            fill="none"
            preserveAspectRatio="none"
            viewBox="0 0 52 46"
          >
            <path
              d={svgPathsMobile.p2a986c80}
              id="Vector"
              stroke="var(--stroke-0, #633479)"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeOpacity="0.8"
              strokeWidth="6"
            />
          </svg>
        </div>
      </div>
    </div>
  );
}

// Desktop Image Section Component
function DesktopImageSection() {
  const tx = useSiteText();
  return (
    <div className="relative w-full max-w-[504px]">
      <div className="relative h-[400px]" data-name="Container">
        <div
          className="absolute bg-[rgba(255,255,255,0)] flex flex-col h-[417.346px] items-start left-[-6.83px] right-[-13.83px] overflow-clip rounded-[21px] shadow-[0px_20px_25px_-5px_rgba(0,0,0,0.1),0px_8px_10px_-6px_rgba(0,0,0,0.1)] top-[-8.67px]"
          data-name="Container"
        >
          <div className="h-full relative shrink-0 w-full">
            <img
              alt={tx("Pet care decoration")}
              className="absolute inset-0 max-w-none object-50%-50% object-cover pointer-events-none size-full"
              src={imgImageWithFallback}
            />
          </div>
        </div>
        <div
          className="absolute bg-[rgba(99,52,121,0.78)] flex flex-col items-start left-[28px] right-[28px] px-[36px] py-[12px] rounded-[16px] shadow-[0px_10px_15px_-3px_rgba(0,0,0,0.1),0px_4px_6px_-4px_rgba(0,0,0,0.1)] top-[364.25px]"
          data-name="Container"
        >
          <div className="content-center flex flex-wrap gap-[20px] items-center justify-between relative shrink-0 w-full">
            <div className="flex flex-col h-[45.5px] items-center relative shrink-0 text-center text-nowrap text-white whitespace-pre">
              <p className="font-comfortaa leading-[28px] relative shrink-0 text-[20px]">
                100%
              </p>
              <p className="font-comfortaa font-normal leading-[17.5px] relative shrink-0 text-[12px]">
                {tx("Verified groomer")}
              </p>
            </div>
            <div className="flex flex-col h-[45.5px] items-center relative shrink-0 text-center text-nowrap text-white whitespace-pre">
              <p className="font-comfortaa leading-[28px] relative shrink-0 text-[20px]">
                {tx("Quick")}
              </p>
              <p className="font-comfortaa font-normal leading-[17.5px] relative shrink-0 text-[12px]">
                {tx("Availability")}
              </p>
            </div>
            <div className="flex flex-col h-[45.5px] items-center relative shrink-0 text-center text-nowrap text-white whitespace-pre">
              <p className="font-comfortaa leading-[28px] relative shrink-0 text-[20px]">
                {tx("Care")}
              </p>
              <p className="font-comfortaa font-normal leading-[17.5px] relative shrink-0 text-[12px]">
                {tx("Summary")}
              </p>
            </div>
          </div>
        </div>
      </div>
      <div
        className="absolute h-[58px] right-[20px] top-[17.25px] w-[69px]"
        data-name="Vector"
      >
        <div className="absolute inset-[-6.9%_-5.8%]">
          <svg
            className="block size-full"
            fill="none"
            preserveAspectRatio="none"
            viewBox="0 0 77 66"
          >
            <path
              d={svgPaths.p139f0a00}
              stroke="#633479"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeOpacity="0.8"
              strokeWidth="8"
            />
          </svg>
        </div>
      </div>
    </div>
  );
}

// Mobile Feature Card Component - Single Card
function MobileFeatureCard({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  const tx = useSiteText();
  return (
    <div className="flex flex-col gap-[16px] items-start relative shrink-0 w-full">
      <div className="flex flex-col gap-[10.5px] items-center justify-center relative shrink-0 w-full">
        <div className="bg-[rgba(222,106,7,0.8)] relative rounded-[12px] shrink-0 size-[42px] flex items-center justify-center">
          <div className="bg-clip-padding border-0 border-transparent border-solid flex items-center justify-center relative size-[42px]">
            {icon}
          </div>
        </div>
        <p className="font-comfortaa leading-[20px] text-[#de6a07] text-[14px]">
          {tx(title)}
        </p>
      </div>
      <div className="h-[68.25px] relative shrink-0 w-full">
        <p className="absolute font-comfortaa font-normal leading-[22.75px] left-1/2 -translate-x-1/2 text-[14px] text-[rgba(74,60,42,0.7)] text-center top-0 w-[233px]">
          {tx(description)}
        </p>
      </div>
    </div>
  );
}

// Mobile Slide Component - Contains 2 cards (top and bottom)
function MobileSlide1() {
  const tx = useSiteText();
  return (
    <div className="flex flex-col gap-[36px] items-start w-[238px]">
      <MobileFeatureCard
        icon={
          <Icon
            name="certified-professionals"
            aria-label={tx("Verified Professionals")}
            className="size-[24px] text-white"
          />
        }
        title={tx("Verified Professionals")}
        description={tx("All our groomers are certified, insured, and background-checked for your peace of mind.")}
      />
      <MobileFeatureCard
        icon={
          <Icon
            name="convenient-scheduling"
            aria-label={tx("Convenient Scheduling")}
            className="size-[24px] text-white"
          />
        }
        title={tx("Convenient Scheduling")}
        description={tx("Book appointments online 24/7. We work around your schedule, not the other way around.")}
      />
    </div>
  );
}

function MobileSlide2() {
  const tx = useSiteText();
  return (
    <div className="flex flex-col gap-[36px] items-start w-[238px]">
      <MobileFeatureCard
        icon={
          <Icon
            name="personalized-care"
            aria-label={tx("Lifelong Wellness Log")}
            className="size-[24px] text-white"
          />
        }
        title={tx("Lifelong Wellness Log")}
        description={tx("Every visit updates one continuous profile, helping you spot subtle changes early over time.")}
      />
      <MobileFeatureCard
        icon={
          <Icon
            name="premium-quality"
            aria-label={tx("Post-Session Check")}
            className="size-[24px] text-white"
          />
        }
        title={tx("Post-Session Check")}
        description={tx("Once clean and dry, groomers check coat, skin, eyes, ears, nose, mouth, and body.")}
      />
    </div>
  );
}

function MobileSlide3() {
  const tx = useSiteText();
  return (
    <div className="flex flex-col gap-[36px] items-start w-[238px]">
      <MobileFeatureCard
        icon={
          <Icon
            name="stress-free-experience"
            aria-label={tx("Comfort Your Way")}
            className="size-[24px] text-white"
          />
        }
        title={tx("Comfort Your Way")}
        description={tx("Choose calm At-Your-Door grooming at home or an easy In-Store visit built around comfort.")}
      />
      <MobileFeatureCard
        icon={
          <Icon
            name="real-time-updates"
            aria-label={tx("Digital Care Summary")}
            className="size-[24px] text-white"
          />
        }
        title={tx("Digital Care Summary")}
        description={tx("Get session photos, a Care Summary, and tailored care tips via our mobile app.")}
      />
    </div>
  );
}

// Custom Arrow Components - Not used in mobile, arrows are part of Frame87
// function CustomPrevArrow() {
//   return <div style={{ display: "none" }} />;
// }

// function CustomNextArrow() {
//   return <div style={{ display: "none" }} />;
// }

export default function WhyUs() {
  const tx = useSiteText();
  const sliderRef = useRef<Slider>(null);

  const settings = {
    dots: false,
    infinite: true,
    speed: 500,
    slidesToShow: 1,
    slidesToScroll: 1,
    arrows: false,
  };

  const handlePrev = () => {
    sliderRef.current?.slickPrev();
  };

  const handleNext = () => {
    sliderRef.current?.slickNext();
  };

  return (
    <div
      id="why-us"
      className="bg-white relative w-full -mt-px py-[56px] lg:py-[84px]"
      data-name="WhyUs"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-8 md:px-12 lg:px-[57.5px]">
        {/* Title Section */}
        <div className="flex flex-col gap-[16px] items-center relative shrink-0 text-center w-full mb-[48px] lg:mb-[56px]">
          <p className="font-comfortaa leading-[40px] relative shrink-0 text-[32px] text-[rgba(99,52,121,0.8)] w-full">
            {tx("Why Choose Mutopia?")}
          </p>
          <p className="font-comfortaa font-normal leading-[28px] relative shrink-0 text-[16px] text-[rgba(74,60,42,0.7)] w-full max-w-[672px] mx-auto">
            {tx("We're more than a grooming session. Every visit pairs quality care with smart pet records to help spot changes early.")}
          </p>
        </div>

        {/* Desktop Layout */}
        <div className="hidden lg:flex content-center flex-wrap gap-[56px] items-center justify-between relative w-full">
          {/* Left Side - Feature Cards Grid */}
          <div className="content-start flex flex-wrap gap-[28px] items-start relative flex-1 max-w-[504px]">
            <FeatureCard1 />
            <FeatureCard2 />
            <FeatureCard3 />
            <FeatureCard4 />
            <FeatureCard5 />
            <FeatureCard6 />
          </div>

          {/* Right Side - Image */}
          <DesktopImageSection />
        </div>

        {/* Mobile Layout */}
        <div className="lg:hidden flex flex-col gap-[28px] items-center">
          {/* Image Section */}
          <MobileImageSection />

          {/* Carousel Section - Frame87 */}
          <div
            className="content-start flex flex-wrap gap-[28px] items-start justify-center relative shrink-0 w-full"
            data-name="Container"
          >
            <div
              className="flex gap-2 min-[390px]:gap-[24px] sm:gap-[36px] items-center px-0 min-[390px]:px-4 sm:px-[36px] py-0 relative shrink-0"
              data-name="Frame87"
            >
              <button
                onClick={handlePrev}
                className="flex items-center justify-center relative shrink-0 cursor-pointer transition-all duration-300 hover:scale-110 active:scale-95"
                aria-label={tx("Previous")}
              >
                <Icon
                  name="nav-prev"
                  aria-label={tx("Previous")}
                  className="h-[36px] w-[16px] text-[#DE6A07]"
                />
              </button>

              <div className="w-[238px]">
                <style>{`
                  .slick-slider {
                    position: relative;
                    display: block;
                    box-sizing: border-box;
                    user-select: none;
                    touch-action: pan-y;
                  }
                  .slick-list {
                    position: relative;
                    display: block;
                    overflow: hidden;
                    margin: 0;
                    padding: 0;
                  }
                  .slick-list:focus {
                    outline: none;
                  }
                  .slick-list.dragging {
                    cursor: pointer;
                  }
                  .slick-slider .slick-track,
                  .slick-slider .slick-list {
                    transform: translate3d(0, 0, 0);
                  }
                  .slick-track {
                    position: relative;
                    top: 0;
                    left: 0;
                    display: block;
                    margin-left: auto;
                    margin-right: auto;
                  }
                  .slick-track:before,
                  .slick-track:after {
                    display: table;
                    content: '';
                  }
                  .slick-track:after {
                    clear: both;
                  }
                  .slick-loading .slick-track {
                    visibility: hidden;
                  }
                  .slick-slide {
                    display: none;
                    float: left;
                    height: 100%;
                    min-height: 1px;
                  }
                  .slick-slide > div {
                    outline: none;
                  }
                  .slick-slide.slick-loading img {
                    display: none;
                  }
                  .slick-slide.dragging img {
                    pointer-events: none;
                  }
                  .slick-initialized .slick-slide {
                    display: block;
                  }
                  .slick-loading .slick-slide {
                    visibility: hidden;
                  }
                  .slick-vertical .slick-slide {
                    display: block;
                    height: auto;
                    border: 1px solid transparent;
                  }
                  .slick-arrow.slick-hidden {
                    display: none;
                  }
                `}</style>
                <Slider ref={sliderRef} {...settings}>
                  <MobileSlide1 />
                  <MobileSlide2 />
                  <MobileSlide3 />
                </Slider>
              </div>

              <button
                onClick={handleNext}
                className="flex items-center justify-center relative shrink-0 cursor-pointer transition-all duration-300 hover:scale-110 active:scale-95"
                aria-label={tx("Next")}
              >
                <Icon
                  name="nav-next"
                  aria-label={tx("Next")}
                  className="h-[36px] w-[16px] text-[#DE6A07]"
                />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
