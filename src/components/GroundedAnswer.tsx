'use client';

import React from 'react';
import type { GroundingResult } from '@/lib/grounding';

// 顯示 AI 查證（Grounding）的結果。依 Google 規定：
// - AI 文字整段照原樣顯示（只把 Markdown 的 ** 轉成粗體，不改內容）
// - Google 地圖來源緊接在文字後面，標示「Google Maps」（不翻譯、不換行）並連到來源
// - 網路搜尋的結果要原樣附上 Google 提供的搜尋建議
// - 告知使用者這段內容使用了 Google 地圖與網路資料

function RichLine({ line }: { line: string }) {
  const parts = line.replace(/^\s*[*\-•]\s+/, '• ').split(/\*\*(.+?)\*\*/g);
  return <>{parts.map((p, i) => (i % 2 === 1 ? <strong key={i}>{p}</strong> : <React.Fragment key={i}>{p}</React.Fragment>))}</>;
}

function GroundedText({ text }: { text: string }) {
  return (
    <div className="text-[12px] leading-relaxed text-[#42291C] whitespace-pre-line">
      {text.split('\n').map((l, i) => (
        <div key={i}>
          <RichLine line={l} />
        </div>
      ))}
    </div>
  );
}

const GoogleMapsMark = () => (
  <span translate="no" className="notranslate whitespace-nowrap" style={{ fontFamily: 'Roboto, Arial, sans-serif', fontWeight: 400, color: '#5E5E5E' }}>
    Google Maps
  </span>
);

function SearchSuggestions({ html }: { html: string }) {
  // Google 提供的搜尋建議 HTML，照原樣放在沙箱 iframe 裡；連結另開新分頁
  const doc = `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"></head><body style="margin:0">${html}</body></html>`;
  return (
    <iframe
      title="Google 搜尋建議"
      srcDoc={doc}
      sandbox="allow-popups allow-popups-to-escape-sandbox"
      className="w-full h-[58px] border-0 mt-2 rounded-lg"
    />
  );
}

export function GroundingLoading() {
  return (
    <div className="text-xs font-bold text-[#73533E] flex items-center gap-2">
      <span className="inline-block w-3 h-3 rounded-full border-2 border-[#814819] border-t-transparent animate-spin" />
      正在查 Google 地圖 飼主回報 網路文章…
    </div>
  );
}

// 飼主回報（Pawink 自己的資料）：一家店一列 只列有回報的條件
export interface ReportRow { id: string; name: string; demo?: boolean; chips: { text: string; tone: 'yes' | 'no' | 'mixed' }[] }
// 示範網路文章（src/demo）
export interface ArticleView { id: string; title: string; source: string; date: string; summary: string; stores: { id: string; name: string }[] }

const TONE = { yes: 'bg-[#EAF3EE] text-[#3B6E57]', no: 'bg-[#FDECEA] text-[#B4382B]', mixed: 'bg-[#FFF4E0] text-[#A86412]' };
const DemoTag = () => <span className="ml-1 shrink-0 text-[9px] font-black text-white bg-[#42291C]/75 rounded px-1 py-px align-middle">示範</span>;
const Box = ({ n, title, note, children }: { n: string; title: string; note?: string; children: React.ReactNode }) => (
  <div className="rounded-xl bg-[#FBF8F4] ring-1 ring-[#EFE5D8] p-3">
    <p className="text-[11px] font-black text-[#8A6A3E] mb-1">{n} {title}{note && <span className="font-bold text-[#A08A6E]">（{note}）</span>}</p>
    {children}
  </div>
);

// 查證分三塊：① Google 地圖（AI 依 Google 地圖整理） ② 飼主回報（Pawink 飼主） ③ 網路文章（AI 依網路搜尋整理＋示範文章）
// reports 為 null 時不顯示第二塊（舊的對話紀錄）
export default function GroundedAnswer({ result, reports, reportsNote, articles = [], onOpenStore }: {
  result: GroundingResult;
  reports?: ReportRow[] | null;
  reportsNote?: string | null; // 沒有回報時的說明
  articles?: ArticleView[];
  onOpenStore?: (id: string) => void;
}) {
  const { maps, search } = result;
  const storeBtn = (id: string, name: string, demo?: boolean) => (
    <button type="button" onClick={() => onOpenStore?.(id)} className="font-black text-[#42291C] underline decoration-dotted underline-offset-2 hover:text-[#814819] text-left">
      {name}{demo && <DemoTag />}
    </button>
  );
  return (
    <div className="space-y-3">
      <p className="text-[11px] font-bold text-[#8A6A3E]">🔍 查證：分成 Google 地圖 飼主回報 網路文章三種來源 請再向店家確認</p>

      <Box n="①" title="Google 地圖" note="AI 依 Google 地圖的店家資訊與評論整理">
        {maps ? (
          <>
            <GroundedText text={maps.text} />
            <ul className="mt-2 space-y-1">
              {maps.sources.slice(0, 6).map(s => (
                <li key={s.uri} className="text-[11.5px] leading-snug">
                  <a href={s.uri} target="_blank" rel="noopener noreferrer" className="hover:underline" style={{ color: '#1F1F1F' }}>
                    {s.title}
                  </a>
                  <span className="text-[#5E5E5E]"> · </span>
                  <GoogleMapsMark />
                </li>
              ))}
            </ul>
          </>
        ) : <p className="text-[11.5px] text-[#73533E]">這次沒有查到相關的 Google 地圖內容</p>}
      </Box>

      {reports && (
        <Box n="②" title="飼主回報" note="Pawink 飼主的親身經驗">
          {reports.length ? (
            <ul className="space-y-1.5">
              {reports.map(r => (
                <li key={r.id} className="text-[11.5px] leading-snug">
                  {storeBtn(r.id, r.name, r.demo)}
                  <span className="inline-flex flex-wrap gap-1 ml-1.5 align-middle">
                    {r.chips.map((c, i) => <span key={i} className={`text-[10px] font-black rounded px-1 py-0.5 ${TONE[c.tone]}`}>{c.text}</span>)}
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="text-[11.5px] text-[#73533E]">{reportsNote || '還沒有飼主回報'}</p>}
        </Box>
      )}

      {(search || articles.length > 0) && (
        <Box n="③" title="網路文章" note="部落格 論壇等網路分享">
          {search && (
            <>
              <p className="text-[10px] font-bold text-[#A08A6E] mb-1">AI 依 Google 搜尋整理</p>
              <GroundedText text={search.text} />
              <ul className="mt-2 space-y-1">
                {search.sources.slice(0, 5).map(s => (
                  <li key={s.uri} className="text-[11.5px] leading-snug truncate">
                    <a href={s.uri} target="_blank" rel="noopener noreferrer" className="hover:underline" style={{ color: '#1F1F1F' }}>
                      {s.title}
                    </a>
                    {s.domain && s.domain !== s.title && <span className="text-[#5E5E5E]"> · {s.domain}</span>}
                  </li>
                ))}
              </ul>
              {search.suggestionsHtml && <SearchSuggestions html={search.suggestionsHtml} />}
            </>
          )}
          {articles.length > 0 && (
            <>
            <p className={`text-[10px] font-black text-[#814819] ${search ? 'mt-3 pt-2 border-t border-dashed border-[#E8D4BC]' : ''}`}>Pawink 示範文章（虛構資料 不是 Google 搜尋結果）</p>
            <ul className="space-y-2 mt-1">
              {articles.map(a => (
                <li key={a.id} className="text-[11.5px] leading-snug">
                  <p className="font-black text-[#42291C]">{a.title}<DemoTag /></p>
                  <p className="text-[10px] text-[#8A6A3E]">{a.source} · {a.date}</p>
                  <p className="text-[#42291C] mt-0.5">{a.summary}</p>
                  {a.stores.length > 0 && (
                    <p className="mt-0.5 text-[11px] text-[#73533E]">提到：{a.stores.map((st, i) => <React.Fragment key={st.id}>{i > 0 && '、'}{storeBtn(st.id, st.name)}</React.Fragment>)}</p>
                  )}
                </li>
              ))}
            </ul>
            </>
          )}
        </Box>
      )}
    </div>
  );
}
