import { NextResponse } from 'next/server';
import { getCurrentUserId } from '@/lib/auth';
import { celebrationsToday, claimCelebration, type CelebrationKind } from '@/lib/pet-rewards';

export const dynamic = 'force-dynamic';

// 今天有沒有毛孩生日或到家紀念日（前 3 隻）
export async function GET() {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ items: [] });
  try {
    return NextResponse.json({ items: await celebrationsToday(userId) });
  } catch (e: any) {
    console.error('[api/celebrations] 讀取失敗', e?.message);
    return NextResponse.json({ items: [] }, { status: 503 });
  }
}

// 領取 { petId, kind: birthday|anniversary }
export async function POST(req: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: '請先登入' }, { status: 401 });
  const body = await req.json().catch(() => null);
  const kind = body?.kind as CelebrationKind;
  if (typeof body?.petId !== 'string' || !['birthday', 'anniversary'].includes(kind)) return NextResponse.json({ error: '參數錯誤' }, { status: 400 });
  try {
    const r = await claimCelebration(userId, body.petId, kind);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 409 });
    return NextResponse.json(r);
  } catch (e: any) {
    console.error('[api/celebrations] 領取失敗', e?.message);
    return NextResponse.json({ error: '暫時領不了 等一下再試' }, { status: 503 });
  }
}
