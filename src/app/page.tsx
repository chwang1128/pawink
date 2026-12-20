'use client';
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useSession, signIn, signOut } from 'next-auth/react';
import { 
  Quote, Sparkles, Send, MapPin, 
  X, Coins, Star, RefreshCcw, Search, ChevronRight, ChevronLeft,
  Clock, Phone, Navigation, Map, MessageCircle, Globe, ChevronUp, ChevronDown,
  Edit3, Heart, AlertCircle, Pill, Syringe, Activity, ExternalLink, CheckCircle2, XCircle, FileText, LocateFixed, Mic
  , LogIn, LogOut, Maximize2, Minimize2
} from 'lucide-react';
import { SERVICE_CATEGORIES, type ServiceCategoryKey } from '@/lib/service-categories';
import type { GroundingResult } from '@/lib/grounding';
import GroundedAnswer, { GroundingLoading, type ReportRow, type ArticleView } from '@/components/GroundedAnswer';
import type { NpcKind } from '@/components/npcLayer';
// 示範資料（比賽展示用 關掉 NEXT_PUBLIC_DEMO_DATA 就消失）
import { DEMO_ON, demoStoresNear, demoBatch, demoArticlesFor, demoArticlesAbout, demoSponsors, demoStoreById, demoPhoto, isDemoId, type DemoStore, type DemoArticle } from '@/demo';
import OwnerReports from '@/components/OwnerReports';
import dynamic from 'next/dynamic';

// 毛孩分身晚一點載入，不拖慢地圖
const PetCompanion = dynamic(() => import('@/components/PetCompanion'), { ssr: false });
const PetShop = dynamic(() => import('@/components/PetShop'), { ssr: false });
import ReportPrompt, { type VisitStore } from '@/components/ReportPrompt';
import PointsPill from '@/components/PointsPill';
import DailyRewards, { type RewardState } from '@/components/DailyRewards';
import EarnDot from '@/components/EarnDot';
import { POINTS_PER_REPORT } from '@/lib/report-questions';
import { questionOf, negOf, mergeStatus, rankOf, type CondStatus, type CondEvidence } from '@/lib/conditions';
import { healthSchedule, dueLabel, defaultMedDays, defaultVaccineDays, todayTW, type HealthItem } from '@/lib/health';

// 按過導航或通話的店家，回到網站時問一次「你最近去過嗎？」
const VISIT_KEY = 'pawink_visit_intent';
const ASKED_KEY = 'pawink_report_asked';
const VISIT_MIN_AWAY_MS = 15 * 60_000; // 離開不到 15 分鐘就回來，多半只是看路線或打電話問問，先不問（下次回來再問）
const VISIT_MAX_AGE_MS = 7 * 86_400_000; // 超過 7 天就不問了
const ASK_AGAIN_MS = 30 * 86_400_000; // 同一家店 30 天內只問一次

function readJson<T>(key: string): T | null {
  try { const v = window.localStorage.getItem(key); return v ? (JSON.parse(v) as T) : null; } catch { return null; }
}
function writeJson(key: string, value: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* 無痕模式等情況，略過 */ }
}
function removeKey(key: string) {
  try { window.localStorage.removeItem(key); } catch { /* 略過 */ }
}
type VisitIntent = VisitStore & { at: number; retried?: boolean };
function isVisitStore(v: any): v is VisitIntent {
  return v && typeof v.id === 'string' && typeof v.name === 'string' && Number.isFinite(v.lat) && Number.isFinite(v.lng) && Number.isFinite(v.at);
}

interface PetProfile {
  name: string;
  type: 'dog' | 'cat';
  breed: string;
  birthday: string;      
  weight: string;
  notes: string;
  medBrand: string;      
  medLastDate: string;   
  vaccineName: string;   
  vaccineLastDate: string; 
  medIntervalDays: string;     // 天數，空字串＝依預設週期推估
  vaccineIntervalDays: string;
  allergies: string;           // 過敏史（可填「無」）
  chipNumber: string;          // 晶片號碼
  neutered: '' | 'yes' | 'no'; // 絕育
  checkupLastDate: string;     // 上次年度健檢
  adoptedAt: string;           // 到家日
}

// P 幣任務（第 1 批）：健康任務打卡與資料完整度
type HealthTaskKey = 'med' | 'vaccine' | 'checkup' | 'weight';
type HealthTaskState = Record<HealthTaskKey, { points: number; canEarn: boolean; nextDate: string | null }>;
const PROFILE_REWARD_FIELDS: Array<{ key: 'breed' | 'birthday' | 'allergies' | 'chipNumber' | 'neutered'; label: string }> = [
  { key: 'breed', label: '品種' }, { key: 'birthday', label: '生日' }, { key: 'allergies', label: '過敏史' },
  { key: 'chipNumber', label: '晶片號碼' }, { key: 'neutered', label: '絕育狀態' },
];
const PROFILE_FIELD_POINTS = 10;

interface PlaceReview {
  text: string;
  rating: number | null;
  author: string;
  authorUri: string | null;
  authorPhotoUri: string | null;
  relativeTime: string;
  url: string | null;
  flagUrl: string | null;
  translated: boolean;
}

interface StoreDetails {
  phone: string | null;
  website: string | null;
  googleMapsUri: string | null;
  openNow: boolean | null;
  weekdayHours: string[];
  editorialSummary: string | null;
  reviews: PlaceReview[];
}

interface Store {
  id: string;
  name: string;
  lat: number;
  lng: number;
  rating: number | null;
  reviewsCount: number | null;
  address: string;
  photoUrl: string;
  photoAttributions: { displayName: string; uri: string | null }[];
  detailsToken: string;
  // Google 地點的主要類型，用來決定飼主回報的題目
  primaryType?: string | null;
  // 店家座標的簽章（現場回報用）
  locToken?: string;
  distanceKm?: number;
  distanceText?: string;
  // AI 查證（Google 地圖 Grounding）的回覆有引用這家店
  aiMentioned?: boolean;
  // 家長提出的條件逐項查證結果（條件文字 → 狀態與來源）
  checks?: Record<string, CondEvidence>;
  // 點開店家時才向 Google 取得
  details?: StoreDetails;
  // 示範店家（虛構）與合作店家（地圖上有人偶）
  demo?: boolean;
  sponsored?: boolean;
  intro?: string;
}

// 商城：外連到其他平台的商城（網址在 Vercel 環境變數 NEXT_PUBLIC_SHOP_URL 設定）
const SHOP_URL = process.env.NEXT_PUBLIC_SHOP_URL || '';
const DEMO_AREA_NAME = { daan: '台北市大安區', hsinchu: '新竹市' } as const;

// 快速分類：搜尋詞與 AI 對話共用同一套服務類別（src/lib/service-categories.ts）
// 按鈕上用兩個字（full 給螢幕報讀和滑鼠提示）
const QUICK_FILTERS: { icon: string; label: string; full: string; category: ServiceCategoryKey }[] = [
  { icon: '🏥', label: '醫院', full: '動物醫院', category: 'vet' },
  { icon: '🏨', label: '寄宿', full: '寵物寄宿', category: 'boarding' },
  { icon: '✂️', label: '美容', full: '美容洗澡', category: 'grooming' },
  { icon: '☕', label: '餐廳', full: '友善餐廳', category: 'pet_friendly_dining' },
  { icon: '🕊️', label: '善終', full: '寵物善終', category: 'memorial' },
];

// 卡片取搜尋點附近多遠的店：附近 3 公里；指定區域 5 公里；只給縣市時放寬到 15 公里
const SCOPE_RADIUS_KM = { near: 3, area: 5, broad: 15 } as const;
type SearchScope = keyof typeof SCOPE_RADIUS_KM;
interface SearchOptions { category?: ServiceCategoryKey | null; openNow?: boolean; scope?: SearchScope; fallbackKeyword?: string | null; keepChatOpen?: boolean }

const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const R = 6371; 
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
            Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)); 
  return R * c;
};

const calculateAge = (birthday: string) => {
  if (!birthday) return '未知年齡';
  const birthDate = new Date(birthday);
  const today = new Date();
  let ageYears = today.getFullYear() - birthDate.getFullYear();
  let ageMonths = today.getMonth() - birthDate.getMonth();
  
  if (ageMonths < 0 || (ageMonths === 0 && today.getDate() < birthDate.getDate())) {
    ageYears--;
    ageMonths += 12;
  }
  
  if (ageYears < 0) return '尚未出生';
  if (ageYears === 0) return `${ageMonths} 個月`;
  return `${ageYears} 歲${ageMonths > 0 ? ` ${ageMonths} 個月` : ''}`;
};

// 左下角附近店家版位數量（日後的廣告版位）
const FEATURED_SLOT_COUNT = 3;

// 今天（台灣時間）的營業時間。Google 的 weekdayDescriptions 以星期一為第一筆；
// 用台灣時區判斷星期幾，避免使用者裝置在其他時區時顯示成前一天或後一天。
const TW_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const todayHours = (weekdayHours: string[]): string | null => {
  if (weekdayHours.length !== 7) return null;
  const day = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Asia/Taipei' }).format(new Date());
  const idx = TW_WEEKDAYS.indexOf(day);
  return idx >= 0 ? weekdayHours[idx] : null;
};

// 撥號連結：保留數字與 +，分機符號轉成撥號暫停（逗號）
const telHref = (phone: string) =>
  'tel:' + phone.replace(/(#|ext\.?|分機)/gi, ',').replace(/[^0-9+,]/g, '');

// Google 規定的文字標示：不可翻譯、不可換行、不可改大小寫；字色 #5E5E5E、12–16px、Roboto 400
const GoogleMapsAttribution = () => (
  <span
    translate="no"
    style={{ fontFamily: 'Roboto, Arial, sans-serif', fontWeight: 400, fontSize: 12, color: '#5E5E5E', whiteSpace: 'nowrap' }}
  >
    Google Maps
  </span>
);

// 未登入時，寵物檔案暫存在這台裝置的瀏覽器；登入後會搬進帳號
const GUEST_PET_KEY = 'pawink.guestPet.v1';
const readGuestPet = (): PetProfile | null => {
  try {
    const raw = window.localStorage.getItem(GUEST_PET_KEY);
    // 舊的暫存沒有週期欄位：補成空字串（依預設週期推估）
    return raw ? ({ medIntervalDays: '', vaccineIntervalDays: '', allergies: '', chipNumber: '', neutered: '', checkupLastDate: '', adoptedAt: '', ...JSON.parse(raw) } as PetProfile) : null;
  } catch {
    return null;
  }
};
const writeGuestPet = (p: PetProfile | null) => {
  try {
    if (p) window.localStorage.setItem(GUEST_PET_KEY, JSON.stringify(p));
    else window.localStorage.removeItem(GUEST_PET_KEY);
  } catch {
    // 瀏覽器不允許儲存時（例如無痕模式），只在本次瀏覽中保留
  }
};

const PROVIDER_LABEL: Record<string, string> = { line: '使用 LINE 登入', google: '使用 Google 登入' };

export default function FullMapAIPortal() {
  // 登入者的點數（存在資料庫）；未登入為 null，不顯示
  const [coins, setCoins] = useState<number | null>(null);
  // 確認中的點數（飼主回報後 7 天才入帳）
  const [pendingCoins, setPendingCoins] = useState(0);
  // 30 天內會到期的點數（第 3 批）
  const [expiringCoins, setExpiringCoins] = useState<{ amount: number; date: string | null }>({ amount: 0, date: null });
  const [shopOpen, setShopOpen] = useState(false);
  const [shopTab, setShopTab] = useState<'use' | 'toy' | 'wear' | undefined>(undefined);
  // 新的搜尋結果出來時，卡片列捲回最左邊（不然會停在上一次滑到的位置，第一張被切掉）
  const cardRowRef = useRef<HTMLDivElement>(null);
  const [petRefresh, setPetRefresh] = useState(0);
  // 預設收起，避免手機先閃出對話框；桌面版掛載後再展開
  const [isAiBoxMinimized, setIsAiBoxMinimized] = useState(true);
  // 按往下箭頭收起時 把鍵盤焦點交給「喚醒 AI」按鈕 免得焦點掉回頁面最上面
  const wakeBtnRef = useRef<HTMLButtonElement>(null);
  const focusWakeRef = useRef(false);
  useEffect(() => {
    if (isAiBoxMinimized && focusWakeRef.current) { focusWakeRef.current = false; wakeBtnRef.current?.focus(); }
  }, [isAiBoxMinimized]);
  // 桌機預設開一個小對話框；飼主開始對話或按放大才變大
  const [isAiCompact, setIsAiCompact] = useState(true);
  // 手機搜尋後對話框會收起讓出地圖；把 AI 這次的提醒留在按鈕旁，避免看不到（例如誤食時的處置）
  const [aiPeek, setAiPeek] = useState<string | null>(null);
  const [hasOpenedAi, setHasOpenedAi] = useState(false);
  const [locationStatus, setLocationStatus] = useState<'idle' | 'loading' | 'success' | 'denied' | 'error'>('idle');

  const [isListening, setIsListening] = useState(false);

  const [petProfile, setPetProfile] = useState<PetProfile>({
    name: '小黃',
    type: 'dog',
    breed: '柴犬',
    birthday: '2023-04-15',
    weight: '10.5 kg',
    notes: '個性稍緊張抗拒關籠，對雞肉過敏',
    medBrand: '全能狗S',
    medLastDate: '2026-07-16',
    vaccineName: '十合一疫苗',
    vaccineLastDate: '2025-08-20',
    medIntervalDays: '',
    vaccineIntervalDays: '',
    allergies: '',
    chipNumber: '',
    neutered: '',
    checkupLastDate: '',
    adoptedAt: '',
  });
  const [isPetModalOpen, setIsPetModalOpen] = useState(false);
  // 健康任務能不能領點（登入且已存進帳號的毛孩才有）
  const [healthTasks, setHealthTasks] = useState<HealthTaskState | null>(null);
  const [rewardedFields, setRewardedFields] = useState<string[]>([]);
  const [taskBusy, setTaskBusy] = useState<HealthTaskKey | null>(null);
  const [taskDates, setTaskDates] = useState<Partial<Record<HealthTaskKey, string>>>({});
  const [weightInput, setWeightInput] = useState('');
  // 今天的生日／到家紀念日（登入後讀）
  const [celebrations, setCelebrations] = useState<Array<{ petId: string; petName: string; kind: 'birthday' | 'anniversary'; points: number; sku: string; claimed: boolean; years: number | null }>>([]);
  const [celebrateBusy, setCelebrateBusy] = useState(false);
  const [tempProfile, setPetTempProfile] = useState<PetProfile>(petProfile);

  // ---- 帳號與寵物檔案存檔 ----
  const { data: session, status: authStatus } = useSession();
  // 今天還能賺點數的地方（簽到 每日任務 回報） 用來畫小紅點
  const [rewards, setRewards] = useState<RewardState | null>(null);
  const refreshPoints = () =>
    fetch('/api/me').then(r => r.json()).then(j => { setCoins(typeof j.points === 'number' ? j.points : null); setPendingCoins(j.pending || 0); if (j.expiring) setExpiringCoins(j.expiring); setRewards(j.rewards || null); }).catch(() => {});
  useEffect(() => {
    if (authStatus !== 'authenticated') { setCoins(null); setCelebrations([]); setRewards(null); return; }
    fetch('/api/celebrations').then(r => r.json()).then(j => setCelebrations(Array.isArray(j.items) ? j.items : [])).catch(() => {});
    refreshPoints();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authStatus]);
  const [petId, setPetId] = useState<string | null>(null);

  // 打開寵物檔案時 讀健康任務能不能領點
  const loadHealthTasks = (id: string) =>
    fetch(`/api/pets/${id}/health`).then(r => (r.ok ? r.json() : null)).then(j => {
      if (!j) return;
      setHealthTasks(j.eligiblePet ? j.tasks : null);
      setRewardedFields(j.rewardedFields || []);
    }).catch(() => {});
  // 登入就先讀（寵物卡要畫小紅點） 打開檔案時再讀一次最新的
  useEffect(() => {
    if (authStatus !== 'authenticated' || !petId) { setHealthTasks(null); setRewardedFields([]); return; }
    loadHealthTasks(petId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPetModalOpen, petId, authStatus]);
  const [authProviders, setAuthProviders] = useState<string[]>([]);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  // 避免同一次登入重複搬遷（例如開發模式下 effect 執行兩次）
  const migratingRef = useRef(false);

  useEffect(() => {
    fetch('/api/auth/enabled').then(r => r.json()).then(d => setAuthProviders(d.providers || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (authStatus === 'unauthenticated') {
      const guest = readGuestPet();
      if (guest) setPetProfile(guest);
      setPetId(null);
    }
    if (authStatus !== 'authenticated') return;

    // 登入後：讀帳號裡的寵物；帳號還沒有寵物、但這台裝置有暫存的，就搬進帳號
    (async () => {
      try {
        const res = await fetch('/api/pets');
        if (!res.ok) throw new Error(String(res.status));
        const { pets } = await res.json();
        const guest = readGuestPet();
        if (pets.length > 0) {
          const { id, ...profile } = pets[0];
          setPetProfile(profile);
          setPetId(id);
          // 帳號裡已經有寵物：這台裝置的暫存不自動合併，保留在裝置上並告知，避免使用者以為被覆蓋
          if (guest && guest.name !== profile.name) {
            showNotice(`已載入帳號裡的「${profile.name}」。這台裝置另外暫存了「${guest.name}」，沒有自動存進帳號。`);
          }
          return;
        }
        if (guest && !migratingRef.current) {
          migratingRef.current = true;
          const created = await fetch('/api/pets', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(guest),
          });
          if (created.ok) {
            const { pet } = await created.json();
            const { id, ...profile } = pet;
            setPetProfile(profile);
            setPetId(id);
            writeGuestPet(null);
            showNotice(`已把「${profile.name}」的檔案存進你的帳號`);
          }
        }
      } catch {
        showNotice('暫時無法讀取帳號裡的寵物檔案');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authStatus]);

  // 儲存寵物檔案：登入時存進帳號，未登入時暫存在這台裝置
  const persistPetProfile = async (profile: PetProfile) => {
    if (authStatus !== 'authenticated') {
      writeGuestPet(profile);
      showNotice(authProviders.length > 0 ? '已暫存在這台裝置。登入後即可存進帳號，換裝置也看得到。' : '已暫存在這台裝置。');
      return;
    }
    try {
      const res = await fetch(petId ? `/api/pets/${petId}` : '/api/pets', {
        method: petId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profile),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showNotice(data.error || '儲存失敗，請稍後再試');
        return;
      }
      setPetId(data.pet.id);
      if (data.reward?.earned > 0) {
        const names = PROFILE_REWARD_FIELDS.filter(f => data.reward.fields?.includes(f.key)).map(f => f.label).join(' ');
        showNotice(`已存進你的帳號 補齊了${names}`);
        setRewardedFields(r => Array.from(new Set([...r, ...(data.reward.fields || [])])));
        refreshPoints();
      } else {
        showNotice('已存進你的帳號');
      }
    } catch {
      showNotice('儲存失敗，請檢查網路後再試');
    }
  };

  const claimCelebration = async (petId: string, kind: 'birthday' | 'anniversary') => {
    if (celebrateBusy) return;
    setCelebrateBusy(true);
    try {
      const res = await fetch('/api/celebrations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ petId, kind }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { showNotice(j.error || '領不了 等一下再試'); return; }
      setCelebrations(list => list.map(c => (c.petId === petId && c.kind === kind ? { ...c, claimed: true } : c)));
      showNotice(`收到${kind === 'birthday' ? '生日派對帽' : '紀念日金領巾'} 到左邊的「服裝」幫牠穿上`);
      refreshPoints();
      setPetRefresh(n => n + 1);
    } catch {
      showNotice('網路不穩 等一下再試');
    } finally {
      setCelebrateBusy(false);
    }
  };

  // 健康任務打卡：寫進檔案 符合週期就發 P 幣
  const doHealthTask = async (task: HealthTaskKey) => {
    if (!petId || taskBusy) return;
    const date = taskDates[task] || todayTW();
    const body: Record<string, unknown> = { task, date };
    if (task === 'weight') {
      const n = Number((weightInput.match(/\d+(\.\d+)?/) || [''])[0]);
      if (!(n > 0 && n <= 150)) { showNotice('體重請填 0 到 150 公斤之間的數字'); return; }
      body.weightKg = n;
    }
    if (task === 'vaccine' && tempProfile.vaccineName) body.vaccineName = tempProfile.vaccineName;
    setTaskBusy(task);
    try {
      const res = await fetch(`/api/pets/${petId}/health`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { showNotice(j.error || '記錄失敗 等一下再試'); return; }
      // 只更新這次打卡改到的欄位 表單裡其他還沒存的修改不要被蓋掉
      const pick = (p: PetProfile): PetProfile => ({
        ...p,
        ...(task === 'med' ? { medLastDate: j.pet.medLastDate } : {}),
        ...(task === 'vaccine' ? { vaccineName: j.pet.vaccineName, vaccineLastDate: j.pet.vaccineLastDate } : {}),
        ...(task === 'checkup' ? { checkupLastDate: j.pet.checkupLastDate } : {}),
        ...(task === 'weight' ? { weight: j.pet.weight } : {}),
      });
      setPetTempProfile(pick);
      setPetProfile(pick);
      if (j.tasks) setHealthTasks(j.tasks);
      if (task === 'weight') setWeightInput('');
      setTaskDates(d => { const n = { ...d }; delete n[task]; return n; });
      const label = { med: '驅蟲', vaccine: '疫苗', checkup: '年度健檢', weight: '體重' }[task];
      if (j.earned > 0) { showNotice(`已記錄${label}`); refreshPoints(); }
      else if (j.corrected) showNotice(`已把上次${label}日期改成 ${String(date).replace(/-/g, '/')} 下次日期也跟著更新（更正日期不發點）`);
      else if (j.stale) showNotice(`已補記${label} 比現有紀錄舊 所以不更新下次日期 也不發點`);
      else showNotice(`已記錄${label}（這個週期的點數已經領過了）`);
    } catch {
      showNotice('記錄失敗 請檢查網路後再試');
    } finally {
      setTaskBusy(null);
    }
  };

  // ---- 小紅點：可以賺 P 幣的地方 做完就消失 ----
  // 健康任務：這個週期還能領點 而且驅蟲 疫苗 健檢已經到期 快到期或還沒填過（體重每月一次）
  const healthEarn = (task: HealthTaskKey, p: PetProfile) => {
    if (!healthTasks?.[task]?.canEarn) return false;
    if (task === 'weight') return true;
    const h = healthSchedule(p).find(x => x.key === task);
    return !h || h.status !== 'ok';
  };
  // 檔案完整度：這隻毛孩能領（前 3 隻）而且這一項還沒領過
  const profileEarn = (key: string) => healthTasks !== null && !rewardedFields.includes(key);
  const HEALTH_KEYS: HealthTaskKey[] = ['med', 'vaccine', 'checkup', 'weight'];
  // 回報：登入 今天回報點數還沒到上限 而且這家店我還有題目沒回答
  const reportEarn = (placeId: string) => authStatus === 'authenticated' && !!rewards && rewards.reportPointsLeft > 0
    && unansweredFor?.placeId === placeId && unansweredFor.n > 0;
  const petCardDot = authStatus === 'authenticated' && !!petId
    && (HEALTH_KEYS.some(t => healthEarn(t, petProfile)) || PROFILE_REWARD_FIELDS.some(f => profileEarn(f.key)));

  // 健康提醒每一項下面的打卡列：日期（或體重）＋記錄鈕 能領點時標出 +N P
  const renderTaskRow = (task: HealthTaskKey) => {
    if (authStatus !== 'authenticated' || !petId) return null;
    const st = healthTasks?.[task];
    const today = todayTW();
    const verb = { med: '今天投藥了', vaccine: '打完疫苗了', checkup: '做完健檢了', weight: '回報體重' }[task];
    return (
      <>
      <div className="mt-2 flex items-center gap-2">
        {task === 'weight' ? (
          <input
            type="text"
            inputMode="decimal"
            value={weightInput}
            onChange={e => setWeightInput(e.target.value)}
            placeholder="例如 10.5"
            aria-label="這次量到的體重（公斤）"
            className="w-24 bg-white border border-[#E8D4BC] rounded-lg px-2 py-1.5 text-xs font-bold text-[#42291C] outline-none"
          />
        ) : (
          <input
            type="date"
            value={taskDates[task] || today}
            max={today}
            onChange={e => setTaskDates(d => ({ ...d, [task]: e.target.value }))}
            aria-label={`${verb}的日期`}
            className="w-[132px] bg-white/80 border border-black/10 rounded-lg px-2 py-1 text-xs font-bold text-[#42291C] outline-none"
          />
        )}
        <button
          type="button"
          disabled={taskBusy !== null}
          onClick={() => doHealthTask(task)}
          className="relative flex-1 whitespace-nowrap rounded-lg bg-[#42291C] text-white text-xs font-black px-2 py-1.5 disabled:opacity-50 active:scale-95"
        >
          {taskBusy === task ? '記錄中…' : task === 'weight' ? '回報' : '記錄完成'}
          {st?.canEarn ? ` +${st.points} P` : ''}
          <EarnDot show={taskBusy !== task && healthEarn(task, tempProfile)} className="-top-1 -right-1" />
        </button>
      </div>
      {st && !st.canEarn && st.nextDate && (
        <p className="mt-1 text-[10px] font-bold opacity-70">這個週期的點數領過了 {st.nextDate.replace(/-/g, '/')} 後可再領</p>
      )}
      </>
    );
  };

  // grounding：AI 查證結果（Google 地圖／網路）。這類訊息只顯示，不送回給我們的 AI 當對話紀錄，
  // 避免把 Google 地圖內容拿去產生新內容（Google Maps Platform 條款 3.2.3(c)）
  const [messages, setMessages] = useState<Array<{ sender: 'ai' | 'user'; text: string; grounding?: GroundingResult | 'loading'; gid?: number; demoArticles?: ArticleView[]; storeIds?: string[]; reportSnap?: { rows: ReportRow[]; note: string | null } }>>([
    // 開場只留一句，加上一排範例，小對話框不用捲動就看得完
    { sender: 'ai', text: `想幫 ${petProfile.name} 找什麼？` }
  ]);
  
  // 毛孩名字變了（例如登入後讀到帳號裡的毛孩），開場那句跟著換
  useEffect(() => {
    setMessages(m => (m.length === 1 && m[0].sender === 'ai' ? [{ ...m[0], text: `想幫 ${petProfile.name} 找什麼？` }] : m));
  }, [petProfile.name]);
  const [inputQuery, setInputQuery] = useState('');
  const [stores, setStores] = useState<Store[]>([]);
  const [displayedStores, setDisplayedStores] = useState<Store[]>([]);
  // 條件逐項查證：這次 AI 找店的條件、查證進度，以及兩種證據（飼主回報、AI 查證）
  const [wantedConds, setWantedConds] = useState<string[]>([]);
  const [checkPending, setCheckPending] = useState(0); // 還在等幾個來源
  const allStoresRef = useRef<Store[]>([]);
  const lastCategoryRef = useRef<ServiceCategoryKey | null>(null); // 這次搜尋到的全部店家（卡片只放前幾家）
  const condEvidenceRef = useRef<{ reports: Record<string, Record<string, { verdict: string; yes: number; no: number }>> }>({ reports: {} });
  const cardIds = displayedStores.map(st => st.id).join(',');
  const firstCardIds = useRef('');
  useLayoutEffect(() => {
    // 只有換了一批店家才捲回去；在列表裡刪掉一張不用（畫面畫出來前就捲回，不會閃一下）
    const prev = firstCardIds.current.split(',');
    const now = cardIds.split(',');
    firstCardIds.current = cardIds;
    if (now[0] && !now.every(id => prev.includes(id))) cardRowRef.current?.scrollTo({ left: 0 });
  }, [cardIds]);
  // 左下角「附近店家」三個版位：開站時依使用者位置顯示最近的三家。
  // 之後要開放給店家刊登廣告時，從這裡換成付費店家（並加上「贊助」標示）。
  const [featuredStores, setFeaturedStores] = useState<Store[]>([]);
  // 上一次搜尋是否因結果太少而拿掉了家長指定的條件
  const lastSearchRelaxedRef = useRef(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isAiTyping, setIsAiTyping] = useState(false); 
  
  const [selectedDetailStore, setSelectedDetailStore] = useState<Store | null>(null);
  const [reportPrompt, setReportPrompt] = useState<{ store: VisitStore; stage: 'ask' | 'form'; retried?: boolean } | null>(null);
  const [reportsRefresh, setReportsRefresh] = useState(0);
  // 打開的店家我還有幾題沒回報（回報按鈕的小紅點）
  const [unansweredFor, setUnansweredFor] = useState<{ placeId: string; n: number } | null>(null);
  const reportPromptOpen = useRef(false);
  const reportDirty = useRef(false); // 視窗裡有送出回答，關窗後要更新店家卡
  useEffect(() => { reportPromptOpen.current = !!reportPrompt; }, [reportPrompt]);

  // 記下按過導航或通話的店家
  const rememberVisit = (store: Store) => {
    writeJson(VISIT_KEY, { id: store.id, name: store.name, primaryType: store.primaryType ?? null, lat: store.lat, lng: store.lng, locToken: store.locToken, at: Date.now() });
  };

  // 回到網站（或下次打開）時，問一次
  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible' || reportPromptOpen.current) return;
      const v = readJson<unknown>(VISIT_KEY);
      if (!isVisitStore(v)) { if (v) removeKey(VISIT_KEY); return; }
      const age = Date.now() - v.at;
      if (age > VISIT_MAX_AGE_MS) { removeKey(VISIT_KEY); return; }
      if (age < VISIT_MIN_AWAY_MS) return;
      removeKey(VISIT_KEY);
      const asked = readJson<Record<string, number>>(ASKED_KEY) || {};
      if (asked[v.id] && Date.now() - asked[v.id] < ASK_AGAIN_MS) return;
      // 只保留 30 天內的紀錄，避免越存越多
      const kept = Object.fromEntries(Object.entries(asked).filter(([, t]) => typeof t === 'number' && Date.now() - t < ASK_AGAIN_MS));
      writeJson(ASKED_KEY, { ...kept, [v.id]: Date.now() });
      const { at: _at, retried, ...store } = v;
      reportPromptOpen.current = true;
      setReportPrompt({ store, stage: 'ask', retried: !!retried });
    };
    check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('pageshow', check);
    window.addEventListener('focus', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('pageshow', check);
      window.removeEventListener('focus', check);
    };
  }, []);

  const openReportForm = (s: Store) => setReportPrompt({
    store: { id: s.id, name: s.name, primaryType: s.primaryType ?? null, lat: s.lat, lng: s.lng, locToken: s.locToken },
    stage: 'form',
  });

  const closeReportPrompt = () => {
    setReportPrompt(null);
    // 有回答：更新店家卡 也更新今天的任務狀態（回報一家店 回報點數上限）
    if (reportDirty.current) { reportDirty.current = false; setReportsRefresh(n => n + 1); if (authStatus === 'authenticated') refreshPoints(); }
  };
  // 「還沒去」：不算問過，之後回來再問一次（只再問一次）
  const notYetVisited = () => {
    const p = reportPrompt;
    if (p && !p.retried) {
      const asked = readJson<Record<string, number>>(ASKED_KEY) || {};
      delete asked[p.store.id];
      writeJson(ASKED_KEY, asked);
      writeJson(VISIT_KEY, { ...p.store, at: Date.now(), retried: true });
    }
    closeReportPrompt();
  };
  const [isDetailsLoading, setIsDetailsLoading] = useState(false);
  const [expandedReviews, setExpandedReviews] = useState<Set<number>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  // 年齡依「今天」計算，只在瀏覽器端算，避免伺服器預先產生的畫面日期不同造成 React hydration 錯誤
  const [hasMounted, setHasMounted] = useState(false);
  useEffect(() => {
    setHasMounted(true);
    // 手機上 AI 對話框會蓋住下半個畫面，維持收起；桌機預設開一個小對話框
    if (window.innerWidth >= 768) setIsAiBoxMinimized(false);

    // 手機鍵盤：iOS 開鍵盤時版面高度不變、只有可視區變小，要自己算出鍵盤高度，
    // 讓對話框貼在鍵盤上方（Android Chrome 由 viewport 的 interactive-widget 處理）
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let frame = 0;
    let lastKeyboard = 0;
    const syncViewport = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // iOS 開鍵盤時整頁會往上捲 offsetTop，所以要一併扣掉，對話框才會剛好貼在鍵盤上方。
        // Android 有 interactive-widget=resizes-content，innerHeight 會跟著縮，這裡自然算出 0，不會重複抬高。
        let keyboard = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
        if (keyboard < 4) keyboard = 0; // 網址列伸縮造成的小抖動不算鍵盤
        root.style.setProperty('--kb', `${Math.round(keyboard)}px`);
        root.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
        // 鍵盤剛打開：對話區變矮，捲到最新訊息，讓使用者打字時看得到上下文
        if (keyboard > 0 && lastKeyboard === 0) {
          const list = messagesEndRef.current?.parentElement;
          if (list) list.scrollTop = list.scrollHeight;
        }
        lastKeyboard = keyboard;
      });
    };
    // 鍵盤收起後 iOS 有時停在捲動過的位置，強制回到頂端並重新計算
    const onFocusOut = () => {
      setTimeout(() => {
        if (!(document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement)) {
          window.scrollTo(0, 0);
        }
        syncViewport();
      }, 120);
    };
    syncViewport();
    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      cancelAnimationFrame(frame);
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showNotice = (text: string) => {
    setNotice(text);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 4000);
  };
  const [isSheetExpanded, setIsSheetExpanded] = useState(false);

  const [lastKeyword, setLastKeyword] = useState('寵物');
  const [lastSearchMode, setLastSearchMode] = useState<'gps' | 'mapCenter'>('gps');
  const [showSearchHereBtn, setShowSearchHereBtn] = useState(false);
  // 問 AI 沒講地點時的搜尋中心：家長自己拖過地圖（用地圖中心）或上一句講過地名（沿用那裡）；
  // 都沒有就用定位。搜尋後地圖會自己移動 所以不能直接拿地圖中心當「家長在看的地方」
  const anchorRef = useRef<{ lat: number; lng: number } | 'map' | null>(null);
  // 頁首分類列：放不下時哪一邊還有按鈕（淡出提示） 滑鼠滾輪改成左右滑
  const chipsRef = useRef<HTMLDivElement>(null);
  const [chipsFade, setChipsFade] = useState({ l: false, r: false });
  useEffect(() => {
    const el = chipsRef.current;
    if (!el) return;
    const update = () => {
      const l = el.scrollLeft > 2;
      const r = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setChipsFade(f => (f.l === l && f.r === r ? f : { l, r }));
    };
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    el.addEventListener('scroll', update, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => { ro.disconnect(); el.removeEventListener('scroll', update); el.removeEventListener('wheel', onWheel); };
  }, []);
  // 分類列兩側的箭頭：放不下時按一下往左或往右捲
  const scrollChips = (dir: 1 | -1) => chipsRef.current?.scrollBy({
    left: dir * 180,
    behavior: typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  });
  const chipsMask = chipsFade.l || chipsFade.r
    ? `linear-gradient(to right, ${chipsFade.l ? 'transparent, black 40px' : 'black, black'}, ${chipsFade.r ? 'black calc(100% - 40px), transparent' : 'black'})`
    : undefined;
  
  const [userLocation, setUserLocation] = useState<{lat: number, lng: number} | null>(null);
  const [hasAutoSearched, setHasAutoSearched] = useState(false);
  
  const mapRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const [mapReady, setMapReady] = useState(false);
  const openStoreByIdRef = useRef<(id: string) => void>(() => {});
  const userMarkerRef = useRef<any>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.innerWidth < 768) {
      setIsAiBoxMinimized(true);
    }
  }, []);

  // viewport 設定統一在 layout.tsx（含鍵盤處理的 interactive-widget），這裡不再覆寫

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading, isAiTyping]);

  // 手機版對話框收起時捲動無效：重新打開時直接跳到最新訊息（例如點「看完整對話」）
  useEffect(() => {
    if (isAiBoxMinimized) return;
    const t = setTimeout(() => {
      const list = messagesEndRef.current?.parentElement;
      if (list) list.scrollTop = list.scrollHeight;
    }, 80);
    return () => clearTimeout(t);
  }, [isAiBoxMinimized]);

  useEffect(() => {
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '';

    const initGoogleMap = () => {
      const google = (window as any).google;
      if (!google || !google.maps || mapRef.current) return;

      const map = new google.maps.Map(document.getElementById('full-map') as HTMLElement, {
        center: { lat: 25.0330, lng: 121.5434 },
        zoom: 15,
        disableDefaultUI: true, 
        zoomControl: false,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
        clickableIcons: false,
        // 黏土風暖米色地圖：讓柴犬 圖釘 奶油色面板跟底圖融在一起
        styles: [
          { featureType: "poi", stylers: [{ visibility: "off" }] },
          { featureType: "transit", stylers: [{ visibility: "off" }] },
          { elementType: "geometry", stylers: [{ color: "#F8F3EB" }] },
          { featureType: "landscape.man_made", elementType: "geometry", stylers: [{ color: "#EFE6DA" }] },
          { featureType: "road", elementType: "geometry.fill", stylers: [{ color: "#FFFDF8" }] },
          { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#E3D3BF" }] },
          { featureType: "road.arterial", elementType: "geometry.fill", stylers: [{ color: "#F6E9D6" }] },
          { featureType: "road.highway", elementType: "geometry.fill", stylers: [{ color: "#EAD4B6" }] },
          { featureType: "road.highway", elementType: "geometry.stroke", stylers: [{ color: "#DDBB92" }] },
          { featureType: "water", elementType: "geometry", stylers: [{ color: "#C9E4EA" }] },
          { featureType: "landscape.natural", elementType: "geometry", stylers: [{ color: "#EEF0DF" }] },
          { elementType: "labels.text.fill", stylers: [{ color: "#604D41" }] },
          { elementType: "labels.text.stroke", stylers: [{ color: "#FFFDF8" }, { weight: 3 }] },
          { featureType: "administrative", elementType: "labels.text.fill", stylers: [{ color: "#42291C" }] },
          { featureType: "road", elementType: "labels.icon", stylers: [{ visibility: "off" }] }
        ]
      });

      mapRef.current = map;
      setMapReady(true);

      map.addListener('dragend', () => { setShowSearchHereBtn(true); anchorRef.current = 'map'; });
      map.addListener('zoom_changed', () => setShowSearchHereBtn(true));

      if ('geolocation' in navigator) {
        setLocationStatus('loading');
        navigator.geolocation.getCurrentPosition(
          (position) => {
            setLocationStatus('success');
            const lat = position.coords.latitude;
            const lng = position.coords.longitude;
            setUserLocation({ lat, lng });

            if (userMarkerRef.current) userMarkerRef.current.setMap(null);
            
            class UserLocationOverlay extends google.maps.OverlayView {
              private position: any;
              private div: HTMLElement | null;

              constructor(pos: any, m: any) {
                super();
                this.position = pos;
                this.div = null;
                this.setMap(m);
              }

              onAdd() {
                this.div = document.createElement('div');
                this.div.style.position = 'absolute';
                this.div.style.transform = 'translate(-50%, -50%)'; 
                this.div.innerHTML = `
                  <div class="relative flex items-center justify-center w-8 h-8 cursor-pointer">
                    <span class="absolute inline-flex w-full h-full rounded-full opacity-60 animate-ping bg-amber-500"></span>
                    <span class="relative inline-flex w-4 h-4 text-[#42291C] rounded-full bg-[#F6B55F] border-[2.5px] border-white shadow-[0_0_12px_rgba(184,135,70,0.5)]"></span>
                  </div>
                `;
                const panes = this.getPanes();
                panes.overlayImage.appendChild(this.div);
              }

              draw() {
                const overlayProjection = this.getProjection();
                const pos = overlayProjection.fromLatLngToDivPixel(this.position);
                if (this.div) {
                  this.div.style.left = pos.x + 'px';
                  this.div.style.top = pos.y + 'px';
                }
              }

              onRemove() {
                if (this.div && this.div.parentNode) {
                  this.div.parentNode.removeChild(this.div);
                  this.div = null;
                }
              }
            }

            userMarkerRef.current = new UserLocationOverlay(new google.maps.LatLng(lat, lng), map);
            
            // 🌟 修正點：使用 Google Maps 標準語法進行平移與縮放
            map.panTo({ lat, lng });
            map.setZoom(15);

            searchGooglePlaces('寵物', 'gps', lat, lng, false);
          },
          (error) => {
            setLocationStatus(error.code === error.PERMISSION_DENIED ? 'denied' : 'error');
            searchGooglePlaces('寵物', 'gps', 25.0330, 121.5434, false);
          },
          { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
        );
      } else {
        setLocationStatus('error');
        searchGooglePlaces('寵物', 'gps', 25.0330, 121.5434, false);
      }
    };

    if ((window as any).google && (window as any).google.maps) {
      initGoogleMap();
    } else {
      const script = document.createElement('script');
      script.id = 'google-maps-js';
      script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=geometry`;
      script.async = true;
      script.onload = () => initGoogleMap();
      document.body.appendChild(script);
    }
  }, []);

  useEffect(() => {
    if (userLocation && !hasAutoSearched) {
      setHasAutoSearched(true);
      searchGooglePlaces('寵物', 'gps', userLocation.lat, userLocation.lng, false);
    }
  }, [userLocation, hasAutoSearched]);

  useEffect(() => {
    const google = (window as any).google;
    if (!google || !google.maps || !mapRef.current) return;

    markersRef.current.forEach(m => m.setMap(null));
    markersRef.current = [];

    stores.forEach(store => {
      const isSelected = selectedDetailStore?.id === store.id
        || displayedStores.some(ds => ds.id === store.id)
        || (displayedStores.length === 0 && featuredStores.some(fs => fs.id === store.id));
      
      const pinColor = isSelected ? '#F4A18F' : '#F6B55F';
      const scale = isSelected ? 1.2 : 1.0;
      const width = 36 * scale;
      const height = 44 * scale;

      const innerContent = isSelected 
        ? `<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill="#5A3417" stroke="#5A3417" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
        : `<path d="M12 2a3 3 0 0 0-3 3v1a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3ZM19 8a2 2 0 0 0-2 2v1a2 2 0 0 0 4 0v-1a2 2 0 0 0-2-2ZM5 8a2 2 0 0 0-2 2v1a2 2 0 0 0 4 0v-1a2 2 0 0 0-2-2ZM12 10a6 6 0 0 0-6 6v3a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-3a6 6 0 0 0-6-6Z" fill="none" stroke="#5A3417" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;

      const fullSvg = `
        <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 36 44">
          <path d="M18 42 L 11 30 A 14 14 0 1 1 25 30 Z" fill="${pinColor}" stroke="#FFFDF8" stroke-width="2.5"/>
          <path d="M18 42 L 11 30 A 14 14 0 1 1 25 30 Z" fill="none" stroke="#814819" stroke-opacity=".25" stroke-width="1"/>
          <ellipse cx="13" cy="10" rx="5" ry="3" fill="#FFFFFF" fill-opacity=".45"/>
          <g transform="translate(6, 4)">
            ${innerContent}
          </g>
        </svg>
      `;

      const markerIcon = {
        url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(fullSvg.trim())}`,
        scaledSize: new google.maps.Size(width, height),
        anchor: new google.maps.Point(width / 2, height)
      };

      const marker = new google.maps.Marker({
        position: { lat: store.lat, lng: store.lng },
        map: mapRef.current,
        icon: markerIcon,
        title: store.name,
        zIndex: isSelected ? 1000 : 1
      });

      marker.addListener('click', () => {
        setDisplayedStores([store]); 
        mapRef.current.panTo({ lat: store.lat, lng: store.lng });
      });

      markersRef.current.push(marker);
    });

    if (displayedStores.length > 0 && !selectedDetailStore && lastSearchMode !== 'mapCenter') {
      if (displayedStores.length === 1) {
        mapRef.current.panTo({ lat: displayedStores[0].lat, lng: displayedStores[0].lng });
      } else {
        const bounds = new google.maps.LatLngBounds();
        displayedStores.forEach(s => bounds.extend({ lat: s.lat, lng: s.lng }));
        mapRef.current.fitBounds(bounds, { bottom: 140, top: 100, left: 20, right: 20 });
      }
    }
  }, [stores, displayedStores, featuredStores, selectedDetailStore, lastSearchMode]);

  // 只有家長用語音提問時才唸出回覆；打字時不出聲，避免在公共場合突然發出聲音
  const voiceReplyRef = useRef(false);
  const speakText = (text: string) => {
    if (!voiceReplyRef.current) return;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const cleanText = text.replace(/[*#]/g, '');
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = 'zh-TW';
      utterance.rate = 1.05;
      window.speechSynthesis.speak(utterance);
    }
  };

  const toggleListening = () => {
    if (isListening) return;

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('抱歉，您的瀏覽器不支援語音辨識功能。建議使用 Chrome 瀏覽器。');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'zh-TW';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setIsListening(true);
      if ('speechSynthesis' in window) window.speechSynthesis.cancel(); 
    };

    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      setInputQuery(transcript);
      voiceReplyRef.current = true;
      handleSendMessage(transcript, true);
    };

    recognition.onerror = (event: any) => {
      console.error('語音辨識錯誤', event.error);
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognition.start();
  };

  // Google 地點搜尋的一筆結果 → 地圖上的店家（全部是 Google 的真實資料；評論、營業時間等點開店家時才補上）
  const placeToStore = (place: any, fromLat: number, fromLng: number): Store => {
    const defaultImg = petProfile.type === 'dog'
      ? 'https://images.unsplash.com/photo-1548199973-03cce0bbc87b?auto=format&fit=crop&w=600&q=80'
      : 'https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?auto=format&fit=crop&w=600&q=80';
    const lat = place.geometry.location.lat;
    const lng = place.geometry.location.lng;
    const distanceKm = calculateDistance(fromLat, fromLng, lat, lng); // 離搜尋中心多遠：用來挑卡片
    // 卡片上顯示的距離：在家長附近搜尋時一律從家長的位置算（搜尋中心移動也不會變）；
    // 搜別的地方（離家長 5 公里以上）就顯示離搜尋中心多遠 才不會出現排序看起來亂掉
    const nearMe = !!userLocation && calculateDistance(userLocation.lat, userLocation.lng, fromLat, fromLng) < 5;
    const shownKm = nearMe ? calculateDistance(userLocation!.lat, userLocation!.lng, lat, lng) : distanceKm;
    return {
      id: place.place_id,
      name: place.name || '寵物服務',
      lat, lng,
      rating: typeof place.rating === 'number' ? place.rating : null,
      reviewsCount: typeof place.user_ratings_total === 'number' ? place.user_ratings_total : null,
      address: place.formatted_address || '地址資訊未提供',
      photoUrl: place.photoUrl || defaultImg,
      photoAttributions: Array.isArray(place.photoAttributions) ? place.photoAttributions : [],
      detailsToken: place.detailsToken || '',
      primaryType: typeof place.primaryType === 'string' ? place.primaryType : null,
      locToken: typeof place.locToken === 'string' ? place.locToken : undefined,
      distanceKm,
      distanceText: shownKm < 1 ? `${Math.round(shownKm * 1000)}m` : `${shownKm.toFixed(1)}km`,
    };
  };

  // 示範店家 → 地圖上的店家（沒有 Google 資料：照片用類別圖 詳細資料直接帶上）
  const demoToStore = (d: DemoStore, fromLat: number, fromLng: number): Store => {
    const distanceKm = calculateDistance(fromLat, fromLng, d.lat, d.lng);
    const nearMe = !!userLocation && calculateDistance(userLocation.lat, userLocation.lng, fromLat, fromLng) < 5;
    const shownKm = nearMe ? calculateDistance(userLocation!.lat, userLocation!.lng, d.lat, d.lng) : distanceKm;
    return {
      id: d.id, name: d.name, lat: d.lat, lng: d.lng, rating: null, reviewsCount: null,
      address: `${DEMO_AREA_NAME[d.area]}（示範店家 非真實地址）`,
      photoUrl: demoPhoto(d), photoAttributions: [], detailsToken: '', primaryType: d.primaryType,
      distanceKm, distanceText: shownKm < 1 ? `${Math.round(shownKm * 1000)}m` : `${shownKm.toFixed(1)}km`,
      demo: true, sponsored: !!d.sponsor, intro: d.intro,
      details: { phone: null, website: null, googleMapsUri: null, openNow: null, weekdayHours: Array(7).fill(d.hours), editorialSummary: d.intro, reviews: [] },
    };
  };
  const toArticleView = (a: DemoArticle): ArticleView => ({
    id: a.id, title: a.title, source: a.source, date: a.date, summary: a.summary,
    stores: a.storeIds.map(id => ({ id, name: demoStoreById(id)?.name || '' })).filter(x => x.name),
  });
  // 對話或文章裡點店名：在目前的店家裡找 找不到的示範店家就補上
  const openStoreById = (id: string) => {
    const found = allStoresRef.current.find(st => st.id === id) || displayedStores.find(st => st.id === id);
    if (found) { openDetailModal(found); return; }
    const d = demoStoreById(id);
    if (!d) return;
    const c = mapRef.current?.getCenter?.();
    const from = userLocation || (c ? { lat: c.lat(), lng: c.lng() } : { lat: d.lat, lng: d.lng });
    const st = demoToStore(d, from.lat, from.lng);
    // 有條件時順便帶上示範回報的逐條件結果（店家頁的「你的條件」）
    if (wantedConds.length) {
      const keys = wantedConds.map(questionOf).filter((k): k is string => !!k);
      const rep = demoBatch([st.id], keys)[st.id] || {};
      st.checks = Object.fromEntries(wantedConds.map(c => {
        const r = rep[questionOf(c) || ''];
        const status: CondStatus = !r || r.verdict === 'insufficient' ? 'unknown' : r.verdict;
        return [c, { status, sources: r ? [{ kind: 'report' as const, label: `飼主回報：是 ${r.yes}・否 ${r.no}` }] : [] }];
      }));
    }
    allStoresRef.current = [...allStoresRef.current, st];
    setStores(prev => [...prev.filter(x => x.id !== st.id), st]);
    openDetailModal(st);
  };
  openStoreByIdRef.current = openStoreById;

  // 毛孩散步會去的地方：卡片上的店＋合作店家人偶（同一家只放一次）
  const companionStores = React.useMemo(() => {
    const sponsors = demoSponsors();
    const list: { lat: number; lng: number; name: string; npcId?: string }[] = displayedStores.map(st => ({ lat: st.lat, lng: st.lng, name: st.name, ...(st.sponsored ? { npcId: st.id } : {}) }));
    for (const d of sponsors) if (!displayedStores.some(st => st.id === d.id)) list.push({ lat: d.lat, lng: d.lng, name: d.name, npcId: d.id });
    return list;
  }, [displayedStores]);

  // 人偶圍裙顏色依店家類型
  const npcKindOf = (cats: ServiceCategoryKey[]): NpcKind | undefined =>
    cats.some(c => c === 'boarding' || c === 'daycare') ? 'boarding'
      : cats.some(c => c === 'vet' || c === 'emergency_vet' || c === 'exotic_vet') ? 'vet'
      : cats.includes('grooming') ? 'grooming'
      : cats.includes('pet_friendly_dining') ? 'dining' : undefined;

  // 合作店家人偶（目前只有示範資料裡的合作店家）：點人偶看介紹 毛孩散步經過會被摸頭
  useEffect(() => {
    if (!mapReady || !DEMO_ON || !mapRef.current) return;
    let alive = true;
    let layer: { destroy(): void } | null = null;
    import('@/components/npcLayer').then(({ createNpcLayer }) => {
      if (!alive || !mapRef.current) return;
      layer = createNpcLayer({
        map: mapRef.current,
        npcs: demoSponsors().map(d => ({ id: d.id, name: d.name, lat: d.lat, lng: d.lng, lines: d.sponsor!.lines, promo: d.sponsor!.promo, tag: '合作店家・示範', kind: npcKindOf(d.cats) })),
        onOpen: id => openStoreByIdRef.current(id),
      });
    });
    return () => { alive = false; layer?.destroy(); };
  }, [mapReady]);

  const searchGooglePlaces = async (
    keyword: string, 
    searchType: 'gps' | 'mapCenter' = 'gps',
    overrideLat: number | null = null,
    overrideLng: number | null = null,
    showCards: boolean = true,
    opts: SearchOptions = {}
  ) => {
    const scope: SearchScope = opts.scope || 'near';
    const radiusKm = SCOPE_RADIUS_KM[scope];
    setIsLoading(true);
    setShowSearchHereBtn(false);
    setLastKeyword(keyword);
    lastCategoryRef.current = opts.category ?? null; // 「搜尋此區域」沿用同一類別的清洗規則
    setLastSearchMode(searchType); 
    setSelectedDetailStore(null); 
    if (window.innerWidth < 768 && showCards && !opts.keepChatOpen) setIsAiBoxMinimized(true);
    lastSearchRelaxedRef.current = false;
    // 新的搜尋：先清掉上一次的條件查證（AI 找店會在搜尋完再設定這次的條件）
    setWantedConds([]);
    setCheckPending(0);
    condEvidenceRef.current = { reports: {} };

    try {
      let searchLat = userLocation?.lat || 25.0330;
      let searchLng = userLocation?.lng || 121.5434;

      if (overrideLat !== null && overrideLng !== null) {
        searchLat = overrideLat;
        searchLng = overrideLng;
      } else if (searchType === 'mapCenter' && mapRef.current) {
        const center = mapRef.current.getCenter();
        searchLat = center.lat(); searchLng = center.lng();
      }

      if (mapRef.current && searchType !== 'mapCenter') {
        mapRef.current.panTo({ lat: searchLat, lng: searchLng });
        mapRef.current.setZoom(scope === 'broad' ? 12 : scope === 'area' ? 14 : 15);
      }

      const params = new URLSearchParams({ keyword, lat: String(searchLat), lng: String(searchLng), radius: String(radiusKm * 1000) });
      if (opts.category) params.set('category', opts.category);
      if (opts.openNow) params.set('openNow', '1');
      if (opts.fallbackKeyword) params.set('fallback', opts.fallbackKeyword);
      const res = await fetch(`/api/places?${params}`);
      if (!res.ok) throw new Error(`店家搜尋失敗（${res.status}）`);

      const data = await res.json();
      lastSearchRelaxedRef.current = data.relaxed === true;
      const googleStores: Store[] = (data.results || []).map((place: any) => placeToStore(place, searchLat, searchLng));
      // 示範店家：同類別、範圍內的（近的先）每兩家 Google 穿插一家示範 不打亂 Google 的順序
      const demoStores = demoStoresNear({ lat: searchLat, lng: searchLng }, radiusKm, opts.category).map(d => demoToStore(d, searchLat, searchLng));
      const allFetchedStores: Store[] = [];
      let gi = 0, di = 0;
      while (gi < googleStores.length || di < demoStores.length) {
        for (let k = 0; k < 2 && gi < googleStores.length; k++) allFetchedStores.push(googleStores[gi++]);
        if (di < demoStores.length) allFetchedStores.push(demoStores[di++]);
      }

      setStores(allFetchedStores);
      allStoresRef.current = allFetchedStores;
      // 卡片：搜尋點 3 公里內的店家依 Google 的相關性排序取前三家；
      // Google 的位置偏好不是硬性範圍，可能混入很遠的店，不足三家時用最近的補上
      const nearby = allFetchedStores.filter(st => (st.distanceKm ?? 0) <= radiusKm);
      const byDistance = [...allFetchedStores].sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
      const cards = [...nearby, ...byDistance.filter(st => !nearby.includes(st))].slice(0, 3);
      setDisplayedStores(showCards ? cards : []);
      // 開站與回到定位點的「寵物」搜尋：用距離最近的三家填滿附近店家版位
      if (!showCards && keyword === '寵物' && searchType === 'gps') {
        setFeaturedStores(byDistance.slice(0, FEATURED_SLOT_COUNT));
      }
      return allFetchedStores;
    } catch (error: any) {
      console.error(error);
      setStores([]);
      setDisplayedStores([]);
      showNotice('店家搜尋暫時無法使用，請稍後再試。');
      return null;
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendMessage = async (textToSend?: string, fromVoice = false) => {
    const text = textToSend || inputQuery;
    if (!text.trim()) return;
    voiceReplyRef.current = fromVoice;

    const newHistory = [...messages, { sender: 'user' as const, text }];
    setMessages(newHistory);
    setInputQuery('');
    setIsAiTyping(true);
    setIsAiCompact(false);

    try {
      const chatRes = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: text,
          petProfile: petProfile,
          userLocation: userLocation || null,
          // 目前地圖中心：家長沒說地區時，AI 用這裡推薦（不再反問在哪裡）
          mapCenter: (() => {
            const a = anchorRef.current;
            if (a && a !== 'map') return a;
            if (userLocation && !a) return null;
            const c = mapRef.current?.getCenter?.();
            return c ? { lat: c.lat(), lng: c.lng() } : null;
          })(),
          history: newHistory.slice(1).filter(m => !m.grounding).map(m => ({ 
            role: m.sender === 'ai' ? 'model' : 'user', 
            content: m.text 
          })),
          isEvaluationPhase: false
        })
      });

      const chatData = await chatRes.json();

      if (chatData.action === 'chat') {
        setMessages(prev => [...prev, { sender: 'ai', text: chatData.reply }]);
        speakText(chatData.reply); 
      } else if (chatData.action === 'search') {
        setMessages(prev => [...prev, { sender: 'ai', text: chatData.reply }]);
        if (window.innerWidth < 768) setAiPeek(chatData.reply || null);
        speakText(chatData.reply); 
        
        const finalKeyword = chatData.keyword || text;
        const targetLat = chatData.targetLocation?.lat || null;
        const targetLng = chatData.targetLocation?.lng || null;
        // 講了地名：記住這裡 下一句沒講地點時沿用
        if (chatData.namedArea && targetLat !== null && targetLng !== null) anchorRef.current = { lat: targetLat, lng: targetLng };

        const latestStores = await searchGooglePlaces(finalKeyword, 'gps', targetLat, targetLng, true, {
          category: chatData.category || null,
          openNow: chatData.openNow === true,
          scope: chatData.scope || 'near',
          fallbackKeyword: chatData.fallbackKeyword || null,
          keepChatOpen: chatData.medical === true,
        });

        if (latestStores === null) {
           const errMsg = '抱歉，店家搜尋暫時無法使用，請稍後再試一次。';
           setMessages(prev => [...prev, { sender: 'ai', text: errMsg }]);
           speakText(errMsg);
           setIsAiTyping(false);
           return;
        }

        if (latestStores.length === 0) {
           const noResultMsg = chatData.openNow
             ? '附近暫時找不到「目前營業中」的店家。如果情況緊急，建議直接打給最近的 24 小時動物醫院，或撥 1999 詢問。'
             : '這個地區附近暫時找不到相關的店家，可以換個地點或說得更具體一點。';
           setMessages(prev => [...prev, { sender: 'ai', text: noResultMsg }]);
           speakText(noResultMsg); 
           setIsAiTyping(false);
           return;
        }

        // 不再由 AI 判斷店家是否符合條件（Google 條款限制以地圖內容產生新內容）。
        // 卡片顯示 Google 依關鍵字相關性排序的前三家，點開可看 Google 上的原始資料與評論。
        const wants: string[] = Array.isArray(chatData.features) ? chatData.features : [];
        const wantNote = wants.length === 0 ? ''
          : lastSearchRelaxedRef.current
            ? `\n找不到標明「${wants.join('、')}」的店，先列出這一帶全部的店，請打電話問是否符合。`
            : `\n條件：${wants.join('、')}（店家是否符合，請點開看評論或打電話確認）`;
        const openNote = chatData.openNow === true ? '\n營業狀態來自 Google，實際以店家公告為準，出發前請先打電話。' : '';
        const doneMsg = `🔎 搜尋：${chatData.searchSummary || finalKeyword}${wantNote}${openNote}\n找到 ${latestStores.length} 家，已標在地圖上。點開卡片可看 Google 上的營業時間、電話與評論。`;
        setMessages(prev => [...prev, { sender: 'ai', text: doneMsg }]);

        // 條件逐項查證：飼主回報（自己的資料）＋ AI 查證，兩邊回來後各自重新標示與排序
        if (wants.length) {
          setWantedConds(wants);
          const willGround = !!chatData.grounding;
          setCheckPending(willGround ? 2 : 1);
          const keys = Array.from(new Set(wants.map(questionOf).filter((k): k is string => !!k)));
          (async () => {
            if (keys.length) {
              try {
                // 伺服器一次最多查 20 家：示範店家不送（在下面另外合併）
                const realIds = latestStores.map((x: Store) => x.id).filter((id: string) => !isDemoId(id)).slice(0, 20);
                const r = realIds.length ? await fetch('/api/place-reports/batch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ placeIds: realIds, keys }) }) : null;
                if (r?.ok) condEvidenceRef.current.reports = { ...((await r.json()).results || {}) };
              } catch {}
              // 示範店家的回報（示範資料）
              condEvidenceRef.current.reports = { ...(condEvidenceRef.current.reports || {}), ...demoBatch(latestStores.map((x: Store) => x.id), keys) };
            }
            setCheckPending(n => Math.max(0, n - 1));
            applyChecks(wants);
          })();
        }

        // AI 查證：店家已標上地圖後，再請 Google 地圖與網路資料補充（約 2 秒，失敗就略過）
        const gLat = targetLat ?? userLocation?.lat ?? null;
        const gLng = targetLng ?? userLocation?.lng ?? null;
        if (chatData.grounding && gLat !== null && gLng !== null) {
          // 沒講地點時 area 為 null：伺服器以目前位置查出所在的「縣市＋區」
          const area = chatData.grounding.area;
          const radiusKm = Math.max(5, Math.min(SCOPE_RADIUS_KM[(chatData.scope || 'near') as SearchScope] * 2, 15));
          void runGrounding(text, { ...chatData.grounding, area, radiusKm, category: chatData.category || null }, gLat, gLng);
        }
      }
    } catch (err) {
      const errorMsg = '請求發生錯誤，後端可能尚未準備好。';
      setMessages(prev => [...prev, { sender: 'ai', text: errorMsg }]);
      speakText(errorMsg);
    } finally {
      setIsAiTyping(false);
    }
  };

  const groundingSeq = useRef(0);
  const runGrounding = async (question: string, g: { need: string; features: string[]; area: string | null; radiusKm: number; category?: ServiceCategoryKey | null }, lat: number, lng: number) => {
    const gid = ++groundingSeq.current;
    setMessages(prev => [...prev, { sender: 'ai', text: '', grounding: 'loading', gid }]);
    let result: GroundingResult | null = null;
    try {
      const res = await fetch('/api/grounding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, need: g.need, features: g.features, area: g.area, radiusKm: g.radiusKm, lat, lng }),
      });
      if (res.ok) result = await res.json();
    } catch {}
    const ok = !!result && (!!result.maps || !!result.search);
    // 查證分三塊：Google 地圖、飼主回報、網路文章（含示範文章）其中一塊有東西就留著
    const condKeys = g.features.map(questionOf).filter((k): k is string => !!k);
    const arts = demoArticlesFor({ lat, lng }, g.radiusKm, g.category, condKeys).map(toArticleView);
    const keep = ok || arts.length > 0 || g.features.length > 0;
    const shown: GroundingResult = result && ok ? result : { maps: null, search: null };
    setMessages(prev => keep
      ? prev.map(m => (m.gid === gid ? { ...m, grounding: shown, demoArticles: arts, storeIds: allStoresRef.current.map(st => st.id) } : m))
      : prev.filter(m => m.gid !== gid));
    // 手機版搜尋後對話框會收起：用 AI 按鈕旁的提醒泡泡告訴家長查證好了
    if (ok && window.innerWidth < 768) setAiPeek('🔍 AI 查證好了：Google 地圖評論與網路上的飼主分享，點這裡看');
    if (gid !== groundingSeq.current) return; // 已經開始新的搜尋
    // AI 查證提到的店要出現在列表裡（兩邊是分開查的：列表是 Google 地點搜尋 AI 查證是 Gemini 自己挑店）
    // 只用 Google 地圖查證回傳的地點 ID（條款准許拿出來用）：不在列表的就查那個地點補進來
    // AI 回答的文字只在對話裡完整顯示 不拆開分析 也不拿來標「符合」（Gemini API 條款：不可修改 抽取或分析查證結果）
    const citedIds = result?.maps?.citedPlaceIds || [];
    const added = await findOffListStores(citedIds, g.radiusKm, lat, lng);
    if (gid !== groundingSeq.current) return;
    const seen = new Set(allStoresRef.current.map(st => st.id));
    const fresh = added.filter(st => (seen.has(st.id) ? false : (seen.add(st.id), true)));
    const cited = new Set(citedIds);
    const mark = (st: Store) => (cited.has(st.id) ? { ...st, aiMentioned: true } : st);
    allStoresRef.current = [...allStoresRef.current, ...fresh].map(mark);
    if (g.features.length) {
      // 有條件：卡片的逐條件標示只用飼主回報 AI 提到的店一起補進卡片
      setCheckPending(n => Math.max(0, n - 1));
      applyChecks(g.features);
    } else if (cited.size) {
      // 沒條件：AI 提到的店排到卡片最前面 卡片和對話說的是同一批店
      const all = allStoresRef.current;
      setStores(all);
      setDisplayedStores(prev => {
        const aiStores = all.filter(st => cited.has(st.id)).slice(0, 5);
        const rest = prev.filter(st => !cited.has(st.id));
        return [...aiStores, ...rest].slice(0, Math.max(5, prev.length));
      });
    }
  };

  // AI 查證（Google 地圖）引用到、但不在列表裡的地點：用地點 ID 查基本資料補進來（最多 5 家 太遠的不算）
  const findOffListStores = async (citedIds: string[], radiusKm: number, lat: number, lng: number): Promise<Store[]> => {
    const known = new Set(allStoresRef.current.map(st => st.id));
    const ids = Array.from(new Set(citedIds.filter(id => !known.has(id)))).slice(0, 5);
    if (!ids.length) return [];
    try {
      const res = await fetch('/api/places/by-ids', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) });
      if (!res.ok) return [];
      const list: any[] = (await res.json()).results || [];
      return list.map(x => placeToStore(x, lat, lng)).filter(st => (st.distanceKm ?? 0) <= radiusKm * 1.5);
    } catch {
      return [];
    }
  };

  // 依飼主回報算出每家店每個條件的狀態，再排序：全部符合 > 部分符合 > 未回報 > 說法不一 > 不符合；同級時 AI 查證提到的店在前
  const applyChecks = (conds: string[]) => {
    const ev = condEvidenceRef.current;
    const evaluate = (st: Store): Store => {
      const checks: Record<string, CondEvidence> = {};
      for (const c of conds) {
        const statuses: CondStatus[] = [];
        const sources: CondEvidence['sources'] = [];
        const key = questionOf(c);
        const rep = key ? ev.reports[st.id]?.[key] : undefined;
        if (rep && rep.verdict !== 'insufficient') {
          statuses.push(rep.verdict === 'yes' ? 'yes' : rep.verdict === 'no' ? 'no' : 'mixed');
          sources.push({ kind: 'report', label: `飼主回報：是 ${rep.yes}・否 ${rep.no}` });
        }
        checks[c] = { status: mergeStatus(statuses), sources };
      }
      return { ...st, checks };
    };
    const rank = (st: Store) => rankOf(conds.map(c => st.checks?.[c]?.status || 'unknown'));
    // 卡片原本只放前三家：搜尋結果裡其他「有證據符合」的店也補進卡片（最多 5 張）
    const all = allStoresRef.current.map(evaluate);
    setStores(all);
    setDisplayedStores(prev => {
      const shown = prev.map(st => all.find(a => a.id === st.id) || evaluate(st));
      const extra = all.filter(a => !shown.some(x => x.id === a.id) && (rank(a) <= 1 || a.aiMentioned));
      const ai = (st: Store) => (st.aiMentioned ? 0 : 1);
      return [...shown, ...extra].map((st, i) => ({ st, i })).sort((a, b) => rank(a.st) - rank(b.st) || ai(a.st) - ai(b.st) || a.i - b.i).map(x => x.st).slice(0, Math.max(5, shown.length));
    });
  };

  // 查證第二塊：這次搜尋的店家裡 有飼主回報的條件（只列有回報的）
  // 回報都讀完（checkPending 歸零）就把結果存進那則訊息 之後換搜尋也不會改到舊的對話
  const lastGid = messages.reduce((g, m) => (m.gid && m.gid > g ? m.gid : g), 0);
  const reportViewFor = (ids: string[] | undefined): { rows: ReportRow[]; note: string | null } => {
    if (!wantedConds.length) return { rows: [], note: '這次沒有指定條件 點開店家可以看飼主回報' };
    const idSet = new Set(ids || []);
    const pool = [...displayedStores, ...stores].filter((st, i, arr) => idSet.has(st.id) && arr.findIndex(x => x.id === st.id) === i);
    if (checkPending > 0 && pool.every(st => !st.checks)) return { rows: [], note: '讀取飼主回報中…' };
    const rows: ReportRow[] = pool.map(st => ({
      id: st.id, name: st.name, demo: st.demo,
      chips: wantedConds.flatMap((c): ReportRow['chips'] => {
        const s = st.checks?.[c]?.status;
        return s === 'yes' ? [{ text: `✓ ${c}`, tone: 'yes' as const }] : s === 'no' ? [{ text: `✗ ${negOf(c)}`, tone: 'no' as const }] : s === 'mixed' ? [{ text: `⚠ ${c} 回報不一`, tone: 'mixed' as const }] : [];
      }),
    })).filter(r => r.chips.length).slice(0, 6);
    return { rows, note: `附近店家還沒有飼主回報 ${wantedConds.join('、')} 去過的話歡迎回報 +${POINTS_PER_REPORT}P` };
  };
  const lastMsg = messages.find(m => m.gid === lastGid);
  const liveReportView = lastMsg && !lastMsg.reportSnap ? reportViewFor(lastMsg.storeIds) : null;
  useEffect(() => {
    if (!lastMsg || lastMsg.reportSnap || !lastMsg.storeIds || checkPending > 0 || !liveReportView) return;
    const snap = liveReportView;
    setMessages(prev => prev.map(m => (m.gid === lastGid ? { ...m, reportSnap: snap } : m)));
  }, [lastGid, lastMsg?.storeIds, checkPending, stores]);

  const openDetailModal = async (store: Store) => {
    setSelectedDetailStore(store);
    setExpandedReviews(new Set());
    setIsSheetExpanded(false);
    if (window.innerWidth < 768) setIsAiBoxMinimized(true); 
    
    if (mapRef.current) {
      mapRef.current.panTo({ lat: store.lat, lng: store.lng });
    }

    // 還沒有詳細資料（例如從快速分類進來）時，點開才向 Google 取評論與營業時間
    if (!store.details) {
      setIsDetailsLoading(true);
      try {
        const res = await fetch(`/api/place-details?id=${encodeURIComponent(store.id)}&token=${encodeURIComponent(store.detailsToken)}`);
        if (!res.ok) throw new Error(String(res.status));
        const { details } = await res.json();
        const update = (st: Store) => (st.id === store.id ? { ...st, details } : st);
        setStores(prev => prev.map(update));
        setDisplayedStores(prev => prev.map(update));
        setSelectedDetailStore(prev => (prev && prev.id === store.id ? { ...prev, details } : prev));
      } catch {
        showNotice('店家詳細資料暫時無法取得。');
      } finally {
        setIsDetailsLoading(false);
      }
    }
  };

  const handleSavePetProfile = () => {
    setPetProfile(tempProfile);
    setIsPetModalOpen(false);
    persistPetProfile(tempProfile);
    
    // 下次日期和健康提醒區塊、AI 對話用同一套算法（src/lib/health.ts）
    const lines = healthSchedule(tempProfile).map((h: HealthItem) => {
      const icon = h.key === 'med' ? '💊' : h.key === 'vaccine' ? '💉' : '🩺';
      if (h.status === 'none') return `${icon} ${h.label}：還沒填上次日期`;
      const est = h.key === 'checkup' ? '（建議每年一次）' : h.estimated ? `（依預設週期每 ${h.intervalDays} 天推估）` : `（每 ${h.intervalDays} 天）`;
      return `${icon} ${h.product ? `「${h.product}」` : ''}${dueLabel(h)}${est}`;
    });
    const healthReport = `✨ ${tempProfile.name}的檔案已更新（${calculateAge(tempProfile.birthday)}）\n\n` +
                         lines.join('\n\n') +
                         `\n\n以上日期依你填的資料推算，實際請依獸醫建議。`;

    setMessages(prev => [...prev, { sender: 'ai', text: healthReport }]);
    speakText(`${tempProfile.name}的檔案已更新。`);
    searchGooglePlaces(lastKeyword, 'gps', null, null, false);
    
    if (isAiBoxMinimized) {
      setIsAiBoxMinimized(false);
      setHasOpenedAi(true);
    }
  };

  const handleReturnToLocation = () => {
    anchorRef.current = null; // 回到定位：之後問 AI 沒講地點就用定位
    const lat = userLocation?.lat || 25.0330;
    const lng = userLocation?.lng || 121.5434;
    if (mapRef.current) {
      mapRef.current.panTo({ lat, lng });
      mapRef.current.setZoom(15);
    }
  };

  const handleNavigate = () => {
    if (selectedDetailStore) {
      rememberVisit(selectedDetailStore);
      window.open(`https://www.google.com/maps/dir/?api=1&destination=${selectedDetailStore.lat},${selectedDetailStore.lng}`, '_blank');
    }
  };


  // 黏土風：不透明奶油底＋杏仁邊＋軟軟鼓鼓的立體陰影
  const glassmorphism = "bg-[#FFFDF8] ring-2 ring-[#E8D4BC] shadow-clay-soft";
  const hideScrollbarStyle = `
    .hide-scrollbar::-webkit-scrollbar { display: none; }
    .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
    .card-enter { animation: cardPop 0.5s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
    @keyframes cardPop {
      0% { opacity: 0; transform: translateY(20px) scale(0.95); }
      100% { opacity: 1; transform: translateY(0) scale(1); }
    }
  `;

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden font-sans bg-[#FAF6F0] text-[#3D2E24]">
      <style>{hideScrollbarStyle}</style>
      
      {/* 1. 全局地圖 */}
      <div id="full-map" className="absolute inset-0 z-0 h-full w-full"></div>

      {/* 2. 頂部 Header */}
      {/* 頁首三區：品牌｜找服務（分類底座）｜我的（簽到 P 幣 毛孩 帳號 底座） */}
      {/* 桌機：左邊這層用 md:contents 拆開 讓品牌 分類 我的成為頁首的三個直屬區塊 平均分開 */}
      <header className="absolute top-3 left-3 right-3 md:top-5 md:left-5 md:right-5 z-20 flex justify-between items-start md:gap-6 pointer-events-none">
        <div className="flex flex-col space-y-3 md:space-y-0 shrink-0 md:contents">
          
          {/* 品牌＋商城（商城外連到其他平台 固定放在標誌旁邊） */}
          <div className="flex items-center gap-1.5 md:gap-2 self-start shrink-0">
          <div className={`${glassmorphism} px-2.5 md:px-4 py-2 md:py-2.5 rounded-[22px] flex items-center space-x-1.5 md:space-x-3 pointer-events-auto self-start shrink-0 border border-[#E8D4BC]`}>
            <div className="w-7 h-7 md:w-9 md:h-9 relative flex items-center justify-center shrink-0">
              <svg viewBox="0 0 100 90" className="w-full h-full text-[#814819]" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M 32 18 C 18 18, 10 32, 10 50 C 10 66, 28 78, 50 86 C 72 78, 90 66, 90 50 C 90 32, 82 18, 68 18 C 56 18, 48 26, 50 36 L 50 36 C 52 26, 46 18, 32 18 Z" strokeWidth="4" />
                <path d="M 22 28 C 16 36, 16 46, 24 50" strokeWidth="3.5" />
                <path d="M 70 34 L 77 24 L 80 37" strokeWidth="3.5" fill="none" />
                <circle cx="34" cy="36" r="2" fill="#F6B55F" />
                <circle cx="68" cy="42" r="1.8" fill="#F6B55F" />
                <path d="M 50 64 C 44 56, 36 62, 50 74 C 64 62, 56 56, 50 64 Z" fill="#F6B55F" stroke="none" />
              </svg>
            </div>
            
            <span className="font-black text-[#42291C] tracking-tight text-[17px] md:text-xl leading-none whitespace-nowrap">
              Pawink
            </span>
          </div>
          {(() => {
            const cls = `${glassmorphism} pointer-events-auto flex items-center justify-center gap-1 h-11 min-w-[44px] w-11 md:w-auto md:h-[52px] md:pl-2.5 md:pr-3.5 rounded-[18px] md:rounded-[22px] border border-[#E8D4BC] text-[15px] font-black text-[#42291C] hover:bg-[#FFF5E6] hover:-translate-y-px active:translate-y-[2px] active:shadow-clay-pressed transition-all`;
            const icon = <span aria-hidden="true" className="text-[20px] md:text-[22px] leading-none">🛍️</span>;
            // 有網址才是外連 還沒設網址時是按鈕 點了提示即將開放
            return SHOP_URL ? (
              <a href={SHOP_URL} target="_blank" rel="noopener noreferrer" aria-label="商城（另開新分頁）" title="商城（另開新分頁）" className={cls}>
                {icon}
                <span className="hidden md:inline">商城</span>
                <ExternalLink className="hidden md:block w-3.5 h-3.5 text-[#814819]" aria-hidden="true" />
              </a>
            ) : (
              <button type="button" onClick={() => showNotice('商城即將開放')} aria-label="商城（即將開放）" title="商城（即將開放）" className={cls}>
                {icon}
                <span className="hidden md:inline">商城</span>
              </button>
            );
          })()}
          </div>

          {/* 找服務：分類按鈕放在同一條底座裡 放不下時在底座裡左右滑 */}
          <nav aria-label="服務分類" className="hidden md:flex md:items-center md:min-w-0 pointer-events-auto rounded-full bg-[#F3E3CF]/95 backdrop-blur-sm ring-1 ring-[#DCC3A5] shadow-[inset_0_2px_4px_rgb(112_68_30_/_10%),0_4px_12px_rgb(94_60_29_/_12%)] px-1 py-1">
            {(chipsFade.l || chipsFade.r) && (
              <button type="button" onClick={() => scrollChips(-1)} disabled={!chipsFade.l} aria-label="往左看更多分類" className="shrink-0 ml-0.5 w-8 h-8 rounded-full grid place-items-center bg-[#FFFDF8] ring-1 ring-[#DCC3A5] text-[#814819] shadow-clay-soft hover:bg-[#FFF5E6] active:translate-y-px disabled:opacity-0 disabled:pointer-events-none">
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
            {/* 放不下時在底座裡左右滑（滑鼠滾輪也可以） 哪一邊還有按鈕就淡出提示 */}
            <div
              ref={chipsRef}
              className="flex items-center gap-2 overflow-x-auto hide-scrollbar min-w-0 px-1.5 pt-1 pb-2.5 -mb-1.5"
              style={{ maskImage: chipsMask, WebkitMaskImage: chipsMask }}
            >
              {QUICK_FILTERS.map(filter => (
                <button
                  key={filter.label}
                  title={filter.full}
                  onClick={() => searchGooglePlaces(SERVICE_CATEGORIES[filter.category].query, showSearchHereBtn ? 'mapCenter' : 'gps', null, null, true, { category: filter.category })}
                  className={`${glassmorphism} flex items-center gap-1.5 pl-2 pr-3.5 h-10 rounded-full text-[15px] font-bold text-[#42291C] hover:bg-[#FFF5E6] hover:-translate-y-px active:translate-y-[2px] active:shadow-clay-pressed transition-all shrink-0`}
                >
                  <img src={`/icons/cat/${filter.category}.webp`} alt="" aria-hidden="true" className="w-8 h-8 object-contain" draggable={false} />
                  <span>{filter.label}<span className="sr-only">（{filter.full}）</span></span>
                </button>
              ))}
            </div>
            {(chipsFade.l || chipsFade.r) && (
              <button type="button" onClick={() => scrollChips(1)} disabled={!chipsFade.r} aria-label="往右看更多分類" className="shrink-0 mr-0.5 w-8 h-8 rounded-full grid place-items-center bg-[#FFFDF8] ring-1 ring-[#DCC3A5] text-[#814819] shadow-clay-soft hover:bg-[#FFF5E6] active:translate-y-px disabled:opacity-0 disabled:pointer-events-none">
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </nav>
        </div>

        {/* 我的：簽到 P 幣餘額（登入後）＋寵物生命檔案卡＋帳號 桌機放在同一個底座 */}
        <div className="flex items-center space-x-1 md:space-x-2 pointer-events-auto min-w-0 md:shrink-0 md:rounded-full md:bg-[#F3E3CF]/95 md:backdrop-blur-sm md:ring-1 md:ring-[#DCC3A5] md:shadow-[inset_0_2px_4px_rgb(112_68_30_/_10%),0_4px_12px_rgb(94_60_29_/_12%)] md:px-2 md:pt-2 md:pb-2.5">
          {coins !== null && rewards && (
            <DailyRewards
              rewards={rewards}
              onChange={n => { if (typeof n.points === 'number') setCoins(n.points); if (typeof n.pending === 'number') setPendingCoins(n.pending); if (n.rewards) setRewards(n.rewards); }}
            />
          )}
          {coins !== null && (
            <PointsPill coins={coins} pending={pendingCoins} expiring={expiringCoins} onOpenShop={() => { setShopTab(undefined); setShopOpen(true); }} />
          )}
          {/* 「每日任務 P 幣」和「毛孩 帳號」之間的分隔線 */}
          {coins !== null && <span aria-hidden="true" className="hidden md:block w-px h-7 bg-[#DCC3A5] shrink-0" />}
          <button 
            onClick={() => {
              setPetTempProfile(petProfile);
              setIsPetModalOpen(true);
            }}
            className={`${glassmorphism} hover:bg-[#F8ECDC] transition-all px-3 py-1.5 md:px-4 md:py-0 md:h-10 rounded-full flex items-center space-x-1.5 md:space-x-2 border border-[#E8D4BC] shadow-sm cursor-pointer group min-w-0 whitespace-nowrap relative after:absolute after:-inset-1 after:content-[''] md:after:hidden`}
          >
            <span className="hidden min-[400px]:inline text-lg leading-none" aria-hidden="true">{petProfile.type === 'dog' ? '🐶' : '🐱'}</span>
            <div className="flex flex-col text-left min-w-0 max-w-[96px] md:max-w-none">
              <span className="font-black text-xs md:text-sm text-[#42291C] group-hover:text-[#814819] leading-none mb-0.5 truncate">
                {petProfile.name}
              </span>
              <span className="text-[10px] text-[#73533E] font-bold leading-none mt-0.5 truncate">
                {petProfile.breed}{hasMounted ? ` • ${calculateAge(petProfile.birthday)}` : ''}
              </span>
            </div>
            <Edit3 className="hidden md:block w-3.5 h-3.5 text-[#814819] ml-1 opacity-70 group-hover:opacity-100" />
            <ChevronDown className="hidden min-[400px]:block md:hidden w-3 h-3 text-[#814819] shrink-0" aria-hidden="true" />
            <EarnDot show={petCardDot} label="毛孩檔案裡有可以領 P 幣的項目" />
          </button>

          {/* 帳號：已登入顯示頭像與登出；未登入且已設定登入方式時顯示登入 */}
          {(authStatus === 'authenticated' || authProviders.length > 0) && (
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setIsAccountMenuOpen(o => !o)}
                aria-haspopup="menu"
                aria-expanded={isAccountMenuOpen}
                className={`${glassmorphism} relative rounded-full flex items-center justify-center h-9 md:h-10 after:absolute after:-inset-1 after:content-[''] md:after:hidden ${authStatus === 'authenticated' ? 'w-9 md:w-10 p-0.5' : 'px-3 md:px-3.5 text-xs md:text-sm font-black text-[#42291C] hover:text-[#814819] whitespace-nowrap'}`}
              >
                {authStatus === 'authenticated'
                  ? (session?.user?.image
                      ? <img src={session.user.image} alt="我的帳號" referrerPolicy="no-referrer" className="w-full h-full rounded-full object-cover" />
                      : <span className="w-full h-full rounded-full bg-[#F8ECDC] flex items-center justify-center text-sm font-black text-[#814819]">{(session?.user?.name || '我').slice(0, 1)}</span>)
                  : <><LogIn className="w-4 h-4 mr-1" />登入</>}
              </button>
              {isAccountMenuOpen && (
                <div role="menu" className="absolute right-0 mt-2 w-56 bg-[#FFFDF8] rounded-2xl shadow-xl ring-1 ring-[#E8D4BC] p-2 z-50">
                  {authStatus === 'authenticated' ? (
                    <>
                      <div className="px-3 py-2 text-xs text-[#73533E]">
                        <div className="font-black text-[#42291C] text-sm truncate">{session?.user?.name || '已登入'}</div>
                        {session?.user?.email && <div className="truncate">{session.user.email}</div>}
                        {coins !== null && <div className="mt-1 font-black text-[#814819]">點數 {coins.toLocaleString()} P{pendingCoins > 0 && <span className="font-bold text-[#73533E]">（另有 {pendingCoins} P 確認中）</span>}</div>}
                      </div>
                      <button type="button" role="menuitem" onClick={() => signOut()} className="w-full flex items-center px-3 py-2.5 rounded-xl text-sm font-bold text-[#42291C] hover:bg-[#F8ECDC]">
                        <LogOut className="w-4 h-4 mr-2" />登出
                      </button>
                    </>
                  ) : (
                    <>
                      <p className="px-3 py-2 text-xs text-[#73533E]">登入後，毛孩檔案會存進帳號，換裝置也看得到。</p>
                      {authProviders.map(p => (
                        <button
                          key={p}
                          type="button"
                          role="menuitem"
                          onClick={() => signIn(p)}
                          className={`w-full mt-1 px-3 py-2.5 rounded-xl text-sm font-black ${p === 'line' ? 'bg-[#06C755] text-white hover:bg-[#05b34c]' : 'bg-white ring-1 ring-[#E8D4BC] text-[#42291C] hover:bg-[#F8ECDC]'}`}
                        >
                          {PROVIDER_LABEL[p] || p}
                        </button>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

        </div>
      </header>

      {/* 手機版快速分類（桌面版在頁首）。右側留空給定位按鈕 */}
      <nav aria-label="快速分類" className="md:hidden absolute top-[64px] left-0 right-16 z-20 pointer-events-auto">
        <div className="flex gap-2 overflow-x-auto hide-scrollbar px-3 pt-1 pb-3">
          {QUICK_FILTERS.map(filter => (
            <button
              key={filter.label}
              type="button"
              onClick={() => searchGooglePlaces(SERVICE_CATEGORIES[filter.category].query, showSearchHereBtn ? 'mapCenter' : 'gps', null, null, true, { category: filter.category })}
              className="shrink-0 flex items-center gap-1.5 bg-[#FFFDF8] ring-2 ring-[#E8D4BC] shadow-clay-soft rounded-full pl-1.5 pr-3 h-10 text-[13px] font-bold text-[#42291C] active:translate-y-[2px] active:shadow-clay-pressed"
            >
              <img src={`/icons/cat/${filter.category}.webp`} alt="" aria-hidden="true" className="w-7 h-7 object-contain" draggable={false} />{filter.label}<span className="sr-only">（{filter.full}）</span>
            </button>
          ))}
        </div>
      </nav>

      {/* 回到我的位置按鈕 */}
      <button 
        onClick={handleReturnToLocation}
        className="absolute top-[80px] right-3 md:top-24 md:right-5 z-20 bg-[#FFFDF8]/90 backdrop-blur-xl shadow-[0_8px_24px_rgba(56,49,45,0.12)] rounded-full p-3 text-[#42291C] hover:text-[#814819] transition-all ring-1 ring-[#E8D4BC] active:scale-95"
        title="回到我的位置"
      >
        <LocateFixed className="w-5 h-5 md:w-6 md:h-6" />
      </button>

      {/* 毛孩分身：直接站在地圖左下角，可以點、可以拖東西餵牠 */}
      {hasMounted && (
        <PetCompanion
          loggedIn={authStatus === 'authenticated'}
          guestName={petProfile.name || '毛孩'}
          hidden={!!selectedDetailStore || isPetModalOpen}
          hasCarousel={displayedStores.length > 0}
          carouselTall={wantedConds.length > 0 && displayedStores.length > 0}
          hasFeatured={featuredStores.length > 0 && displayedStores.length === 0}
          chatOpen={!isAiBoxMinimized}
          chatWide={!isAiCompact}
          onPoints={(p, pending) => { setCoins(p); setPendingCoins(pending); }}
          onLogin={() => signIn('google')}
          getMap={() => mapRef.current}
          stores={companionStores}
          walkHome={userLocation}
          onShop={tab => { setShopTab(tab); setShopOpen(true); }}
          refreshKey={petRefresh}
          care={rewards?.care ?? null}
          onRewards={r => setRewards(r)}
        />
      )}
      {/* 毛孩商店：從左邊工具列的「商店」打開 */}
      <PetShop
        open={shopOpen}
        initialTab={shopTab}
        onClose={() => setShopOpen(false)}
        onLogin={() => signIn('google')}
        onBought={(p, pending) => { setCoins(p); setPendingCoins(pending); setPetRefresh(n => n + 1); }}
      />

      {/* 生日／到家紀念日：當天登入領 P 幣＋限定裝扮 */}
      {celebrations.filter(c => !c.claimed).slice(0, 1).map(c => (
        <div key={`${c.petId}-${c.kind}`} role="status" className="absolute top-[160px] md:top-[150px] left-1/2 -translate-x-1/2 z-30 w-[calc(100%-32px)] max-w-[380px] pointer-events-auto animate-in fade-in slide-in-from-top-4">
          <div className="rounded-[22px] bg-[#FFFDF8]/95 backdrop-blur-xl ring-2 ring-[#E9C98B] shadow-[0_12px_32px_rgba(184,135,70,0.25)] px-4 py-3 flex items-center gap-3">
            <img src={`/pet/shop/${c.sku}.webp`} alt="" className="w-12 h-12 object-contain shrink-0" draggable={false} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-black text-[#42291C] leading-snug">
                {c.kind === 'birthday' ? `今天是${c.petName}${c.years ? `的 ${c.years} 歲` : '的'}生日` : `今天是${c.petName}到家${c.years ? ` ${c.years} 週年` : '紀念日'}`}
              </p>
              <p className="text-[11px] font-bold text-[#73533E]">送你 {c.points} P＋{c.kind === 'birthday' ? '生日派對帽' : '紀念日金領巾'}</p>
            </div>
            <button type="button" disabled={celebrateBusy} onClick={() => claimCelebration(c.petId, c.kind)} className="relative shrink-0 rounded-xl bg-[#F6B55F] text-[#42291C] text-sm font-black px-3.5 py-2 disabled:opacity-50 active:scale-95">
              {celebrateBusy ? '領取中…' : '領取'}
              <EarnDot show={!celebrateBusy} className="-top-1 -right-1" />
            </button>
          </div>
        </div>
      ))}

      {showSearchHereBtn && (
        <div className="absolute top-[122px] md:top-24 left-0 right-0 z-20 flex justify-center pointer-events-none animate-in fade-in slide-in-from-top-4">
          <button 
            onClick={() => { setIsAiBoxMinimized(true); searchGooglePlaces(lastKeyword, 'mapCenter', null, null, true, { category: lastCategoryRef.current }); }}
            className="bg-[#F6B55F] shadow-clay-gold rounded-full px-5 py-2.5 md:px-6 md:py-3 flex items-center space-x-2 text-[#42291C] pointer-events-auto hover:bg-[#FFC575] hover:-translate-y-px transition-all active:translate-y-[2px] active:shadow-clay-pressed"
          >
            <RefreshCcw className="w-4 h-4" />
            <span className="text-sm font-bold tracking-wide">搜尋此區域</span>
          </button>
        </div>
      )}

      {/* 💻 電腦與手機共用對話視窗 */}
      {!isAiBoxMinimized && (
        <div className={`flex absolute bottom-[var(--kb,0px)] md:bottom-6 md:right-6 w-full ${isAiCompact ? 'md:w-[300px] lg:w-[320px]' : 'md:w-[340px] lg:w-[400px]'} z-[70] flex-col pointer-events-none animate-in slide-in-from-bottom-10`}>
          <div className={`bg-[#FFFDF8] rounded-t-[32px] md:rounded-[36px] shadow-clay-panel ring-2 ring-[#E8D4BC]/70 p-5 ${isAiCompact ? 'md:p-4' : 'md:p-6'} flex flex-col h-[55vh] h-[55dvh] max-h-[calc(var(--vvh,100dvh)-16px)] ${isAiCompact ? 'md:h-[440px]' : 'md:h-[620px]'} md:max-h-[calc(100dvh-184px)] ring-1 ring-[#E8D4BC] pointer-events-auto relative overflow-hidden transition-[height] duration-300`}>
            <div className="absolute top-0 left-0 right-0 h-40 bg-gradient-to-b from-[#F6B55F]/10 to-transparent pointer-events-none"></div>
            
            <div className="w-full flex justify-center pb-3 md:hidden" onClick={() => { setIsAiBoxMinimized(true); setHasOpenedAi(true); }}>
               <div className="w-12 h-1.5 bg-[#D8C9BC] rounded-full cursor-pointer"></div>
            </div>

            <button 
              onClick={(e) => { e.stopPropagation(); focusWakeRef.current = true; setIsAiBoxMinimized(true); setHasOpenedAi(true); }} 
              aria-label="收起對話框"
              title="收起"
              className="absolute top-5 right-5 text-[#73533E] hover:text-[#42291C] bg-white/60 hover:bg-white shadow-sm p-2 rounded-full z-[100] transition-all cursor-pointer ring-1 ring-black/5"
            >
              {/* 往下箭頭＝全部收起 只留 ✦ 按鈕 */}
              <ChevronDown className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setIsAiCompact(c => !c); }}
              aria-label={isAiCompact ? '放大對話框' : '縮小對話框'}
              className="hidden md:flex absolute top-5 right-16 text-[#73533E] hover:text-[#42291C] bg-white/60 hover:bg-white shadow-sm p-2 rounded-full z-[100] transition-all ring-1 ring-black/5"
            >
              {isAiCompact ? <Maximize2 className="w-5 h-5" /> : <Minimize2 className="w-5 h-5" />}
            </button>
            
            <div className={`flex items-center space-x-3.5 mb-4 ${isAiCompact ? 'md:mb-2' : 'md:mb-6'} relative z-10 shrink-0`}>
              <div className={`${isAiCompact ? 'w-12 h-12 md:w-9 md:h-9 md:rounded-[14px]' : 'w-12 h-12'} rounded-[18px] bg-[#F6B55F] text-[#42291C] flex items-center justify-center shadow-lg shadow-[#F6B55F]/25`}>
                <Sparkles className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-black text-[#42291C] text-xl tracking-tight">AI 毛孩助理</h2>
                <p className="text-xs text-[#814819] font-bold mt-0.5">服務對象：{petProfile.name} ({petProfile.breed})</p>
              </div>
            </div>
            
            <div className="flex-1 min-h-0 overflow-y-auto space-y-3 py-2 pr-3 hide-scrollbar relative z-10">
              {messages.map((m, idx) => (
                <div key={idx} className={`flex ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`px-3.5 py-2.5 rounded-[18px] max-w-[90%] text-[12.5px] md:text-[12.5px] leading-relaxed shadow-sm ${
                    m.sender === 'user' 
                      ? 'bg-[#FFE6BB] text-[#42291C] rounded-tr-sm shadow-clay-bubble' 
                      : 'bg-white ring-1 ring-[#E8D4BC] text-[#42291C] rounded-tl-sm whitespace-pre-line font-medium shadow-clay-bubble'
                  }`}>
                    {m.grounding === 'loading' ? <GroundingLoading /> : m.grounding ? (
                      <GroundedAnswer
                        result={m.grounding}
                        reports={(m.reportSnap || (m.gid === lastGid ? liveReportView : null))?.rows ?? null}
                        reportsNote={(m.reportSnap || liveReportView)?.note}
                        articles={m.demoArticles}
                        onOpenStore={openStoreById}
                      />
                    ) : m.text}
                  </div>
                </div>
              ))}
              {/* 剛打開時給幾個範例問題，點了就直接送出 */}
              {messages.length === 1 && !isAiTyping && (
                <div className="flex flex-wrap gap-1.5 pl-1">
                  {['附近動物醫院', '找寄宿', '寵物友善餐廳'].map(q => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleSendMessage(q)}
                      className="text-xs font-bold text-[#42291C] bg-[#FFFDF8] hover:bg-[#FFF5E6] ring-2 ring-[#E8D4BC] shadow-clay-soft rounded-full px-3 py-1.5 whitespace-nowrap active:translate-y-[1px] active:shadow-clay-pressed"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}
              {isAiTyping && (
                <div className="flex justify-start">
                  <div className="p-4 rounded-[20px] max-w-[88%] bg-white ring-1 ring-[#E8D4BC] text-[#42291C] rounded-tl-sm flex items-center space-x-2">
                    <Sparkles className="w-4 h-4 text-[#814819] animate-pulse" />
                    <span className="text-sm font-medium animate-pulse">Gemini 思考中...</span>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
            
            <div className="relative z-10 mt-3 md:mt-5 pt-2 border-t border-[#E8D4BC] shrink-0">
              <div className="flex items-center bg-white ring-2 ring-[#E8D4BC] rounded-[24px] p-1.5 focus-within:ring-[#946B4B] transition-all shadow-clay-input">
                
                <button
                  onClick={toggleListening}
                  className={`p-2.5 rounded-full transition-all flex-shrink-0 ${isListening ? 'bg-rose-100 text-rose-500 animate-pulse' : 'text-[#73533E] hover:bg-[#F8ECDC]'}`}
                  title="語音輸入"
                >
                  <Mic className="w-5 h-5" />
                </button>

                <input 
                  type="text"
                  value={inputQuery}
                  onChange={(e) => setInputQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                  placeholder={isListening ? "請說話..." : `請輸入想為 ${petProfile.name} 找的服務...`} 
                  className="flex-1 min-w-0 bg-transparent text-base md:text-sm px-2 py-3 outline-none text-[#42291C] placeholder:text-[#73533E]/80"
                  disabled={isAiTyping || isListening}
                />
                
                <button 
                  onClick={() => handleSendMessage()} 
                  disabled={isAiTyping || isListening}
                  className={`p-3.5 rounded-[20px] transition-all ${(isAiTyping || isListening) ? 'bg-[#E8D4BC] text-[#73533E] cursor-not-allowed' : 'bg-[#F6B55F] hover:bg-[#FFC575] text-[#42291C] shadow-clay-gold active:translate-y-[2px] active:shadow-clay-pressed'}`}
                >
                  <Send className="w-4 h-4 ml-0.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 喚醒懸浮鈕 */}
      {isAiBoxMinimized && (
        <div className={`absolute z-30 flex flex-col items-end pointer-events-auto transition-all duration-400 ease-out right-4 md:right-6 ${!hasOpenedAi && !aiPeek ? 'animate-bounce' : ''} ${
          (displayedStores.length > 0 || featuredStores.length > 0) && !selectedDetailStore ? (wantedConds.length && displayedStores.length ? 'bottom-[150px] md:bottom-8' : 'bottom-[108px] md:bottom-8') : 'bottom-9 md:bottom-8'
        }`}>
          
          {aiPeek && (
            <div className="mb-2 w-[min(280px,calc(100vw-32px))] bg-[#FFFDF8] rounded-2xl shadow-xl ring-1 ring-[#E8D4BC] p-3 pr-8 relative animate-in fade-in">
              <button type="button" onClick={() => { setIsAiBoxMinimized(false); setHasOpenedAi(true); setAiPeek(null); }} className="text-left text-xs leading-relaxed text-[#42291C]">
                <span className="line-clamp-4">{aiPeek}</span>
                <span className="block mt-1 font-bold text-[#814819]">看完整對話 ›</span>
              </button>
              <button type="button" onClick={() => setAiPeek(null)} aria-label="關閉提醒" className="absolute top-2 right-2 p-1 text-[#73533E]">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {!hasOpenedAi && !aiPeek && (
            <div className="mb-2 mr-2 hidden md:flex flex-col items-center pointer-events-none">
              <div className="bg-[#E07A5F] text-white text-[13px] font-black px-4 py-2 rounded-2xl shadow-xl flex items-center space-x-1">
                <span>👋 點這裡與 AI 對話！</span>
              </div>
              <div className="w-0 h-0 border-l-[8px] border-l-transparent border-r-[8px] border-r-transparent border-t-[10px] border-t-[#E07A5F]"></div>
            </div>
          )}

          <div className="relative flex items-center justify-center">
            <div className="absolute w-[120%] h-[120%] rounded-full bg-[#F6B55F]/30 animate-ping"></div>
            
            <button 
              ref={wakeBtnRef}
              onClick={() => { setIsAiBoxMinimized(false); setHasOpenedAi(true); setAiPeek(null); }} 
              className="relative bg-[#FFFDF8] shadow-clay-card rounded-full p-2 md:p-2.5 md:pr-6 flex items-center space-x-3 active:translate-y-[2px] active:shadow-clay-pressed transition-all ring-2 ring-[#E8D4BC]"
            >
              <div className="w-12 h-12 md:w-12 md:h-12 rounded-full bg-[#F6B55F] text-[#42291C] flex items-center justify-center shadow-clay-gold">
                <Sparkles className="w-6 h-6 animate-pulse" />
              </div>
              <span className="hidden md:inline text-base font-black text-[#42291C]">喚醒 AI</span>
            </button>
          </div>
        </div>
      )}

      {/* 底部店家精選卡片 */}
      {displayedStores.length > 0 && !selectedDetailStore && (
        <div className="absolute bottom-7 md:bottom-5 left-0 right-0 z-20 pointer-events-none">
        {/* 條件查證摘要：共幾家、幾家已查證符合 */}
        {wantedConds.length > 0 && (
          <p className="mx-3 md:mx-6 mb-1.5 inline-flex max-w-[calc(100%-24px)] items-center gap-1 rounded-full bg-[#FFFDF8]/92 backdrop-blur-xl ring-1 ring-[#E8D4BC] shadow-sm px-3 py-1 text-[11px] md:text-xs font-black text-[#42291C] pointer-events-auto" role="status">
            {/* 最重要的放最前面：窄的時候後面會被截掉 */}
            <span className="truncate" title="AI 回答提到：AI 依 Google 地圖查證時的回答裡有提到這家（內容請看對話裡 AI 的原文）；飼主回報符合：去過的飼主回報有這個條件">
              {(() => {
                // 數字是 0 就不寫數字：「提到 0 家」會和 AI 回答的內容互相矛盾
                const ai = displayedStores.filter(st => st.aiMentioned).length;
                const ok = displayedStores.filter(st => wantedConds.every(c => st.checks?.[c]?.status === 'yes')).length;
                const parts = [ai > 0 ? `AI 回答提到 ${ai} 家` : '', ok > 0 ? `飼主回報符合 ${ok} 家` : ''].filter(Boolean);
                return parts.length
                  // 條件不接在數字後面：AI 提到的店不一定符合條件（AI 會寫沒提到）
                  ? <><b className="font-black">{parts.join('・')}</b>・條件：{wantedConds.join('＋')}・共 {displayedStores.length} 家</>
                  : <>條件：{wantedConds.join('＋')}・共 {displayedStores.length} 家</>;
              })()}
            </span>
            {checkPending > 0 && <span className="shrink-0 text-[#73533E]">查證中…</span>}
          </p>
        )}
        <div ref={cardRowRef} className={`px-3 md:px-6 scroll-px-3 md:scroll-px-6 ${isAiBoxMinimized ? 'md:pr-48' : isAiCompact ? 'md:pr-[344px] lg:pr-[364px]' : 'md:pr-[380px] lg:pr-[440px]'} flex gap-2 overflow-x-auto pb-2 snap-x md:snap-none hide-scrollbar pointer-events-auto`}>
          {displayedStores.map((store, index) => {
            const statuses = wantedConds.map(c => store.checks?.[c]?.status || 'unknown');
            const failed = statuses.includes('no');
            return (
            <div 
              key={store.id} 
              onClick={() => openDetailModal(store)}
              className={`card-enter w-[calc((100vw-40px)/2.5)] md:w-[240px] ${wantedConds.length ? 'min-h-[64px]' : 'h-[64px]'} flex-shrink-0 snap-start bg-[#FFFDF8] rounded-[18px] shadow-clay-card ring-1 ring-[#E8D4BC] overflow-hidden relative flex flex-row cursor-pointer transition-transform hover:-translate-y-0.5 ${failed ? 'opacity-60' : ''}`}
              style={{ animationDelay: `${index * 0.08}s` }}
            >
              <button 
                onClick={(e) => { e.stopPropagation(); setDisplayedStores(displayedStores.filter(s => s.id !== store.id)); }} 
                aria-label={`從列表移除 ${store.name}`}
                className="absolute top-1 right-1 text-[#73533E] hover:text-[#42291C] hover:bg-[#F8ECDC] p-1 rounded-full transition-colors z-20"
              >
                <X className="w-3 h-3" />
              </button>

              <div className="relative w-[50px] md:w-[64px] h-full shrink-0">
                <img src={store.photoUrl} alt="" className="w-full h-full object-cover" />
                {store.photoAttributions.length > 0 && (
                  <span className="absolute top-1 left-1 right-1 text-[8px] leading-tight text-white/90 truncate drop-shadow">
                    相片：{store.photoAttributions[0].displayName}
                  </span>
                )}
              </div>
              
              <div className="pl-1.5 pr-1 py-1 md:px-2.5 md:py-1.5 flex flex-col flex-1 justify-center min-w-0">
                <h3 className="font-black text-[#42291C] text-[12px] md:text-[13px] leading-tight line-clamp-2 md:line-clamp-none md:truncate pr-3 md:pr-4">
                  {store.name}
                  {store.demo && <span className="ml-1 text-[9px] font-black text-white bg-[#42291C]/75 rounded px-1 py-px align-middle">示範</span>}
                  {store.sponsored && <span className="ml-1 text-[9px] font-black text-[#814819] bg-[#FFF4E0] ring-1 ring-[#F0D9B5] rounded px-1 py-px align-middle">合作</span>}
                </h3>
                <div className="flex items-center mt-0.5 md:mt-1 space-x-1.5 md:space-x-2 text-[11px] font-bold overflow-hidden">
                  <span className="text-[#4D8B6F] flex items-center shrink-0">
                    <Navigation className="w-3 h-3 mr-0.5" aria-hidden="true" />
                    <span className="sr-only">距離</span>{store.distanceText}
                  </span>
                  {store.rating !== null && (
                    <span className="text-[#42291C] flex items-center shrink-0" aria-label={`Google 評分 ${store.rating} 顆星`}>
                      <Star className="w-3 h-3 text-amber-500 fill-current mr-0.5" aria-hidden="true" />
                      <span aria-hidden="true">{store.rating}</span>
                    </span>
                  )}
                  {store.aiMentioned && (
                    <span className="shrink-0 text-[10px] font-black text-[#4D8B6F] bg-[#EAF3EE] rounded px-1 whitespace-nowrap" title="AI 依 Google 地圖查證時提到這家，內容請看對話裡的原文；未提到不代表不符合">🔍 AI 提到</span>
                  )}
                </div>
                {/* 每個條件的飼主回報：只列已經有人回報的條件（✓ 符合／✗ 不符合／⚠ 回報不一）
                    都還沒人回報時整張卡只留一行邀請（AI 查證只在對話裡看原文 不標在這裡） */}
                {wantedConds.length > 0 && (() => {
                  const reported = wantedConds.filter(c => { const st = store.checks?.[c]?.status; return st === 'yes' || st === 'no' || st === 'mixed'; });
                  if (!reported.length) {
                    if (checkPending > 0 && wantedConds.some(c => !store.checks?.[c])) return <p className="mt-0.5 text-[10px] font-bold text-[#73533E]">讀取飼主回報中…</p>;
                    return (
                      <button
                        type="button"
                        onClick={e => { e.stopPropagation(); openReportForm(store); }}
                        className="mt-0.5 max-w-full truncate text-left text-[10px] md:text-[11px] font-black text-[#814819] underline decoration-dotted underline-offset-2 hover:text-[#5E3714]"
                      >
                        還沒有飼主回報 · 你去過嗎？回報 +{POINTS_PER_REPORT}P
                      </button>
                    );
                  }
                  return (
                    <div className="flex flex-wrap gap-0.5 mt-0.5 pb-0.5">
                      {reported.map(c => {
                        const st = store.checks?.[c]?.status;
                        const label = st === 'yes' ? `✓ 飼主回報：${c}` : st === 'no' ? `✗ 飼主回報：${negOf(c)}` : `⚠ ${c}：回報不一`;
                        const tone = st === 'yes' ? 'bg-[#EAF3EE] text-[#3B6E57]' : st === 'no' ? 'bg-[#FDECEA] text-[#B4382B]' : 'bg-[#FFF4E0] text-[#A86412]';
                        // 手機卡片窄：用短標示，點開店家可看完整說明
                        const short = st === 'yes' ? `✓ ${c}` : st === 'no' ? `✗ ${negOf(c)}` : `⚠ ${c}`;
                        return (
                          <span key={c} className={`text-[10px] font-black leading-tight rounded px-1 py-0.5 whitespace-nowrap max-w-full truncate ${tone}`}>
                            <span className="md:hidden" aria-hidden="true">{short}</span><span className="hidden md:inline">{label}</span><span className="sr-only md:hidden">{label}</span>
                          </span>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            </div>
            );
          })}
        </div>
        </div>
      )}


      {/* 左下角：附近店家版位（日後的廣告版位）。有搜尋結果卡片或店家詳情時讓位 */}
      {featuredStores.length > 0 && displayedStores.length === 0 && !selectedDetailStore && (
        <section
          aria-label="附近店家"
          className={`absolute z-20 pointer-events-auto left-0 right-0 bottom-9 md:bottom-5 md:left-6 ${isAiBoxMinimized ? 'md:right-48' : isAiCompact ? 'md:right-[344px] lg:right-[364px]' : 'md:right-[380px] lg:right-[440px]'}`}
        >
          <h2 className="px-4 md:px-1 mb-2 md:mb-1.5 text-xs font-black text-[#42291C] tracking-wide flex items-center">
            <span className="bg-[#FFFDF8]/90 backdrop-blur-xl rounded-full px-3 py-1 ring-1 ring-[#E8D4BC] shadow-sm flex items-center whitespace-nowrap">
              <MapPin className="w-3.5 h-3.5 mr-1 text-[#814819]" aria-hidden="true" />
              離你最近的寵物店家
            </span>
            <span className="ml-2 bg-[#FFFDF8]/90 rounded-full px-2 py-0.5 ring-1 ring-[#E8D4BC]"><GoogleMapsAttribution /></span>
          </h2>
          <ul className="flex gap-2 overflow-x-auto snap-x snap-mandatory md:snap-none touch-pan-x hide-scrollbar px-3 scroll-px-3 md:px-0 md:scroll-px-0 pb-1 md:w-max md:max-w-full">
            {featuredStores.map((store, index) => (
              <li
                key={store.id}
                data-slot={index + 1}
                className="card-enter relative w-[calc((100vw-40px)/2.5)] md:w-[224px] h-[64px] md:h-[58px] shrink-0 snap-start bg-[#FFFDF8] rounded-[18px] shadow-clay-card ring-1 ring-[#E8D4BC] overflow-hidden flex transition-transform hover:-translate-y-0.5 focus-within:ring-2 focus-within:ring-[#814819]"
                style={{ animationDelay: `${index * 0.08}s` }}
              >
                <div className="relative w-[50px] md:w-[58px] h-full shrink-0">
                  <img src={store.photoUrl} alt="" className="w-full h-full object-cover" />
                  {store.photoAttributions.length > 0 && (
                    <span className="absolute top-1 left-1 right-1 z-10 text-[8px] leading-tight text-white/90 truncate drop-shadow">
                      相片：
                      {store.photoAttributions[0].uri ? (
                        <a href={store.photoAttributions[0].uri} target="_blank" rel="noopener noreferrer" className="underline">
                          {store.photoAttributions[0].displayName}
                        </a>
                      ) : store.photoAttributions[0].displayName}
                    </span>
                  )}
                </div>
                <div className="pl-1.5 pr-1 py-1 md:px-2.5 md:py-1.5 flex flex-col justify-center min-w-0 flex-1">
                  <h3 className="font-black text-[#42291C] text-[12px] md:text-[13px] leading-tight line-clamp-2 md:line-clamp-none md:truncate">
                    {/* 整張卡片可點：按鈕的 ::after 蓋滿卡片，相片作者連結疊在上層仍可點 */}
                    <button
                      type="button"
                      onClick={() => openDetailModal(store)}
                      className="text-left md:truncate max-w-full focus:outline-none after:absolute after:inset-0 after:content-['']"
                    >
                      {store.name}
                    </button>
                  </h3>
                  <div className="flex items-center mt-0.5 md:mt-1 space-x-1.5 md:space-x-2 text-[11px] font-bold overflow-hidden">
                    <span className="text-[#4D8B6F] flex items-center shrink-0">
                      <Navigation className="w-3 h-3 mr-0.5" aria-hidden="true" />
                      <span className="sr-only">距離</span>{store.distanceText}
                    </span>
                    {store.rating !== null && (
                      <span className="text-[#42291C] flex items-center shrink-0" aria-label={`Google 評分 ${store.rating} 顆星`}>
                        <Star className="w-3 h-3 text-amber-500 fill-current mr-0.5" aria-hidden="true" />
                        <span aria-hidden="true">{store.rating}</span>
                      </span>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 店家詳情 Bottom Sheet */}
      {selectedDetailStore && (
        <div className={`absolute z-[60] bg-[#FFFDF8] shadow-clay-panel flex flex-col pointer-events-auto transition-all duration-400 ease-out
                        md:top-0 md:bottom-0 md:left-0 md:w-[440px] md:h-full md:rounded-none md:ring-1 md:ring-[#E8D4BC]
                        top-auto bottom-0 left-0 w-full rounded-t-[32px] overflow-hidden
                        ${isSheetExpanded ? 'h-[85vh] h-[85dvh]' : 'h-[344px] max-h-[60dvh]'} md:h-full md:max-h-none`}>
          
          <div 
            onClick={() => setIsSheetExpanded(!isSheetExpanded)}
            className="w-full py-2.5 flex flex-col items-center justify-center cursor-pointer bg-[#F8ECDC]/60 hover:bg-[#F8ECDC] transition-colors md:hidden shrink-0 border-b border-[#E8D4BC]"
          >
            <div className="w-12 h-1.5 bg-[#D8C9BC] rounded-full"></div>
            <div className="flex items-center text-[10px] text-[#73533E] font-bold mt-1">
              {isSheetExpanded ? <ChevronDown className="w-3 h-3 mr-0.5" /> : <ChevronUp className="w-3 h-3 mr-0.5" />}
              <span>{isSheetExpanded ? '下滑縮小看雙針地圖' : '向上展開看營業時間與評論'}</span>
            </div>
          </div>

          <div className="flex-1 flex flex-col min-h-0">
            <div className={`relative ${isSheetExpanded ? 'h-[140px]' : 'h-[104px]'} md:h-64 max-md:landscape:h-[76px] w-full shrink-0`}>
              <img src={selectedDetailStore.photoUrl} alt={selectedDetailStore.name} className="w-full h-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent"></div>
              {selectedDetailStore.photoAttributions.length > 0 && (
                <div className="absolute top-3.5 left-4 right-16 text-[10px] text-white/80 font-medium truncate">
                  相片：{selectedDetailStore.photoAttributions.map((a, i) => (
                    <React.Fragment key={i}>
                      {i > 0 && '、'}
                      {a.uri
                        ? <a href={a.uri} target="_blank" rel="noopener noreferrer" className="underline">{a.displayName}</a>
                        : a.displayName}
                    </React.Fragment>
                  ))}
                </div>
              )}
              
              <button 
                onClick={(e) => { e.stopPropagation(); setSelectedDetailStore(null); }} 
                className="absolute top-3.5 right-3.5 bg-white/20 hover:bg-white/40 backdrop-blur-lg text-white p-2 rounded-full transition-colors z-[100] cursor-pointer ring-1 ring-white/30"
              >
                <X className="w-4 h-4 md:w-5 md:h-5" />
              </button>
              
              <div className="absolute bottom-3 left-5 right-5">
                <div className="flex items-center space-x-2 mb-1">
                  <span className="bg-[#4D8B6F]/90 backdrop-blur-md text-white text-[10px] font-bold px-2 py-0.5 rounded-lg flex items-center shadow-sm">
                    <Navigation className="w-2.5 h-2.5 mr-0.5" />
                    距離 {selectedDetailStore.distanceText}
                  </span>
                  {selectedDetailStore.rating !== null && (
                    <div className="flex items-center text-amber-400 bg-black/30 backdrop-blur-md px-2 py-0.5 rounded-lg ring-1 ring-white/20">
                      <Star className="w-3.5 h-3.5 fill-current" />
                      <span className="text-xs font-extrabold ml-1 text-white">{selectedDetailStore.rating}</span>
                      {selectedDetailStore.reviewsCount !== null && (
                        <span className="text-[10px] ml-1 text-white/70">({selectedDetailStore.reviewsCount})</span>
                      )}
                    </div>
                  )}
                </div>
                <h2 className="text-white text-lg md:text-2xl font-black leading-tight shadow-sm truncate">{selectedDetailStore.name}</h2>
              </div>
            </div>

            <div className={`flex-1 min-h-0 ${isSheetExpanded ? 'overflow-y-auto' : 'overflow-hidden md:overflow-y-auto'} hide-scrollbar pb-6 pt-1`} onClick={(e) => { if (!isSheetExpanded && window.innerWidth < 768 && !(e.target as HTMLElement).closest('a, button')) setIsSheetExpanded(true); }}>
              <div className="px-5 py-3 flex flex-col space-y-2 border-b border-[#E8D4BC]">
                <div className="flex items-start text-xs md:text-sm text-[#42291C] font-medium">
                  <MapPin className="w-4 h-4 mr-2.5 text-[#814819] mt-0.5 shrink-0" />
                  <span className="leading-relaxed">{selectedDetailStore.address}</span>
                </div>
                {isDetailsLoading && !selectedDetailStore.details && (
                  <div className="text-xs text-[#73533E] font-medium pl-6">正在讀取營業時間與 Google 評論…</div>
                )}
                {selectedDetailStore.details && (
                  <>
                    <div className="flex items-start text-xs md:text-sm text-[#42291C] font-medium">
                      <Clock className="w-4 h-4 mr-2.5 text-[#4D8B6F] mt-0.5 shrink-0" />
                      <span>
                        {selectedDetailStore.details.openNow === true && <span className="text-[#4D8B6F] font-bold mr-1.5" title="依 Google 營業時間，實際以店家公告為準">營業中<span className="font-normal text-[10px] text-gray-400 ml-0.5">(Google)</span></span>}
                        {selectedDetailStore.details.openNow === false && <span className="text-rose-600 font-bold mr-1.5">休息中</span>}
                        {todayHours(selectedDetailStore.details.weekdayHours) || '未提供營業時間'}
                      </span>
                    </div>
                    {selectedDetailStore.details.phone && (
                      <div className="flex items-center text-xs md:text-sm text-[#42291C] font-medium">
                        <Phone className="w-4 h-4 mr-2.5 text-blue-600 shrink-0" />
                        <span>{selectedDetailStore.details.phone}</span>
                      </div>
                    )}
                  </>
                )}
                {selectedDetailStore.demo && (
                  <div className="rounded-xl bg-[#FFF4E0] ring-1 ring-[#F0D9B5] px-3 py-2 text-[11px] text-[#42291C]">
                    <p className="font-black text-[#814819]">示範店家{selectedDetailStore.sponsored ? '・合作店家' : ''}</p>
                    <p>展示用的虛構店家 不是真實店家 回報和文章也是示範資料</p>
                    {selectedDetailStore.intro && <p className="mt-1 font-bold">{selectedDetailStore.intro}</p>}
                  </div>
                )}
                {!selectedDetailStore.demo && (
                <div className="flex items-center text-xs md:text-sm font-bold pt-0.5">
                  <Globe className="w-4 h-4 mr-2.5 text-[#814819] shrink-0" />
                  <a 
                    href={selectedDetailStore.details?.website || selectedDetailStore.details?.googleMapsUri || `https://www.google.com/maps/place/?q=place_id:${selectedDetailStore.id}`}
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="text-[#814819] hover:text-[#73533E] underline truncate flex items-center space-x-1"
                  >
                    <span>{selectedDetailStore.details?.website ? '前往店家官方網站' : '在 Google 地圖查看'}</span>
                    <ExternalLink className="w-3 h-3 ml-0.5 inline" />
                  </a>
                  {/* Google 規定：顯示 Google 地點資料時要標示來源 */}
                  <span className="ml-auto pl-3 shrink-0"><GoogleMapsAttribution /></span>
                </div>
                )}
              </div>

              {/* 條件逐項：飼主回報的結論（AI 查證的內容只在對話裡看原文） */}
              {wantedConds.length > 0 && selectedDetailStore.checks && (
                <div className="mx-0 mb-3 rounded-2xl border border-[#E8D4BC] bg-white p-3 space-y-2">
                  <p className="text-xs font-black text-[#42291C]">你的條件：飼主回報</p>
                  {wantedConds.map(c => {
                    const ck = selectedDetailStore.checks?.[c];
                    const st = ck?.status || 'unknown';
                    return (
                      <div key={c} className="text-xs">
                        <p className={`font-black ${st === 'yes' ? 'text-[#3B6E57]' : st === 'no' ? 'text-[#B4382B]' : st === 'mixed' ? 'text-[#A86412]' : 'text-[#73533E]'}`}>
                          {st === 'yes' ? `✓ 飼主回報：${c}` : st === 'no' ? `✗ 飼主回報：${negOf(c)}` : st === 'mixed' ? `⚠ ${c}：回報不一` : `${c}：尚無飼主回報（不代表不符合，可打電話確認，去過也歡迎回報）`}
                        </p>
                        {ck?.sources.map((src, i) => (
                          <p key={i} className="mt-0.5 pl-3 text-[11px] text-[#73533E] truncate">
                            {src.kind === 'report' ? src.label : (
                              <a href={src.uri} target="_blank" rel="noopener noreferrer" className="underline hover:text-[#814819]">
                                {src.kind === 'maps' ? <><span translate="no" className="font-sans font-normal text-[#5E5E5E]">Google Maps</span>：</> : '網路分享：'}{src.label}
                              </a>
                            )}
                          </p>
                        ))}
                      </div>
                    );
                  })}
                </div>
              )}

              <OwnerReports
                variant="summary"
                placeId={selectedDetailStore.id}
                primaryType={selectedDetailStore.primaryType}
                name={selectedDetailStore.name}
                place={{ lat: selectedDetailStore.lat, lng: selectedDetailStore.lng, token: selectedDetailStore.locToken }}
                here={userLocation}
                refreshKey={reportsRefresh}
                onLogin={() => signIn('google')}
                onOpenForm={() => openReportForm(selectedDetailStore)}
                onSummary={n => setUnansweredFor({ placeId: selectedDetailStore.id, n })}
                earnDot={reportEarn(selectedDetailStore.id)}
              />

              {/* 示範店家：提到這家的網路文章（示範） */}
              {selectedDetailStore.demo && demoArticlesAbout(selectedDetailStore.id).length > 0 && (
                <div className="px-5 pb-4">
                  <h3 className="text-xs md:text-sm font-black text-[#42291C] flex items-center mb-1">
                    <span className="w-1.5 h-3.5 rounded-full bg-[#8FB3D9] mr-2"></span>
                    網路文章
                    <span className="ml-1.5 text-[10px] font-black text-white bg-[#42291C]/75 rounded px-1.5 py-0.5">示範</span>
                  </h3>
                  <ul className="space-y-2 mt-2">
                    {demoArticlesAbout(selectedDetailStore.id).map(a => (
                      <li key={a.id} className="bg-white ring-1 ring-[#E8D4BC] rounded-2xl p-3 text-[11px] text-[#42291C] leading-relaxed">
                        <p className="font-black text-[12px]">{a.title}</p>
                        <p className="text-[10px] text-[#8A6A3E]">{a.source} · {a.date}</p>
                        <p className="mt-1">{a.summary}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {selectedDetailStore.details && selectedDetailStore.details.reviews.length > 0 && (
                <div className="px-5 pb-4">
                  <div className="flex items-center justify-between mb-1">
                    <h3 className="text-xs md:text-sm font-black text-[#42291C] flex items-center">
                      <span className="w-1.5 h-3.5 rounded-full bg-[#4D8B6F] mr-2"></span>
                      Google 評論
                    </h3>
                    <GoogleMapsAttribution />
                  </div>
                  <p className="text-[10px] text-[#73533E] mb-2.5">
                    依 Google 預設的相關性排序，顯示前 {Math.min(3, selectedDetailStore.details.reviews.length)} 則，未經篩選或改寫。
                    <a href="https://support.google.com/contributionpolicy/answer/7422880" target="_blank" rel="noopener noreferrer" className="underline ml-1">Google 地圖評論政策</a>
                  </p>
                  <div className="space-y-2.5">
                    {selectedDetailStore.details.reviews.slice(0, 3).map((r, i) => (
                      <div key={i} className="bg-white ring-1 ring-[#E8D4BC] rounded-2xl p-3 text-[11px] text-[#42291C] leading-relaxed">
                        <div className="flex items-center gap-2 mb-1.5">
                          {r.authorPhotoUri
                            ? <img src={r.authorPhotoUri} alt="" referrerPolicy="no-referrer" className="w-6 h-6 rounded-full shrink-0" />
                            : <span className="w-6 h-6 rounded-full bg-[#F8ECDC] shrink-0" />}
                          <span className="font-bold text-[#42291C] truncate flex-1 min-w-0">
                            {r.authorUri
                              ? <a href={r.authorUri} target="_blank" rel="noopener noreferrer" className="hover:underline">{r.author}</a>
                              : r.author}
                          </span>
                          <span className="text-[10px] text-[#73533E] shrink-0">
                            {r.rating !== null && `${r.rating} ★・`}{r.relativeTime}
                          </span>
                        </div>
                        {/* 預設顯示四行，點一下展開全文（評論不得被截斷成片面內容） */}
                        <p
                          className={expandedReviews.has(i) ? '' : 'line-clamp-4 cursor-pointer'}
                          onClick={() => setExpandedReviews(prev => new Set(prev).add(i))}
                        >
                          {r.text}
                        </p>
                        {!expandedReviews.has(i) && r.text.length > 90 && (
                          <button type="button" onClick={() => setExpandedReviews(prev => new Set(prev).add(i))} className="text-[10px] font-bold text-[#814819] mt-0.5">
                            展開全文
                          </button>
                        )}
                        <div className="flex items-center gap-3 mt-1.5 text-[10px] text-[#73533E]">
                          {r.translated && <span>由 Google 翻譯</span>}
                          {r.url && <a href={r.url} target="_blank" rel="noopener noreferrer" className="underline">在 Google 地圖查看原文</a>}
                          {r.flagUrl && <a href={r.flagUrl} target="_blank" rel="noopener noreferrer" className="underline">檢舉</a>}
                        </div>
                      </div>
                    ))}
                  </div>
                  {selectedDetailStore.details.googleMapsUri && (
                    <a href={selectedDetailStore.details.googleMapsUri} target="_blank" rel="noopener noreferrer" className="inline-block mt-2 text-[11px] font-bold text-[#814819] underline">
                      在 Google 地圖看全部評論 ↗
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="p-3.5 bg-[#FFFDF8]/90 backdrop-blur-2xl border-t border-[#E8D4BC] shrink-0 pb-safe relative z-20">
            <div className="flex items-center space-x-2">
              {selectedDetailStore.details?.phone ? (
                <a 
                  href={telHref(selectedDetailStore.details.phone)}
                  onClick={() => rememberVisit(selectedDetailStore)}
                  className="flex-1 bg-[#F8ECDC] hover:bg-[#E8D4BC] text-[#42291C] font-black text-xs sm:text-sm py-3 rounded-2xl flex items-center justify-center transition-all active:scale-95"
                >
                  <Phone className="w-3.5 h-3.5 mr-1 text-blue-600" />
                  通話
                </a>
              ) : (
                <span
                  aria-disabled="true"
                  title={isDetailsLoading ? '正在讀取電話' : 'Google 上沒有這家店的電話'}
                  className="flex-1 bg-[#F8ECDC] text-[#42291C]/40 font-black text-xs sm:text-sm py-3 rounded-2xl flex items-center justify-center cursor-not-allowed"
                >
                  <Phone className="w-3.5 h-3.5 mr-1" />
                  通話
                </span>
              )}

              <button
                type="button"
                onClick={() => openReportForm(selectedDetailStore)}
                aria-label={`回報這家店的寵物友善資訊，每題 ${POINTS_PER_REPORT} 點`}
                className="relative flex-[0.8] bg-[#FFF4E5] hover:bg-[#FCEBD2] ring-1 ring-[#F0D9B5] text-[#814819] font-black text-xs sm:text-sm py-3 rounded-2xl flex items-center justify-center transition-all active:scale-95"
              >
                <Edit3 className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                回報
                <span aria-hidden="true" className="absolute -top-2 -right-1 bg-[#F6B55F] text-[#42291C] text-[9px] font-black px-1.5 py-0.5 rounded-full shadow">＋{POINTS_PER_REPORT}P</span>
                <EarnDot show={reportEarn(selectedDetailStore.id)} className="-top-2.5 -left-1 right-auto" />
              </button>

              <button 
                onClick={handleNavigate}
                className="flex-[0.8] bg-[#F6B55F] hover:bg-[#FFC575] text-[#42291C] font-black text-xs sm:text-sm py-3 rounded-2xl flex items-center justify-center transition-transform active:scale-95 shadow-clay-gold active:translate-y-[2px] active:shadow-clay-pressed"
              >
                <Map className="w-3.5 h-3.5 mr-1" />
                導航
              </button>
            </div>
          </div>

        </div>
      )}

      {/* 毛孩生命檔案 Modal */}
      {isPetModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#2E1C13]/40 backdrop-blur-md animate-in fade-in duration-200">
          <div className="bg-[#FFFDF8] w-full max-w-md rounded-[32px] shadow-clay-panel ring-2 ring-[#E8D4BC]/70 relative flex flex-col max-h-[90dvh] overflow-hidden">
            
            <div className="flex items-center justify-between p-6 pb-4 border-b border-[#E8D4BC] shrink-0">
              <div className="flex items-center space-x-2.5">
                <div className="w-10 h-10 rounded-2xl bg-[#F7EFE5] text-[#814819] flex items-center justify-center">
                  <Activity className="w-5 h-5 fill-current" />
                </div>
                <div>
                  <h3 className="font-black text-[#42291C] text-lg">毛孩生命檔案</h3>
                  <p className="text-xs text-[#73533E] font-bold">健康履歷與 AI 個人化排程</p>
                </div>
              </div>
              <button 
                onClick={() => setIsPetModalOpen(false)}
                className="text-[#73533E] hover:text-[#42291C] bg-[#F8ECDC] p-2 rounded-full transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-6 hide-scrollbar">
              
              <div className="space-y-4">
                <h4 className="text-sm font-black text-[#42291C] flex items-center">
                  <span className="w-1.5 h-4 bg-[#F6B55F] rounded-full mr-2"></span> 基本資料
                </h4>
                
                <div>
                  <label className="text-xs font-bold text-[#42291C] mb-1.5 block">毛孩物種</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPetTempProfile({...tempProfile, type: 'dog'})}
                      className={`py-2.5 rounded-2xl text-xs font-bold border flex items-center justify-center space-x-1.5 transition-all ${
                        tempProfile.type === 'dog' 
                          ? 'bg-[#FDF6ED] border-[#814819] text-[#8C5E2B] ring-2 ring-[#F6B55F]/20' 
                          : 'bg-[#F8ECDC] border-[#E8D4BC] text-[#73533E]'
                      }`}
                    >
                      <span>🐶 狗狗</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPetTempProfile({...tempProfile, type: 'cat'})}
                      className={`py-2.5 rounded-2xl text-xs font-bold border flex items-center justify-center space-x-1.5 transition-all ${
                        tempProfile.type === 'cat' 
                          ? 'bg-[#F9F0F5] border-[#D982A6] text-[#8C3A62] ring-2 ring-[#D982A6]/20' 
                          : 'bg-[#F8ECDC] border-[#E8D4BC] text-[#73533E]'
                      }`}
                    >
                      <span>🐱 貓咪</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-[#42291C] mb-1 block">名字</label>
                    <input 
                      type="text"
                      value={tempProfile.name}
                      onChange={(e) => setPetTempProfile({...tempProfile, name: e.target.value})}
                      placeholder="例如：小黃"
                      className="w-full bg-white border-2 border-[#E8D4BC] rounded-[16px] shadow-clay-input px-3 py-2.5 text-sm font-bold text-[#42291C] outline-none focus:ring-2 focus:ring-[#F6B55F]/20 focus:border-[#814819]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-[#42291C] mb-1 block">品種</label>
                    <input 
                      type="text"
                      value={tempProfile.breed}
                      onChange={(e) => setPetTempProfile({...tempProfile, breed: e.target.value})}
                      placeholder="例如：柴犬"
                      className="w-full bg-white border-2 border-[#E8D4BC] rounded-[16px] shadow-clay-input px-3 py-2.5 text-sm font-bold text-[#42291C] outline-none focus:ring-2 focus:ring-[#F6B55F]/20 focus:border-[#814819]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-[#42291C] mb-1 flex items-center justify-between">
                      生日 
                      <span className="text-[10px] text-[#814819] font-bold">({calculateAge(tempProfile.birthday)})</span>
                    </label>
                    <input 
                      type="date"
                      value={tempProfile.birthday}
                      onChange={(e) => setPetTempProfile({...tempProfile, birthday: e.target.value})}
                      className="w-full bg-white border-2 border-[#E8D4BC] rounded-[16px] shadow-clay-input px-3 py-2 text-sm font-bold text-[#42291C] outline-none focus:ring-2 focus:ring-[#F6B55F]/20 focus:border-[#814819]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-[#42291C] mb-1 block">體重</label>
                    <input 
                      type="text"
                      value={tempProfile.weight}
                      onChange={(e) => setPetTempProfile({...tempProfile, weight: e.target.value})}
                      placeholder="例如：10.5 kg"
                      className="w-full bg-white border-2 border-[#E8D4BC] rounded-[16px] shadow-clay-input px-3 py-2.5 text-sm font-bold text-[#42291C] outline-none focus:ring-2 focus:ring-[#F6B55F]/20 focus:border-[#814819]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-[#42291C] mb-1 block">過敏史</label>
                    <input
                      type="text"
                      value={tempProfile.allergies}
                      onChange={(e) => setPetTempProfile({...tempProfile, allergies: e.target.value})}
                      placeholder="沒有就填「無」"
                      className="w-full bg-white border-2 border-[#E8D4BC] rounded-[16px] shadow-clay-input px-3 py-2.5 text-sm font-bold text-[#42291C] outline-none focus:ring-2 focus:ring-[#F6B55F]/20 focus:border-[#814819]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-[#42291C] mb-1 block">絕育</label>
                    <select
                      value={tempProfile.neutered}
                      onChange={(e) => setPetTempProfile({...tempProfile, neutered: e.target.value as PetProfile['neutered']})}
                      className="w-full bg-white border-2 border-[#E8D4BC] rounded-[16px] shadow-clay-input px-3 py-2.5 text-sm font-bold text-[#42291C] outline-none focus:ring-2 focus:ring-[#F6B55F]/20 focus:border-[#814819]"
                    >
                      <option value="">未填</option>
                      <option value="yes">已絕育</option>
                      <option value="no">未絕育</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-[#42291C] mb-1 block">晶片號碼</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={tempProfile.chipNumber}
                      onChange={(e) => setPetTempProfile({...tempProfile, chipNumber: e.target.value.replace(/[^\d]/g, '').slice(0, 15)})}
                      placeholder="9～15 碼數字"
                      className="w-full bg-white border-2 border-[#E8D4BC] rounded-[16px] shadow-clay-input px-3 py-2.5 text-sm font-bold text-[#42291C] outline-none focus:ring-2 focus:ring-[#F6B55F]/20 focus:border-[#814819]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-[#42291C] mb-1 flex items-center justify-between">到家日<span className="text-[10px] text-[#814819] font-bold">紀念日有禮</span></label>
                    <input
                      type="date"
                      value={tempProfile.adoptedAt}
                      max={todayTW()}
                      onChange={(e) => setPetTempProfile({...tempProfile, adoptedAt: e.target.value})}
                      className="w-full bg-white border-2 border-[#E8D4BC] rounded-[16px] shadow-clay-input px-3 py-2 text-sm font-bold text-[#42291C] outline-none focus:ring-2 focus:ring-[#F6B55F]/20 focus:border-[#814819]"
                    />
                  </div>
                </div>

                {/* 資料完整度：每補齊一項 +10 P（登入後 每項只給一次） */}
                {(() => {
                  const filled = PROFILE_REWARD_FIELDS.filter(f => !!tempProfile[f.key]);
                  const loggedIn = authStatus === 'authenticated';
                  return (
                    <div className="rounded-2xl border border-[#E8D4BC] bg-[#FFFDF8] px-3 py-2.5">
                      <div className="flex items-center justify-between text-xs font-black text-[#42291C]">
                        <span>檔案完整度 {filled.length}/{PROFILE_REWARD_FIELDS.length}</span>
                        <span className="text-[#814819]">{loggedIn ? `每補一項 +${PROFILE_FIELD_POINTS} P` : '登入後補齊可領 P 幣'}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-[#F8ECDC] overflow-hidden">
                        <div className="h-full bg-[#F6B55F] transition-all" style={{ width: `${(filled.length / PROFILE_REWARD_FIELDS.length) * 100}%` }} />
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {PROFILE_REWARD_FIELDS.map(f => {
                          const done = !!tempProfile[f.key];
                          const got = rewardedFields.includes(f.key);
                          return (
                            <span key={f.key} className={`relative text-[11px] font-bold rounded-full px-2 py-0.5 ${done ? 'bg-[#EBF4EE] text-[#3B6E57]' : 'bg-[#F8ECDC] text-[#73533E]'}`}>
                              {done ? '✓ ' : ''}{f.label}{loggedIn && !got ? ` +${PROFILE_FIELD_POINTS}` : ''}
                              <EarnDot show={loggedIn && !done && profileEarn(f.key)} className="-top-1 -right-1" />
                            </span>
                          );
                        })}
                      </div>
                      <p className="mt-1.5 text-[11px] font-bold text-[#73533E]">資料越完整 AI 推薦越準 按「儲存」才會領點</p>
                    </div>
                  );
                })()}

                <div>
                  <label className="text-xs font-bold text-[#42291C] mb-1 flex items-center justify-between">
                    <span>注意事項 / 特殊需求</span>
                    <span className="text-[10px] text-[#E07A5F] flex items-center font-bold">
                      <AlertCircle className="w-3 h-3 mr-0.5" /> AI 將優先避開風險
                    </span>
                  </label>
                  <textarea 
                    value={tempProfile.notes}
                    onChange={(e) => setPetTempProfile({...tempProfile, notes: e.target.value})}
                    rows={2}
                    placeholder="例如：個性較緊張怕生、對雞肉過敏..."
                    className="w-full bg-white border-2 border-[#E8D4BC] rounded-[16px] shadow-clay-input px-3 py-2 text-sm font-medium text-[#42291C] outline-none focus:ring-2 focus:ring-[#F6B55F]/20 focus:border-[#814819] leading-relaxed resize-none"
                  />
                </div>
              </div>

              <div className="space-y-4 pt-4 border-t border-[#E8D4BC]">
                <h4 className="text-sm font-black text-[#42291C] flex items-center">
                  <span className="w-1.5 h-4 bg-[#4D8B6F] rounded-full mr-2"></span> 健康與預防醫學
                  <span className="ml-2 text-[10px] font-bold text-[#4D8B6F] bg-[#EBF4EE] px-2 py-0.5 rounded-md">AI 自動排程推播</span>
                </h4>

                {/* 健康提醒：依目前填的日期與週期即時算出下次到期日 */}
                <div className="rounded-2xl border border-[#E8D4BC] bg-white p-3 space-y-2" aria-live="polite">
                  <p className="text-xs font-black text-[#42291C]">健康提醒</p>
                  {healthSchedule({
                    // 打卡列選了日期：馬上用那個日期試算下次日期和剩幾天（按記錄完成才會存）
                    ...tempProfile,
                    medLastDate: taskDates.med || tempProfile.medLastDate,
                    vaccineLastDate: taskDates.vaccine || tempProfile.vaccineLastDate,
                    checkupLastDate: taskDates.checkup || tempProfile.checkupLastDate,
                  }).map((h: HealthItem) => {
                    const savedLast = ({ med: tempProfile.medLastDate, vaccine: tempProfile.vaccineLastDate, checkup: tempProfile.checkupLastDate } as Record<string, string>)[h.key];
                    const picked = taskDates[h.key];
                    const previewing = !!picked && picked !== savedLast;
                    const tone = h.status === 'overdue' ? 'bg-[#FDECEA] text-[#B4382B] border-[#F3C1BA]'
                      : h.status === 'soon' ? 'bg-[#FFF4E0] text-[#A86412] border-[#F5D9A8]'
                      : h.status === 'ok' ? 'bg-[#EBF4EE] text-[#3B6E57] border-[#CDE3DC]'
                      : 'bg-[#F8ECDC] text-[#73533E] border-[#E8D4BC]';
                    return (
                      <div key={h.key} className={`rounded-xl border px-3 py-2 ${tone}`}>
                        <p className="text-sm font-black">{h.status === 'none' ? `${h.label}：還沒填上次日期` : dueLabel(h)}</p>
                        {h.status !== 'none' && (
                          <p className="text-[11px] font-bold opacity-80">
                            {h.key === 'checkup' ? '建議每年一次' : `${h.product || (h.key === 'med' ? '藥品名稱未填' : '疫苗名稱未填')}・${h.estimated ? `依預設週期推估（每 ${h.intervalDays} 天）` : `週期每 ${h.intervalDays} 天`}`}
                          </p>
                        )}
                        {renderTaskRow(h.key)}
                        {previewing && (
                          <p className="mt-1 text-[10px] font-black">
                            ↑ 依你選的日期試算 按「記錄完成」才會存起來
                            {savedLast && picked! < savedLast ? '（比目前紀錄早 會更正上次日期 不發點）' : ''}
                          </p>
                        )}
                      </div>
                    );
                  })}
                  {/* 每月體重回報 */}
                  <div className="rounded-xl border px-3 py-2 bg-[#F8ECDC] text-[#5E5248] border-[#E8D4BC]">
                    <p className="text-sm font-black">每月體重回報{tempProfile.weight ? `：目前 ${tempProfile.weight}` : ''}</p>
                    {renderTaskRow('weight')}
                  </div>
                  {authStatus !== 'authenticated' && (
                    <p className="text-[11px] font-bold text-[#73533E]">登入後可以打卡記錄 按時完成能領 P 幣</p>
                  )}
                </div>

                <div>
                  <label className="text-xs font-bold text-[#42291C] mb-1 block">上次年度健檢日期</label>
                  <input
                    type="date"
                    value={tempProfile.checkupLastDate}
                    onChange={(e) => setPetTempProfile({...tempProfile, checkupLastDate: e.target.value})}
                    className="w-full bg-white border border-[#E8D4BC] rounded-xl px-3 py-2 text-sm font-bold text-[#42291C] outline-none focus:ring-2 focus:ring-[#F6B55F]/20 focus:border-[#814819]"
                  />
                </div>

                <div className="bg-[#EBF4EE]/60 border border-[#CDE3DC] rounded-2xl p-4 space-y-3">
                  <div className="flex items-center text-[#3B6E57] font-black text-xs mb-2">
                    <Pill className="w-4 h-4 mr-1.5" /> 定期驅蟲 / 心絲蟲用藥
                  </div>
                  <div>
                    <label className="text-xs font-bold text-[#42291C] mb-1 block">使用廠牌名稱</label>
                    <input 
                      type="text"
                      value={tempProfile.medBrand}
                      onChange={(e) => setPetTempProfile({...tempProfile, medBrand: e.target.value})}
                      placeholder="例如：全能狗S、犬新寶、一錠除..."
                      className="w-full bg-white border-2 border-[#CDE3DC] rounded-[16px] shadow-clay-input px-3 py-2 text-sm font-bold text-[#42291C] outline-none focus:ring-2 focus:ring-[#4D8B6F]/20 focus:border-[#4D8B6F]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-[#42291C] mb-1 block">上次服用日期</label>
                    <input 
                      type="date"
                      value={tempProfile.medLastDate}
                      onChange={(e) => setPetTempProfile({...tempProfile, medLastDate: e.target.value})}
                      className="w-full bg-white border-2 border-[#CDE3DC] rounded-[16px] shadow-clay-input px-3 py-2 text-sm font-bold text-[#42291C] outline-none focus:ring-2 focus:ring-[#4D8B6F]/20 focus:border-[#4D8B6F]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-[#42291C] mb-1 block">多久吃一次</label>
                    <select
                      value={tempProfile.medIntervalDays || ''}
                      onChange={(e) => setPetTempProfile({...tempProfile, medIntervalDays: e.target.value})}
                      className="w-full bg-white border-2 border-[#CDE3DC] rounded-[16px] shadow-clay-input px-3 py-2 text-sm font-bold text-[#42291C] outline-none focus:ring-2 focus:ring-[#4D8B6F]/20 focus:border-[#4D8B6F]"
                    >
                      <option value="">依藥品推估（每 {defaultMedDays(tempProfile.medBrand)} 天）</option>
                      <option value="30">每個月（30 天）</option>
                      <option value="84">每 12 週（84 天）</option>
                      <option value="90">每 3 個月（90 天）</option>
                    </select>
                  </div>
                </div>

                <div className="bg-[#EBF2F8]/60 border border-[#CBDDE9] rounded-2xl p-4 space-y-3">
                  <div className="flex items-center text-[#2D5B84] font-black text-xs mb-2">
                    <Syringe className="w-4 h-4 mr-1.5" /> 年度核心疫苗紀錄
                  </div>
                  <div>
                    <label className="text-xs font-bold text-[#42291C] mb-1 block">疫苗名稱</label>
                    <input 
                      type="text"
                      value={tempProfile.vaccineName}
                      onChange={(e) => setPetTempProfile({...tempProfile, vaccineName: e.target.value})}
                      placeholder="例如：十合一疫苗、狂犬病疫苗"
                      className="w-full bg-white border-2 border-[#CBDDE9] rounded-[16px] shadow-clay-input px-3 py-2 text-sm font-bold text-[#42291C] outline-none focus:ring-2 focus:ring-[#2D5B84]/20 focus:border-[#2D5B84]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-[#42291C] mb-1 block">上次施打日期</label>
                    <input 
                      type="date"
                      value={tempProfile.vaccineLastDate}
                      onChange={(e) => setPetTempProfile({...tempProfile, vaccineLastDate: e.target.value})}
                      className="w-full bg-white border-2 border-[#CBDDE9] rounded-[16px] shadow-clay-input px-3 py-2 text-sm font-bold text-[#42291C] outline-none focus:ring-2 focus:ring-[#2D5B84]/20 focus:border-[#2D5B84]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-[#42291C] mb-1 block">多久打一次</label>
                    <select
                      value={tempProfile.vaccineIntervalDays || ''}
                      onChange={(e) => setPetTempProfile({...tempProfile, vaccineIntervalDays: e.target.value})}
                      className="w-full bg-white border-2 border-[#CBDDE9] rounded-[16px] shadow-clay-input px-3 py-2 text-sm font-bold text-[#42291C] outline-none focus:ring-2 focus:ring-[#2D5B84]/20 focus:border-[#2D5B84]"
                    >
                      <option value="">依預設推估（每 {defaultVaccineDays(tempProfile.birthday, tempProfile.vaccineLastDate)} 天）</option>
                      <option value="21">幼犬貓基礎疫苗（21 天）</option>
                      <option value="28">幼犬貓基礎疫苗（28 天）</option>
                      <option value="365">每年（365 天）</option>
                      <option value="1095">每 3 年（1095 天）</option>
                    </select>
                  </div>
                </div>

              </div>
            </div>

            {authStatus !== 'authenticated' && authProviders.length > 0 && (
              <p className="px-6 pt-3 text-[11px] text-[#73533E] bg-[#FFFDF8]">
                目前未登入，檔案只會存在這台裝置。按右上角「登入」即可存進帳號。
              </p>
            )}
            <div className="px-6 py-4 border-t border-[#E8D4BC] flex space-x-3 shrink-0 bg-[#FFFDF8]">
              <button
                onClick={() => setIsPetModalOpen(false)}
                className="flex-[0.5] bg-[#F8ECDC] hover:bg-[#E8D4BC] text-[#42291C] font-black text-sm py-3.5 rounded-2xl transition-colors"
              >
                取消
              </button>
              <button
                onClick={handleSavePetProfile}
                className="relative flex-1 bg-[#F6B55F] hover:bg-[#FFC575] text-[#42291C] font-black text-sm py-3.5 rounded-2xl shadow-clay-gold active:translate-y-[2px] active:shadow-clay-pressed transition-transform active:scale-95"
              >
                儲存檔案並更新 AI 排程
                {/* 補好的欄位還沒領點：按儲存就能領 */}
                <EarnDot
                  show={authStatus === 'authenticated' && PROFILE_REWARD_FIELDS.some(f => !!tempProfile[f.key] && profileEarn(f.key))}
                  className="-top-1 -right-1"
                  label="儲存後可以領檔案完整度的 P 幣"
                />
              </button>
            </div>

          </div>
        </div>
      )}

      {/* 定位載入中 UI */}
      {notice && (
        <div role="status" className="absolute top-20 md:top-6 left-1/2 -translate-x-1/2 z-[90] bg-[#42291C]/90 backdrop-blur-md text-white text-xs md:text-sm font-bold px-4 py-2.5 rounded-full shadow-lg pointer-events-none max-w-[90vw] text-center">
          {notice}
        </div>
      )}

      {locationStatus === 'loading' && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-[#FAF6F0]/80 backdrop-blur-sm">
          <div className="bg-white rounded-3xl p-6 shadow-xl flex flex-col items-center max-w-xs text-center border border-[#E8D4BC]">
            <div className="w-16 h-16 mb-4 animate-bounce">
              <span className="text-5xl">🛰️</span>
            </div>
            <h3 className="text-[#42291C] font-black text-lg mb-2">正在與外太空連線...</h3>
            <p className="text-[#73533E] text-sm font-bold leading-relaxed">
              正在為您定位中！請稍候，我們保證沒有被外星人綁架 👽
            </p>
          </div>
        </div>
      )}

      {/* 幫忙回報視窗 */}
      {reportPrompt && (
        <ReportPrompt
          store={reportPrompt.store}
          stage={reportPrompt.stage}
          here={userLocation}
          onStage={stage => setReportPrompt(prev => (prev ? { ...prev, stage } : prev))}
          onClose={closeReportPrompt}
          onNotYet={notYetVisited}
          onAnswered={() => { reportDirty.current = true; }}
          onPoints={(p, pending) => { setCoins(p); setPendingCoins(pending); }}
          onLogin={() => signIn('google')}
        />
      )}

      {/* 定位被拒絕 UI */}
      {/* 沒有定位：不擋畫面，只在上方提示一次 */}
      {locationStatus === 'denied' && (
        <div role="status" className="absolute z-[25] left-3 right-3 top-[156px] md:top-24 md:left-1/2 md:right-auto md:-translate-x-1/2 md:w-[440px] pointer-events-auto bg-[#FFFDF8]/95 backdrop-blur-xl rounded-2xl shadow-lg ring-1 ring-[#E8D4BC] px-4 py-3 flex items-start gap-3 animate-in fade-in">
          <MapPin className="w-4 h-4 mt-0.5 text-[#814819] shrink-0" aria-hidden="true" />
          <p className="flex-1 text-xs leading-relaxed text-[#42291C]">
            沒有取得你的位置，先以<b>台北市大安區</b>為中心。到瀏覽器設定允許「位置」後重新整理，就能找你附近的店；也可以直接跟 AI 說地點。
          </p>
          <button type="button" onClick={() => setLocationStatus('error')} aria-label="關閉提示" className="p-1 -m-1 text-[#73533E] hover:text-[#42291C]">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}