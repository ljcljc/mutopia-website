import { useNavigate } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { OrangeButton } from "@/components/common";
import { Icon } from "@/components/common/Icon";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
} from "@/components/ui/carousel";

// ── Shared item row component ───────────────────────────────────

function IncludeItem({ children }: { children: string }) {
  return (
    <div className="flex gap-[10px] items-start">
      <div className="bg-[#de6a07] rounded-full size-[5.25px] mt-[7px] shrink-0" />
      <p className="font-comfortaa font-normal leading-[20px] text-[13px] text-[rgba(74,60,42,0.75)]">
        {children}
      </p>
    </div>
  );
}

// ── Left card: Bath & Full Grooming ─────────────────────────────

function GroomingCard({ isMobile = false }: { isMobile?: boolean }) {
  return (
    <Card className={`relative bg-white rounded-[21px] border-2 border-[rgba(0,0,0,0.08)] p-0 ${isMobile ? "w-[280px]" : "w-[360px]"}`}>
      <CardContent className={`flex flex-col gap-[20px] items-center ${isMobile ? "p-[20px]" : "p-[28px]"}`}>
        {/* Icon */}
        <div className="bg-[rgba(222,106,7,0.1)] rounded-[21px] size-[56px] flex items-center justify-center">
          <Icon name="full-grooming" aria-label="Grooming" className="size-[32px] text-[#de6a07]" />
        </div>

        {/* Title + desc */}
        <div className="flex flex-col gap-[8px] items-center text-center w-full">
          <h3 className="font-comfortaa font-bold leading-[26px] text-[#4a3c2a] text-[17px]">
            Bath & Full Grooming
          </h3>
          <p className="font-comfortaa font-normal leading-[21px] text-[13px] text-[rgba(74,60,42,0.65)] max-w-[280px]">
            Choose a refreshing bath and brush or a complete wash, haircut, and tidy-up tailored to your pet.
          </p>
        </div>

        {/* Info bar */}
        <div className="flex items-center justify-between w-full px-2">
          <div className="flex gap-[6px] items-center">
            <Icon name="clock" aria-label="Duration" className="size-[14px] text-[rgba(74,60,42,0.45)]" />
            <p className="font-comfortaa text-[12px] text-[rgba(74,60,42,0.5)]">1–2 hours</p>
          </div>
          <p className="font-comfortaa text-[12px] text-[rgba(74,60,42,0.5)]">At-Your-Door or In-Store</p>
        </div>

        {/* Includes */}
        <div className="flex flex-col gap-[6px] w-full">
          <p className="font-comfortaa font-medium text-[13px] text-[#4a3c2a]">Includes:</p>
          <IncludeItem>Gentle bath & conditioning</IncludeItem>
          <IncludeItem>Thorough brushing & blow-dry</IncludeItem>
          <IncludeItem>Haircut & styling (Full Groom)</IncludeItem>
          <IncludeItem>Nail trimming & ear cleaning</IncludeItem>
          <IncludeItem>Teeth brushing</IncludeItem>
        </div>
      </CardContent>
    </Card>
  );
}

// ── Right card: Body Check & Care Summary ───────────────────────

function HealthCard({ isMobile = false }: { isMobile?: boolean }) {
  return (
    <div className="relative pt-4 h-full">
      {/* Always Included badge */}
      <Badge className="absolute bg-[#de6a07] left-[24.5px] top-0 h-[24px] px-[16px] py-[4px] rounded-[12px] hover:bg-[#de6a07] z-10">
        <p className="font-comfortaa font-medium leading-[14px] text-[10px] text-white whitespace-nowrap">
          Always Included
        </p>
      </Badge>

      <Card className={`relative bg-white rounded-[21px] border-2 border-[#de6a07] p-0 ${isMobile ? "w-[280px]" : "w-[360px]"}`}>
        <CardContent className={`flex flex-col gap-[20px] items-center ${isMobile ? "p-[20px]" : "p-[28px]"}`}>
          {/* Icon */}
          <div className="bg-[rgba(222,106,7,0.1)] rounded-[21px] size-[56px] flex items-center justify-center">
            <Icon name="real-time-updates" aria-label="Health check" className="size-[32px] text-[#de6a07]" />
          </div>

          {/* Title + desc */}
          <div className="flex flex-col gap-[8px] items-center text-center w-full">
            <h3 className="font-comfortaa font-bold leading-[26px] text-[#de6a07] text-[17px]">
              Body Check & Care Summary
            </h3>
            <p className="font-comfortaa font-normal leading-[21px] text-[13px] text-[rgba(74,60,42,0.65)] max-w-[280px]">
              Once clean and dry, groomers check your pet's overall condition and add a Care Summary to their lifelong wellness log.
            </p>
          </div>

          {/* Info bar */}
          <div className="flex items-center justify-between w-full px-2">
            <div className="flex gap-[6px] items-center">
              <Icon name="easy-booking" aria-label="Every visit" className="size-[14px] text-[rgba(74,60,42,0.45)]" />
              <p className="font-comfortaa text-[12px] text-[rgba(74,60,42,0.5)]">Every Visit</p>
            </div>
            <div>
              <p className="font-comfortaa font-semibold text-[#de6a07]">
                <span className="text-[13px]">$</span>
                <span className="text-[17px]">0</span>
                <span className="text-[13px]"> Extra</span>
              </p>
            </div>
          </div>

          {/* Includes */}
          <div className="flex flex-col gap-[6px] w-full">
            <p className="font-comfortaa font-medium text-[13px] text-[#4a3c2a]">Includes:</p>
            <IncludeItem>Coat & skin condition check</IncludeItem>
            <IncludeItem>Eyes, ears, nose & mouth check</IncludeItem>
            <IncludeItem>Body condition observation</IncludeItem>
            <IncludeItem>Digital Care Summary & tips</IncludeItem>
            <IncludeItem>Saved to lifelong wellness log</IncludeItem>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// ── Book Now button ──────────────────────────────────────────────

function BookingCTO({ className = "" }: { className?: string }) {
  const navigate = useNavigate();

  const handleBook = () => {
    navigate("/booking");
  };

  return (
    <OrangeButton onClick={handleBook} className={className}>
      <div className="flex gap-[4px] items-center">
        <p className="font-comfortaa font-medium leading-[17.5px] text-[14px] text-white">
          At-Your-Door Grooming
        </p>
        <Icon name="button-arrow" aria-label="Arrow" className="size-[14px] text-white" />
      </div>
    </OrangeButton>
  );
}

// ── Main Services section ───────────────────────────────────────

export default function Services() {
  return (
    <div
      id="services"
      className="bg-[#fdf8f0] relative w-full py-[56px] lg:py-[64px]"
      data-name="Services"
    >
      <div className="flex flex-col gap-[40px] items-center max-w-7xl mx-auto px-4 sm:px-8 md:px-12 lg:px-[57.5px]">
        {/* Title */}
        <div className="flex flex-col gap-[12px] items-center text-center max-w-[672px]">
          <h2 className="font-comfortaa leading-[40px] text-[#4a3c2a] text-[32px]">
            What Every Session Includes
          </h2>
          <p className="font-comfortaa font-normal leading-[28px] text-[16px] text-[rgba(74,60,42,0.7)]">
            Whether you book a simple bath or a full groom, a post-groom check and Care Summary are always included—at no extra cost.
          </p>
        </div>

        {/* Desktop: two cards side by side */}
        <div className="hidden sm:flex content-start flex-wrap gap-[24px] items-stretch justify-center w-full">
          <GroomingCard />
          <HealthCard />
        </div>

        {/* Mobile: carousel */}
        <div className="block sm:hidden w-full">
          <Carousel
            opts={{ align: "start", loop: false }}
            className="w-full"
          >
            <CarouselContent className="items-stretch gap-6 ml-0 pl-4">
              <CarouselItem className="pl-0 basis-[280px]">
                <HealthCard isMobile />
              </CarouselItem>
              <CarouselItem className="pl-0 basis-[280px]">
                <GroomingCard isMobile />
              </CarouselItem>
              {/* right padding spacer */}
              <div className="shrink-0 w-[16px]" aria-hidden="true" />
            </CarouselContent>
          </Carousel>
        </div>

        {/* Book Now button — centered, below cards */}
        <BookingCTO className="w-[220px] sm:w-[240px]" />
      </div>
    </div>
  );
}