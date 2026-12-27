import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { resetPasswordFormSchema, signUpFormSchema } from "./authSchemas";
import { PasswordValidationMessages, validatePassword } from "./LoginModalPasswordValidation";

describe("new password requirements", () => {
  it.each([
    ["a".repeat(10) + "!", false],
    ["2".repeat(10) + "!", false],
    ["a".repeat(6) + "2", false],
    ["a".repeat(7) + "2", true],
    ["字".repeat(7) + "２", true],
  ] as const)("keeps signup, reset and live feedback in sync for %s", (password, valid) => {
    const fields = { password, confirmPassword: password };
    expect(signUpFormSchema.safeParse({
      ...fields, email: "signup@example.com", firstName: "Test", lastName: "User",
      phone: "6045550100", birthday: "1990-01-01", address: "Fixture",
    }).success).toBe(valid);
    expect(resetPasswordFormSchema.safeParse(fields).success).toBe(valid);
    const validation = validatePassword(password);
    render(<PasswordValidationMessages validation={validation} />);
    expect(screen.getByText(`Password strength: ${valid ? "Good" : "weak"}`)).toBeTruthy();
    expect(screen.getByText("Contains a letter and a digit")).toBeTruthy();
  });
});
