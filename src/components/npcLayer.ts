// 合作店家人偶：付費合作的店家在地圖上的位置會站一個店員人偶，點一下會介紹店家
// 毛孩出門散步經過時，人偶會摸摸牠的頭（petMapWalker 送出 pawink:npc-pat 事件）

export interface Npc {
  id: string;
  name: string;
  lat: number;
  lng: number;
  lines: string[]; // 輪流說的介紹
  promo?: string;
  apron?: string; // 圍裙顏色（依店家類型）
  tag?: string; // 例如「合作店家・示範」
}

export interface NpcLayer { destroy(): void }

export const NPC_PAT_EVENT = 'pawink:npc-pat';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

// 店員人偶（原創的簡單黏土風造型）：右手可以揮手或摸頭
function figure(apron: string) {
  return `<svg viewBox="0 0 60 80" width="60" height="80" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="overflow:visible">
  <ellipse cx="30" cy="77" rx="15" ry="3" fill="#38312D" fill-opacity=".18"/>
  <rect x="20" y="58" width="8" height="17" rx="4" fill="#5A3417"/><rect x="32" y="58" width="8" height="17" rx="4" fill="#5A3417"/>
  <path d="M16 40 Q16 30 30 30 Q44 30 44 40 L44 62 Q44 66 40 66 L20 66 Q16 66 16 62 Z" fill="#FFF7EC" stroke="#E8D4BC" stroke-width="1.5"/>
  <path d="M21 40 L39 40 L40 64 L20 64 Z" fill="${apron}"/>
  <path d="M24 40 L22 33 M36 40 L38 33" stroke="${apron}" stroke-width="2" stroke-linecap="round"/>
  <circle cx="30" cy="51" r="3.2" fill="#FFFDF8" fill-opacity=".85"/><path d="M28.6 50.6 a1 1 0 0 1 2.8 0 l-1.4 1.8 z" fill="${apron}"/>
  <g class="npc-arm-l"><rect x="10" y="38" width="7" height="18" rx="3.5" fill="#FFF7EC" stroke="#E8D4BC" stroke-width="1.2"/><circle cx="13.5" cy="57" r="3.6" fill="#F6D2B5"/></g>
  <g class="npc-arm"><rect x="43" y="38" width="7" height="18" rx="3.5" fill="#FFF7EC" stroke="#E8D4BC" stroke-width="1.2"/><circle cx="46.5" cy="57" r="3.6" fill="#F6D2B5"/></g>
  <circle cx="30" cy="20" r="13" fill="#F6D2B5" stroke="#E4B896" stroke-width="1.2"/>
  <path d="M17 19 Q17 6 30 6 Q43 6 43 19 Q38 12 30 13 Q22 12 17 19 Z" fill="#6B4226"/>
  <circle cx="25" cy="21" r="1.7" fill="#42291C"/><circle cx="35" cy="21" r="1.7" fill="#42291C"/>
  <path d="M26.5 26 Q30 28.5 33.5 26" stroke="#42291C" stroke-width="1.5" fill="none" stroke-linecap="round"/>
  <ellipse cx="21.5" cy="25" rx="2.4" ry="1.4" fill="#F4A18F" fill-opacity=".6"/><ellipse cx="38.5" cy="25" rx="2.4" ry="1.4" fill="#F4A18F" fill-opacity=".6"/>
</svg>`;
}

let styled = false;
function injectStyle() {
  if (styled) return;
  styled = true;
  const st = document.createElement('style');
  st.textContent = `
  @keyframes npcbob { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-2px) } }
  @keyframes npcwave { 0%,100% { transform: rotate(-150deg) } 50% { transform: rotate(-120deg) } }
  @keyframes npcpat { 0%,100% { transform: rotate(-62deg) } 50% { transform: rotate(-78deg) } }
  .npc-fig { animation: npcbob 2.4s ease-in-out infinite }
  .npc-arm { transform-origin: 46.5px 40px; transform-box: view-box }
  .npc-wave .npc-arm { animation: npcwave .5s ease-in-out 3 }
  .npc-pat .npc-arm { animation: npcpat .35s ease-in-out 6 }
  .npc-bubble { transition: opacity .25s, transform .25s }
  `;
  document.head.appendChild(st);
}

export function createNpcLayer(opts: { map: any; npcs: Npc[]; onOpen: (id: string) => void; minZoom?: number }): NpcLayer {
  const google = (window as any).google;
  const { map } = opts;
  const minZoom = opts.minZoom ?? 13;
  injectStyle();
  const timers: number[] = [];
  const overlays: any[] = [];

  class NpcOverlay extends google.maps.OverlayView {
    npc: Npc;
    div: HTMLDivElement | null = null;
    bubble: HTMLDivElement | null = null;
    fig: HTMLDivElement | null = null;
    lineIdx = 0;
    open = false;
    constructor(npc: Npc) { super(); this.npc = npc; }
    onAdd() {
      const n = this.npc;
      const div = document.createElement('div');
      // 站在店家圖釘左邊一點 不擋住圖釘
      div.style.cssText = 'position:absolute;width:60px;height:80px;transform:translate(calc(-50% - 30px),-100%);cursor:pointer;pointer-events:auto;z-index:5';
      div.setAttribute('role', 'button');
      div.setAttribute('aria-label', `${n.name} 的店員 點一下看店家介紹`);
      div.innerHTML = `
        <div data-b class="npc-bubble" style="position:absolute;left:50%;bottom:86px;transform:translateX(-50%) translateY(4px);opacity:0;pointer-events:none;width:max-content;max-width:210px;background:#FFFDF8;border:1.5px solid #E8D4BC;border-radius:14px;padding:6px 10px;box-shadow:0 6px 16px rgba(94,60,29,.18);font:700 12px/1.45 system-ui,sans-serif;color:#42291C;text-align:left"></div>
        <div data-f class="npc-fig" style="position:absolute;inset:0;filter:drop-shadow(0 3px 3px rgba(0,0,0,.18))">${figure(n.apron || '#F6B55F')}</div>
        <div style="position:absolute;left:50%;top:80px;transform:translateX(-50%);white-space:nowrap;font:800 10px/1 system-ui,sans-serif;color:#814819;background:#FFF4E0;border:1px solid #F0D9B5;border-radius:999px;padding:3px 6px">${esc(n.tag || '合作店家')}</div>`;
      this.div = div;
      this.bubble = div.querySelector('[data-b]');
      this.fig = div.querySelector('[data-f]');
      google.maps.OverlayView.preventMapHitsAndGesturesFrom(div);
      div.addEventListener('click', e => {
        e.stopPropagation();
        const t = e.target as HTMLElement;
        if (t.closest('[data-open]')) { this.hide(); opts.onOpen(n.id); return; }
        if (t.closest('[data-close]')) { this.hide(); return; }
        if (this.open) { this.hide(); return; }
        this.showCard();
      });
      this.getPanes().overlayMouseTarget.appendChild(div);
    }
    draw() {
      const p = this.getProjection()?.fromLatLngToDivPixel(new google.maps.LatLng(this.npc.lat, this.npc.lng));
      if (!p || !this.div) return;
      this.div.style.left = `${p.x}px`;
      this.div.style.top = `${p.y}px`;
      this.div.style.display = (map.getZoom() || 15) >= minZoom ? '' : 'none';
    }
    onRemove() { this.div?.remove(); this.div = null; }
    say(text: string, ms = 3200) {
      if (!this.bubble || this.open) return;
      this.bubble.textContent = text;
      if (this.div) this.div.style.zIndex = '20';
      this.bubble.style.opacity = '1';
      this.bubble.style.transform = 'translateX(-50%) translateY(0)';
      timers.push(window.setTimeout(() => { if (!this.open) this.hideBubble(); }, ms));
    }
    hideBubble() {
      if (!this.bubble) return;
      this.bubble.style.opacity = '0';
      this.bubble.style.transform = 'translateX(-50%) translateY(4px)';
      this.bubble.style.pointerEvents = 'none';
      if (this.div) this.div.style.zIndex = '5';
    }
    hide() { this.open = false; this.hideBubble(); }
    gesture(cls: 'npc-wave' | 'npc-pat', ms: number) {
      const f = this.fig;
      if (!f) return;
      f.classList.remove('npc-wave', 'npc-pat');
      void f.offsetWidth;
      f.classList.add(cls);
      timers.push(window.setTimeout(() => f.classList.remove(cls), ms));
    }
    // 輪流說介紹 順便揮手
    talk() {
      const n = this.npc;
      if (!n.lines.length) return;
      this.say(n.lines[this.lineIdx++ % n.lines.length]);
      this.gesture('npc-wave', 1500);
    }
    showCard() {
      const n = this.npc;
      if (!this.bubble) return;
      this.open = true;
      // 打開的介紹卡要蓋在其他人偶上面
      if (this.div) this.div.style.zIndex = '60';
      this.bubble.innerHTML = `
        <div style="font-weight:900;font-size:13px;margin-bottom:2px">${esc(n.name)}${n.tag ? ` <span style="font-size:10px;color:#814819;background:#FFF4E0;border-radius:6px;padding:1px 5px">${esc(n.tag)}</span>` : ''}</div>
        ${n.lines.map(l => `<div style="font-weight:600">${esc(l)}</div>`).join('')}
        ${n.promo ? `<div style="margin-top:4px;color:#B4382B;font-weight:900">🎁 ${esc(n.promo)}</div>` : ''}
        <div style="display:flex;gap:6px;margin-top:6px">
          <button type="button" data-open style="flex:1;background:#814819;color:#fff;border:0;border-radius:10px;padding:5px 8px;font:800 12px system-ui,sans-serif;cursor:pointer">看店家</button>
          <button type="button" data-close style="background:#F8ECDC;color:#42291C;border:0;border-radius:10px;padding:5px 8px;font:800 12px system-ui,sans-serif;cursor:pointer">關閉</button>
        </div>`;
      this.bubble.style.opacity = '1';
      this.bubble.style.transform = 'translateX(-50%) translateY(0)';
      this.bubble.style.pointerEvents = 'auto';
      this.gesture('npc-wave', 1500);
    }
    pat() {
      this.gesture('npc-pat', 2200);
      this.say('好乖好乖～摸摸頭', 2400);
    }
  }

  for (const n of opts.npcs) {
    const ov = new NpcOverlay(n);
    ov.setMap(map);
    overlays.push(ov);
  }
  // 每隔一段時間挑一個看得到的人偶說話
  const inView = () => {
    const b = map.getBounds?.();
    return overlays.filter(o => o.div && o.div.style.display !== 'none' && (!b || b.contains(new google.maps.LatLng(o.npc.lat, o.npc.lng))));
  };
  const tick = window.setInterval(() => {
    if (document.hidden || (map.getZoom() || 0) < minZoom) return;
    const list = inView();
    if (list.length) list[Math.floor(Math.random() * list.length)].talk();
  }, 7000);
  const onPat = (e: Event) => {
    const id = (e as CustomEvent).detail?.id;
    overlays.find(o => o.npc.id === id)?.pat();
  };
  window.addEventListener(NPC_PAT_EVENT, onPat);

  return {
    destroy() {
      window.clearInterval(tick);
      timers.forEach(t => window.clearTimeout(t));
      window.removeEventListener(NPC_PAT_EVENT, onPat);
      overlays.forEach(o => o.setMap(null));
    },
  };
}
