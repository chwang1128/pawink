import { NextResponse } from 'next/server';
import { getPlaceSummary, toSearchResult, PLACE_ID_PATTERN, PlacesApiError } from '@/lib/places';

export const dynamic = 'force-dynamic';

// 用 Google 地點 ID 查店家基本資料：AI 查證（Gemini 的 Google 地圖工具）提到、但不在搜尋結果裡的店
// POST { ids: string[] }（最多 5 個） → { results: [...] } 格式同 /api/places；查不到的略過
const MAX_IDS = 5;

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const ids: string[] = Array.isArray(body?.ids)
    ? Array.from(new Set(body.ids.filter((x: unknown): x is string => typeof x === 'string' && PLACE_ID_PATTERN.test(x)))).slice(0, MAX_IDS) as string[]
    : [];
  if (!ids.length) return NextResponse.json({ results: [] });
  try {
    const found = await Promise.all(ids.map(id => getPlaceSummary(id).catch(e => {
      if (e instanceof PlacesApiError && e.status >= 500) throw e;
      return null;
    })));
    return NextResponse.json({ results: found.filter((p): p is NonNullable<typeof p> => !!p).map(toSearchResult) });
  } catch (error: any) {
    console.error('[api/places/by-ids] 查詢失敗', error?.status, error?.message);
    return NextResponse.json({ error: '店家資料暫時無法讀取', results: [] }, { status: 502 });
  }
}
