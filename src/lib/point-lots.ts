// P 幣 12 個月到期（第 3 批）
// 做法：每次餘額多出來的點數記成一批（PointLot）12 個月後到期；餘額變少就從最早到期的批次扣
// 不改各個發點、扣點的程式：在讀點數（pointsSummary）和購買前跑一次 syncPointLots 對帳
// 同一個使用者的對帳用 SELECT ... FOR UPDATE 鎖住 User 那一列 避免同時對帳重複建批次
import type { PrismaClient } from '@prisma/client';

export const POINT_LIFETIME_MONTHS = 12;
export const EXPIRE_WARN_DAYS = 30;

const addMonths = (d: Date, n: number) => { const x = new Date(d); x.setUTCMonth(x.getUTCMonth() + n); return x; };

export async function syncPointLots(db: PrismaClient, userId: string): Promise<{ expired: number }> {
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ points: number }>>`SELECT "points" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
    if (!rows.length) return { expired: 0 };
    let balance = Number(rows[0].points);
    const now = new Date();
    const lots = await tx.pointLot.findMany({ where: { userId, remaining: { gt: 0 } }, orderBy: [{ expiresAt: 'asc' }, { createdAt: 'asc' }] });
    const total = lots.reduce((s, l) => s + l.remaining, 0);

    if (balance > total) {
      // 新拿到的點數（簽到 任務 回報入帳 註冊禮 舊有餘額）：從現在起算 12 個月
      await tx.pointLot.create({ data: { userId, amount: balance - total, remaining: balance - total, expiresAt: addMonths(now, POINT_LIFETIME_MONTHS) } });
    } else if (balance < total) {
      // 花掉的點數：先扣最早到期的
      let need = total - balance;
      for (const l of lots) {
        if (need <= 0) break;
        const take = Math.min(l.remaining, need);
        await tx.pointLot.update({ where: { id: l.id }, data: { remaining: l.remaining - take } });
        l.remaining -= take;
        need -= take;
      }
    }

    // 到期：剩下的點數扣掉 每批留一筆帳
    let expired = 0;
    for (const l of lots) {
      if (l.remaining <= 0 || l.expiresAt > now) continue;
      const amt = Math.min(l.remaining, balance);
      await tx.pointLot.update({ where: { id: l.id }, data: { remaining: 0 } });
      if (amt > 0) {
        await tx.pointLedger.create({ data: { userId, amount: -amt, reason: 'expire', refId: l.id, status: 'granted' } });
        await tx.user.update({ where: { id: userId }, data: { points: { decrement: amt } } });
        balance -= amt;
        expired += amt;
      }
    }
    return { expired };
  });
}

// 30 天內會到期的點數（只看還有剩的批次）
export async function expiringSoon(db: PrismaClient, userId: string): Promise<{ amount: number; date: string | null }> {
  const until = new Date(Date.now() + EXPIRE_WARN_DAYS * 86400000);
  const lots = await db.pointLot.findMany({ where: { userId, remaining: { gt: 0 }, expiresAt: { lte: until } }, orderBy: { expiresAt: 'asc' }, select: { remaining: true, expiresAt: true } });
  const amount = lots.reduce((s, l) => s + l.remaining, 0);
  // 日期用台灣時間顯示
  const date = lots[0] ? new Date(lots[0].expiresAt.getTime() + 8 * 3600000).toISOString().slice(0, 10) : null;
  return { amount, date };
}
