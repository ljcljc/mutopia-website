/// <reference types="vite/client" />
/// <reference types="vite-plugin-svgr/client" />

// 支持 SVG 作为 URL 导入（默认行为）
declare module "*.svg" {
  const content: string;
  export default content;
}

// qrcode 类型声明（动态 import 生成二维码，避免引入 @types 依赖）
declare module "qrcode" {
  export function toDataURL(
    text: string,
    options?: Record<string, unknown>
  ): Promise<string>;
}
