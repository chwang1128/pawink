// 示範資料的查詢工具：只在 DEMO_ON 時回傳東西，關掉開關就全部變成空的
import type { ServiceCategoryKey } from '@/lib/service-categories';
import { questionsFor, type ReportKind } from '@/lib/report-questions';
import { DEMO_ON, isDemoId } from './config';
import { DEMO_STORES as STORES_1, type DemoStore } from './stores';
import { DEMO_STORES_2 } from './stores2';
import { DEMO_ARTICLES as ARTICLES_1, type DemoArticle } from './articles';
import { DEMO_ARTICLES_2 } from './articles2';

// 全部示範資料：第一批＋第二批（各區 60 家店 30 篇文章）
const DEMO_STORES: DemoStore[] = [...STORES_1, ...DEMO_STORES_2];
const DEMO_ARTICLES: DemoArticle[] = [...ARTICLES_1, ...DEMO_ARTICLES_2];

export { DEMO_ON, isDemoId };
export type { DemoStore, DemoArticle };

const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

export const demoStoreById = (id: string) => (isDemoId(id) ? DEMO_STORES.find(s => s.id === id) ?? null : null);

// 搜尋中心附近、同一類別的示範店家（近的在前）
export function demoStoresNear(center: { lat: number; lng: number }, radiusKm: number, category: ServiceCategoryKey | null | undefined): DemoStore[] {
  if (!DEMO_ON || !category) return [];
  return DEMO_STORES
    .filter(s => s.cats.includes(category) && km(center, s) <= radiusKm)
    .sort((a, b) => km(center, a) - km(center, b));
}

type Verdict = 'yes' | 'no' | 'mixed' | 'insufficient';
const verdictOf = (yes: number, no: number): Verdict => {
  const t = yes + no;
  if (!t) return 'insufficient';
  if (yes / t >= 0.75) return 'yes';
  if (yes / t <= 0.25) return 'no';
  return 'mixed';
};

// 搜尋結果卡片用：和 /api/place-reports/batch 一樣的格式
export function demoBatch(ids: string[], keys: string[]) {
  const out: Record<string, Record<string, { verdict: Verdict; yes: number; no: number }>> = {};
  for (const id of ids) {
    const s = demoStoreById(id);
    if (!s) continue;
    const row: Record<string, { verdict: Verdict; yes: number; no: number }> = {};
    for (const k of keys) {
      const [yes, no] = s.reports[k] || [0, 0];
      if (yes + no) row[k] = { verdict: verdictOf(yes, no), yes, no };
    }
    if (Object.keys(row).length) out[id] = row;
  }
  return out;
}

// 店家頁的飼主回報：和 /api/place-reports GET 一樣的格式
export function demoSummary(id: string, kind: ReportKind) {
  const s = demoStoreById(id);
  const questions = questionsFor(kind);
  const tally = Object.fromEntries(questions.map(q => {
    const [yes, no] = s?.reports[q.key] || [0, 0];
    return [q.key, { yes, no, onSite: Math.floor(yes / 3), lastAt: yes + no ? s?.lastAt ?? null : null, verdict: verdictOf(yes, no), flagged: false }];
  }));
  return { questions, tally, mine: {}, myFlags: [], loggedIn: false, demo: true };
}

// 和這次搜尋有關的示範文章：同區、同類別 談到家長條件的排前面
export function demoArticlesFor(center: { lat: number; lng: number }, radiusKm: number, category: ServiceCategoryKey | null | undefined, condKeys: string[]): DemoArticle[] {
  if (!DEMO_ON || !category) return [];
  const near = (art: DemoArticle) => art.storeIds.some(id => { const s = demoStoreById(id); return !!s && km(center, s) <= Math.max(radiusKm, 3) * 2; });
  const score = (art: DemoArticle) => art.conds.filter(c => condKeys.includes(c)).length;
  return DEMO_ARTICLES
    .filter(art => art.cats.includes(category) && near(art))
    .sort((x, y) => score(y) - score(x) || y.date.localeCompare(x.date))
    .slice(0, 3);
}

// 合作店家（地圖上有人偶）
export const demoSponsors = (): DemoStore[] => (DEMO_ON ? DEMO_STORES.filter(s => s.sponsor) : []);

// 示範店家沒有照片：用類別圖示畫一張
const EMOJI: Partial<Record<ServiceCategoryKey, string>> = {
  boarding: '🏡', daycare: '🏡', vet: '🩺', emergency_vet: '🚑', exotic_vet: '🐇', grooming: '🛁',
  pet_friendly_dining: '☕', supplies: '🦴', memorial: '🌈', dog_park: '🌳', training: '🎓',
};
const BG: Partial<Record<ServiceCategoryKey, [string, string]>> = {
  boarding: ['#FCE7C8', '#F6C98E'], daycare: ['#FCE7C8', '#F6C98E'], vet: ['#DDEFE6', '#A9D3BE'], emergency_vet: ['#F8DEDA', '#EDA99D'],
  exotic_vet: ['#E6EEDA', '#BFD49F'], grooming: ['#DCEBF5', '#A8CBE3'], pet_friendly_dining: ['#F5E3D3', '#E2BC98'],
  supplies: ['#F3E8D2', '#DDC596'], memorial: ['#ECE3F3', '#C9B5DD'], dog_park: ['#DEF0DA', '#A9D59F'], training: ['#F1E6DA', '#D6BFA4'],
};
// ChatGPT 生的示範實景照（每類 6 張 同類別輪流用 照片上已印「示範」）
// 圖檔在 public/demo/photos/<組>-1..6.webp 原始拼圖與切圖程式在 art/demo-photos/
const PHOTO_SET: Partial<Record<ServiceCategoryKey, string>> = {
  boarding: 'boarding', daycare: 'boarding',
  vet: 'vet', emergency_vet: 'vet', exotic_vet: 'vet',
  grooming: 'grooming', pet_friendly_dining: 'dining', supplies: 'supplies',
  memorial: 'memorial', dog_park: 'park', training: 'training',
};
const PHOTO_READY = new Set(['boarding', 'vet', 'grooming', 'dining', 'supplies', 'memorial', 'park', 'training']);
// 同區同一組照片的店依編號排隊 第 1 家用第 1 張 第 7 家再回到第 1 張 兩區錯開 3 張
const PHOTO_NO = new Map<string, number>();
{
  const seen = new Map<string, number>();
  [...DEMO_STORES].sort((a, b) => a.id.localeCompare(b.id)).forEach(s => {
    const set = PHOTO_SET[s.cats[0]];
    if (!set) return;
    const area = s.id.includes('hsinchu') ? 'hsinchu' : 'daan';
    const key = `${area}:${set}`;
    const k = seen.get(key) ?? 0;
    seen.set(key, k + 1);
    PHOTO_NO.set(s.id, ((k + (area === 'hsinchu' ? 3 : 0)) % 6) + 1);
  });
}
export function demoPhoto(s: DemoStore): string {
  const cat = s.cats[0];
  const set = PHOTO_SET[cat];
  if (set && PHOTO_READY.has(set)) return `/demo/photos/${set}-${PHOTO_NO.get(s.id) ?? 1}.webp`;
  return demoIconPhoto(cat);
}
function demoIconPhoto(cat: ServiceCategoryKey): string {
  const [c1, c2] = BG[cat] || ['#F8ECDC', '#E8D4BC'];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
<rect width="600" height="400" fill="url(#g)"/>
<circle cx="480" cy="70" r="110" fill="#fff" fill-opacity=".25"/><circle cx="90" cy="360" r="140" fill="#fff" fill-opacity=".18"/>
<text x="300" y="235" font-size="150" text-anchor="middle">${EMOJI[cat] || '🐾'}</text>
<rect x="22" y="22" rx="18" width="112" height="44" fill="#42291C" fill-opacity=".78"/>
<text x="78" y="53" font-size="24" font-weight="700" fill="#fff" text-anchor="middle" font-family="sans-serif">示範</text>
</svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

// 店家頁：提到這家示範店的文章
export const demoArticlesAbout = (id: string): DemoArticle[] => (isDemoId(id) ? DEMO_ARTICLES.filter(a => a.storeIds.includes(id)) : []);
