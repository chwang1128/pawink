import { NextResponse } from 'next/server';
import { getCurrentUserId } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { toProfile, nextVaccineDue } from '@/lib/pet-input';
import { todayTW } from '@/lib/health';
import { healthTaskStatus, rewardHealthTask, rewardedFields, type HealthTask } from '@/lib/pet-rewards';

export const dynamic = 'force-dynamic';

const TASKS: HealthTask[] = ['med', 'vaccine', 'checkup', 'weight'];
const ID = /^[0-9a-f-]{36}$/i;

// 健康任務狀態：哪些現在打卡能領點 哪些要等到哪天 檔案哪些欄位已經領過
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: '請先登入' }, { status: 401 });
  if (!ID.test(params.id)) return NextResponse.json({ error: '找不到這隻毛孩' }, { status: 404 });
  try {
    const status = await healthTaskStatus(userId, params.id);
    if (!status) return NextResponse.json({ error: '找不到這隻毛孩' }, { status: 404 });
    return NextResponse.json({ ...status, rewardedFields: await rewardedFields(userId, params.id) });
  } catch (e: any) {
    console.error('[api/pets/:id/health] 讀取失敗', e?.message);
    return NextResponse.json({ error: '暫時讀不到' }, { status: 503 });
  }
}

// 健康任務打卡：寫進檔案（驅蟲日 疫苗紀錄 健檢日 體重） 符合週期就發點
// POST { task: med|vaccine|checkup|weight, date?: YYYY-MM-DD（預設今天 最多往前 60 天）, weightKg?, vaccineName? }
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: '請先登入' }, { status: 401 });
  if (!ID.test(params.id)) return NextResponse.json({ error: '找不到這隻毛孩' }, { status: 404 });
  const body = await req.json().catch(() => null);
  const task = body?.task as HealthTask;
  if (!TASKS.includes(task)) return NextResponse.json({ error: '參數錯誤' }, { status: 400 });

  const today = todayTW();
  const ymd = typeof body?.date === 'string' && body.date ? body.date : today;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? new Date(`${ymd}T00:00:00Z`) : null;
  if (!day || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== ymd) return NextResponse.json({ error: '日期格式不正確' }, { status: 400 });
  const ageDays = Math.round((Date.parse(`${today}T00:00:00Z`) - day.getTime()) / 86400000);
  if (ageDays < 0) return NextResponse.json({ error: '日期不能是未來' }, { status: 400 });
  if (ageDays > 60) return NextResponse.json({ error: '只能補記 60 天內的紀錄 更早的請直接改檔案' }, { status: 400 });

  let weightKg: number | null = null;
  if (task === 'weight') {
    const n = Number(body?.weightKg);
    if (!Number.isFinite(n) || n <= 0 || n > 150) return NextResponse.json({ error: '體重請填 0 到 150 公斤之間的數字' }, { status: 400 });
    weightKg = Math.round(n * 10) / 10;
  }

  try {
    const pet = await prisma.pet.findFirst({
      where: { id: params.id, ownerId: userId },
      include: { vaccines: { orderBy: { administeredAt: 'desc' }, take: 2 } },
    });
    if (!pet) return NextResponse.json({ error: '找不到這隻毛孩' }, { status: 404 });

    // 驅蟲 疫苗 健檢選了比現有紀錄早的日期＝更正上次日期（下次日期跟著變）不發點
    // 點數是依領取時間算週期 不看這個日期 所以改早不會多領
    // 體重比現有紀錄舊：只存歷史 不蓋掉比較新的體重 也不發點
    let stale = false;
    let corrected = false;
    if (task === 'med') {
      corrected = !!pet.medLastDate && day < pet.medLastDate;
      await prisma.pet.update({ where: { id: pet.id }, data: { medLastDate: day } });
    } else if (task === 'checkup') {
      corrected = !!pet.checkupLastDate && day < pet.checkupLastDate;
      await prisma.pet.update({ where: { id: pet.id }, data: { checkupLastDate: day } });
    } else if (task === 'weight') {
      const newest = await prisma.petWeightLog.findFirst({ where: { petId: pet.id }, orderBy: { measuredAt: 'desc' }, select: { measuredAt: true } });
      stale = !!newest && day < newest.measuredAt;
      await prisma.$transaction([
        ...(stale ? [] : [prisma.pet.update({ where: { id: pet.id }, data: { weightKg } })]),
        prisma.petWeightLog.create({ data: { petId: pet.id, weightKg: weightKg!, measuredAt: day } }),
      ]);
    } else {
      const [latest, prev] = pet.vaccines;
      // 只有日期落在「前一筆」和「最近一筆」之間才算更正最近一筆；比前一筆還早＝補記更早的劑次（幼犬多劑） 不動最近一筆
      const earlier = !!latest && day < latest.administeredAt;
      corrected = earlier && (!prev || day > prev.administeredAt);
      stale = earlier && !corrected;
      const name = (typeof body?.vaccineName === 'string' && body.vaccineName.trim().slice(0, 50)) || latest?.vaccineName || '核心疫苗';
      if (corrected) {
        // 更正最近一筆的施打日期 不另外新增一筆
        await prisma.vaccineRecord.update({ where: { id: latest!.id }, data: { vaccineName: name, administeredAt: day, nextDueDate: nextVaccineDue(day, pet.vaccineIntervalDays) } });
      } else if (!latest || latest.administeredAt.getTime() !== day.getTime()) {
        await prisma.vaccineRecord.create({ data: { petId: pet.id, vaccineName: name, administeredAt: day, nextDueDate: nextVaccineDue(day, pet.vaccineIntervalDays) } });
      }
    }

    const earned = stale || corrected ? 0 : await rewardHealthTask(userId, pet.id, task).catch(() => 0);
    const fresh = await prisma.pet.findUniqueOrThrow({ where: { id: pet.id }, include: { vaccines: { orderBy: { administeredAt: 'desc' }, take: 1 } } });
    const status = await healthTaskStatus(userId, pet.id);
    return NextResponse.json({ pet: toProfile(fresh), earned, stale, corrected, tasks: status?.tasks ?? null });
  } catch (e: any) {
    console.error('[api/pets/:id/health] 打卡失敗', e?.message);
    return NextResponse.json({ error: '暫時無法記錄 等一下再試' }, { status: 503 });
  }
}
