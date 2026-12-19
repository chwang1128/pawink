import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUserId } from '@/lib/auth';
import { ITEM_BY_SKU } from '@/lib/vpet/catalog';
import { HEALTH_LABEL, PROFILE_FIELD_LABEL, type ProfileField } from '@/lib/pet-rewards';

// 點數明細（唯讀）：目前餘額、累計獲得、累計消耗、每一筆增減
// 只讀 User.points 與 PointLedger，不改任何點數計算
export const dynamic = 'force-dynamic';

const REASON: Record<string, string> = {
  report: '回報店家資訊',
  purchase: '商店購買',
  checkin: '每日簽到',
  weekly_login: '每週登入獎勵',
  daily_care: '每日任務完成',
  signup: '註冊禮',
  health_vaccine: HEALTH_LABEL.vaccine,
  health_checkup: HEALTH_LABEL.checkup,
  health_med: HEALTH_LABEL.med,
  health_weight: HEALTH_LABEL.weight,
  profile: '補齊毛孩檔案',
  birthday: '毛孩生日禮',
  anniversary: '到家紀念日禮',
  expire: '點數到期',
};

function labelOf(reason: string, refId: string | null) {
  if (reason === 'purchase' && refId?.startsWith('item:')) {
    const item = ITEM_BY_SKU[refId.slice(5)];
    if (item) return `商店購買 ${item.name}`;
  }
  if (reason === 'profile') {
    const f = refId?.split(':')[1] as ProfileField | undefined;
    if (f && PROFILE_FIELD_LABEL[f]) return `補齊毛孩檔案：${PROFILE_FIELD_LABEL[f]}`;
  }
  return REASON[reason] ?? '點數異動';
}

export async function GET(req: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ loggedIn: false }, { status: 401 });
  const limit = Math.max(1, Math.min(100, Number(new URL(req.url).searchParams.get('limit')) || 50));
  try {
    const [user, rows, earnedAgg, spentAgg, pendingAgg] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { points: true } }),
      prisma.pointLedger.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: limit,
        select: { id: true, amount: true, reason: true, refId: true, status: true, createdAt: true },
      }),
      prisma.pointLedger.aggregate({ where: { userId, status: 'granted', amount: { gt: 0 } }, _sum: { amount: true } }),
      prisma.pointLedger.aggregate({ where: { userId, status: 'granted', amount: { lt: 0 } }, _sum: { amount: true } }),
      prisma.pointLedger.aggregate({ where: { userId, status: 'pending' }, _sum: { amount: true } }),
    ]);
    if (!user) return NextResponse.json({ loggedIn: false }, { status: 401 });
    const earned = earnedAgg._sum.amount ?? 0;
    const spent = -(spentAgg._sum.amount ?? 0);
    // 註冊禮是 User.points 的預設值 不在帳本裡：用餘額和帳本的差額補一筆 讓明細對得起來
    const gift = user.points - (earned - spent);
    const items = rows.map(r => ({
      id: r.id, amount: r.amount, label: labelOf(r.reason, r.refId), status: r.status, at: r.createdAt.toISOString() as string | null,
    }));
    const showGift = gift > 0 && rows.length < limit;
    if (showGift) items.push({ id: 'signup', amount: gift, label: gift === 100 ? REASON.signup : '註冊禮與其他調整', status: 'granted', at: null }); // User 沒有建立時間欄位 註冊禮不顯示日期
    return NextResponse.json({
      loggedIn: true,
      balance: user.points,
      pending: pendingAgg._sum.amount ?? 0,
      earned: earned + Math.max(0, gift),
      spent,
      items,
    });
  } catch (e: any) {
    console.error('[api/me/points] 讀取失敗', e?.message);
    return NextResponse.json({ error: '讀取失敗' }, { status: 500 });
  }
}
