// 合作店家人偶：付費合作的店家在地圖上的位置會站一個店員人偶，點一下會介紹店家
// 毛孩出門散步經過時，人偶會摸摸牠的頭（petMapWalker 送出 pawink:npc-pat 事件）

export interface Npc {
  id: string;
  name: string;
  lat: number;
  lng: number;
  lines: string[]; // 輪流說的介紹
  promo?: string;
  tag?: string; // 例如「合作店家・示範」
}

export interface NpcLayer { destroy(): void }

export const NPC_PAT_EVENT = 'pawink:npc-pat';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

// 店員人偶圖：ChatGPT 依小黃的黏土風格生成（art/npc）四個姿勢 腳底對齊
const SPRITE = {
  idle: '/pet/npc/clerk_idle.webp',
  wave: '/pet/npc/clerk_wave.webp',
  guide: '/pet/npc/clerk_guide.webp', // 打開介紹卡時：伸手介紹
  pat: '/pet/npc/clerk_pat.webp', // 彎腰摸毛孩的頭
} as const;
type Pose = keyof typeof SPRITE;
// 圖裡腳底中心在寬度的 43% 位置
const FEET_X = 0.43;
// 地圖上的大小（之前 60×80 太擠 縮成約七成）；人偶站在店家圖釘左邊多少 px
const NPC_W = 42;
const NPC_H = 56;
export const NPC_GAP = 21;

let styled = false;
function injectStyle() {
  if (styled) return;
  styled = true;
  const st = document.createElement('style');
  st.textContent = `
  @keyframes npcbob { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-2px) } }
  @keyframes npcpat { 0%,100% { transform: translateY(0) } 50% { transform: translateY(2px) } }
  .npc-fig { animation: npcbob 2.4s ease-in-out infinite; transform-origin: 43% 100% }
  .npc-fig.npc-patting { animation: npcpat .4s ease-in-out infinite }
  .npc-bubble { transition: opacity .25s, transform .25s }
  `;
  document.head.appendChild(st);
}

export function createNpcLayer(opts: { map: any; npcs: Npc[]; onOpen: (id: string) => void; minZoom?: number }): NpcLayer {
  const google = (window as any).google;
  const { map } = opts;
  const minZoom = opts.minZoom ?? 13;
  injectStyle();
  // 先載入四個姿勢 換姿勢時不會閃
  Object.values(SPRITE).forEach(src => { const im = new Image(); im.src = src; });
  const timers: number[] = [];
  const overlays: any[] = [];

  class NpcOverlay extends google.maps.OverlayView {
    npc: Npc;
    div: HTMLDivElement | null = null;
    bubble: HTMLDivElement | null = null;
    fig: HTMLDivElement | null = null;
    img: HTMLImageElement | null = null;
    poseTimer = 0;
    lineIdx = 0;
    open = false;
    constructor(npc: Npc) { super(); this.npc = npc; }
    onAdd() {
      const n = this.npc;
      const div = document.createElement('div');
      // 站在店家圖釘左邊一點 不擋住圖釘
      div.style.cssText = `position:absolute;width:${NPC_W}px;height:${NPC_H}px;transform:translate(calc(-${FEET_X * 100}% - ${NPC_GAP}px),-100%);cursor:pointer;pointer-events:auto;z-index:5`;
      div.setAttribute('role', 'button');
      div.setAttribute('aria-label', `${n.name} 的店員 點一下看店家介紹`);
      div.innerHTML = `
        <div data-b class="npc-bubble" style="position:absolute;left:50%;bottom:${NPC_H + 6}px;transform:translateX(-50%) translateY(4px);opacity:0;pointer-events:none;width:max-content;max-width:210px;background:#FFFDF8;border:1.5px solid #E8D4BC;border-radius:14px;padding:6px 10px;box-shadow:0 6px 16px rgba(94,60,29,.18);font:700 12px/1.45 system-ui,sans-serif;color:#42291C;text-align:left"></div>
        <div style="position:absolute;left:${FEET_X * NPC_W - 11}px;width:22px;bottom:-2px;height:5px;border-radius:50%;background:rgba(56,49,45,.22);filter:blur(2px)"></div>
        <div data-f class="npc-fig" style="position:absolute;inset:0;filter:drop-shadow(0 3px 3px rgba(0,0,0,.18))"><img data-i alt="" draggable="false" src="${SPRITE.idle}" style="width:100%;height:100%;object-fit:contain;object-position:bottom" /></div>
        <div style="position:absolute;left:50%;top:${NPC_H}px;transform:translateX(-50%);white-space:nowrap;font:800 9px/1 system-ui,sans-serif;color:#814819;background:#FFF4E0;border:1px solid #F0D9B5;border-radius:999px;padding:2px 5px">${esc(n.tag || '合作店家')}</div>`;
      this.div = div;
      this.bubble = div.querySelector('[data-b]');
      this.fig = div.querySelector('[data-f]');
      this.img = div.querySelector('[data-i]');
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
    hide() { this.open = false; this.hideBubble(); this.pose('idle'); }
    // 換姿勢 ms 之後回到站姿（0＝不回）
    pose(p: Pose, ms = 0) {
      if (!this.img) return;
      this.img.src = SPRITE[p];
      this.fig?.classList.toggle('npc-patting', p === 'pat');
      window.clearTimeout(this.poseTimer);
      if (ms) this.poseTimer = window.setTimeout(() => this.pose(this.open ? 'guide' : 'idle'), ms);
    }
    // 輪流說介紹 順便揮手
    talk() {
      const n = this.npc;
      if (!n.lines.length || this.open) return;
      this.say(n.lines[this.lineIdx++ % n.lines.length]);
      this.pose('wave', 1800);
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
      this.pose('guide');
    }
    pat() {
      this.pose('pat', 2600);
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
      overlays.forEach(o => { window.clearTimeout(o.poseTimer); o.setMap(null); });
    },
  };
}
