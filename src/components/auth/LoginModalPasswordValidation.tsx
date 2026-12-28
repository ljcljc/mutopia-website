import { useSiteText } from "@/i18n/language";
import { Alert } from "./LoginModalUI";
import { hasLetterAndDigit, hasMinimumPasswordLength } from "./authSchemas";

// Password validation icon components
export function ValidationIcon({ isValid }: { isValid: boolean }) {
  return <Alert type={isValid ? "success" : "error"} />;
}

export interface PasswordValidation {
  hasMinLength: boolean;
  hasLetterAndDigit: boolean;
}

export function validatePassword(password: string): PasswordValidation {
  return {
    hasMinLength: hasMinimumPasswordLength(password),
    hasLetterAndDigit: hasLetterAndDigit(password),
  };
}

export function PasswordValidationMessages({
  validation,
}: {
  validation: PasswordValidation;
}) {
  const tx = useSiteText();
  const allValid = validation.hasMinLength && validation.hasLetterAndDigit;

  return (
    <div className="flex flex-col items-start relative shrink-0">
      <div className="flex gap-[4px] items-center relative shrink-0">
        <ValidationIcon isValid={allValid} />
        <p
          className={`font-comfortaa font-medium leading-[17.5px] relative shrink-0 text-[12px] text-nowrap whitespace-pre ${
            allValid
              ? "text-[#22C55E]"
              : "text-[#de1507]"
          }`}
        >
          {tx("Password strength:") + " "}{allValid ? tx("Good") : tx("weak")}
        </p>
      </div>
      <div className="flex gap-[4px] items-center relative shrink-0">
        <ValidationIcon isValid={validation.hasMinLength} />
        <p
          className={`font-comfortaa font-medium leading-[17.5px] relative shrink-0 text-[12px] text-nowrap whitespace-pre ${
            validation.hasMinLength ? "text-[#22C55E]" : "text-[#de1507]"
          }`}
        >
          {tx("At least 8 characters")}
        </p>
      </div>
      <div className="flex gap-[4px] items-center relative shrink-0">
        <ValidationIcon isValid={validation.hasLetterAndDigit} />
        <p
          className={`font-comfortaa font-medium leading-[17.5px] relative shrink-0 text-[12px] text-nowrap whitespace-pre ${
            validation.hasLetterAndDigit ? "text-[#22C55E]" : "text-[#de1507]"
          }`}
        >
          {tx("Contains a letter and a digit")}
        </p>
      </div>
    </div>
  );
}

