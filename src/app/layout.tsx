import './globals.css';
import type { Metadata, Viewport } from 'next';
import Providers from '@/components/Providers';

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
      <head>
        {/* 黏土風字體：英數 Nunito 中文 Noto Sans TC（display=swap 字體還沒載好先用系統字） */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700;900&family=Nunito:wght@600;700;800;900&display=swap" />
      </head>
      <body className="bg-[#FFF5E6] text-[#42291C] font-sans antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
