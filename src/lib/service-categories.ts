// 飼主需求的服務類別。AI 只負責判斷是哪一類，搜尋詞由這裡固定產生，
// 避免模型把「寄宿」改寫成「友善飯店」、或把「評價好」「細心」塞進搜尋詞，讓 Google 回傳不相干的店。

// 一般人住的旅宿類型（Google Places 的 primaryType）。找「毛孩單獨寄宿」等服務時排除。
const HUMAN_LODGING = [
  'hotel', 'motel', 'lodging', 'resort_hotel', 'bed_and_breakfast', 'guest_house', 'hostel', 'inn',
  'extended_stay_hotel', 'private_guest_room', 'cottage', 'farmstay', 'japanese_inn', 'budget_japanese_inn',
  'campground', 'camping_cabin',
];

export interface ServiceCategory {
  label: string;      // 顯示給飼主看的類別名稱
  query: string;      // 送給 Google 的基本搜尋詞
  // 排除這些 primaryType 的結果。只用排除、不用「只收某類型」：
  // 台灣很多寵物旅館在 Google 上被店家設成寵物店或美容，只收單一類型會漏掉好店。
  excludePrimaryTypes?: string[];
}

export const SERVICE_CATEGORIES = {
  vet: { label: '動物醫院', query: '動物醫院' },
  emergency_vet: { label: '急診動物醫院', query: '24小時 急診 動物醫院' },
  exotic_vet: { label: '特殊寵物醫院', query: '特殊寵物 動物醫院' },
  grooming: { label: '寵物美容', query: '寵物美容', excludePrimaryTypes: HUMAN_LODGING },
  boarding: { label: '寵物寄宿', query: '寵物旅館 寄宿', excludePrimaryTypes: HUMAN_LODGING },
  daycare: { label: '寵物安親', query: '寵物安親', excludePrimaryTypes: HUMAN_LODGING },
  pet_friendly_lodging: { label: '寵物友善住宿', query: '寵物友善住宿' },
  pet_friendly_dining: { label: '寵物友善餐廳', query: '寵物友善餐廳' },
  supplies: { label: '寵物用品店', query: '寵物用品店', excludePrimaryTypes: HUMAN_LODGING },
  dog_park: { label: '寵物運動公園', query: '寵物運動公園 狗狗活動區', excludePrimaryTypes: ['pet_store', 'store', 'veterinary_care', ...HUMAN_LODGING] },
  training: { label: '寵物訓練', query: '狗狗訓練 行為', excludePrimaryTypes: HUMAN_LODGING },
  memorial: { label: '寵物善終', query: '寵物生命禮儀 寵物火化', excludePrimaryTypes: HUMAN_LODGING },
  adoption: { label: '認養', query: '動物之家 認養' },
} satisfies Record<string, ServiceCategory>;

export type ServiceCategoryKey = keyof typeof SERVICE_CATEGORIES;
export const SERVICE_CATEGORY_KEYS = Object.keys(SERVICE_CATEGORIES) as ServiceCategoryKey[];

export const isServiceCategory = (v: unknown): v is ServiceCategoryKey =>
  typeof v === 'string' && v in SERVICE_CATEGORIES;

// 這些詞描述「店好不好」，Google 文字搜尋做不到，放進搜尋詞反而會把汽車旅館、一般飯店排到前面
const QUALITY_WORDS = /(評價|評論|推薦|優良|好評|高分|口碑|細心|溫柔|耐心|親切|專業|友善細心|最好|不錯|划算|便宜|乾淨|舒適|開闊|安心|可靠)/;

// 飼主明確要求的「服務特徵」（例如 不關籠、24小時、單獨火化、圍欄、貓、兔）才保留
export function cleanFeatures(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const raw of list) {
    if (typeof raw !== 'string') continue;
    const w = raw.trim();
    if (!w || w.length > 8 || QUALITY_WORDS.test(w)) continue;
    if (!out.includes(w)) out.push(w);
    if (out.length >= 2) break;
  }
  return out;
}

// 「其他」類別時模型自訂的搜尋詞：去掉形容詞與地名後才使用
export function cleanFreeQuery(q: unknown, area?: string | null): string {
  if (typeof q !== 'string') return '';
  let s = q;
  if (area) s = s.split(area).join(' ');
  return s
    .split(/\s+/)
    .filter(w => w && !QUALITY_WORDS.test(w))
    .join(' ')
    .trim()
    .slice(0, 30);
}

export function buildQuery(category: ServiceCategoryKey | null, features: string[], freeQuery: string): string {
  const base = category ? SERVICE_CATEGORIES[category].query : freeQuery;
  return [base, ...features].filter(Boolean).join(' ').trim();
}

// 台灣不少寵物旅館在 Google 上被設成 lodging（例如「快樂狗寵物安親旅館」）。
// 店名有寵物相關字、又不是「寵物友善」（人寵同住）的旅宿，視為寵物店家保留。
const PET_NAME = /(寵物|毛孩|毛小孩|狗|犬|貓|喵|汪|pet|dog|cat|puppy)/i;
const HUMAN_PET_FRIENDLY = /(友善|friendly)/i;

export function shouldExclude(category: ServiceCategoryKey, place: { name: string; primaryType: string | null }): boolean {
  const exclude = (SERVICE_CATEGORIES[category] as ServiceCategory).excludePrimaryTypes;
  if (!exclude?.length || !place.primaryType || !exclude.includes(place.primaryType)) return false;
  // 店名例外只適用於旅宿類型；寵物用品店等本來就會有寵物字樣，不能因此保留
  if (HUMAN_LODGING.includes(place.primaryType)) {
    const looksLikePetBusiness = PET_NAME.test(place.name) && !HUMAN_PET_FRIENDLY.test(place.name);
    return !looksLikePetBusiness;
  }
  return true;
}

// ---- 寵物善終：過濾人類禮儀公司、殯葬業者 ----
// Google 搜「寵物生命禮儀」常混進人的禮儀公司（例如「○○生命禮儀公司」「葬儀社」）。
// 判斷順序（先保留、再排除，避免誤殺同時做寵物服務的業者）：
// 1. Google 類型是寵物相關（pet_care 等）→ 保留
// 2. 店名有寵物字（寵物、毛孩、狗、貓、動物）→ 保留（例如「永久生命禮儀｜寵物禮儀」）
// 3. 同一批結果裡有寵物業者的店名開頭一樣（同品牌分店，例如「邱媽媽生命美學 內湖」）→ 保留
// 4. 店名有人類殯葬字眼（禮儀、殯、葬、生命、往生、納骨、塔位、墓、喪）→ 排除
// 5. 其他（例如「諦寶」這種看不出來的）→ 保留，不亂刪
const PET_TYPES = /^(pet_care|pet_store|veterinary_care|pet_boarding_service|animal_shelter|dog_park|dog_cafe|cat_cafe)$/;
// 強寵物字：直接保留；弱寵物字（天使、彩虹、英文）人類禮儀公司也會用，店名同時有殯葬字眼時不靠它保留
const MEMORIAL_PET_NAME = /(寵物|寵|毛孩|毛小孩|狗|犬|貓|喵|汪|動物)/;
const MEMORIAL_PET_WEAK = /(天使|彩虹|pet|dog|cat)/i;
const HUMAN_FUNERAL = /(禮儀|殯|葬|生命|往生|納骨|靈骨|塔位|墓|喪|壽衣|佛具)/;
// 品牌：店名第一段前 4 字；開頭是通用字（生命、禮儀、天使、毛孩…）的不算品牌，免得一家寵物店救回一整串同字頭的人類禮儀公司
const GENERIC_HEAD = /^(生命|禮儀|往生|殯|葬|天使|彩虹|毛孩|寵物|永安|永久|安心|福|慈|恩)/;
const brandOf = (name: string) => {
  const b = name.replace(/[\s（(｜|].*$/, '').slice(0, 4);
  return b.length >= 4 && !GENERIC_HEAD.test(b) ? b : '';
};

export function isHumanFuneral(place: { name: string; primaryType: string | null }, petBrands: Set<string>): boolean {
  if (place.primaryType && PET_TYPES.test(place.primaryType)) return false;
  if (MEMORIAL_PET_NAME.test(place.name)) return false;
  const brand = brandOf(place.name);
  if (brand.length >= 4 && petBrands.has(brand)) return false;
  // 弱寵物字＋沒有殯葬字眼（例如「天使驛站」）→ 第 5 條保留；弱寵物字＋殯葬字眼（例如「天使生命禮儀」）→ 排除
  return HUMAN_FUNERAL.test(place.name);
}

// 依類別清洗整批結果（要整批看，才能判斷同品牌分店）
export function cleanResults<T extends { name: string; primaryType: string | null }>(category: ServiceCategoryKey, list: T[]): T[] {
  const kept = list.filter(p => !shouldExclude(category, p));
  if (category !== 'memorial') return kept;
  const petBrands = new Set(
    kept.filter(p => (p.primaryType && PET_TYPES.test(p.primaryType)) || MEMORIAL_PET_NAME.test(p.name)).map(p => brandOf(p.name)).filter(b => b.length >= 4),
  );
  return kept.filter(p => !isHumanFuneral(p, petBrands));
}
