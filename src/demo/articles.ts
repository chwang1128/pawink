// 示範網路文章：虛構的部落格與論壇分享摘要，提到的都是示範店家（src/demo/stores.ts）
// conds 是文章有談到的飼主回報題目代號，用來挑出和家長條件有關的文章
import type { ServiceCategoryKey } from '@/lib/service-categories';
import type { DemoArea } from './stores';

export interface DemoArticle {
  id: string;
  area: DemoArea;
  cats: ServiceCategoryKey[];
  title: string;
  source: string;
  date: string;
  summary: string;
  storeIds: string[];
  conds: string[];
}

export const makeDemoArticle = (n: number, area: DemoArea, cats: ServiceCategoryKey[], title: string, source: string, date: string, summary: string, stores: number[], conds: string[] = []): DemoArticle => ({
  id: `demo-art-${area}-${n}`, area, cats, title, source, date, summary,
  storeIds: stores.map(x => `demo-${area}-${String(x).padStart(2, '0')}`), conds,
});

const a = makeDemoArticle;

export const DEMO_ARTICLES: DemoArticle[] = [
  // ===== 台北市大安區 =====
  a(1, 'daan', ['boarding'], '14 歲老柴第一次住旅館 我挑了這兩家', '毛孩日記（示範部落格）', '2026-11-30',
    '作者比較兩家大安區寄宿 暖窩毛孩旅館晚上有保母輪值也不關籠 瑞安老犬照護之家可以幫忙餵藥 最後選了瑞安', [1, 5], ['no_cage', 'staff_overnight']),
  a(2, 'daan', ['boarding'], '出國十天 寄宿每天傳影片真的很安心', '汪星人生活誌（示範）', '2026-12-08',
    '分享住暖窩毛孩旅館的經驗 每天收到兩次照片和一段影片 回家後狗狗狀態很好', [1], ['photo_updates', 'no_cage']),
  a(3, 'daan', ['boarding'], '寄宿前一定要問清楚：晚上到底有沒有人', 'PTT 寵物板整理（示範）', '2026-11-15',
    '網友整理問寄宿要注意的事 提到安和慢活犬舍白天很好但晚上沒人 森呼吸寵物安親依個性安排籠位或獨立房', [2, 3], ['staff_overnight', 'no_cage']),
  a(4, 'daan', ['boarding', 'daycare'], '上班族的救星 大安區狗狗安親班心得', '城市狗日常（示範）', '2026-10-28',
    '白天把狗送去上班族狗狗安親班 不關籠還會帶散步 只是不能過夜', [8], ['no_cage']),
  a(5, 'daan', ['vet', 'emergency_vet'], '凌晨兩點狗狗誤食巧克力 急診實錄', '毛孩日記（示範部落格）', '2026-12-02',
    '半夜送大安仁心動物醫院 值班獸醫馬上催吐 作者提醒到院前先打電話', [9], ['night_emergency']),
  a(6, 'daan', ['vet', 'emergency_vet'], '夜間急診比較：費用和等待時間', '寵物爸媽交流版（示範）', '2026-11-19',
    '比較大安仁心與夜光急診 兩家夜間都有醫師 夜光急診費用說明比較少', [9, 14], ['night_emergency', 'fee_list']),
  a(7, 'daan', ['vet'], '怕看醫生的貓 終於找到貓專科', '喵喵研究室（示範）', '2026-11-05',
    '敦南貓咪專科醫院有貓專用診間 候診不會聽到狗叫 但晚上沒有急診', [10], ['cat_friendly', 'night_emergency']),
  a(8, 'daan', ['vet', 'exotic_vet'], '兔子腸胃停滯 特寵醫院救了牠', '兔兔森林（示範）', '2026-12-10',
    '森林小獸特寵診所看兔子很有經驗 作者建議先預約', [11], ['exotic_ok']),
  a(9, 'daan', ['grooming'], '黃金獵犬洗澡不用再跑遠了', '大狗俱樂部（示範）', '2026-12-04',
    '大狗洗澎澎有大型犬美容台 還能到府接送 泡泡尾巴不收大型犬但可以看美容過程', [17, 15], ['groom_large_dog', 'pickup', 'owner_can_watch']),
  a(10, 'daan', ['grooming'], '貓咪美容不用麻醉的店', '喵喵研究室（示範）', '2026-11-12',
    '棉花糖貓咪美容一次只接一隻貓 作者家的貓很緊張也順利完成', [16], ['cat_ok']),
  a(11, 'daan', ['pet_friendly_dining'], '大安區帶狗吃早午餐 這家可以落地', '城市狗日常（示範）', '2026-12-12',
    '汪喵早午餐室內可以讓狗落地 有寵物鬆餅 巷弄狗狗咖啡則需要推車', [20, 21], ['indoor_ok', 'floor_ok', 'pet_menu']),
  a(12, 'daan', ['pet_friendly_dining'], '大狗能去的餐廳清單', '大狗俱樂部（示範）', '2026-11-22',
    '綠蔭露台餐館戶外區歡迎大狗 但不能進室內 森林系寵物餐廳假日人多要早點到', [22, 24], ['large_dog', 'indoor_ok']),
  a(13, 'daan', ['supplies'], '處方飼料哪裡買 大安區用品店整理', '寵物爸媽交流版（示範）', '2026-10-30',
    '好好寵物用品有處方飼料 店員會問獸醫開的品項 毛孩鮮食坊以鮮食為主', [26, 25], ['rx_food', 'fresh_food']),
  a(14, 'daan', ['memorial'], '送走陪伴 15 年的老狗 生命禮儀的選擇', '毛孩日記（示範部落格）', '2026-10-18',
    '星河寵物生命禮儀可以到府接體 個別火化 作者分享整個流程', [27], []),
  a(15, 'daan', ['dog_park', 'training'], '暴衝的狗也能去運動區嗎', '城市狗日常（示範）', '2026-11-26',
    '在乖乖狗行為教室上完課後 去瑞安河濱狗狗運動區練習 有圍欄但沒有飲水', [30, 29], ['fenced_area', 'water']),

  // ===== 新竹市一帶 =====
  a(1, 'hsinchu', ['boarding'], '新竹寄宿不關籠又有夜班保母的只有這幾家', '風城毛孩誌（示範部落格）', '2026-12-06',
    '作者實際參觀 竹風毛孩旅館與東門老狗安養所晚上都有人 光復犬犬渡假村是籠位', [1, 2, 3], ['no_cage', 'staff_overnight']),
  a(2, 'hsinchu', ['boarding'], '老狗術後住宿 東門安養所心得', '竹科狗爸日記（示範）', '2026-11-24',
    '狗狗開完刀住東門老狗安養所 晚上有人巡房 每天回報傷口狀況', [2], ['staff_overnight', 'photo_updates']),
  a(3, 'hsinchu', ['boarding'], '山腳下渡假屋草皮很大 但晚上要注意', 'Dcard 寵物板整理（示範）', '2026-11-18',
    '網友說山腳下寵物渡假屋白天草皮很好玩 但晚上店員不住店 老狗或需要照顧的要考慮', [5], ['staff_overnight', 'no_cage']),
  a(4, 'hsinchu', ['boarding'], '貓咪寄宿推薦 一貓一房', '喵在新竹（示範）', '2026-12-01',
    '晨曦貓旅館只收貓 每隻貓一個房間 不會和狗一起', [6], ['cat_ok', 'no_cage']),
  a(5, 'hsinchu', ['boarding', 'daycare'], '竹科上班族狗狗安親實測', '竹科狗爸日記（示範）', '2026-11-09',
    '竹科工程師狗狗安親早上七點就開 不關籠 但沒有過夜 要住宿得找竹風毛孩旅館', [8, 1], ['no_cage', 'staff_overnight']),
  a(6, 'hsinchu', ['vet', 'emergency_vet'], '半夜狗狗抽搐 風城 24H 急診經驗', '風城毛孩誌（示範部落格）', '2026-12-11',
    '風城24H動物醫院半夜有醫師 停車方便 有住院加護', [9], ['night_emergency', 'parking']),
  a(7, 'hsinchu', ['vet', 'emergency_vet'], '新竹夜間急診怎麼選', '新竹爸媽互助版（示範）', '2026-11-28',
    '星光夜間動物急診網友評價兩極 有人說很快 也有人說費用沒說清楚 風城24H收費比較透明', [14, 9], ['night_emergency', 'fee_list']),
  a(8, 'hsinchu', ['vet'], '貓專科低壓力看診真的有差', '喵在新竹（示範）', '2026-11-03',
    '竹塹貓專科診所有貓專用診間 晚上沒有看診', [10], ['cat_friendly']),
  a(9, 'hsinchu', ['vet', 'exotic_vet'], '養守宮的人看過來 新竹特寵醫院', '爬蟲小日子（示範）', '2026-12-07',
    '小獸醫鳥類爬蟲診所會看爬蟲和鳥 停車位不多', [11], ['exotic_ok', 'parking']),
  a(10, 'hsinchu', ['grooming'], '上班沒空帶狗洗澡？到府接送美容', '竹科狗爸日記（示範）', '2026-12-09',
    '泡泡竹美容沙龍可以到府接送 大狗也能洗 柴柴洗香香則可以在旁邊看但不收大狗', [15, 17], ['pickup', 'groom_large_dog', 'owner_can_watch']),
  a(11, 'hsinchu', ['grooming'], '貓咪洗澡不用鎮定劑', '喵在新竹（示範）', '2026-11-21',
    '喵星人美容所全預約 貓咪專門 作者家的貓第一次沒有哈氣', [16], ['cat_ok', 'groom_by_appointment']),
  a(12, 'hsinchu', ['pet_friendly_dining'], '新竹帶狗吃飯 可以落地的餐廳', '風城毛孩誌（示範部落格）', '2026-12-13',
    '風城汪汪食堂室內可以落地 有寵物餐 竹北狗狗早午餐室內需要推車', [20, 21], ['indoor_ok', 'floor_ok', 'pet_menu']),
  a(13, 'hsinchu', ['pet_friendly_dining'], '晚上帶狗散步順便吃飯', 'Dcard 寵物板整理（示範）', '2026-11-14',
    '綠意寵物友善餐酒館晚上營業 戶外區大 公園旁露天餐館只有戶外座位', [24, 22], ['floor_ok', 'indoor_ok']),
  a(14, 'hsinchu', ['supplies'], '新竹鮮食與處方飼料哪裡買', '新竹爸媽互助版（示範）', '2026-10-26',
    '竹北毛孩鮮食所手作鮮食 東區寵物雜貨舖有處方飼料 店員建議很專業', [25, 26], ['fresh_food', 'rx_food']),
  a(15, 'hsinchu', ['dog_park', 'training', 'memorial'], '幼犬社會化從運動區開始', '風城毛孩誌（示範部落格）', '2026-11-30',
    '好學生狗狗學校的課程會帶去青草地狗狗運動區練習 有圍欄和飲水', [30, 29], ['fenced_area', 'water']),
];
