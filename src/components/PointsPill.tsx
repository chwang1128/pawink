'use client';
import React, { useEffect, useRef, useState } from 'react';
// 專案沒有裝 @types/react-dom 這裡只用到 createPortal 自己標型別 不另外加套件
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createPortal } = require('react-dom') as { createPortal: (node: React.ReactNode, el: Element) => React.ReactPortal };

// 頂部 P 幣餘額膠囊＋明細視窗＋變動提示
// 只負責顯示：餘額由上層傳進來 明細讀 /api/me/points（唯讀）
interface Entry { id: string; amount: number; label: string; status: string; at: string | null }
interface Detail { balance: number; pending: number; earned: number; spent: number; items: Entry[] }

const fmt = (n: number) => n.toLocaleString('en-US');
const signed = (n: number) => `${n > 0 ? '+' : '−'}${fmt(Math.abs(n))} P`;
const timeOf = (iso: string | null) => {
  if (!iso) return '註冊時';
  const d = new Date(iso);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
const STATUS: Record<string, string> = { pending: '確認中', void: '已取消' };

async function fetchDetail(limit = 50): Promise<Detail | null> {
  try {
    const r = await fetch(`/api/me/points?limit=${limit}`, { cache: 'no-store' });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}

export default function PointsPill({ coins, pending, expiring, onOpenShop, className = '' }: {
  coins: number;
  pending: number;
  expiring?: { amount: number; date: string | null };
  onOpenShop?: () => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pulse, setPulse] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const prev = useRef<{ coins: number; pending: number } | null>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const exp = expiring && expiring.amount > 0 && expiring.date ? expiring : null;
  const expText = exp ? `${fmt(Math.min(exp.amount, coins))} P 將在 ${exp.date!.slice(5).replace('-', '/')} 到期 可以去商店換東西` : '';

  // 快到期：每天第一次打開網站提醒一次（記在這台瀏覽器）
  useEffect(() => {
    if (!exp || coins <= 0) return;
    const key = `pawink.expireNotice.${new Date().toISOString().slice(0, 10)}`;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch { /* 無痕模式 照樣提醒 */ }
    setToast(`你有 ${expText}`);
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exp?.amount, exp?.date]);

  // 餘額或確認中點數變動：膠囊跳一下＋小提示說明原因
  useEffect(() => {
    const last = prev.current;
    prev.current = { coins, pending };
    if (!last) return; // 第一次載入不提示
    const dc = coins - last.coins;
    const dp = pending - last.pending;
    if (dc === 0 && dp === 0) return;
    setPulse(true);
    const t1 = setTimeout(() => setPulse(false), 1200);
    let cancelled = false;
    (async () => {
      const d = await fetchDetail(1);
      if (cancelled) return;
      const e = d?.items?.[0];
      let msg: string;
      if (dc !== 0) {
        // 最新一筆金額對得上 才用它的原因 不然只說入帳或扣點
        msg = e && e.status === 'granted' && e.amount === dc ? `${e.label} ${signed(dc)}` : dc > 0 ? `點數入帳 ${signed(dc)}` : `點數扣除 ${signed(dc)}`;
      } else {
        msg = e && e.status === 'pending' && e.amount === dp ? `${e.label} ${signed(dp)} 確認中` : `確認中點數 ${signed(dp)}`;
      }
      setToast(msg);
      if (open) setDetail(await fetchDetail());
    })();
    const t2 = setTimeout(() => setToast(null), 3200);
    return () => { cancelled = true; clearTimeout(t1); clearTimeout(t2); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coins, pending]);

  const openDetail = async () => {
    setOpen(true); setLoading(true); setFailed(false);
    const d = await fetchDetail();
    setDetail(d); setFailed(!d); setLoading(false);
  };

  useEffect(() => {
    if (!open) return;
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <div className={`relative shrink-0 ${className}`}>
        <button
          type="button"
          onClick={openDetail}
          aria-label={`P 幣餘額 ${fmt(coins)}${pending > 0 ? `，另有 ${fmt(pending)} 確認中` : ''}${exp ? `，${expText}` : ''}，查看明細`}
          title="查看 P 幣明細"
          className={`relative flex items-center gap-1 md:gap-1.5 h-9 md:h-10 px-2 md:px-3.5 rounded-full bg-[#FFFDF9]/95 backdrop-blur-2xl ring-1 shadow-[0_8px_30px_rgba(74,66,61,0.06)] hover:bg-[#F7F2EA] transition-all duration-300 after:absolute after:-inset-1 after:content-[''] md:after:hidden ${pulse ? 'scale-110 ring-2 ring-[#D4AF37] bg-[#FFF4DC]' : 'ring-[#E8DFD8]'}`}
        >
          <img src="/pet/shop/coin.webp" alt="" className="w-4 h-4 md:w-5 md:h-5 object-contain" draggable={false} />
          <span className="font-black text-[13px] md:text-[15px] text-[#B88746] tabular-nums whitespace-nowrap">P {fmt(coins)}</span>
          {pending > 0 && <span className="hidden md:inline text-[11px] font-bold text-[#A67C52] whitespace-nowrap">＋{fmt(pending)} 確認中</span>}
          {exp && <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#E0574A] ring-2 ring-[#FFFDF9]" aria-hidden="true" />}
        </button>
      </div>

      {/* 提示和明細掛在頁面最上層 才不會被頁首圖層下面的分類列 AI 按鈕蓋住 */}
      {toast && createPortal(
        <div role="status" className="fixed left-1/2 -translate-x-1/2 top-[150px] md:top-[84px] z-[140] whitespace-nowrap rounded-full bg-[#38312D]/90 text-white text-sm font-black px-4 py-2 shadow-lg animate-in fade-in slide-in-from-top-1 pointer-events-none">
          {toast}
        </div>,
        document.body,
      )}

      {open && createPortal(
        <div className="fixed inset-0 z-[130] flex items-end md:items-center justify-center pointer-events-auto" role="dialog" aria-modal="true" aria-label="P 幣明細">
          <button type="button" aria-label="關閉明細" onClick={() => setOpen(false)} className="absolute inset-0 bg-[#38312D]/35 backdrop-blur-[2px]" />
          <div className="relative w-full md:w-[420px] max-h-[85vh] flex flex-col rounded-t-[24px] md:rounded-[24px] bg-[#FFFDF9] shadow-xl overflow-hidden">
            <div className="shrink-0 px-5 pt-5 pb-4 border-b border-[#E8DFD8]">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-black text-[#38312D]">P 幣明細</h2>
                <button ref={closeBtn} type="button" onClick={() => setOpen(false)} aria-label="關閉" className="w-9 h-9 rounded-full flex items-center justify-center text-xl leading-none text-[#A67C52] hover:bg-[#F7F2EA]">×</button>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <img src="/pet/shop/coin.webp" alt="" className="w-8 h-8 object-contain" draggable={false} />
                <span className="text-3xl font-black text-[#B88746] tabular-nums">P {fmt(detail?.balance ?? coins)}</span>
                <span className="text-xs font-bold text-[#A67C52]">目前餘額</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-2xl bg-[#F7F2EA] py-2">
                  <div className="text-[11px] font-bold text-[#A67C52]">累計獲得</div>
                  <div className="text-base font-black text-[#5E8A4E] tabular-nums">{detail ? fmt(detail.earned) : '—'}</div>
                </div>
                <div className="rounded-2xl bg-[#F7F2EA] py-2">
                  <div className="text-[11px] font-bold text-[#A67C52]">累計消耗</div>
                  <div className="text-base font-black text-[#C0705A] tabular-nums">{detail ? fmt(detail.spent) : '—'}</div>
                </div>
                <div className="rounded-2xl bg-[#F7F2EA] py-2">
                  <div className="text-[11px] font-bold text-[#A67C52]">確認中</div>
                  <div className="text-base font-black text-[#38312D] tabular-nums">{fmt(detail?.pending ?? pending)}</div>
                </div>
              </div>
            </div>
            {exp && (
              <div className="shrink-0 mx-5 mt-3 rounded-2xl bg-[#FDECEA] text-[#B4382B] px-3 py-2 text-xs font-black">⏰ {expText}</div>
            )}
            <div className="flex-1 overflow-y-auto px-5 py-2">
              {loading && <p className="py-6 text-center text-sm font-bold text-[#A67C52]">讀取中…</p>}
              {!loading && failed && <p className="py-6 text-center text-sm font-bold text-[#C0705A]">讀不到明細 等一下再試</p>}
              {!loading && detail && detail.items.length === 0 && <p className="py-6 text-center text-sm font-bold text-[#A67C52]">還沒有點數紀錄</p>}
              {!loading && detail && detail.items.length > 0 && (
                <ul className="divide-y divide-[#F0E8DF]">
                  {detail.items.map(e => (
                    <li key={e.id} className={`py-2.5 flex items-center justify-between gap-3 ${e.status === 'void' ? 'opacity-50' : ''}`}>
                      <div className="min-w-0">
                        <div className="text-sm font-black text-[#38312D] truncate">{e.label}</div>
                        <div className="text-[11px] font-bold text-[#A67C52]">{timeOf(e.at)}{STATUS[e.status] ? `・${STATUS[e.status]}` : ''}</div>
                      </div>
                      <span className={`shrink-0 text-sm font-black tabular-nums ${e.status === 'void' ? 'line-through text-[#A67C52]' : e.amount > 0 ? 'text-[#5E8A4E]' : 'text-[#C0705A]'}`}>{signed(e.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="shrink-0 px-5 py-3 border-t border-[#E8DFD8] flex items-center justify-between gap-3">
              <p className="text-[11px] leading-relaxed text-[#A67C52]">點數拿到後 12 個月到期 先用先到期的 列出最近 50 筆 回報店家的點數 7 天後才入帳</p>
              {onOpenShop && (
                <button type="button" onClick={() => { setOpen(false); onOpenShop(); }} className="shrink-0 px-4 py-2 rounded-xl text-sm font-black text-white bg-[#B88746]">去商店</button>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
