import { NextResponse } from 'next/server';
import { townOfPoint } from '@/lib/tw-towns';
import { clientKey, takeDailyQuota } from '@/lib/usage-limit';
import {
  buildMapsSystem, buildSearchSystem, buildUserPrompt, parseMaps, parseSearch, textOf,
  type GroundingRequest, type GroundingResult,
} from '@/lib/grounding';

// AI 查證（Grounding）。找店時由前端在店家標上地圖後呼叫，地圖與網路分享兩個查詢同時進行。
// 用輕量模型求快；任何一邊沒有來源、逾時或失敗就略過那一邊，不影響一般搜尋結果。
const MODEL = process.env.GROUNDING_MODEL || 'gemini-3.5-flash-lite';
const TIMEOUT_MS = 8000;
// 每日上限：Google 搜尋與 Google 地圖 Grounding 各有每月 5,000 次免費額度，每天 150 次約落在免費額度內
const DAILY_TOTAL = Number(process.env.GROUNDING_DAILY_CAP) || 150;
const DAILY_PER_CLIENT = Number(process.env.GROUNDING_DAILY_PER_CLIENT) || 30;

async function callGemini(apiKey: string, system: string, user: string, tool: object, lat: number, lng: number) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      signal: ctrl.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        tools: [tool],
        toolConfig: { retrievalConfig: { latLng: { latitude: lat, longitude: lng }, languageCode: 'zh-TW' } },
        // 上限放寬：模型會先思考再回答 600 太緊時會在寫出內容前就被截斷（回答變空白）；長度由提示詞控制
        generationConfig: { temperature: 0.2, maxOutputTokens: 2048 },
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      console.error('[api/grounding] Gemini 失敗', data?.error?.message);
      return { __error: `http_${res.status}` };
    }
    return data;
  } catch (e: any) {
    console.warn('[api/grounding] 逾時或錯誤', e?.name || e?.message);
    return { __error: e?.name === 'AbortError' ? 'timeout' : 'fetch_error' };
  } finally {
    clearTimeout(timer);
  }
}

// 每一路查證的狀態：錯誤、結束原因、有沒有文字、來源與引用的數量
function diagOf(data: any) {
  if (!data) return { status: 'no_data' };
  if (data.__error) return { status: data.__error };
  const c = data?.candidates?.[0];
  const gm = c?.groundingMetadata;
  return {
    status: 'ok',
    retried: !!data.__retried,
    finish: c?.finishReason ?? null,
    hasText: !!textOf(data),
    gm: gm ? Object.keys(gm) : null,
    queries: (gm?.webSearchQueries || gm?.retrievalQueries || []).length,
    chunks: Array.isArray(gm?.groundingChunks) ? gm.groundingChunks.length : 0,
    supports: Array.isArray(gm?.groundingSupports) ? gm.groundingSupports.length : 0,
  };
}

export async function POST(req: Request) {
  const empty: GroundingResult = { maps: null, search: null };
  if (process.env.GROUNDING_DISABLED === '1') return NextResponse.json(empty);
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return NextResponse.json(empty);

  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json(empty, { status: 400 }); }
  const lat = Number(body?.lat), lng = Number(body?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || typeof body?.need !== 'string' || !body.need.trim()) {
    return NextResponse.json(empty, { status: 400 });
  }
  const r: GroundingRequest = {
    question: String(body.question || '').slice(0, 300),
    need: body.need.trim().slice(0, 30),
    features: (Array.isArray(body.features) ? body.features : []).filter((f: unknown) => typeof f === 'string').slice(0, 2).map((f: string) => f.slice(0, 12)),
    // 家長沒講地點＝目前所在地：用內政部鄉鎮界線查出「縣市＋區」（Google 搜尋看不到座標）
    area: typeof body.area === 'string' && body.area.trim()
      ? body.area.trim().slice(0, 40)
      : (townOfPoint(lat, lng) ? `${townOfPoint(lat, lng)}（我目前所在地）` : null),
    radiusKm: Math.min(Math.max(Number(body.radiusKm) || 5, 2), 15),
    lat, lng,
  };
  if (!(await takeDailyQuota('grounding', clientKey(req), DAILY_PER_CLIENT, DAILY_TOTAL))) {
    console.info('[api/grounding] 已達每日上限，略過');
    return NextResponse.json(empty);
  }
  const user = buildUserPrompt(r);
  const t0 = Date.now();
  // 地圖這一路模型有時不呼叫工具就直接回答（沒有 groundingMetadata）：同樣的請求再試一次
  const mapsOnce = async () => {
    const sys = buildMapsSystem(r.features);
    const first: any = await callGemini(apiKey, sys, user, { googleMaps: {} }, lat, lng);
    if (first && !first.__error && !first?.candidates?.[0]?.groundingMetadata) {
      const second: any = await callGemini(apiKey, sys, user, { googleMaps: {} }, lat, lng);
      if (second && !second.__error) return { ...second, __retried: true };
    }
    return first;
  };
  const [mapsData, searchData] = await Promise.all([
    mapsOnce(),
    callGemini(apiKey, buildSearchSystem(r.features), user, { googleSearch: {} }, lat, lng),
  ]);
  const result: GroundingResult = { maps: parseMaps(mapsData, r.features), search: parseSearch(searchData, r.features) };
  // 診斷：只回狀態與數量 不含生成文字（查哪一路沒有結果時用）
  const diag = { maps: diagOf(mapsData), search: diagOf(searchData) };
  console.info('[api/grounding]', JSON.stringify({ ms: Date.now() - t0, maps: !!result.maps, search: !!result.search, features: r.features.length, diag }));
  // 正式站不回傳診斷 只記在伺服器紀錄
  return NextResponse.json(process.env.VERCEL_ENV === 'production' ? result : { ...result, diag });
}
