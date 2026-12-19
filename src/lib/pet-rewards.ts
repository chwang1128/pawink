// P 幣任務第 1 批：健康任務＋資料完整度
// 規則集中在這裡 前端顯示和後端發點用同一份
import { prisma } from '@/lib/prisma';
import { grant } from '@/lib/vpet/service';
import { defaultMedDays, defaultVaccineDays, todayTW } from '@/lib/health';

export type HealthTask = 'med' | 'vaccine' | 'checkup' | 'weight';

export const HEALTH_POINTS: Record<HealthTask, number> = { vaccine: 50, checkup: 50, med: 20, weight: 10 };
export const HEALTH_LABEL: Record<HealthTask, string> = { vaccine: '完成疫苗接種', checkup: '完成年度健檢', med: '按時投驅蟲藥', weight: '每月體重回報' };

// 資料完整度：每補齊一項給一次 清空再填不會再給
export const PROFILE_FIELDS = ['breed', 'birthday', 'allergies', 'chipNumber', 'neutered'] as const;
export type ProfileField = typeof PROFILE_FIELDS[number];
export const PROFILE_FIELD_LABEL: Record<ProfileField, string> = { breed: '品種', birthday: '生日', allergies: '過敏史', chipNumber: '晶片號碼', neutered: '絕育狀態' };
export const PROFILE_FIELD_POINTS = 10;

// 每個帳號只有前 3 隻毛孩（依建立順序）能領任務點數 避免開很多隻刷點
export const REWARD_PET_LIMIT = 3;
// 疫苗每隻每年最多領 4 次（幼犬貓基礎針 3～4 劑夠用 也避免把週期設很短來刷）
export const VACCINE_REWARDS_PER_YEAR = 4;

const DAY = 86400000;

// 健康任務的領點間隔（照健康週期限次）
// 驅蟲：週期少 5 天（最少 21 天） 疫苗：週期少 14 天（最少 14 天） 健檢：300 天 體重：每個月一次
export function minGapDays(task: HealthTask, pet: { medBrand: string | null; medIntervalDays: number | null; vaccineIntervalDays: number | null; birthday: Date | null }, lastVaccineAt?: Date | null): number {
  if (task === 'med') return Math.max(21, (pet.medIntervalDays ?? defaultMedDays(pet.medBrand ?? '')) - 5);
  if (task === 'vaccine') {
    const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : undefined);
    const interval = pet.vaccineIntervalDays ?? defaultVaccineDays(ymd(pet.birthday), ymd(lastVaccineAt));
    return Math.max(14, interval - 14);
  }
  if (task === 'checkup') return 300;
  return 0; // 體重用月份判斷
}

const monthTW = () => todayTW().slice(0, 7);
const reasonOf = (task: HealthTask) => `health_${task}`;

async function rewardablePet(userId: string, petId: string) {
  const pets = await prisma.pet.findMany({ where: { ownerId: userId }, orderBy: { createdAt: 'asc' }, take: REWARD_PET_LIMIT, select: { id: true } });
  return pets.some(p => p.id === petId);
}

// 這項健康任務現在能不能領點 下次可以領的日期
export async function healthTaskStatus(userId: string, petId: string) {
  const pet = await prisma.pet.findFirst({
    where: { id: petId, ownerId: userId },
    select: { medBrand: true, medIntervalDays: true, vaccineIntervalDays: true, birthday: true, vaccines: { orderBy: { administeredAt: 'desc' }, take: 1, select: { administeredAt: true } } },
  });
  if (!pet) return null;
  const eligiblePet = await rewardablePet(userId, petId);
  const out = {} as Record<HealthTask, { points: number; canEarn: boolean; nextDate: string | null }>;
  for (const task of ['med', 'vaccine', 'checkup', 'weight'] as HealthTask[]) {
    const last = await prisma.pointLedger.findFirst({
      where: { userId, reason: reasonOf(task), refId: { startsWith: `${petId}:` } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true, refId: true },
    });
    let canEarn = eligiblePet;
    let nextDate: string | null = null;
    if (last && eligiblePet) {
      if (task === 'weight') {
        canEarn = !last.refId?.endsWith(`:${monthTW()}`);
        if (!canEarn) {
          const [y, m] = monthTW().split('-').map(Number);
          nextDate = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`;
        }
      } else {
        const next = last.createdAt.getTime() + minGapDays(task, pet, pet.vaccines[0]?.administeredAt) * DAY;
        canEarn = Date.now() >= next;
        if (!canEarn) nextDate = new Date(next + 8 * 3600000).toISOString().slice(0, 10);
      }
    }
    if (task === 'vaccine' && canEarn && eligiblePet) {
      const yearAgo = new Date(Date.now() - 365 * DAY);
      const recent = await prisma.pointLedger.findMany({
        where: { userId, reason: reasonOf('vaccine'), refId: { startsWith: `${petId}:` }, createdAt: { gte: yearAgo } },
        orderBy: { createdAt: 'asc' }, select: { createdAt: true },
      });
      if (recent.length >= VACCINE_REWARDS_PER_YEAR) {
        canEarn = false;
        nextDate = new Date(recent[0].createdAt.getTime() + 365 * DAY + 8 * 3600000).toISOString().slice(0, 10);
      }
    }
    out[task] = { points: HEALTH_POINTS[task], canEarn, nextDate };
  }
  return { eligiblePet, tasks: out };
}

// 打卡後發點：還沒到下一次能領的時間就不給（紀錄照樣存）
export async function rewardHealthTask(userId: string, petId: string, task: HealthTask): Promise<number> {
  const status = await healthTaskStatus(userId, petId);
  if (!status?.tasks[task].canEarn) return 0;
  // refId 帶日期（體重帶月份）：同一天重複送出撞唯一鍵 不會發兩次
  const refId = `${petId}:${task === 'weight' ? monthTW() : todayTW()}`;
  return grant(userId, reasonOf(task), refId, HEALTH_POINTS[task]);
}

type ProfileValues = { breed: string | null; birthday: Date | null; allergies: string | null; chipNumber: string | null; neutered: boolean | null };
export const filledFields = (p: ProfileValues): ProfileField[] =>
  PROFILE_FIELDS.filter(f => (f === 'neutered' ? p.neutered !== null : !!p[f]));

// 存檔後：新填好的欄位各給一次
export async function rewardProfileFields(userId: string, petId: string, values: ProfileValues): Promise<{ earned: number; fields: ProfileField[] }> {
  if (!(await rewardablePet(userId, petId))) return { earned: 0, fields: [] };
  let earned = 0;
  const fields: ProfileField[] = [];
  for (const f of filledFields(values)) {
    const got = await grant(userId, 'profile', `${petId}:${f}`, PROFILE_FIELD_POINTS);
    if (got > 0) { earned += got; fields.push(f); }
  }
  return { earned, fields };
}

// 已經領過的欄位（前端顯示「已領」用）
export async function rewardedFields(userId: string, petId: string): Promise<ProfileField[]> {
  const rows = await prisma.pointLedger.findMany({ where: { userId, reason: 'profile', refId: { startsWith: `${petId}:` } }, select: { refId: true } });
  return rows.map(r => r.refId!.split(':')[1] as ProfileField).filter(f => (PROFILE_FIELDS as readonly string[]).includes(f));
}
