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
  kind?: NpcKind; // 店家類型：圍裙顏色不同
}

// 圍裙顏色依店家類型（art/npc/recolor.py 產生）：寄宿紅 醫院綠 美容藍 餐廳桃紅；其他用原本的金色
export type NpcKind = 'boarding' | 'vet' | 'grooming' | 'dining';

export interface NpcLayer { destroy(): void }

export const NPC_PAT_EVENT = 'pawink:npc-pat';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

// 店員人偶圖：ChatGPT 依小黃的黏土風格生成（art/npc）四個姿勢 腳底對齊
// idle 站著 wave 揮手 guide 伸手介紹（打開介紹卡時） pat 彎腰摸毛孩的頭
const POSES = ['idle', 'wave', 'guide', 'pat'] as const;
type Pose = typeof POSES[number];
const spriteOf = (p: Pose, kind?: NpcKind) => `/pet/npc/clerk_${p}${kind ? `_${kind}` : ''}.webp`;
// 站姿拆成頭 身體 左右腳四層（同一張圖用 clip-path 切）讓頭可以晃 腳可以踏步
const NECK = 0.54; // 頭和身體的分界（高度比例）
const LEG = 0.82; // 腳開始的位置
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
  @keyframes npcbob { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-1.5px) } }
  @keyframes npcpat { 0%,100% { transform: translateY(0) } 50% { transform: translateY(2px) } }
  @keyframes npchead { 0%,100% { transform: rotate(-4deg) } 50% { transform: rotate(4deg) } }
  @keyframes npcnod { 0%,100% { transform: rotate(0) translateY(0) } 30% { transform: rotate(2deg) translateY(1.5%) } 60% { transform: rotate(-2deg) translateY(0) } }
  @keyframes npcstepl { 0%,100% { transform: translateY(0) } 25% { transform: translateY(-5%) } }
  @keyframes npcstepr { 0%,100% { transform: translateY(0) } 75% { transform: translateY(-5%) } }
  @keyframes npcbody { 0%,50%,100% { transform: translateY(0) } 25%,75% { transform: translateY(-2.5%) } }
  @keyframes npchop { 0%,100% { transform: translateY(0) } 40% { transform: translateY(-14%) } 70% { transform: translateY(0) } 85% { transform: translateY(-4%) } }
  .npc-fig { animation: npcbob 2.4s ease-in-out infinite; transform-origin: 43% 100% }
  .npc-fig.npc-patting { animation: npcpat .4s ease-in-out infinite }
  .npc-fig.npc-hop { animation: npchop .7s ease-out 1 }
  .npc-l { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; object-position: bottom; pointer-events: none }
  .npc-head { transform-origin: 43% ${NECK * 100}%; animation: npchead 3.6s ease-in-out infinite }
  .npc-nod .npc-head { animation: npcnod .9s ease-in-out 2 }
  .npc-step .npc-legl { animation: npcstepl .6s ease-in-out 4 }
  .npc-step .npc-legr { animation: npcstepr .6s ease-in-out 4 }
  .npc-step .npc-torso, .npc-step .npc-head-wrap { animation: npcbody .6s ease-in-out 4 }
  .npc-bubble { transition: opacity .25s, transform .25s }
  `;
  document.head.appendChild(st);
}

export function createNpcLayer(opts: { map: any; npcs: Npc[]; onOpen: (id: string) => void; minZoom?: number }): NpcLayer {
  const google = (window as any).google;
  const { map } = opts;
  const minZoom = opts.minZoom ?? 13;
  injectStyle();
  // 先載入會用到的姿勢圖 換姿勢時不會閃
  for (const kind of Array.from(new Set(opts.npcs.map(n => n.kind)))) POSES.forEach(p => { const im = new Image(); im.src = spriteOf(p, kind); });
  const timers: number[] = [];
  const overlays: any[] = [];

  class NpcOverlay extends google.maps.OverlayView {
    npc: Npc;
    div: HTMLDivElement | null = null;
    bubble: HTMLDivElement | null = null;
    fig: HTMLDivElement | null = null;
    img: HTMLImageElement | null = null;
    layers: HTMLDivElement | null = null;
    poseTimer = 0;
    idleTimer = 0;
    current: Pose = 'idle';
    lineIdx = 0;
    open = false;
    label: HTMLDivElement | null = null;
    badge: HTMLDivElement | null = null;
    // 地圖拉遠時靠太近的人偶合成一個：leader 是代表那一隻 members 是這一群（自己是 leader 時才有）
    leader: NpcOverlay = this;
    members: NpcOverlay[] = [this];
    // 合成一群時 代表那一隻站在這一群的中間
    groupPos: { lat: number; lng: number } | null = null;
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
        <div aria-hidden="true" style="position:absolute;inset:-6px -4px"></div>
        <div style="position:absolute;left:${FEET_X * NPC_W - 11}px;width:22px;bottom:-2px;height:5px;border-radius:50%;background:rgba(56,49,45,.22);filter:blur(2px)"></div>
        <div data-f class="npc-fig" style="position:absolute;inset:0;filter:drop-shadow(0 0 1px #fff) drop-shadow(0 0 1px #fff) drop-shadow(0 3px 3px rgba(0,0,0,.2))">
          <div data-l style="position:absolute;inset:0">
            <img class="npc-l npc-legl" alt="" draggable="false" src="${spriteOf('idle', n.kind)}" style="clip-path:inset(${LEG * 100}% ${100 - FEET_X * 100}% 0 0)" />
            <img class="npc-l npc-legr" alt="" draggable="false" src="${spriteOf('idle', n.kind)}" style="clip-path:inset(${LEG * 100}% 0 0 ${FEET_X * 100}%)" />
            <img class="npc-l npc-torso" alt="" draggable="false" src="${spriteOf('idle', n.kind)}" style="clip-path:inset(${(NECK - 0.04) * 100}% 0 ${100 - LEG * 100 - 1}% 0)" />
            <div class="npc-l npc-head-wrap"><img class="npc-l npc-head" alt="" draggable="false" src="${spriteOf('idle', n.kind)}" style="clip-path:inset(0 0 ${100 - NECK * 100}% 0)" /></div>
          </div>
          <img data-i class="npc-l" alt="" draggable="false" src="${spriteOf('idle', n.kind)}" style="display:none" />
        </div>
        <div data-t style="position:absolute;left:50%;top:${NPC_H}px;transform:translateX(-50%);white-space:nowrap;font:800 9px/1 system-ui,sans-serif;color:#814819;background:#FFF4E0;border:1px solid #F0D9B5;border-radius:999px;padding:2px 5px">${esc(n.tag || '合作店家')}</div>
        <div data-c style="display:none;position:absolute;right:-8px;top:-4px;min-width:18px;height:18px;padding:0 4px;border-radius:999px;background:#814819;color:#fff;font:900 11px/18px system-ui,sans-serif;text-align:center;box-shadow:0 0 0 2px #fff"></div>`;
      this.div = div;
      this.bubble = div.querySelector('[data-b]');
      this.fig = div.querySelector('[data-f]');
      this.img = div.querySelector('[data-i]');
      this.layers = div.querySelector('[data-l]');
      this.label = div.querySelector('[data-t]');
      this.badge = div.querySelector('[data-c]');
      this.scheduleIdle();
      google.maps.OverlayView.preventMapHitsAndGesturesFrom(div);
      div.addEventListener('click', e => {
        e.stopPropagation();
        const t = e.target as HTMLElement;
        if (t.closest('[data-open]')) { this.hide(); opts.onOpen(n.id); return; }
        if (t.closest('[data-close]')) { this.hide(); return; }
        if (this.open) { this.hide(); return; }
        // 合在一起的一群：點了放大地圖 讓它們分開
        if (this.members.length > 1) { zoomToGroup(this.members); return; }
        this.showCard();
      });
      this.getPanes().overlayMouseTarget.appendChild(div);
    }
    // 只負責畫目前的狀態 分群在地圖停下來（idle）時統一算
    draw() {
      const at = this.groupPos || this.npc;
      const p = this.getProjection()?.fromLatLngToDivPixel(new google.maps.LatLng(at.lat, at.lng));
      if (!p || !this.div) return;
      this.div.style.left = `${p.x}px`;
      this.div.style.top = `${p.y}px`;
      const zoom = map.getZoom() || 15;
      const hiddenInGroup = this.leader !== this;
      this.div.style.display = zoom >= minZoom && !hiddenInGroup ? '' : 'none';
      const n = this.members.length;
      if (this.label) this.label.textContent = n > 1 ? `合作店家 ${n} 家・示範` : (this.npc.tag || '合作店家');
      if (this.badge) { this.badge.style.display = n > 1 ? '' : 'none'; this.badge.textContent = String(n); }
      // 合起來的那一個疊在店家圖釘上面 才點得到
      if (!this.open) this.div.style.zIndex = n > 1 ? '30' : '5';
      this.div.setAttribute('aria-label', n > 1 ? `這裡有 ${n} 家合作店家 點一下放大地圖` : `${this.npc.name} 的店員 點一下看店家介紹`);
      if (n > 1 && this.open) this.hide();
    }
    onRemove() { window.clearTimeout(this.idleTimer); this.div?.remove(); this.div = null; }
    // 站著沒事時的小動作：踏步 點頭 揮手 伸手 跳一下（每隻 4–9 秒一次）
    scheduleIdle() {
      window.clearTimeout(this.idleTimer);
      this.idleTimer = window.setTimeout(() => {
        const visible = this.div && this.div.style.display !== 'none' && !document.hidden;
        if (visible && !this.open && this.current === 'idle') {
          const r = Math.random();
          if (r < 0.35) this.flag('npc-step', 2500);
          else if (r < 0.55) this.flag('npc-nod', 1900);
          else if (r < 0.75) this.pose('wave', 1400);
          else if (r < 0.9) this.pose('guide', 1500);
          else this.flag('npc-hop', 750);
        }
        this.scheduleIdle();
      }, 4000 + Math.random() * 5000);
    }
    flag(cls: string, ms: number) {
      const f = this.fig;
      if (!f) return;
      f.classList.remove(cls);
      void f.offsetWidth;
      f.classList.add(cls);
      timers.push(window.setTimeout(() => f.classList.remove(cls), ms));
    }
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
      if (this.div) this.div.style.zIndex = this.members.length > 1 ? '30' : '5';
    }
    hide() { this.open = false; this.hideBubble(); this.pose('idle'); }
    // 換姿勢 ms 之後回到站姿（0＝不回）
    pose(p: Pose, ms = 0) {
      if (!this.img) return;
      this.current = p;
      // 站姿用拆層的（頭會晃 腳會踏步）其他姿勢整張圖
      if (p === 'idle') { this.img.style.display = 'none'; if (this.layers) this.layers.style.display = ''; }
      else { this.img.src = spriteOf(p, this.npc.kind); this.img.style.display = ''; if (this.layers) this.layers.style.display = 'none'; }
      this.fig?.classList.toggle('npc-patting', p === 'pat');
      window.clearTimeout(this.poseTimer);
      if (ms) this.poseTimer = window.setTimeout(() => this.pose(this.open ? 'guide' : 'idle'), ms);
    }
    // 輪流說介紹 順便揮手
    talk() {
      const n = this.npc;
      if (!n.lines.length || this.open || this.members.length > 1) return; // 合起來時不說單一店家的介紹
      this.say(n.lines[this.lineIdx++ % n.lines.length]);
      this.pose('wave', 1800);
    }
    showCard() {
      const n = this.npc;
      if (!this.bubble) return;
      // 一次只開一張介紹卡：點第二家時 第一家的收起來
      overlays.forEach(o => { if (o !== this && o.open) o.hide(); });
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

  // 哪些人偶要合在一起：人偶加上底下的字大約 70×60px 兩群的中心在這個範圍內就合併 一直合到沒有重疊為止
  // 地圖停下來（idle）才算一次 縮放途中不算 不會一直閃；依 id 排序 每次結果一樣
  const GROUP_W = 70;
  const GROUP_H = 60;
  let lastKey = '';
  function recluster() {
    const proj = overlays.find(o => o.getProjection())?.getProjection();
    if (!proj) return;
    const list = [...overlays].sort((a, b) => a.npc.id.localeCompare(b.npc.id));
    const px = new Map(list.map(o => [o, proj.fromLatLngToDivPixel(new google.maps.LatLng(o.npc.lat, o.npc.lng))]));
    let groups = list.map(o => [o]);
    const center = (g: NpcOverlay[]) => ({
      x: g.reduce((t, m) => t + px.get(m)!.x, 0) / g.length,
      y: g.reduce((t, m) => t + px.get(m)!.y, 0) / g.length,
    });
    // 放到很大時（同一棟的店）就不合了 不然永遠點不開
    const maxed = (map.getZoom() || 0) >= 19;
    for (let merged = !maxed; merged;) {
      merged = false;
      outer: for (let a = 0; a < groups.length; a++) {
        for (let b = a + 1; b < groups.length; b++) {
          const ca = center(groups[a]), cb = center(groups[b]);
          if (Math.abs(ca.x - cb.x) < GROUP_W && Math.abs(ca.y - cb.y) < GROUP_H) {
            groups[a] = [...groups[a], ...groups[b]];
            groups = groups.filter((_, k) => k !== b);
            merged = true;
            break outer;
          }
        }
      }
    }
    for (const g of groups) {
      const lead = g[0]; // 依 id 排序後的第一隻當代表
      for (const m of g) { m.leader = lead; m.members = [m]; m.groupPos = null; }
      lead.members = g;
      if (g.length > 1) {
        lead.groupPos = {
          lat: g.reduce((t, m) => t + m.npc.lat, 0) / g.length,
          lng: g.reduce((t, m) => t + m.npc.lng, 0) / g.length,
        };
      }
    }
    // 分組沒變就不用重畫
    const key = list.map(o => o.leader.npc.id).join(',');
    if (key === lastKey) return;
    lastKey = key;
    // 被合進一群的人偶 介紹卡先關掉
    overlays.forEach(o => { if (o.open && (o.leader !== o || o.members.length > 1)) o.hide(); });
    overlays.forEach(o => { if (o.div) o.draw(); });
  }
  const idleListener = google.maps.event.addListener(map, 'idle', recluster);
  // 縮放時也算（稍等一下再算 不會每一格都算） 平移不影響分組 交給 idle
  let zoomTimer = 0;
  const zoomListener = google.maps.event.addListener(map, 'zoom_changed', () => {
    window.clearTimeout(zoomTimer);
    zoomTimer = window.setTimeout(recluster, 120);
  });
  // 點合在一起的人偶：把地圖放大到這一群會分開
  function zoomToGroup(list: NpcOverlay[]) {
    const before = map.getZoom() || 15;
    const b = new google.maps.LatLngBounds();
    list.forEach(o => b.extend(new google.maps.LatLng(o.npc.lat, o.npc.lng)));
    const ne = b.getNorthEast(), sw = b.getSouthWest();
    const tiny = Math.abs(ne.lat() - sw.lat()) < 0.0008 && Math.abs(ne.lng() - sw.lng()) < 0.0008; // 大約 90 公尺內
    if (tiny) { map.setCenter(b.getCenter()); map.setZoom(Math.min(before + 2, 20)); }
    else map.fitBounds(b, 120);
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
      google.maps.event.removeListener(idleListener);
      google.maps.event.removeListener(zoomListener);
      window.clearTimeout(zoomTimer);
      window.clearInterval(tick);
      timers.forEach(t => window.clearTimeout(t));
      window.removeEventListener(NPC_PAT_EVENT, onPat);
      overlays.forEach(o => { window.clearTimeout(o.poseTimer); window.clearTimeout(o.idleTimer); o.setMap(null); });
    },
  };
}
