// 可以賺 P 幣的小紅點：放在按鈕右上角 做完就由上層把 show 改成 false
// 父層要有 relative 定位；讀螢幕的說明請寫在按鈕的 aria-label 裡
// label：按鈕沒有 aria-label 時 給讀螢幕的人一句說明
export default function EarnDot({ show, className = '', label }: { show: boolean; className?: string; label?: string }) {
  if (!show) return null;
  return (
    <>
      <span
        aria-hidden="true"
        data-earn-dot=""
        className={`absolute -top-0.5 -right-0.5 !m-0 w-2.5 h-2.5 rounded-full bg-[#E0574A] ring-2 ring-[#FFFDF8] pointer-events-none ${className}`}
      />
      {label && <span className="sr-only">{label}</span>}
    </>
  );
}
