/**
 * Plan text in the 3D view (seat view's Text tool, seat-view.ts).
 *
 * Text labels on the plan show as tags at their spot in 3D: on top of
 * whatever stands there, else on the floor. Text outside the room (title
 * blocks, legends) stays off. The Text tool opens a small box where you
 * click; Enter adds a real plan label there, so it prints and shows in 2D.
 */
import * as THREE from 'three';
import { M, planX, planY, worldZ } from './gear3d/frame.js';
import type { Room3D } from './gear3d/placement.js';

export interface PlanText {
  x: number;
  y: number;
  text: string;
}

export interface TextHost {
  layer: HTMLElement;
  canvas: HTMLCanvasElement;
  camera: THREE.PerspectiveCamera;
  room: () => Room3D | null;
  footprints: () => Map<number, THREE.Box3>;
  texts: () => PlanText[];
  /** Adds a plan label at a plan point (plan units). Missing: read-only plan. */
  addText?: (text: string, x: number, y: number) => Promise<unknown> | void;
  request: () => void;
  /** Bars and distance labels already on the picture, which tags keep clear of. */
  taken?: () => TagBox[];
  /** Seated: something solid stands between the eye and the spot. */
  hidden?: (at: THREE.Vector3) => boolean;
}

/** Tags are drawn this far apart, and moved up at most this many rows. */
const TAG_GAP = 3;
const MAX_ROWS = 3;

export interface TagBox {
  /** Where the tag points (the middle of its bottom edge), in pixels. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Keeps tags off each other. Boxes come nearest first; each one keeps its spot
 * if it is free, else moves up a row or more. The answer is how far up each
 * one moved in pixels, or null where there is no room (it shows as a dot until
 * you move closer).
 */
export function spreadTags(boxes: TagBox[], taken: TagBox[] = []): Array<number | null> {
  const placed = [...taken];
  return boxes.map((b) => {
    for (let row = 0; row <= MAX_ROWS; row++) {
      const up = row * (b.h + TAG_GAP);
      const y = b.y - up;
      const hit = placed.some((p) => Math.abs(p.x - b.x) < (p.w + b.w) / 2 + TAG_GAP && y > p.y - p.h - 1 && y - b.h < p.y + 1);
      if (hit) continue;
      placed.push({ ...b, y });
      return up;
    }
    return null;
  });
}

/**
 * Where a label on a line goes: the first of the wanted spots that is on the
 * picture and clear of every bar and label, else the nearest clear spot to one
 * of them. Null when none of the line is on the picture. Pixels; boxes are
 * given by the middle of their bottom edge, spots by the label's own middle.
 */
export function clearSpot(
  spots: Array<{ x: number; y: number }>,
  size: { w: number; h: number },
  view: { w: number; h: number },
  taken: TagBox[],
): { x: number; y: number } | null {
  const pad = 4;
  const seen = spots.filter((p) => p.x >= 0 && p.y >= 0 && p.x <= view.w && p.y <= view.h);
  if (!seen.length) return null;
  const fits = (x: number, y: number) =>
    x - size.w / 2 >= pad && x + size.w / 2 <= view.w - pad && y - size.h / 2 >= pad && y + size.h / 2 <= view.h - pad;
  const covered = (x: number, y: number) =>
    taken.some((t) => Math.abs(t.x - x) < (t.w + size.w) / 2 + pad && y + size.h / 2 > t.y - t.h - pad && y - size.h / 2 < t.y + pad);
  for (const p of seen) if (fits(p.x, p.y) && !covered(p.x, p.y)) return p;
  // All of it lies under bars or at the very edge: beside the nearest one.
  let best: { x: number; y: number; off: number } | null = null;
  for (const p of seen) {
    const at = { x: Math.min(Math.max(p.x, size.w / 2 + pad), view.w - size.w / 2 - pad), y: Math.min(Math.max(p.y, size.h / 2 + pad), view.h - size.h / 2 - pad) };
    const xs = [at.x, ...taken.flatMap((t) => [t.x - (t.w + size.w) / 2 - pad - 1, t.x + (t.w + size.w) / 2 + pad + 1])];
    const ys = [at.y, ...taken.flatMap((t) => [t.y - t.h - size.h / 2 - pad - 1, t.y + size.h / 2 + pad + 1])];
    for (const x of xs) {
      for (const y of ys) {
        const off = Math.hypot(x - p.x, y - p.y);
        if ((best && off >= best.off) || !fits(x, y) || covered(x, y)) continue;
        best = { x, y, off };
      }
    }
  }
  return best ?? seen[0]!;
}

/** Taller than this (metres) and it is a wall of something, which may hide what is behind it. */
const TALL = 2.5;

/**
 * The gear a label names: what it is written on, and what stands together with
 * that (a front of house desk, its consoles, racks and crew). None of it hides
 * the label. A tall wall or drape near by is not part of it, unless the label
 * is written on the wall itself.
 */
export function gearOfLabel(at: { x: number; z: number }, footprints: ReadonlyMap<number, THREE.Box3>): Set<number> {
  const away = (box: THREE.Box3) => Math.hypot(Math.max(box.min.x - at.x, 0, at.x - box.max.x), Math.max(box.min.z - at.z, 0, at.z - box.max.z));
  const own = new Set<number>();
  const low: Array<[number, THREE.Box3]> = [];
  for (const [id, box] of footprints) {
    // A stage is the floor under things, not one of them.
    const deck = box.max.y - box.min.y < TALL && Math.min(box.max.x - box.min.x, box.max.z - box.min.z) > 3;
    if (away(box) < 0.05) own.add(id);
    else if (!deck && box.max.y - box.min.y < TALL && away(box) < 6) low.push([id, box]);
  }
  const group = low.filter(([, box]) => away(box) < 1.2);
  for (let i = 0; i < group.length; i++) {
    const [id, box] = group[i]!;
    own.add(id);
    for (const next of low) {
      if (group.includes(next)) continue;
      const b = next[1];
      if (Math.hypot(Math.max(b.min.x - box.max.x, 0, box.min.x - b.max.x), Math.max(b.min.z - box.max.z, 0, box.min.z - b.max.z)) < 0.6) group.push(next);
    }
  }
  return own;
}

/** Tags farther than this (metres) are left off: they would only clutter. */
const FAR = 200;
const MAX_TAGS = 200;

/** Where a plan text's tag sits in 3D: on top of what is there, else the floor. */
export function textAnchor(x: number, y: number, footprints: Map<number, THREE.Box3>): THREE.Vector3 {
  const wx = x * M;
  const wzz = worldZ(y);
  let top = 0;
  for (const box of footprints.values()) {
    if (wx < box.min.x || wx > box.max.x || wzz < box.min.z || wzz > box.max.z) continue;
    // Ignore tall things (truss, drape) the tag would float to the top of.
    if (box.max.y - box.min.y > 2.5) continue;
    top = Math.max(top, box.max.y);
  }
  return new THREE.Vector3(wx, top + 0.05, wzz);
}

/**
 * A spot for new text, brought inside the walls. Clicking on a wall, or the
 * floor past it, would put the label outside the room, where 3D leaves it off:
 * it looked as if nothing had been added.
 */
export function insideRoom(at: THREE.Vector3, room: Room3D | null): THREE.Vector3 {
  if (!room) return at;
  const keep = (v: number, min: number, max: number): number => {
    const edge = Math.min(120, (max - min) / 2);
    return Math.min(Math.max(v, min + edge), max - edge);
  };
  const x = keep(planX(at.x), room.minX, room.maxX);
  const y = keep(planY(at.z), room.minY, room.maxY);
  return x === planX(at.x) && y === planY(at.z) ? at : new THREE.Vector3(x * M, at.y, worldZ(y));
}

/** Plan texts that sit inside the room, with their 3D spots. */
export function roomTexts(texts: PlanText[], room: Room3D | null, footprints: Map<number, THREE.Box3>): Array<{ text: string; at: THREE.Vector3 }> {
  if (!room) return [];
  const out: Array<{ text: string; at: THREE.Vector3 }> = [];
  for (const t of texts) {
    const text = t.text.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    if (t.x < room.minX || t.x > room.maxX || t.y < room.minY || t.y > room.maxY) continue;
    out.push({ text: text.length > 40 ? `${text.slice(0, 39)}…` : text, at: textAnchor(t.x, t.y, footprints) });
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

export class TextTags {
  private host: TextHost;
  private tags: Array<{ el: HTMLDivElement; at: THREE.Vector3; behind?: boolean }> = [];
  /** Where the eye was when `behind` was last worked out. */
  private eye = new THREE.Vector3(NaN, 0, 0);
  private box: { el: HTMLFormElement; input: HTMLInputElement; at: THREE.Vector3 } | null = null;
  private key = '';

  constructor(host: TextHost) {
    this.host = host;
  }

  get editing(): boolean {
    return this.box != null;
  }

  /** Rebuilds the tags when the plan's text changed. */
  refresh(force = false): void {
    const texts = this.host.texts();
    const room = this.host.room();
    const key = room ? `${room.minX},${room.minY},${room.maxX},${room.maxY}|${texts.map((t) => `${t.x},${t.y},${t.text}`).join('|')}` : '';
    if (!force && key === this.key) return;
    this.key = key;
    for (const t of this.tags) t.el.remove();
    this.tags = [];
    for (const t of roomTexts(texts, room, this.host.footprints())) {
      const el = document.createElement('div');
      el.className = 'seat-text-tag';
      const words = document.createElement('span');
      words.textContent = t.text;
      el.appendChild(words);
      this.host.layer.appendChild(el);
      this.tags.push({ el, at: t.at });
    }
    this.eye.x = NaN;
    this.host.request();
  }

  /** Sat down, got up, or the room was rebuilt: look again at what hides what. */
  recheck(): void {
    this.eye.x = NaN;
  }

  /** Draws the tags on show onto a picture; `k` is picture pixels per screen pixel. */
  paint(g: CanvasRenderingContext2D, view: DOMRect, k: number): void {
    for (const { el } of this.tags) {
      const words = el.firstElementChild as HTMLElement;
      if (el.style.visibility === 'hidden') continue;
      const box = el.getBoundingClientRect();
      const x = (box.left - view.left) * k;
      const y = (box.top - view.top) * k;
      const w = box.width * k;
      const h = box.height * k;
      const cx = x + w / 2;
      if (el.classList.contains('is-dot')) {
        g.beginPath();
        g.arc(cx, y + h - 3.5 * k, 3.5 * k, 0, 2 * Math.PI);
        g.fillStyle = '#fff';
        g.fill();
        g.strokeStyle = 'rgba(0, 0, 0, 0.3)';
        g.lineWidth = k * 0.75;
        g.stroke();
        continue;
      }
      const up = parseFloat(el.style.getPropertyValue('--up')) || 0;
      if (up) {
        g.fillStyle = 'rgba(0, 0, 0, 0.45)';
        g.fillRect(cx - k, y + h, 2 * k, up * k);
        g.fillStyle = '#fff';
        g.fillRect(cx - k / 2, y + h, k, up * k);
      }
      const cs = getComputedStyle(words);
      g.beginPath();
      g.roundRect(x, y, w, h, (parseFloat(cs.borderTopLeftRadius) || 4) * k);
      g.fillStyle = cs.backgroundColor;
      g.fill();
      g.strokeStyle = cs.borderTopColor;
      g.lineWidth = k;
      g.stroke();
      g.fillStyle = cs.color;
      g.font = `${cs.fontWeight} ${parseFloat(cs.fontSize) * k}px ${cs.fontFamily}`;
      g.textBaseline = 'middle';
      g.textAlign = 'center';
      g.fillText(words.textContent ?? '', cx, y + h / 2, w - 6 * k);
    }
  }

  /** Puts the tags on their spots. Call after each render. */
  place(): void {
    const { camera, canvas } = this.host;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const v = new THREE.Vector3();
    const shown: Array<{ el: HTMLElement; far: number; box: TagBox }> = [];
    // All sizes are read before anything is written, so this stays one layout.
    if (this.host.hidden && !(this.eye.distanceToSquared(camera.position) < 1e-4)) {
      this.eye.copy(camera.position);
      for (const t of this.tags) t.behind = this.host.hidden(t.at);
    }
    for (const t of this.tags) {
      v.copy(t.at).project(camera);
      const far = camera.position.distanceTo(t.at);
      if (v.z > 1 || v.z < -1 || far > FAR || t.behind) {
        t.el.style.visibility = 'hidden';
        continue;
      }
      const words = t.el.firstElementChild as HTMLElement;
      shown.push({ el: t.el, far, box: { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, w: words.offsetWidth, h: words.offsetHeight } });
    }
    shown.sort((a, b) => a.far - b.far);
    const taken = this.host.taken?.() ?? [];
    const ups = spreadTags(shown.map((s) => s.box), taken);
    shown.forEach(({ el, box }, i) => {
      const up = ups[i];
      // A dot under a bar, or on the status line, says nothing.
      const covered = up == null && taken.some((t) => Math.abs(t.x - box.x) < t.w / 2 && box.y > t.y - t.h && box.y < t.y + 4);
      el.style.visibility = covered ? 'hidden' : '';
      el.classList.toggle('is-dot', up == null);
      // Its line runs behind the tags below it.
      el.style.zIndex = up == null ? '0' : String(1 + MAX_ROWS - Math.round(up / (box.h + TAG_GAP)));
      el.style.setProperty('--up', `${up ?? 0}px`);
      el.style.transform = `translate(${box.x}px, ${box.y - (up ?? 0)}px) translate(-50%, -100%)`;
    });
    if (this.box) {
      v.copy(this.box.at).project(camera);
      this.box.el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -100%)`;
    }
  }

  /** Opens the typing box at a 3D spot. Returns false on a read-only plan. */
  open(spot: THREE.Vector3, done: () => void): boolean {
    if (!this.host.addText) return false;
    const at = insideRoom(spot, this.host.room());
    this.close();
    const el = document.createElement('form');
    el.className = 'seat-text-box';
    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = 'Type, then Enter';
    input.setAttribute('aria-label', 'Text to add here');
    el.appendChild(input);
    const finish = (keep: boolean) => {
      if (this.box?.el !== el) return;
      const text = input.value.trim();
      this.close();
      if (keep && text) void this.host.addText?.(text, planX(at.x), planY(at.z));
      done();
    };
    el.addEventListener('submit', (e) => {
      e.preventDefault();
      finish(true);
    });
    input.addEventListener('keydown', (e) => {
      // The box's own keys: nothing reaches seat view or the app's shortcuts.
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    });
    input.addEventListener('blur', () => window.setTimeout(() => finish(true), 0));
    // Presses in the box stay in the box (no look-around, no selection).
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'dblclick', 'wheel'] as const) {
      el.addEventListener(type, (e) => e.stopPropagation());
    }
    this.host.layer.appendChild(el);
    this.box = { el, input, at: at.clone() };
    this.place();
    input.focus({ preventScroll: true });
    return true;
  }

  close(): void {
    const b = this.box;
    if (!b) return;
    this.box = null;
    b.el.remove();
  }

  dispose(): void {
    this.close();
    for (const t of this.tags) t.el.remove();
    this.tags = [];
  }
}
