// 示範店家：全部是虛構的店名與位置（台北市大安區、新竹市一帶），不是真實店家
// 飼主回報也是示範用的數字：[說是的人數, 說否的人數]，題目代號見 src/lib/report-questions.ts
import type { ServiceCategoryKey } from '@/lib/service-categories';
import { DEMO_PREFIX } from './config';

export type DemoArea = 'daan' | 'hsinchu';

export interface DemoSponsor {
  lines: string[]; // 人偶輪流說的介紹
  promo?: string; // 優惠
}

export interface DemoStore {
  id: string;
  area: DemoArea;
  name: string;
  cats: ServiceCategoryKey[];
  primaryType: string;
  lat: number;
  lng: number;
  hours: string;
  intro: string;
  reports: Record<string, [number, number]>;
  lastAt: string; // 最近一次回報（示範）
  sponsor?: DemoSponsor; // 合作店家：地圖上會出現人偶
}

const CENTER: Record<DemoArea, { lat: number; lng: number }> = {
  daan: { lat: 25.0265, lng: 121.5436 },
  hsinchu: { lat: 24.795, lng: 120.99 },
};

// 位置用離區域中心的偏移（千分之一度，約 100 公尺）寫，方便調整
export function makeDemoStore(
  area: DemoArea, n: number, name: string, cats: ServiceCategoryKey[], primaryType: string,
  off: [number, number], hours: string, intro: string,
  reports: Record<string, [number, number]> = {}, lastAt = '2026-11-28', sponsor?: DemoSponsor,
): DemoStore {
  const c = CENTER[area];
  return {
    id: `${DEMO_PREFIX}${area}-${String(n).padStart(2, '0')}`,
    area, name, cats, primaryType,
    lat: +(c.lat + off[0] / 1000).toFixed(6),
    lng: +(c.lng + off[1] / 1000).toFixed(6),
    hours, intro, reports, lastAt, sponsor,
  };
}

const s = makeDemoStore;
const BOARD = 'pet_boarding_service';
const VET = 'veterinary_care';
const CARE = 'pet_care';
const CAFE = 'cafe';
const FOOD = 'restaurant';
const SHOP = 'pet_store';

export const DEMO_STORES: DemoStore[] = [
  // ===== 台北市大安區 =====
  // 寄宿：完整符合、沒有夜間人員、回報不一、沒有回報、老犬專門、會關籠、只有部分回報
  s('daan', 1, '暖窩毛孩旅館', ['boarding', 'daycare'], BOARD, [4, -3], '每天 08:00–22:00（住宿 24 小時有人）',
    '開放式活動區 夜班保母輪值 每天傳照片和影片',
    { no_cage: [9, 0], staff_overnight: [8, 1], photo_updates: [7, 0], large_dog: [3, 2], cat_ok: [2, 0] }, '2026-12-14',
    { lines: ['歡迎來暖窩！我們晚上也有保母陪睡喔', '開放式活動區 不用關籠 每天傳照片給你'], promo: '第一次入住 9 折' }),
  s('daan', 2, '安和慢活犬舍', ['boarding'], BOARD, [-2, 6], '每天 09:00–20:00',
    '小型犬為主 白天放風 晚上店員下班',
    { no_cage: [5, 0], staff_overnight: [0, 4], photo_updates: [3, 0] }, '2026-12-02'),
  s('daan', 3, '森呼吸寵物安親', ['boarding', 'daycare'], BOARD, [7, 5], '週一至週六 08:00–21:00',
    '有獨立房也有籠位 依狗狗個性安排',
    { no_cage: [2, 2], staff_overnight: [3, 0], large_dog: [0, 2] }, '2026-11-20'),
  s('daan', 4, '小日子毛孩旅店', ['boarding'], BOARD, [-6, -5], '每天 10:00–20:00',
    '新開幕 住宿與安親都有'),
  s('daan', 5, '瑞安老犬照護之家', ['boarding', 'daycare'], BOARD, [1, 9], '每天 24 小時',
    '專收高齡犬 有護理背景照護員 可協助餵藥',
    { no_cage: [6, 1], staff_overnight: [7, 0], photo_updates: [5, 0], large_dog: [4, 0] }, '2026-12-10',
    { lines: ['老狗狗交給我們 晚上有照護員值班', '可以協助餵藥和翻身 讓你安心出門'], promo: '高齡犬健康紀錄表免費送' }),
  s('daan', 6, '喵汪雙寶旅館', ['boarding'], BOARD, [-9, 2], '每天 09:00–21:00',
    '貓狗分區 住宿採籠位加放風時段',
    { no_cage: [0, 5], staff_overnight: [4, 0], cat_ok: [6, 0] }, '2026-11-30'),
  s('daan', 7, '青田小院寵物住宿', ['boarding'], BOARD, [3, -9], '每天 09:00–19:00',
    '老宅改建 有小庭院',
    { photo_updates: [4, 1], staff_overnight: [1, 0] }, '2026-10-18'),
  s('daan', 8, '上班族狗狗安親班', ['daycare', 'boarding'], BOARD, [-4, 11], '週一至週五 07:30–20:00',
    '白天安親 不提供過夜',
    { no_cage: [4, 0], staff_overnight: [0, 2] }, '2026-11-12'),

  // 動物醫院：24 小時急診、貓專科、特寵、沒有回報、收費透明、夜間急診（合作）
  s('daan', 9, '大安仁心動物醫院', ['vet', 'emergency_vet'], VET, [5, 2], '24 小時',
    '夜間有值班獸醫 可做緊急手術',
    { night_emergency: [12, 0], exotic_ok: [0, 3], cat_friendly: [4, 1], fee_list: [5, 2], parking: [1, 6] }, '2026-12-16'),
  s('daan', 10, '敦南貓咪專科醫院', ['vet'], VET, [8, 7], '每天 10:00–21:00',
    '只看貓 有貓專用診間',
    { cat_friendly: [9, 0], night_emergency: [0, 4], exotic_ok: [0, 2] }, '2026-12-08'),
  s('daan', 11, '森林小獸特寵診所', ['vet', 'exotic_vet'], VET, [-7, 8], '週二至週日 13:00–21:00',
    '兔 鼠 鳥 爬蟲都看',
    { exotic_ok: [8, 0], night_emergency: [1, 3] }, '2026-11-25'),
  s('daan', 12, '毛球星動物醫院', ['vet'], VET, [-3, -11], '每天 09:00–21:00',
    '一般門診與預防針'),
  s('daan', 13, '暖陽動物診所', ['vet'], VET, [10, -2], '週一至週六 09:30–20:30',
    '看診前會先說明費用',
    { fee_list: [6, 0], parking: [0, 3], cat_friendly: [2, 1] }, '2026-11-18'),
  s('daan', 14, '夜光急診動物醫院', ['vet', 'emergency_vet'], VET, [-8, -1], '每天 20:00–翌日 08:00',
    '專門看夜間急診',
    { night_emergency: [5, 1], fee_list: [2, 2] }, '2026-12-12',
    { lines: ['半夜毛孩不舒服？我們整晚都在', '夜間急診專科 到院前可以先打電話'], promo: '加入會員夜間掛號費折 200' }),

  // 美容：可以看過程、收大型犬（合作）、貓美容、沒回報、全預約
  s('daan', 15, '泡泡尾巴寵物美容', ['grooming'], CARE, [2, 4], '週二至週日 10:00–19:00',
    '透明美容室 主人可以在外面看',
    { owner_can_watch: [7, 0], groom_large_dog: [0, 4], cat_ok: [1, 0] }, '2026-12-05'),
  s('daan', 16, '棉花糖貓咪美容', ['grooming'], CARE, [6, -6], '週三至週一 11:00–19:00',
    '只做貓 一次只接一隻',
    { cat_ok: [8, 0], owner_can_watch: [3, 1] }, '2026-11-22'),
  s('daan', 17, '大狗洗澎澎', ['grooming'], CARE, [-5, 4], '每天 09:00–20:00',
    '大型犬專用美容台 可到府接送',
    { groom_large_dog: [9, 0], pickup: [4, 1], groom_by_appointment: [5, 0] }, '2026-12-11',
    { lines: ['大狗狗也能舒服洗香香！', '有大型犬專用美容台 還能到府接送'], promo: '黃金 拉不拉多洗澡第二次半價' }),
  s('daan', 18, '小毛球造型室', ['grooming'], CARE, [9, 3], '週二至週日 10:00–18:00',
    '小型犬造型修剪'),
  s('daan', 19, '溫柔手寵物SPA', ['grooming'], CARE, [-1, -7], '全預約制 10:00–20:00',
    '慢步調洗澡 適合怕生的毛孩',
    { groom_by_appointment: [6, 0], owner_can_watch: [2, 3] }, '2026-11-15'),

  // 寵物友善餐廳：全部符合（合作）、要推車、只有戶外、沒回報、回報不一
  s('daan', 20, '汪喵早午餐', ['pet_friendly_dining'], CAFE, [3, 1], '每天 08:00–17:00',
    '有寵物餐 店員會主動給水碗',
    { indoor_ok: [10, 0], floor_ok: [8, 1], pet_menu: [7, 0], water_bowl: [6, 0], large_dog: [4, 2] }, '2026-12-15',
    { lines: ['帶毛孩來吃早午餐吧！可以進室內喔', '有寵物餐和水碗 大狗也歡迎'], promo: '出示毛孩照片送寵物鬆餅' }),
  s('daan', 21, '巷弄狗狗咖啡', ['pet_friendly_dining'], CAFE, [-6, 7], '每天 11:00–20:00',
    '室內座位 毛孩需要待在推車或提袋',
    { indoor_ok: [5, 0], floor_ok: [0, 4] }, '2026-11-27'),
  s('daan', 22, '綠蔭露台餐館', ['pet_friendly_dining'], FOOD, [8, -9], '每天 11:30–21:00',
    '寵物只能坐戶外露台',
    { indoor_ok: [0, 6], large_dog: [5, 0], water_bowl: [3, 0] }, '2026-12-01'),
  s('daan', 23, '貓窩甜點屋', ['pet_friendly_dining'], CAFE, [-10, 5], '週三至週一 12:00–19:00',
    '店貓三隻 甜點為主'),
  s('daan', 24, '森林系寵物餐廳', ['pet_friendly_dining'], FOOD, [4, 12], '每天 11:00–21:00',
    '戶外草皮區 假日人多',
    { floor_ok: [3, 3], pet_menu: [4, 0] }, '2026-11-09'),

  // 用品 善終 運動區 訓練
  s('daan', 25, '毛孩鮮食坊', ['supplies'], SHOP, [-2, 1], '每天 10:00–21:00',
    '冷凍鮮食與零食',
    { fresh_food: [6, 0], rx_food: [0, 2], pets_enter: [4, 0] }, '2026-12-03'),
  s('daan', 26, '好好寵物用品', ['supplies'], SHOP, [7, -4], '每天 10:00–22:00',
    '飼料用品齊全 有處方飼料',
    { pets_enter: [5, 0], rx_food: [4, 0], staff_advice: [3, 0] }, '2026-11-19'),
  s('daan', 27, '星河寵物生命禮儀', ['memorial'], 'funeral_home', [-9, -8], '24 小時服務專線',
    '可到府接體 個別火化',
    { pets_welcome: [3, 0], parking: [2, 0] }, '2026-10-30'),
  s('daan', 28, '彩虹橋紀念花園', ['memorial'], 'funeral_home', [11, 6], '每天 09:00–18:00',
    '樹葬與紀念牆'),
  s('daan', 29, '瑞安河濱狗狗運動區', ['dog_park'], 'dog_park', [-11, 1], '每天 06:00–22:00',
    '有圍欄可以放繩 分大小型犬區',
    { fenced_area: [4, 0], small_dog_area: [3, 0], water: [0, 2], shade: [2, 1] }, '2026-12-07'),
  s('daan', 30, '乖乖狗行為教室', ['training'], CARE, [1, -4], '週二至週日 10:00–20:00',
    '暴衝 分離焦慮 社會化課程',
    { pets_welcome: [4, 0], parking: [0, 2] }, '2026-11-21'),

  // ===== 新竹市一帶 =====
  s('hsinchu', 1, '竹風毛孩旅館', ['boarding', 'daycare'], BOARD, [3, -4], '每天 08:00–22:00（住宿 24 小時有人）',
    '不關籠 夜班保母 每天傳影片',
    { no_cage: [8, 0], staff_overnight: [9, 0], photo_updates: [6, 0], large_dog: [5, 1] }, '2026-12-13',
    { lines: ['風城最溫暖的毛孩旅館！晚上有保母', '不關籠 大狗也有獨立活動空間'], promo: '連住 5 晚送 1 晚' }),
  s('hsinchu', 2, '東門老狗安養所', ['boarding'], BOARD, [6, 3], '每天 24 小時',
    '專收老犬與術後照護',
    { no_cage: [5, 0], staff_overnight: [6, 0], photo_updates: [4, 1] }, '2026-12-09'),
  s('hsinchu', 3, '光復犬犬渡假村', ['boarding'], BOARD, [-4, 8], '每天 09:00–20:00',
    '籠位住宿 每天放風三次',
    { no_cage: [0, 6], staff_overnight: [0, 3], large_dog: [4, 0] }, '2026-11-26'),
  s('hsinchu', 4, '科園寵物旅店', ['boarding', 'daycare'], BOARD, [-9, 11], '每天 08:30–21:00',
    '有獨立房也有籠位',
    { no_cage: [3, 3], staff_overnight: [2, 1] }, '2026-11-17'),
  s('hsinchu', 5, '山腳下寵物渡假屋', ['boarding'], BOARD, [-6, -3], '每天 09:00–19:00',
    '大草皮 晚上店員不住店',
    { no_cage: [4, 0], staff_overnight: [0, 5], large_dog: [6, 0] }, '2026-12-04'),
  s('hsinchu', 6, '晨曦貓旅館', ['boarding'], BOARD, [8, -7], '每天 10:00–20:00',
    '只收貓 一貓一房',
    { cat_ok: [7, 0], large_dog: [0, 3], no_cage: [5, 0] }, '2026-11-29'),
  s('hsinchu', 7, '新竹小窩寄宿', ['boarding'], BOARD, [1, 6], '每天 09:00–20:00',
    '家庭式寄宿 名額少'),
  s('hsinchu', 8, '竹科工程師狗狗安親', ['daycare', 'boarding'], BOARD, [-2, 14], '週一至週五 07:00–20:30',
    '白天安親 接送到園區附近',
    { no_cage: [5, 0], staff_overnight: [0, 3] }, '2026-12-01'),

  s('hsinchu', 9, '風城24H動物醫院', ['vet', 'emergency_vet'], VET, [4, 1], '24 小時',
    '夜間急診 有住院加護',
    { night_emergency: [11, 0], cat_friendly: [3, 1], fee_list: [4, 1], parking: [6, 0] }, '2026-12-15',
    { lines: ['24 小時都有獸醫在！', '半夜緊急狀況 先打電話我們幫你準備'], promo: '新客健康檢查 85 折' }),
  s('hsinchu', 10, '竹塹貓專科診所', ['vet'], VET, [-3, -6], '週一至週六 10:00–20:00',
    '貓專科 低壓力看診',
    { cat_friendly: [8, 0], night_emergency: [0, 3] }, '2026-12-06'),
  s('hsinchu', 11, '小獸醫鳥類爬蟲診所', ['vet', 'exotic_vet'], VET, [9, 5], '週二至週日 14:00–21:00',
    '鳥類 爬蟲 兔鼠',
    { exotic_ok: [7, 0], parking: [2, 2] }, '2026-11-23'),
  s('hsinchu', 12, '竹科暖心動物醫院', ['vet'], VET, [-7, 12], '每天 09:00–21:00',
    '一般門診 結紮'),
  s('hsinchu', 13, '東區家庭動物醫院', ['vet'], VET, [2, -9], '週一至週六 09:00–21:00',
    '收費表貼在櫃台',
    { fee_list: [7, 0], parking: [1, 4] }, '2026-11-14'),
  s('hsinchu', 14, '星光夜間動物急診', ['vet', 'emergency_vet'], VET, [11, -1], '每天 19:00–翌日 07:00',
    '夜間急診',
    { night_emergency: [3, 3], fee_list: [0, 2] }, '2026-12-11'),

  s('hsinchu', 15, '泡泡竹美容沙龍', ['grooming'], CARE, [5, -2], '每天 09:00–20:00',
    '大型犬美容 到府接送',
    { groom_large_dog: [8, 0], pickup: [6, 0], owner_can_watch: [4, 1] }, '2026-12-12',
    { lines: ['大狗小狗都能洗得香噴噴！', '到府接送 上班也能幫毛孩洗澡'], promo: '接送費首次免費' }),
  s('hsinchu', 16, '喵星人美容所', ['grooming'], CARE, [-5, 5], '週三至週一 11:00–19:00',
    '貓咪專門 不用鎮定劑',
    { cat_ok: [9, 0], groom_by_appointment: [5, 0] }, '2026-11-24'),
  s('hsinchu', 17, '柴柴洗香香', ['grooming'], CARE, [7, 9], '週二至週日 10:00–19:00',
    '中小型犬 可以看美容過程',
    { owner_can_watch: [6, 0], groom_large_dog: [0, 3] }, '2026-12-02'),
  s('hsinchu', 18, '毛孩造型工作室', ['grooming'], CARE, [-10, 3], '週二至週日 10:00–18:00',
    '造型修剪'),
  s('hsinchu', 19, '慢慢洗寵物SPA', ['grooming'], CARE, [0, -12], '全預約制 10:00–19:00',
    '一對一慢慢洗',
    { groom_by_appointment: [6, 0], owner_can_watch: [2, 2] }, '2026-11-08'),

  s('hsinchu', 20, '風城汪汪食堂', ['pet_friendly_dining'], FOOD, [2, 3], '每天 11:00–21:00',
    '室內可落地 有寵物餐',
    { indoor_ok: [9, 0], floor_ok: [7, 0], pet_menu: [6, 0], water_bowl: [5, 0], large_dog: [5, 1] }, '2026-12-14',
    { lines: ['毛孩可以一起進來吃飯喔！', '室內可以落地 還有寵物專屬餐'], promo: '平日寵物餐買一送一' }),
  s('hsinchu', 21, '竹北狗狗早午餐', ['pet_friendly_dining'], CAFE, [14, 6], '每天 08:00–16:00',
    '室內要推車',
    { indoor_ok: [4, 0], floor_ok: [0, 5] }, '2026-11-30'),
  s('hsinchu', 22, '公園旁露天餐館', ['pet_friendly_dining'], FOOD, [-4, -10], '每天 11:30–21:00',
    '戶外座位才能帶寵物',
    { indoor_ok: [0, 4], large_dog: [4, 0] }, '2026-11-20'),
  s('hsinchu', 23, '貓頭鷹咖啡', ['pet_friendly_dining'], CAFE, [6, 12], '週四至週二 12:00–20:00',
    '安靜小店'),
  s('hsinchu', 24, '綠意寵物友善餐酒館', ['pet_friendly_dining'], FOOD, [-8, 7], '每天 17:00–24:00',
    '晚上營業 戶外區較大',
    { floor_ok: [3, 2], water_bowl: [2, 0] }, '2026-11-11'),

  s('hsinchu', 25, '竹北毛孩鮮食所', ['supplies'], SHOP, [12, -5], '每天 10:00–21:00',
    '手作鮮食',
    { fresh_food: [7, 0], pets_enter: [3, 0] }, '2026-12-05'),
  s('hsinchu', 26, '東區寵物雜貨舖', ['supplies'], SHOP, [-1, 2], '每天 10:00–22:00',
    '飼料用品 有處方飼料',
    { rx_food: [4, 0], staff_advice: [5, 0], parking: [0, 2] }, '2026-11-16'),
  s('hsinchu', 27, '星空寵物禮儀', ['memorial'], 'funeral_home', [-12, -6], '24 小時服務專線',
    '到府接體 個別火化',
    { pets_welcome: [2, 0] }, '2026-10-22'),
  s('hsinchu', 28, '安息花園寵物紀念', ['memorial'], 'funeral_home', [10, 10], '每天 09:00–17:00',
    '花葬與紀念牆'),
  s('hsinchu', 29, '青草地狗狗運動區', ['dog_park'], 'dog_park', [-7, -12], '每天 06:00–21:00',
    '大草皮 有圍欄',
    { fenced_area: [5, 0], water: [3, 0], shade: [0, 2] }, '2026-12-08'),
  s('hsinchu', 30, '好學生狗狗學校', ['training'], CARE, [4, 7], '週二至週日 10:00–20:00',
    '幼犬社會化 基礎服從',
    { pets_welcome: [3, 0] }, '2026-11-27'),
];
