// 毛孩健康排程：依檔案裡的「上次日期」與「週期」算出下次到期日與剩幾天。
// 前端（健康提醒區塊）與後端（AI 對話）共用同一套算法，避免兩邊算出不同日期。
// 日期一律以台灣的日曆日計算（不看時分），檔案存的是 YYYY-MM-DD。

// 一錠除（Bravecto）仿單是 12 週；名稱有「月」的是月效型，不算長效
export const MED_12_WEEKS = /一錠除|bravecto/i;
export const MED_LONG_ACTING = /長效|三個月|3個月/;
export const DEFAULT_MED_DAYS = 30; // 一般每月投藥
export const DEFAULT_MED_LONG_DAYS = 90; // 其他長效型
export const DEFAULT_MED_12W_DAYS = 84; // 一錠除 12 週
export const DEFAULT_VACCINE_DAYS = 365; // 成犬貓核心疫苗每年補打
export const DEFAULT_PUPPY_VACCINE_DAYS = 28; // 16 週齡以下的基礎疫苗，通常間隔 3～4 週
export const DEFAULT_CHECKUP_DAYS = 365; // 年度健檢
export const SOON_DAYS = 7; // 7 天內到期算「快到了」

export interface HealthInput {
  medBrand?: string;
  medLastDate?: string; // YYYY-MM-DD 或空字串
  medIntervalDays?: string | number | null; // 空＝用預設
  vaccineName?: string;
  vaccineLastDate?: string;
  vaccineIntervalDays?: string | number | null;
  birthday?: string; // 用來判斷施打時是不是幼犬貓
  checkupLastDate?: string; // 上次年度健檢
}

export type HealthStatus = 'overdue' | 'soon' | 'ok' | 'none';

export interface HealthItem {
  key: 'med' | 'vaccine' | 'checkup';
  label: string; // 驅蟲、疫苗、年度健檢
  product: string; // 藥品或疫苗名稱（可能空）
  lastDate: string | null;
  intervalDays: number;
  estimated: boolean; // 週期是依預設推估（使用者沒設定）
  nextDate: string | null;
  daysLeft: number | null; // 負數＝已逾期
  status: HealthStatus;
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const toUtc = (ymd: string) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10));
const fmt = (t: number) => new Date(t).toISOString().slice(0, 10);

// 台灣今天的日期（YYYY-MM-DD）
export function todayTW(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

// 是不是真實存在的 YYYY-MM-DD（2024-02-31 這種也擋掉）
const isValidYmd = (v: unknown): v is string => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

// 年齡：依生日與台灣今天日期 過了生日那一天才算滿一個月（畫面和 AI 對話共用 兩邊才不會差一個月）
// 生日在月底（例如 1/31）而這個月比較短時 用這個月最後一天當作「生日那天」
export function petAge(birthday: unknown, today: string = todayTW()): { years: number; months: number } | null {
  if (!isValidYmd(birthday) || !isValidYmd(today) || birthday > today) return null;
  const [by, bm, bd] = birthday.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  const lastDay = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  let months = (ty - by) * 12 + (tm - bm) - (td < Math.min(bd, lastDay) ? 1 : 0);
  if (months < 0) months = 0;
  return { years: Math.floor(months / 12), months: months % 12 };
}

// 給人看的年齡 例如「4 歲 10 個月」「7 個月」「3 歲」
export function petAgeText(birthday: unknown, today: string = todayTW()): string {
  if (!isValidYmd(birthday) || !isValidYmd(today)) return '未知年齡';
  if (birthday > today) return '尚未出生';
  const a = petAge(birthday, today)!;
  if (a.years === 0) return `${a.months} 個月`;
  return `${a.years} 歲${a.months > 0 ? ` ${a.months} 個月` : ''}`;
}

export const parseInterval = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 7 && n <= 1095 ? n : null;
};

export const defaultMedDays = (brand?: string) =>
  !brand || /月/.test(brand.replace(/三個月|3個月/g, '')) ? DEFAULT_MED_DAYS
    : MED_12_WEEKS.test(brand) ? DEFAULT_MED_12W_DAYS
    : MED_LONG_ACTING.test(brand) ? DEFAULT_MED_LONG_DAYS
    : DEFAULT_MED_DAYS;

// 施打時未滿 16 週齡：基礎疫苗期，預設間隔 28 天，不套一年
export const isPuppyShot = (birthday?: string, shotDate?: string) =>
  !!birthday && !!shotDate && YMD.test(birthday) && YMD.test(shotDate) && toUtc(shotDate) - toUtc(birthday) < 16 * 7 * 86400000;
export const defaultVaccineDays = (birthday?: string, shotDate?: string) => (isPuppyShot(birthday, shotDate) ? DEFAULT_PUPPY_VACCINE_DAYS : DEFAULT_VACCINE_DAYS);

function item(key: HealthItem['key'], label: string, product: string, last: string | undefined, custom: number | null, fallback: number, today: string): HealthItem {
  const intervalDays = custom ?? fallback;
  const estimated = custom === null;
  if (!last || !YMD.test(last)) {
    return { key, label, product, lastDate: null, intervalDays, estimated, nextDate: null, daysLeft: null, status: 'none' };
  }
  const next = toUtc(last) + intervalDays * 86400000;
  const daysLeft = Math.round((next - toUtc(today)) / 86400000);
  const status: HealthStatus = daysLeft < 0 ? 'overdue' : daysLeft <= SOON_DAYS ? 'soon' : 'ok';
  return { key, label, product, lastDate: last, intervalDays, estimated, nextDate: fmt(next), daysLeft, status };
}

export function healthSchedule(p: HealthInput, today: string = todayTW()): HealthItem[] {
  return [
    item('med', '驅蟲', (p.medBrand || '').trim(), p.medLastDate, parseInterval(p.medIntervalDays), defaultMedDays(p.medBrand), today),
    item('vaccine', '疫苗', (p.vaccineName || '').trim(), p.vaccineLastDate, parseInterval(p.vaccineIntervalDays), defaultVaccineDays(p.birthday, p.vaccineLastDate), today),
    item('checkup', '年度健檢', '', p.checkupLastDate, DEFAULT_CHECKUP_DAYS, DEFAULT_CHECKUP_DAYS, today),
  ];
}

const slash = (ymd: string) => ymd.replace(/-/g, '/');

// 給人看的一句話，例如「下次驅蟲：2027/01/15（剩 30 天）」
export function dueLabel(h: HealthItem): string {
  if (h.status === 'none' || !h.nextDate || h.daysLeft === null) return `${h.label}：沒有紀錄`;
  const left = h.daysLeft < 0 ? `已逾期 ${-h.daysLeft} 天` : h.daysLeft === 0 ? '今天到期' : `剩 ${h.daysLeft} 天`;
  return `下次${h.label}：${slash(h.nextDate)}（${left}）`;
}

// 使用者輸入的文字放進提示前：去掉換行、角括號，限制長度（避免被當成指令）
export const cleanForPrompt = (v: unknown, max = 40) =>
  typeof v === 'string' ? v.replace(/[\r\n<>{}]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';

// 給 AI 的健康紀錄文字（放進系統提示）
export function healthContext(p: HealthInput, today: string = todayTW()): string {
  return healthSchedule({ ...p, medBrand: cleanForPrompt(p.medBrand), vaccineName: cleanForPrompt(p.vaccineName) }, today).map(h => {
    if (h.status === 'none') return `- ${h.label}：檔案沒有紀錄`;
    const puppy = h.key === 'vaccine' && h.estimated && isPuppyShot(p.birthday, p.vaccineLastDate);
    if (h.key === 'checkup') {
      const left = h.daysLeft! < 0 ? `已逾期 ${-h.daysLeft!} 天` : h.daysLeft === 0 ? '今天到期' : `還剩 ${h.daysLeft} 天`;
      return `- 年度健檢：上次 ${h.lastDate}，建議每年一次，下次 ${h.nextDate}，${left}`;
    }
    const period = `每 ${h.intervalDays} 天${!h.estimated ? '（家長設定的週期）' : puppy ? '（幼犬貓基礎疫苗期，依預設週期推估，實際依獸醫指示）' : '（家長沒設定週期，依預設週期推估）'}`;
    const left = h.daysLeft! < 0 ? `已逾期 ${-h.daysLeft!} 天` : h.daysLeft === 0 ? '今天到期' : `還剩 ${h.daysLeft} 天`;
    return `- ${h.label}：${h.product || '名稱未填'}，上次 ${h.lastDate}，${period}，下次 ${h.nextDate}，${left}`;
  }).join('\n');
}
