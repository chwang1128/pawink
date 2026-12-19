'use client';
import React, { useEffect, useRef, useState } from 'react';
import { CalendarCheck, Check } from 'lucide-react';
import EarnDot from '@/components/EarnDot';
import { CHECKIN_POINTS, STREAK_BONUS, DAILY_CARE_POINTS } from '@/lib/vpet/catalog';
// 專案沒有裝 @types/react-dom 這裡只用到 createPortal 自己標型別 不另外加套件
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createPortal } = require('react-dom') as { createPortal: (node: React.ReactNode, el: Element) => React.ReactPortal };

// 頂部 P 幣膠囊旁的「簽到」按鈕＋每日任務面板
// 狀態由上層傳進來（/api/me 的 rewards） 領完把新的點數與狀態交回上層 小紅點跟著消失
export interface RewardState {
  checkedInToday: boolean;
  streak: number;
  nextCheckin: number;
  weeklyClaimed: boolean;
  care: { feed: boolean; pet: boolean; play: boolean; report: boolean; claimed: boolean };
  reportPointsLeft: number;
}

export const careReady = (r: RewardState | null) => !!r && !r.care.claimed && r.care.feed && r.care.pet && r.care.play && r.care.report;
// 簽到按鈕的小紅點：今天還沒簽到 或 每日任務做完還沒領
export const dailyDot = (r: RewardState | null) => !!r && (!r.checkedInToday || careReady(r));

const DAY_POINTS = [1, 2, 3, 4, 5, 6, 7].map(d => CHECKIN_POINTS + (STREAK_BONUS[d] ?? 0));
const CARE_ITEMS: Array<{ key: 'feed' | 'pet' | 'play' | 'report'; label: string; how: string }> = [
  { key: 'feed', label: '餵食', how: '左下毛孩工具列的「餵食」' },
  { key: 'pet', label: '摸摸', how: '點一下毛孩的頭' },
  { key: 'play', label: '玩耍', how: '工具列「互動」裡的玩具' },
  { key: 'report', label: '回報一家店', how: '點開店家按「回報」' },
];

export default function DailyRewards({ rewards, onChange }: {
  rewards: RewardState;
  onChange: (next: { points?: number; pending?: number; rewards?: RewardState }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); opener.current?.focus(); };
  }, [open]);

  const claim = async (kind: 'checkin' | 'daily_care') => {
    if (busy) return;
    setBusy(true); setMsg(null);
    try {
      const res = await fetch('/api/vpet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'claim', kind }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setMsg(j.error || '暫時無法領取 請再試一次'); if (j.rewards) onChange({ rewards: j.rewards }); return; }
      onChange({ points: j.points, pending: j.pending, rewards: j.rewards });
      const got = j.result?.got ?? 0;
      setMsg(kind === 'checkin' ? `簽到完成 拿到 ${got} 點${j.result?.weekly ? '（含本週第一次登入 15 點）' : ''}` : `每日任務完成 拿到 ${got} 點`);
    } catch {
      setMsg('網路不穩 等一下再試');
    } finally {
      setBusy(false);
    }
  };

  const r = rewards;
  const done = r.checkedInToday ? ((r.streak - 1) % 7) + 1 : r.streak % 7; // 這一輪已經簽了幾格
  const ready = careReady(r);
  const dot = dailyDot(r);

  return (
    <>
      <button
        ref={opener}
        type="button"
        onClick={() => { setMsg(null); setOpen(true); }}
        aria-label={`每日簽到與任務${!r.checkedInToday ? `，今天還沒簽到 可領 ${r.nextCheckin} 點` : ready ? `，任務完成可領 ${DAILY_CARE_POINTS} 點` : ''}`}
        title="每日簽到與任務"
        className="relative shrink-0 flex items-center justify-center gap-1 h-9 md:h-10 w-9 md:w-10 2xl:w-auto 2xl:px-3 rounded-full bg-[#FFFDF8] ring-2 ring-[#E8D4BC] shadow-clay-soft hover:bg-[#F8ECDC] transition-all after:absolute after:-inset-1 after:content-[''] md:after:hidden"
      >
        <CalendarCheck className="w-4 h-4 md:w-[18px] md:h-[18px] text-[#814819]" aria-hidden="true" />
        <span className="hidden 2xl:inline font-black text-[14px] text-[#814819] whitespace-nowrap">簽到</span>
        <EarnDot show={dot} />
      </button>

      {open && createPortal(
        <div className="fixed inset-0 z-[130] flex items-end md:items-center justify-center pointer-events-auto" role="dialog" aria-modal="true" aria-label="每日簽到與任務">
          <button type="button" aria-label="關閉" onClick={() => setOpen(false)} className="absolute inset-0 bg-[#42291C]/35 backdrop-blur-[2px]" />
          <div className="relative w-full md:w-[400px] max-h-[85vh] overflow-y-auto rounded-t-[24px] md:rounded-[24px] bg-[#FFFDF8] shadow-xl px-5 pt-5 pb-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-[#42291C]">每日簽到與任務</h2>
              <button ref={closeBtn} type="button" onClick={() => setOpen(false)} aria-label="關閉" className="w-9 h-9 rounded-full flex items-center justify-center text-xl leading-none text-[#73533E] hover:bg-[#F8ECDC]">×</button>
            </div>

            {/* 每日簽到：7 天一輪 第 3 天與第 7 天加碼 */}
            <section className="mt-3 rounded-[20px] bg-white ring-2 ring-[#E8D4BC] p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-[#42291C]">每日簽到</h3>
                <span className="text-[11px] font-bold text-[#73533E]">{r.streak > 0 ? `已連續 ${r.streak} 天` : '斷掉會從第 1 天重算'}</span>
              </div>
              <ol className="mt-3 grid grid-cols-7 gap-1.5" aria-label="這一輪的簽到進度">
                {DAY_POINTS.map((p, i) => {
                  const got = i < done;
                  const next = !r.checkedInToday && i === done;
                  return (
                    <li key={i} className={`flex flex-col items-center rounded-xl py-1.5 ${got ? 'bg-[#F6B55F] text-[#42291C]' : next ? 'bg-[#FFF4E5] ring-2 ring-[#F6B55F] text-[#814819]' : 'bg-[#F8ECDC] text-[#73533E]'}`}>
                      <span className="text-[10px] font-bold leading-none">第{i + 1}天</span>
                      <span className="mt-1 text-[12px] font-black leading-none">{got ? <Check className="w-3.5 h-3.5" aria-label="已簽到" /> : `${p}`}</span>
                    </li>
                  );
                })}
              </ol>
              <div className="relative mt-3">
                <button
                  type="button"
                  disabled={busy || r.checkedInToday}
                  onClick={() => claim('checkin')}
                  className="w-full py-2.5 rounded-xl text-sm font-black text-[#42291C] bg-[#F6B55F] shadow-clay-gold disabled:opacity-60 disabled:shadow-none active:translate-y-[1px]"
                >
                  {r.checkedInToday ? '今天已簽到' : `簽到領 ${r.nextCheckin} 點${r.weeklyClaimed ? '' : '（本週第一次再加 15）'}`}
                </button>
                <EarnDot show={!r.checkedInToday} className="-top-1 -right-1" />
              </div>
            </section>

            {/* 每日照顧任務：四件都做完領 5 點 */}
            <section className="mt-3 rounded-[20px] bg-white ring-2 ring-[#E8D4BC] p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-[#42291C]">每日照顧任務</h3>
                <span className="text-[11px] font-bold text-[#73533E]">四件都做完 +{DAILY_CARE_POINTS} 點</span>
              </div>
              <ul className="mt-2 space-y-1.5">
                {CARE_ITEMS.map(it => {
                  const ok = r.care[it.key];
                  return (
                    <li key={it.key} className="flex items-center gap-2 text-[13px]">
                      <span className={`w-5 h-5 shrink-0 rounded-full flex items-center justify-center ${ok ? 'bg-[#4D8B6F] text-white' : 'ring-2 ring-[#E8D4BC]'}`} aria-hidden="true">{ok && <Check className="w-3 h-3" />}</span>
                      <span className={`font-black ${ok ? 'text-[#73533E] line-through decoration-[#73533E]/40' : 'text-[#42291C]'}`}>{it.label}</span>
                      {!ok && <span className="text-[11px] font-bold text-[#73533E] truncate">{it.how}</span>}
                      <span className="sr-only">{ok ? '已完成' : '還沒做'}</span>
                    </li>
                  );
                })}
              </ul>
              <div className="relative mt-3">
                <button
                  type="button"
                  disabled={busy || !ready}
                  onClick={() => claim('daily_care')}
                  className="w-full py-2.5 rounded-xl text-sm font-black text-white bg-[#4D8B6F] disabled:opacity-50 active:translate-y-[1px]"
                >
                  {r.care.claimed ? '今天的任務完成了' : ready ? `領 ${DAILY_CARE_POINTS} 點` : '做完四件就能領'}
                </button>
                <EarnDot show={ready} className="-top-1 -right-1" />
              </div>
            </section>

            {msg && <p role="status" className="mt-3 text-center text-sm font-black text-[#814819]">{msg}</p>}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
