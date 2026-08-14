import type { PatternDefinition, PatternParams, Point, Polyline } from '../types/tile';
import { generateWithRotation } from '../utils/geometry';

/**
 * モロッコタイル（ランタン／アラベスク形）。
 * 4 方向の半円形のふくらみと短い段差で構成した輪郭を、正方格子に配置する。
 */
function moroccanPattern(params: PatternParams): Polyline[] {
  const s = Math.max(params.tileSize, 1);
  const shoulder = 0.30 * s;
  const neck = 0.18 * s;
  const radius = neck;
  const steps = 10;

  const arc = (center: Point, start: number, end: number): Point[] =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const angle = start + ((end - start) * i) / steps;
      return {
        x: center.x + radius * Math.cos(angle),
        y: center.y + radius * Math.sin(angle),
      };
    });

  const tileOutline = (cx: number, cy: number): Point[] => [
    // 上のふくらみ → 右 → 下 → 左。各弧の端を直線でつなぎ、画像の段差を作る。
    ...arc({ x: cx, y: cy - shoulder }, Math.PI, 0),
    { x: cx + neck, y: cy - neck },
    { x: cx + shoulder, y: cy - neck },
    ...arc({ x: cx + shoulder, y: cy }, -Math.PI / 2, Math.PI / 2),
    { x: cx + neck, y: cy + neck },
    { x: cx + neck, y: cy + shoulder },
    ...arc({ x: cx, y: cy + shoulder }, 0, Math.PI),
    { x: cx - neck, y: cy + neck },
    { x: cx - shoulder, y: cy + neck },
    ...arc({ x: cx - shoulder, y: cy }, Math.PI / 2, (3 * Math.PI) / 2),
    { x: cx - neck, y: cy - neck },
    { x: cx - neck, y: cy - shoulder },
  ];

  return generateWithRotation(params, (b) => {
    const col0 = Math.floor(b.x / s) - 1;
    const col1 = Math.ceil((b.x + b.w) / s) + 1;
    const row0 = Math.floor(b.y / s) - 1;
    const row1 = Math.ceil((b.y + b.h) / s) + 1;
    if ((col1 - col0 + 1) * (row1 - row0 + 1) > 15000) return [];

    const out: Polyline[] = [];
    for (let row = row0; row <= row1; row++) {
      for (let col = col0; col <= col1; col++) {
        out.push({
          points: tileOutline((col + 0.5) * s, (row + 0.5) * s),
          closed: true,
        });
      }
    }
    return out;
  });
}

const definition: PatternDefinition = {
  id: 'moroccan',
  label: 'モロッコタイル',
  order: 7,
  generate: moroccanPattern,
};

export default definition;
