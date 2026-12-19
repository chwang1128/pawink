import { redirect } from 'next/navigation';

// 舊的毛孩樂園頁面已收進地圖主畫面（商店 服裝 P 幣明細都在主畫面）
// 舊書籤或連結進來一律導回主畫面 避免在這裡一鍵購買卻沒有確認視窗
export default function PetPage() {
  redirect('/');
}
