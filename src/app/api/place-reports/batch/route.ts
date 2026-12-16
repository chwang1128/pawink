import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { tallyFor } from '@/lib/report-trust';

// 一次查多家店的飼主回報結論（給搜尋結果卡片逐項標示用）
// POST { placeIds: string[], keys: string[] } → { results: { [placeId]: { [key]: { verdict, yes, no } } } }
const PLACE_ID = /^[A-Za-z0-9_-]{10,300}$/;
const KEY = /^[a-z_]{2,40}$/;

export async function POST(req: Request) {
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: '參數錯誤' }, { status: 400 }); }
  const placeIds: string[] = (Array.isArray(body?.placeIds) ? body.placeIds : []).filter((x: unknown) => typeof x === 'string' && PLACE_ID.test(x)).slice(0, 20);
  const keys: string[] = (Array.isArray(body?.keys) ? body.keys : []).filter((x: unknown) => typeof x === 'string' && KEY.test(x)).slice(0, 3);
  if (!placeIds.length || !keys.length) return NextResponse.json({ results: {} });
  try {
    // 先一次找出哪些店有回報，沒有回報的店不用逐家計算
    const hit = await prisma.placeReport.findMany({ where: { placeId: { in: placeIds }, question: { in: keys } }, select: { placeId: true }, distinct: ['placeId'] });
    const results: Record<string, Record<string, { verdict: string; yes: number; no: number }>> = {};
    for (const { placeId } of hit) {
      const t = await tallyFor(prisma, placeId, keys);
      results[placeId] = Object.fromEntries(keys.map(k => [k, { verdict: t[k].verdict, yes: t[k].yes, no: t[k].no }]));
    }
    return NextResponse.json({ results });
  } catch (e: any) {
    console.error('[api/place-reports/batch] 讀取失敗', e?.message);
    return NextResponse.json({ results: {} });
  }
}
