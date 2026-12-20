// 示範資料開關：比賽展示用的虛構店家、飼主回報、網路文章與合作店家人偶
// 正式上線前在 Vercel 環境變數設 NEXT_PUBLIC_DEMO_DATA=0 就全部消失；之後可以整個刪掉 src/demo 資料夾
// （刪資料夾時一併拿掉 page.tsx、OwnerReports.tsx、GroundedAnswer.tsx 裡標「示範資料」的幾行）
export const DEMO_ON = process.env.NEXT_PUBLIC_DEMO_DATA !== '0';

// 示範店家的 ID 都用這個開頭，和 Google 地點 ID 不會撞到
export const DEMO_PREFIX = 'demo-';
export const isDemoId = (id: string | null | undefined) => DEMO_ON && typeof id === 'string' && id.startsWith(DEMO_PREFIX);
