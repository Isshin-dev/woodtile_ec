import type { PatternParams, Point, Polyline } from '../types/tile';

const fmt = (n: number): string => String(Math.round(n * 1000) / 1000);

/**
 * SVG 書き出し。溝の中心線のみのストロークパス。
 * viewBox の 1 単位 = 1mm。
 */
export function buildSVG(polylines: Polyline[], params: PatternParams, panelOutline?: Point[]): string {
  const { panelWidth: w, panelHeight: h, groutWidth } = params;
  const paths = polylines
    .map((pl) => {
      const d =
        pl.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${fmt(p.x)} ${fmt(p.y)}`).join(' ') +
        (pl.closed ? ' Z' : '');
      return `    <path d="${d}"/>`;
    })
    .join('\n');
  const outline = panelOutline && panelOutline.length >= 3
    ? `<path d="${panelOutline.map((point, index) => `${index === 0 ? 'M' : 'L'}${fmt(point.x)} ${fmt(point.y)}`).join(' ')} Z"/>`
    : `<rect x="0" y="0" width="${w}" height="${h}"/>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">
  <g id="panel" fill="none" stroke="#000000" stroke-width="1">
    ${outline}
  </g>
  <g id="grooves" fill="none" stroke="#000000" stroke-width="${groutWidth}" stroke-linecap="round" stroke-linejoin="round">
${paths}
  </g>
</svg>
`;
}

function dxfPolyline(pl: Polyline, layer: string, panelHeight: number): string {
  const lines: string[] = [
    '0',
    // POLYLINE / VERTEX は AutoCAD R12 から使える最も互換性の高い形式。
    // Fusion 360 は LWPOLYLINE を含む簡略DXFを読み込めない場合がある。
    'POLYLINE',
    '8',
    layer,
    '66',
    '1',
    '70',
    pl.closed ? '1' : '0',
  ];
  for (const p of pl.points) {
    // DXF は y 軸が上向きなので反転する
    lines.push(
      '0', 'VERTEX',
      '8', layer,
      '10', fmt(p.x),
      '20', fmt(panelHeight - p.y),
      '30', '0',
    );
  }
  lines.push('0', 'SEQEND', '8', layer);
  return lines.join('\n');
}

/**
 * ボロノイの境界はすべて独立した 1 本の線分になる。
 * 一部の CAD/CAM は大量の 2 頂点 POLYLINE を不正なポリラインとして
 * 扱うため、R12 で最も単純な LINE エンティティとして書き出す。
 */
function dxfLine(a: Point, b: Point, layer: string, panelHeight: number): string {
  return [
    '0', 'LINE',
    '8', layer,
    '10', fmt(a.x),
    '20', fmt(panelHeight - a.y),
    '30', '0',
    '11', fmt(b.x),
    '21', fmt(panelHeight - b.y),
    '31', '0',
  ].join('\n');
}

function isDrawablePolyline(pl: Polyline): boolean {
  if (pl.points.length < 2 || !pl.points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))) {
    return false;
  }
  // DXFへは小数第3位までで出力する。出力後に同一点になる線分は除外する。
  const points = pl.points.map((point) => `${fmt(point.x)},${fmt(point.y)}`);
  return points.some((point) => point !== points[0]);
}

/**
 * DXF (R12) 書き出し。座標は mm、POLYLINE / VERTEX エンティティ。
 *
 * LWPOLYLINE はR13以降の形式で、Fusion 360では簡略形式を含むDXFが
 * 読み込めない場合がある。R12の標準POLYLINE形式に統一して出力する。
 * PANEL レイヤー：パネル外形、GROOVES レイヤー：溝の中心線。
 */
export function buildDXF(polylines: Polyline[], params: PatternParams, panelOutline?: Point[]): string {
  const { panelWidth: w, panelHeight: h } = params;
  const parts: string[] = [
    '0', 'SECTION', '2', 'HEADER',
    '9', '$ACADVER', '1', 'AC1009',
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'LAYER', '70', '2',
    '0', 'LAYER', '2', 'PANEL', '70', '0', '62', '7', '6', 'CONTINUOUS',
    '0', 'LAYER', '2', 'GROOVES', '70', '0', '62', '7', '6', 'CONTINUOUS',
    '0', 'ENDTAB',
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
  ];
  parts.push(dxfPolyline({
    points: panelOutline && panelOutline.length >= 3
      ? panelOutline
      : [
          { x: 0, y: 0 },
          { x: w, y: 0 },
          { x: w, y: h },
          { x: 0, y: h },
        ],
    closed: true,
  }, 'PANEL', h));
  for (const pl of polylines) {
    // 境界クリップの結果できる 0 長の線分は CAD 側でエラーになることがある。
    if (isDrawablePolyline(pl)) {
      // ボロノイを含む単線分は、互換性が最も高い R12 LINE として出力する。
      // 3点以上または閉じたパスは POLYLINE のまま保持する。
      parts.push(
        !pl.closed && pl.points.length === 2
          ? dxfLine(pl.points[0], pl.points[1], 'GROOVES', h)
          : dxfPolyline(pl, 'GROOVES', h),
      );
    }
  }
  parts.push('0', 'ENDSEC', '0', 'EOF');
  return parts.join('\n') + '\n';
}

export function downloadText(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // 分割書き出しでは同じクリック内で複数ファイルを開始するため、
  // ブラウザがBlobを読み終える前にURLを破棄しないよう少し待つ。
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
