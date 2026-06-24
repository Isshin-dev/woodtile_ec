import type { PatternParams, Point, Polyline } from '../types/tile';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const deg2rad = (d: number): number => (d * Math.PI) / 180;

export function rotatePoint(p: Point, c: Point, rad: number): Point {
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

const EPS = 1e-6;

const samePoint = (a: Point, b: Point): boolean =>
  Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.y - b.y) < 1e-4;

/** Liang–Barsky による線分の矩形クリップ */
export function clipSegmentToRect(a: Point, b: Point, r: Rect): [Point, Point] | null {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const p = [-dx, dx, -dy, dy];
  const q = [a.x - r.x, r.x + r.w - a.x, a.y - r.y, r.y + r.h - a.y];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < EPS) {
      if (q[i] < 0) return null;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return null;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return null;
        if (t < t1) t1 = t;
      }
    }
  }
  return [
    { x: a.x + t0 * dx, y: a.y + t0 * dy },
    { x: a.x + t1 * dx, y: a.y + t1 * dy },
  ];
}

/** ポリラインを矩形でクリップし、断片のポリライン群を返す */
export function clipPolylineToRect(poly: Polyline, rect: Rect): Polyline[] {
  const inside = (p: Point): boolean =>
    p.x >= rect.x - EPS &&
    p.x <= rect.x + rect.w + EPS &&
    p.y >= rect.y - EPS &&
    p.y <= rect.y + rect.h + EPS;
  if (poly.points.length >= 2 && poly.points.every(inside)) return [poly];

  const pts = poly.closed ? [...poly.points, poly.points[0]] : poly.points;
  const out: Polyline[] = [];
  let current: Point[] | null = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const seg = clipSegmentToRect(pts[i], pts[i + 1], rect);
    if (!seg) {
      if (current) {
        out.push({ points: current, closed: false });
        current = null;
      }
      continue;
    }
    if (current && samePoint(current[current.length - 1], seg[0])) {
      current.push(seg[1]);
    } else {
      if (current) out.push({ points: current, closed: false });
      current = [seg[0], seg[1]];
    }
  }
  if (current) out.push({ points: current, closed: false });
  return out.filter((pl) => pl.points.length >= 2);
}

/**
 * パターン生成の共通ラッパー。
 * 回転前の座標系で十分広い範囲を生成させ、パネル中心まわりに回転後、
 * パネル矩形 (0,0)-(W,H) でクリップする。
 */
/**
 * パターン生成の共通ラッパー。
 * 回転前の座標系で十分広い範囲を生成させ、パネル中心まわりに回転後、
 * パネル矩形 (0,0)-(W,H) でクリップする。
 * center はパネル中心（= 回転軸）で、各パターンがグリッドを中央揃えするために使う。
 */
export function generateWithRotation(
  params: PatternParams,
  gen: (bounds: Rect, center: Point) => Polyline[],
): Polyline[] {
  const panel: Rect = { x: 0, y: 0, w: params.panelWidth, h: params.panelHeight };
  const c: Point = { x: panel.w / 2, y: panel.h / 2 };
  const rad = deg2rad(params.rotation);
  const corners: Point[] = [
    { x: 0, y: 0 },
    { x: panel.w, y: 0 },
    { x: panel.w, y: panel.h },
    { x: 0, y: panel.h },
  ].map((p) => rotatePoint(p, c, -rad));
  const margin = params.tileSize * 2;
  const minX = Math.min(...corners.map((p) => p.x)) - margin;
  const maxX = Math.max(...corners.map((p) => p.x)) + margin;
  const minY = Math.min(...corners.map((p) => p.y)) - margin;
  const maxY = Math.max(...corners.map((p) => p.y)) + margin;
  const lines = gen({ x: minX, y: minY, w: maxX - minX, h: maxY - minY }, c);
  const rotated =
    rad === 0
      ? lines
      : lines.map((pl) => ({
          ...pl,
          points: pl.points.map((p) => rotatePoint(p, c, rad)),
        }));
  return rotated.flatMap((pl) => clipPolylineToRect(pl, panel));
}

/** 共有エッジの重複を除去して 2 点ポリライン群にする（六角形・ボロノイ用） */
export function dedupeSegments(segs: [Point, Point][]): Polyline[] {
  const seen = new Set<string>();
  const out: Polyline[] = [];
  const k = (p: Point): string => `${Math.round(p.x * 100)},${Math.round(p.y * 100)}`;
  for (const [a, b] of segs) {
    const ka = k(a);
    const kb = k(b);
    const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ points: [a, b], closed: false });
  }
  return out;
}
