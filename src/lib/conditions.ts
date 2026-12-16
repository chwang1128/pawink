// 家長提出的條件（例如「不關籠」「可進室內」）逐項查證。
// 證據來源兩種：
// 1. 飼主回報（Pawink 自己的資料）：條件對應到回報題目，看多數結論
// 2. AI 查證（Grounding）：模型依 Google 地圖／網路分享逐家逐條件寫「符合／不符合／沒提到」
// 每家店每個條件得到一個狀態，再依狀態排序。

export type CondStatus = 'yes' | 'no' | 'mixed' | 'unknown';

export interface CondEvidence {
  status: CondStatus;
  sources: { label: string; uri?: string; kind: 'maps' | 'web' | 'report' }[];
}

// 條件文字 → 飼主回報題目（沒有對應題目的條件只靠 AI 查證）
const COND_QUESTION: { re: RegExp; key: string }[] = [
  { re: /關籠|籠/, key: 'no_cage' },
  { re: /室內|進店|入內/, key: 'indoor_ok' },
  { re: /24\s*小時|夜間.*(人|看顧)|有人顧/, key: 'staff_overnight' },
  { re: /大型犬|大狗/, key: 'large_dog' },
  { re: /^貓$|收貓|接受貓/, key: 'cat_ok' },
  { re: /接送/, key: 'pickup' },
  { re: /寵物餐/, key: 'pet_menu' },
  { re: /落地/, key: 'floor_ok' },
  { re: /同房/, key: 'same_room' },
  { re: /急診/, key: 'night_emergency' },
  { re: /圍欄/, key: 'fenced_area' },
];
export const questionOf = (cond: string) => COND_QUESTION.find(c => c.re.test(cond))?.key ?? null;

// 不符合時的說法，例如「不關籠」→「會關籠」
export function negOf(cond: string): string {
  if (/^不/.test(cond)) return cond.replace(/^不/, '會');
  if (/^可/.test(cond)) return cond.replace(/^可/, '不可');
  if (/^有/.test(cond)) return cond.replace(/^有/, '沒有');
  if (/^(接受|收)/.test(cond)) return `不${cond}`;
  return `沒有${cond}`;
}

// 合併多個來源的判斷：有人說符合、有人說不符合 → 說法不一
export function mergeStatus(list: CondStatus[]): CondStatus {
  const yes = list.includes('yes') || list.includes('mixed');
  const no = list.includes('no') || list.includes('mixed');
  if (yes && no) return 'mixed';
  if (yes) return 'yes';
  if (no) return 'no';
  return 'unknown';
}

// 排序分數：全部符合 > 部分符合（沒有不符合）> 未查證 > 說法不一 > 有不符合
export function rankOf(statuses: CondStatus[]): number {
  if (!statuses.length) return 0;
  if (statuses.includes('no')) return 4;
  if (statuses.every(s => s === 'yes')) return 0;
  if (statuses.includes('yes')) return 1;
  if (statuses.includes('mixed')) return 3;
  return 2;
}

// 店名比對用：去掉空白、括號內容與常見後綴
export const normName = (s: string) =>
  s.toLowerCase().replace(/[（(][^）)]*[）)]/g, '').replace(/[\s·・\-－_|｜]/g, '').replace(/(股份)?有限公司|分店|店$/g, '');
export function sameStore(a: string, b: string): boolean {
  const x = normName(a), y = normName(b);
  if (x.length < 2 || y.length < 2) return false;
  if (x === y) return true;
  // 互相包含時，短的一方至少 4 個字，避免「寵物」「汪汪」這種短名誤對
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= 4 && long.includes(short);
}
