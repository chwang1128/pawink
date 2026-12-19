import './globals.css';
import type { Metadata, Viewport } from 'next';
import Providers from '@/components/Providers';
import { Nunito, Noto_Sans_TC } from 'next/font/google';

// 黏土風字體：英數 Nunito 中文 Noto Sans TC
// 用 next/font 放在自己網站上 可變字重一個檔 中文依字元分段下載 字還沒載好先用系統字（swap）
const nunito = Nunito({ subsets: ['latin'], display: 'swap', variable: '--font-nunito' });
const notoTC = Noto_Sans_TC({ subsets: ['latin'], display: 'swap', preload: false, variable: '--font-noto-tc' });

export const metadata: Metadata = {
  title: 'Pawink 寵物生態系平台',
  description: '全台一站式寵物生活生態系平台 (B2C & B2B)',
  // iPhone 會自動把地址、電話變成底線連結，干擾店家卡片的版面
  formatDetection: { telephone: false, address: false, email: false },
};

// 手機鍵盤打開時縮小版面，讓底部的對話輸入框留在鍵盤上方
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // 沿用原本的設定：地圖用雙指縮放，關閉整頁縮放避免互相干擾
  maximumScale: 1,
  userScalable: false,
  interactiveWidget: 'resizes-content',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-TW">
      <body className={`${nunito.variable} ${notoTC.variable} bg-[#FFF5E6] text-[#42291C] font-sans antialiased`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
