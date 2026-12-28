import { useSiteText } from "@/i18n/language";
// Progress step components for the booking flow

export function ProgressStepCompleted() {
    return (
      <div className="relative size-9 shrink-0">
        <svg className="block size-full" fill="none" preserveAspectRatio="none" viewBox="0 0 36 36">
          <g>
            <rect height="34" rx="11" stroke="#8B6357" strokeWidth="2" width="34" x="1" y="1" />
            <circle cx="18" cy="18" fill="#8B6357" r="9" />
            <path d="M13 18L16 21L23 14" stroke="url(#paint0_linear)" strokeLinecap="round" strokeWidth="2" />
          </g>
          <defs>
            <linearGradient gradientUnits="userSpaceOnUse" id="paint0_linear" x1="13" x2="19.0585" y1="15.5" y2="24.3547">
              <stop stopColor="#FFF7ED" />
              <stop offset="1" stopColor="#FFFBEB" />
            </linearGradient>
          </defs>
        </svg>
      </div>
    );
  }

  export function ProgressStepActive({ number }: { number: number }) {
    return (
      <div className="grid-cols-[max-content] grid-rows-[max-content] inline-grid leading-[0] place-items-start relative shrink-0">
        <div className="[grid-area:1_/_1] relative ml-0 mt-0 size-9 rounded-xl bg-[#8b6357]">
          <div aria-hidden="true" className="absolute inset-0 pointer-events-none rounded-xl border-2 border-solid border-[#8b6357]" />
        </div>
        <p className="[grid-area:1_/_1] relative mt-[9px] ml-[14px] font-comfortaa text-[16px] leading-[17.5px] font-medium text-nowrap whitespace-pre text-white">
          {number}
        </p>
      </div>
    );
  }
  export function ProgressStepInactive({ number }: { number: number }) {
    return (
      <div className="grid-cols-[max-content] grid-rows-[max-content] inline-grid leading-[0] place-items-start relative shrink-0">
        <div className="[grid-area:1_/_1] relative ml-0 mt-0 size-9 rounded-xl bg-gray-200">
          <div aria-hidden="true" className="absolute inset-0 pointer-events-none rounded-xl border-2 border-solid border-gray-200" />
        </div>
        <p className="[grid-area:1_/_1] relative mt-[9px] ml-[14px] font-comfortaa text-[16px] leading-[17.5px] font-medium text-nowrap whitespace-pre text-[#1b1b1b]">
          {number}
        </p>
      </div>
    );
  }

  export function ProgressLine({ active }: { active: boolean }) {
    return (
      <div className="basis-0 grow h-0 min-h-px min-w-px relative shrink-0">
        <div
          className="absolute bottom-[-1px] left-0 right-0 top-[-1px]"
          style={
            {
              "--stroke-0": active ? "rgba(139, 99, 87, 1)" : "rgba(229, 231, 235, 1)",
            } as React.CSSProperties
          }
        >
          <svg
            className="block size-full"
            fill="none"
            preserveAspectRatio="none"
            viewBox="0 0 95 2"
          >
            <path
              d="M0 1H94.1667"
              stroke="var(--stroke-0)"
              strokeWidth="2"
            />
          </svg>
        </div>
      </div>
    );
  }

  interface ProgressStepsProps {
    currentStep: number;
    totalSteps?: number;
    title?: string;
    subtitle?: string;
  }

  export function ProgressSteps({
    currentStep,
    totalSteps = 6,
    title,
    subtitle
  }: ProgressStepsProps) {
    const tx = useSiteText();
    return (
      <div className="relative flex w-full max-w-[781px] shrink-0 flex-col items-start gap-3">
        <p className="relative h-[19px] w-full shrink-0 whitespace-pre-wrap font-comfortaa text-[12px] leading-[17.5px] font-medium text-black">
          {tx("Book your appointment")}
        </p>

        {/* Progress bar */}
        <div className="flex items-center relative shrink-0 w-full">
          {Array.from({ length: totalSteps }).map((_, index) => {
            const step = index + 1;
            const isCompleted = step < currentStep;
            const isActive = step === currentStep;

            return (
              <div
                key={step}
                className="basis-0 flex grow items-center min-h-px min-w-px relative shrink-0"
              >
                {isCompleted ? (
                  <ProgressStepCompleted />
                ) : isActive ? (
                  <ProgressStepActive number={step} />
                ) : (
                  <ProgressStepInactive number={step} />
                )}
                <ProgressLine active={isCompleted || isActive} />
              </div>
            );
          })}
        </div>

        {/* Step badge */}
        <div className="relative h-6 shrink-0 rounded-xl">
          <div className="relative flex h-6 items-center justify-center gap-1 overflow-clip rounded-[inherit] px-[17px] py-[5px]">
            <p className="font-comfortaa font-bold leading-[14px] relative shrink-0 text-[#4c4c4c] text-[10px] text-nowrap whitespace-pre">
              {tx("Step") + " "}{currentStep}{" " + tx("of") + " "}{totalSteps}
            </p>
          </div>
          <div aria-hidden="true" className="absolute inset-0 pointer-events-none rounded-xl border border-solid border-[#4c4c4c]" />
        </div>

        {/* Step title */}
        {(title || subtitle) && (
          <div className="w-full">
            {title && (
              <p className="relative w-[min-content] min-w-full shrink-0 font-comfortaa text-[16px] leading-[28px] font-semibold text-[#4a3c2a]">
                {tx(title)}
              </p>
            )}
            {subtitle && (
              <p className="font-comfortaa font-normal leading-[17.5px] relative shrink-0 text-[#4a5565] text-[12.25px]">
                {tx(subtitle)}
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

