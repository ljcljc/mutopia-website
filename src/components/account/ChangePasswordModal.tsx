import { useSiteText } from "@/i18n/language";
/**
 * ChangePasswordModal 组件 - 修改密码弹窗
 * 
 * 根据 Figma 设计图 1:1 还原
 * Figma: https://www.figma.com/design/uPtOY1EQwpnZkgAb8YhWMN/Landing_page?node-id=2584-20268&m=dev
 */

import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { PasswordInput } from "@/components/auth/LoginModalContainers";
import { validateResetPasswordForm } from "@/components/auth/authStore";
import { Icon } from "@/components/common/Icon";
import { toast } from "sonner";
import { HttpError } from "@/lib/http";
import { changePassword } from "@/lib/api";

interface ChangePasswordModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenForgotPassword?: () => void;
}

// 保存 ChangePasswordModal 状态的接口
interface ChangePasswordState {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
  showCurrentPassword: boolean;
  showNewPassword: boolean;
  showConfirmPassword: boolean;
  currentPasswordError: string;
  newPasswordError: string;
  confirmPasswordError: string;
}

// 使用模块级别的变量保存状态（在组件外部）
let savedState: ChangePasswordState | null = null;

export default function ChangePasswordModal({
  open,
  onOpenChange,
  onOpenForgotPassword,
}: ChangePasswordModalProps) {
  const tx = useSiteText();
  // 从保存的状态恢复，如果没有则使用默认值
  const [currentPassword, setCurrentPassword] = useState(savedState?.currentPassword || "");
  const [newPassword, setNewPassword] = useState(savedState?.newPassword || "");
  const [confirmPassword, setConfirmPassword] = useState(savedState?.confirmPassword || "");
  
  // 密码可见性状态
  const [showCurrentPassword, setShowCurrentPassword] = useState(savedState?.showCurrentPassword || false);
  const [showNewPassword, setShowNewPassword] = useState(savedState?.showNewPassword || false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(savedState?.showConfirmPassword || false);
  
  // 错误状态
  const [currentPasswordError, setCurrentPasswordError] = useState(savedState?.currentPasswordError || "");
  const [newPasswordError, setNewPasswordError] = useState(savedState?.newPasswordError || "");
  const [confirmPasswordError, setConfirmPasswordError] = useState(savedState?.confirmPasswordError || "");
  
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 当弹窗打开时，恢复保存的状态
  useEffect(() => {
    if (open && savedState) {
      setCurrentPassword(savedState.currentPassword);
      setNewPassword(savedState.newPassword);
      setConfirmPassword(savedState.confirmPassword);
      setShowCurrentPassword(savedState.showCurrentPassword);
      setShowNewPassword(savedState.showNewPassword);
      setShowConfirmPassword(savedState.showConfirmPassword);
      setCurrentPasswordError(savedState.currentPasswordError);
      setNewPasswordError(savedState.newPasswordError);
      setConfirmPasswordError(savedState.confirmPasswordError);
    }
  }, [open]);

  // 保存当前状态到模块变量
  const saveState = () => {
    savedState = {
      currentPassword,
      newPassword,
      confirmPassword,
      showCurrentPassword,
      showNewPassword,
      showConfirmPassword,
      currentPasswordError,
      newPasswordError,
      confirmPasswordError,
    };
  };

  const handleCurrentPasswordChange = (value: string) => {
    setCurrentPassword(value);
    setCurrentPasswordError("");
  };

  const handleNewPasswordChange = (value: string) => {
    setNewPassword(value);
    setNewPasswordError("");
  };

  const handleConfirmPasswordChange = (value: string) => {
    setConfirmPassword(value);
    setConfirmPasswordError("");
  };

  const handleNewPasswordBlur = () => {
    const result = validateResetPasswordForm({
      password: newPassword,
      confirmPassword,
    });
    if (!result.success && result.error) {
      const passwordErr = result.error.issues.find((e) => e.path.includes("password"));
      if (passwordErr) {
        setNewPasswordError(passwordErr.message);
      }
    } else {
      setNewPasswordError("");
    }
  };

  const handleConfirmPasswordBlur = () => {
    const result = validateResetPasswordForm({
      password: newPassword,
      confirmPassword,
    });
    if (!result.success && result.error) {
      const confirmPasswordErr = result.error.issues.find((e) =>
        e.path.includes("confirmPassword")
      );
      if (confirmPasswordErr) {
        setConfirmPasswordError(confirmPasswordErr.message);
      }
    } else {
      setConfirmPasswordError("");
    }
  };

  const handleCurrentPasswordBlur = () => {
    // 基本验证：检查是否为空
    if (!currentPassword) {
      setCurrentPasswordError(tx("Current password is required"));
      return;
    }

    // TODO: 如果需要真正的密码验证，可以在这里调用 API
    // 例如：await verifyCurrentPassword(currentPassword)
    // 目前先清除错误，实际验证会在提交时进行
    // 如果密码不为空，暂时清除错误，实际验证会在提交时进行
    // setCurrentPasswordError("");
  };

  const handleCancel = () => {
    // 重置表单和保存的状态
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setCurrentPasswordError("");
    setNewPasswordError("");
    setConfirmPasswordError("");
    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    savedState = null; // 清除保存的状态
    onOpenChange(false);
  };

  const handleChange = async () => {
    // 防止重复提交
    if (isSubmitting) {
      return;
    }

    // 验证当前密码
    if (!currentPassword) {
      setCurrentPasswordError(tx("Current password is required"));
      return;
    }

    // 验证新密码和确认密码
    const result = validateResetPasswordForm({
      password: newPassword,
      confirmPassword,
    });

    if (!result.success && result.error) {
      result.error.issues.forEach((err) => {
        if (err.path.includes("password")) {
          setNewPasswordError(err.message);
        }
        if (err.path.includes("confirmPassword")) {
          setConfirmPasswordError(err.message);
        }
      });
      return;
    }

    setIsSubmitting(true);
    try {
      // 调用修改密码 API
      await changePassword({
        old_password: currentPassword,
        password1: newPassword,
        password2: confirmPassword,
      });
      
      toast.success(tx("Password changed successfully"));
      // 清除保存的状态
      savedState = null;
      handleCancel();
    } catch (error) {
      console.error("Failed to change password:", error);
      
      // 优先使用后端返回的错误信息
      const errorMessage = error instanceof HttpError 
        ? error.message 
        : error instanceof Error 
        ? error.message 
        : "Failed to change password. Please try again.";
      
      // 检查是否是密码相关的错误
      const lowerMessage = errorMessage.toLowerCase();
      const isPasswordError = lowerMessage.includes("invalid password") || 
          lowerMessage.includes("incorrect") || 
          lowerMessage.includes("old password") ||
          lowerMessage.includes("current password");
      
      if (isPasswordError) {
        // 优先使用后端返回的错误消息，如果后端没有返回具体错误则使用默认提示
        const defaultPasswordError = "Current password incorrect, please verify";
        const hasBackendError = errorMessage && 
          !errorMessage.startsWith("API error:") && 
          errorMessage !== "Failed to change password. Please try again.";
        
        setCurrentPasswordError(hasBackendError ? errorMessage : defaultPasswordError);
      } else {
        // 其他错误直接显示后端返回的消息
        toast.error(errorMessage);
      }
    } finally {
      // 确保状态总是被重置
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent 
        className="max-w-[calc(100%-32px)] rounded-xl border border-[rgba(0,0,0,0.1)] bg-white px-6 pb-6 pt-3 shadow-[0_8px_12px_0_rgba(0,0,0,0.10)] sm:max-w-[400px] [&>button]:hidden"
      >
        <DialogTitle className="sr-only">{tx("Change password")}</DialogTitle>
        <DialogDescription className="sr-only">
          {tx("Enter your current password and set a new password")}
        </DialogDescription>
        
        {/* Header */}
        <div className="mb-6">
          <div className="relative mb-3 flex items-center">
            {/* Close Button (左上角) */}
            <button
              onClick={handleCancel}
              className="z-10 cursor-pointer opacity-70 transition-opacity hover:opacity-100"
              aria-label={tx("Close")}
            >
              <Icon name="close-arrow" className="w-5 h-5 text-[#717182]" />
            </button>
            
            {/* Title (居中) */}
            <h2 className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap font-comfortaa font-semibold text-[#4A3C2A] text-lg">
              {tx("Change password")}
            </h2>
          </div>
          
          {/* Divider */}
          <div className="h-px w-full bg-[rgba(0,0,0,0.1)]" />
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            handleChange();
          }}
        >
        <input
          type="text"
          name="username"
          autoComplete="username"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
        />
        {/* Password Inputs */}
        <div className="mb-6 flex flex-col gap-4">
          {/* Current Password */}
          <div>
            <PasswordInput
              value={currentPassword}
              onChange={handleCurrentPasswordChange}
              onBlur={handleCurrentPasswordBlur}
              showPassword={showCurrentPassword}
              onTogglePassword={() => setShowCurrentPassword(!showCurrentPassword)}
              hasError={!!currentPasswordError}
              label={tx("Current password")}
              showLabel={true}
              placeholder={tx("Enter current password")}
              autoComplete="current-password"
            />
            {currentPasswordError && (
              <div className="mt-1 flex flex-col">
                <div className="flex items-center gap-2">
                  <Icon name="alert-error" className="w-4 h-4 text-[#de1507] shrink-0" />
                  <p className="font-comfortaa font-medium leading-[17.5px] text-[#de1507] text-[12px]">
                    {currentPasswordError}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    // 保存当前状态
                    saveState();
                    // 打开 Forgot password 弹窗（会关闭当前弹窗）
                    onOpenForgotPassword?.();
                  }}
                  className="mt-4 cursor-pointer self-end whitespace-nowrap font-comfortaa text-sm font-medium text-[#DE6A07] hover:text-[#DE6A07]/80"
                >
                  {tx("Forgot password")}
                </button>
              </div>
            )}
          </div>

          {/* New Password */}
          <div>
            <PasswordInput
              value={newPassword}
              onChange={handleNewPasswordChange}
              onBlur={handleNewPasswordBlur}
              showPassword={showNewPassword}
              onTogglePassword={() => setShowNewPassword(!showNewPassword)}
              hasError={!!newPasswordError}
              label={tx("New password")}
              showLabel={true}
              placeholder={tx("Enter new password")}
              autoComplete="new-password"
            />
            {newPasswordError && (
              <p className="font-comfortaa font-medium leading-[17.5px] text-[#de1507] text-[12px] mt-1">
                {newPasswordError}
              </p>
            )}
          </div>

          {/* Confirm New Password */}
          <div>
            <PasswordInput
              value={confirmPassword}
              onChange={handleConfirmPasswordChange}
              onBlur={handleConfirmPasswordBlur}
              showPassword={showConfirmPassword}
              onTogglePassword={() => setShowConfirmPassword(!showConfirmPassword)}
              hasError={!!confirmPasswordError}
              label={tx("Confirm new password")}
              showLabel={true}
              placeholder={tx("Re-enter new password")}
              autoComplete="new-password"
            />
            {confirmPasswordError && (
              <p className="font-comfortaa font-medium leading-[17.5px] text-[#de1507] text-[12px] mt-1">
                {confirmPasswordError}
              </p>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-2.5">
          {/* Cancel Button */}
          <button
            type="button"
            onClick={handleCancel}
            className="h-9 w-[120px] rounded-full border-2 border-[#de6a07] bg-white font-comfortaa text-sm font-medium text-[#de6a07] transition-colors hover:bg-[#de6a07]/10"
          >
            {tx("Cancel")}
          </button>
          
          {/* Change Button */}
          <button
            type="submit"
            disabled={!currentPassword || !newPassword || !confirmPassword || !!currentPasswordError || !!newPasswordError || !!confirmPasswordError || isSubmitting}
            className={`relative flex h-9 w-[120px] shrink-0 items-center justify-center rounded-full transition-colors ${
              !currentPassword || !newPassword || !confirmPassword || !!currentPasswordError || !!newPasswordError || !!confirmPasswordError || isSubmitting
                ? "bg-[#de6a07]/50 cursor-not-allowed"
                : "bg-[#de6a07] hover:bg-[#c55f06] cursor-pointer"
            }`}
          >
            {isSubmitting ? (
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : (
              <span className="font-comfortaa font-medium text-sm text-white">
                {tx("Change")}
              </span>
            )}
          </button>
        </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
