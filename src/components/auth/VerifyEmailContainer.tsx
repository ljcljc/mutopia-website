import { useSiteText } from "@/i18n/language";
import { useState, useEffect } from "react";
import { VerificationCodeInput } from "./VerificationCodeInput";
import { ButtonMediumPrincipalOrange } from "./LoginModalUI";
import { sendCode, login as loginAPI } from "@/lib/api";
import { HttpError } from "@/lib/http";
import { toast } from "sonner";
import { Icon } from "@/components/common/Icon";

interface VerifyEmailContainerProps {
  email: string;
  verificationCode: string[];
  setVerificationCode: (code: string[]) => void;
  onVerify: (vsToken: string) => void;
  onChangeEmail: () => void;
  isLoading?: boolean;
  mode?: "signup" | "login" | "forgot-password"; // Verification mode
  // For login mode only
  password?: string;
  onLoginSuccess?: () => void; // Callback after successful login
}

export function VerifyEmailContainer({
  email,
  verificationCode,
  setVerificationCode,
  onVerify,
  onChangeEmail,
  isLoading = false,
  mode = "signup",
  password,
  onLoginSuccess,
}: VerifyEmailContainerProps) {
  const tx = useSiteText();
  const [countdown, setCountdown] = useState(60);
  const [isResending, setIsResending] = useState(false);
  const [error, setError] = useState("");
  const [codeResent, setCodeResent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Countdown timer
  useEffect(() => {
    if (countdown > 0) {
      const timer = setTimeout(() => {
        setCountdown(countdown - 1);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [countdown]);

  // Reset countdown when code is resent
  useEffect(() => {
    if (codeResent) {
      setCountdown(60);
    }
  }, [codeResent]);

  // Clear codeResent state when countdown reaches 0
  useEffect(() => {
    if (countdown === 0 && codeResent) {
      setCodeResent(false);
    }
  }, [countdown, codeResent]);

  const handleResendCode = async () => {
    if (countdown > 0) {
      return; // Don't allow resend during countdown
    }

    setIsResending(true);
    setError("");
    try {
      await sendCode({ email, purpose: mode === "login" ? "login" : mode === "forgot-password" ? "forgot_password" : "register" });
      // Set codeResent to true to show success state
      setCodeResent(true);
      // Countdown will be reset by useEffect when codeResent becomes true
      toast.success(tx("Verification code sent to your email."));
    } catch (err) {
      if (err instanceof HttpError) {
        setError(err.message || "Failed to send verification code.");
      } else {
        setError(tx("Failed to send verification code. Please try again."));
      }
      toast.error(tx("Failed to send verification code."));
    } finally {
      setIsResending(false);
    }
  };

  const handleSubmit = async () => {
    const codeString = verificationCode.join("");
    if (codeString.length !== 6) {
      setError(tx("Please enter the complete 6-digit code."));
      return;
    }

    setError("");
    setIsSubmitting(true); // Set loading state immediately
    try {
      // For login mode, directly call login API (no need to verify code first)
      if (mode === "login") {
        if (!password) {
          setError(tx("Password is required for login."));
          setIsSubmitting(false);
          return;
        }
        
        // Call login API directly with email, password, and code
        await loginAPI({
          email,
          password,
          code: codeString,
        });
        
        // Call success callback (this will handle user state update, toast, and modal close)
        // The callback will also call getCurrentUser internally
        if (onLoginSuccess) {
          await onLoginSuccess();
        }
        
        // Also call onVerify with empty string to maintain compatibility
        onVerify("");
      } else {
        // For signup mode, complete registration directly (no verify step)
        await onVerify("");
      }
    } catch (err) {
      if (err instanceof HttpError) {
        const errorData = err.data;
        if (errorData && typeof errorData === "object" && "error" in errorData) {
          const errorText = (errorData as { error?: unknown }).error;
          if (typeof errorText === "string" && errorText.trim()) {
            setError(errorText);
          } else {
            setError(err.message || "Invalid verification code.");
          }
        } else {
          setError(err.message || "Invalid verification code.");
        }
      } else if (err instanceof Error) {
        setError(err.message || "Invalid verification code.");
      } else {
        setError(tx("Invalid verification code. Please try again."));
      }
      setIsSubmitting(false);
      return;
    }
    // Note: Don't set isSubmitting to false on success, as the modal will close
  };

  const isCodeComplete = verificationCode.join("").length === 6;

  return (
    <div className="flex flex-col gap-[28px] items-start px-[24px] py-0 relative shrink-0 w-full">
      <div className="relative shrink-0 w-full">
        <div className="bg-clip-padding border-0 border-transparent border-solid flex flex-col gap-[20px] items-center relative w-full">
          <div className="flex flex-col gap-[32px] items-center relative shrink-0 w-full">
            <div className="flex flex-col gap-[12px] items-center justify-center relative shrink-0 w-full">
              {/* Email label */}
              <div className="flex gap-[4px] items-end relative shrink-0 w-full">
                <div className="relative shrink-0">
                  <div className="bg-clip-padding border-0 border-transparent border-solid flex flex-col gap-[4px] items-start justify-end relative text-[#4a3c2a]">
                    <p className="font-comfortaa font-medium leading-[17.5px] relative shrink-0 text-[12px]">
                      {tx("Enter the 6-digital code sent to")}
                    </p>
                    <p className="font-comfortaa font-normal leading-[22.75px] relative shrink-0 text-[14px]">
                      {email}
                    </p>
                  </div>
                </div>
              </div>

              {/* Countdown */}
              <p className="font-comfortaa font-medium leading-[17.5px] min-w-full relative shrink-0 text-[#de6a07] text-[12px] text-center w-min whitespace-pre-wrap">
                {countdown > 0 ? (
                  <>
                    <span>{tx("Expired in") + " "}</span>
                    <span className="[text-underline-position:from-font] decoration-solid underline">
                      {countdown}
                    </span>
                    <span>{" " + tx("secondes")}</span>
                  </>
                ) : (
                  <span>{tx("Code expired")}</span>
                )}
              </p>

              {/* Verification code input */}
              <VerificationCodeInput
                code={verificationCode}
                onChange={setVerificationCode}
                error={error}
              />

              {/* Error message */}
              {error && (
                <p className="font-comfortaa font-normal leading-[17.5px] text-[#de1507] text-[12px] text-center">
                  {tx(error)}
                </p>
              )}

              {/* Change email and Resend code */}
              <div className="flex items-start justify-between px-[20px] py-0 relative shrink-0 w-full">
                <button
                  onClick={onChangeEmail}
                  className="flex gap-[8px] items-center px-[12px] py-[4px] relative shrink-0 cursor-pointer hover:opacity-70 transition-opacity"
                  disabled={isLoading}
                >
                  <p className="font-comfortaa font-medium leading-[17.5px] relative shrink-0 text-[#4a3c2a] text-[12px]">
                    {tx("Change email")}
                  </p>
                </button>
                {codeResent ? (
                  <div className="flex gap-[8px] items-center justify-center px-[12px] py-[4px] relative shrink-0">
                    <div className="flex h-[calc(1px*((var(--transform-inner-width)*1)+(var(--transform-inner-height)*0)))] items-center justify-center relative shrink-0 w-[calc(1px*((var(--transform-inner-height)*1)+(var(--transform-inner-width)*0)))]">
                      <div className="flex-none">
                        <div className="relative size-[12px]">
                          <Icon name="alert-success" aria-label={tx("Success")} className="block size-full" />
                        </div>
                      </div>
                    </div>
                    <p className="font-comfortaa font-medium leading-[17.5px] relative shrink-0 text-[#4a3c2a] text-[12px]">
                      {tx("Code resent")}
                    </p>
                  </div>
                ) : (
                  <button
                    onClick={handleResendCode}
                    disabled={countdown > 0 || isResending || isLoading}
                    className="flex gap-[8px] items-center justify-center px-[12px] py-[4px] relative shrink-0 cursor-pointer hover:opacity-70 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <p className="font-comfortaa font-medium leading-[17.5px] relative shrink-0 text-[#4a3c2a] text-[12px]">
                      {isResending ? tx("Sending...") : tx("Resend code")}
                    </p>
                  </button>
                )}
              </div>
            </div>

            {/* Submit button */}
            <ButtonMediumPrincipalOrange
              onClick={handleSubmit}
              disabled={!isCodeComplete || isLoading || isSubmitting}
              isLoading={isLoading || isSubmitting}
              text={tx("Submit")}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
