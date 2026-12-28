import { useSiteText } from "@/i18n/language";
import { FileUpload, type FileUploadItem } from "@/components/common";

export interface ReferenceStylesUploadProps {
  /** 文件变化回调 */
  onChange?: (files: File[]) => void;
  /** 是否禁用 */
  disabled?: boolean;
  /** 上传项列表（包含上传状态） */
  uploadItems?: FileUploadItem[];
}

export function ReferenceStylesUpload({
  onChange,
  disabled = false,
  uploadItems,
}: ReferenceStylesUploadProps) {
  const tx = useSiteText();
  return (
    <div className="bg-white flex flex-col gap-[20px] items-start p-[calc(20*var(--px393))] sm:p-[24px] relative rounded-[calc(12*var(--px393))] sm:rounded-[12px] shadow-[0px_8px_12px_-5px_rgba(0,0,0,0.1)] w-full">
      <div className="flex flex-col gap-[14px] items-start relative shrink-0 w-full">
        <div className="flex flex-col gap-[8px] items-start relative shrink-0 w-full">
          <div className="flex flex-col items-start relative shrink-0">
            <p className="font-comfortaa font-semibold leading-[28px] relative shrink-0 text-[16px] text-black">
              {tx("Upload reference styles (optional)")}
            </p>
            <p className="font-comfortaa font-normal leading-[17.5px] relative shrink-0 text-[#4a5565] text-[12.25px]">
              {tx("This helps groomers prepare and provide the best care possible")}
            </p>
          </div>
          <div className="flex flex-col gap-[12px] items-start overflow-clip relative shrink-0 w-full">
            <FileUpload
              accept="image/*"
              multiple={true}
              maxSizeMB={10}
              onChange={onChange}
              uploadItems={uploadItems}
              buttonText={tx("Click to upload")}
              fileTypeHint="JPG, JPEG, PNG less than 10MB"
              showDragHint={true}
              className="w-full"
              disabled={disabled}
            />
          </div>
        </div>
      </div>
    </div>
  );
}