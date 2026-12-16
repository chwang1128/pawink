// 毛孩健康排程：依檔案裡的「上次日期」與「週期」算出下次到期日與剩幾天。
// 前端（健康提醒區塊）與後端（AI 對話）共用同一套算法，避免兩邊算出不同日期。
// 日期一律以台灣的日曆日計算（不看時分），檔案存的是 YYYY-MM-DD。

export const MED_LONG_ACTING = /一錠除|長效|三個月|3個月|bravecto/i;
export const DEFAULT_MED_DAYS = 30; // 一般每月投藥
export const DEFAULT_MED_LONG_DAYS = 90; // 長效型（例如一錠除）
export const DEFAULT_VACCINE_DAYS = 365; // 核心疫苗每年補打
export const SOON_DAYS = 7; // 7 天內到期算「快到了」

export interface HealthInput {
  medBrand?: string;
  medLastDate?: string; // YYYY-MM-DD 或空字串
  medIntervalDays?: string | number | null; // 空＝用預設
  vaccineName?: string;
  vaccineLastDate?: string;
  vaccineIntervalDays?: string | number | null;
}

export type HealthStatus = 'overdue' | 'soon' | 'ok' | 'none';

export interface HealthItem {
  key: 'med' | 'vaccine';
  label: string; // 驅蟲、疫苗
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

export const parseInterval = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 7 && n <= 1095 ? n : null;
};

export const defaultMedDays = (brand?: string) => (brand && MED_LONG_ACTING.test(brand) ? DEFAULT_MED_LONG_DAYS : DEFAULT_MED_DAYS);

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
    item('vaccine', '疫苗', (p.vaccineName || '').trim(), p.vaccineLastDate, parseInterval(p.vaccineIntervalDays), DEFAULT_VACCINE_DAYS, today),
  ];
}

const slash = (ymd: string) => ymd.replace(/-/g, '/');

// 給人看的一句話，例如「下次驅蟲：2027/01/15（剩 30 天）」
export function dueLabel(h: HealthItem): string {
  if (h.status === 'none' || !h.nextDate || h.daysLeft === null) return `${h.label}：沒有紀錄`;
  const left = h.daysLeft < 0 ? `已逾期 ${-h.daysLeft} 天` : h.daysLeft === 0 ? '今天到期' : `剩 ${h.daysLeft} 天`;
  return `下次${h.label}：${slash(h.nextDate)}（${left}）`;
}

// 給 AI 的健康紀錄文字（放進系統提示）
export function healthContext(p: HealthInput, today: string = todayTW()): string {
  return healthSchedule(p, today).map(h => {
    if (h.status === 'none') return `- ${h.label}：檔案沒有紀錄`;
    const period = `每 ${h.intervalDays} 天${h.estimated ? '（家長沒設定週期，依預設週期推估）' : '（家長設定的週期）'}`;
    const left = h.daysLeft! < 0 ? `已逾期 ${-h.daysLeft!} 天` : h.daysLeft === 0 ? '今天到期' : `還剩 ${h.daysLeft} 天`;
    return `- ${h.label}：${h.product || '名稱未填'}，上次 ${h.lastDate}，${period}，下次 ${h.nextDate}，${left}`;
  }).join('\n');
}
