import type { PatternParams, Polyline } from '../types/tile';

const fmt = (n: number): string => String(Math.round(n * 1000) / 1000);

/**
 * SVG 書き出し。溝の中心線のみのストロークパス。
 * viewBox の 1 単位 = 1mm。
 */
export function buildSVG(polylines: Polyline[], params: PatternParams): string {
  const { panelWidth: w, panelHeight: h, groutWidth } = params;
  const paths = polylines
    .map((pl) => {
      const d =
        pl.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${fmt(p.x)} ${fmt(p.y)}`).join(' ') +
        (pl.closed ? ' Z' : '');
      return `    <path d="${d}"/>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">
  <g id="panel" fill="none" stroke="#000000" stroke-width="1">
    <rect x="0" y="0" width="${w}" height="${h}"/>
  </g>
  <g id="grooves" fill="none" stroke="#000000" stroke-width="${groutWidth}" stroke-linecap="round" stroke-linejoin="round">
${paths}
  </g>
</svg>
`;
}

// R12 互換の POLYLINE/VERTEX/SEQEND 形式（最も広くサポートされる）
function dxfPolyline(pl: Polyline, layer: string, panelHeight: number): string {
  const parts: string[] = [
    '0', 'POLYLINE',
    '8', layer,
    '66', '1',
    '70', pl.closed ? '1' : '0',
  ];
  for (const p of pl.points) {
    // DXF は y 軸が上向きなので反転する
    parts.push('0', 'VERTEX', '8', layer, '10', fmt(p.x), '20', fmt(panelHeight - p.y));
  }
  parts.push('0', 'SEQEND', '8', layer);
  return parts.join('\n');
}

function dxfLayer(name: string): string[] {
  return ['0', 'LAYER', '2', name, '70', '0', '62', '7', '6', 'Continuous'];
}

/**
 * DXF (R12 / AC1009) 書き出し。単位 mm、POLYLINE エンティティ。
 * PANEL レイヤー：パネル外形、GROOVES レイヤー：溝の中心線。
 * R12 は最も広くサポートされる形式で、ほぼすべての CAD / CAM ソフトで開ける。
 */
export function buildDXF(polylines: Polyline[], params: PatternParams): string {
  const { panelWidth: w, panelHeight: h } = params;
  const parts: string[] = [
    '0', 'SECTION', '2', 'HEADER',
    '9', '$ACADVER', '1', 'AC1009',
    '9', '$INSUNITS', '70', '4',
    '9', '$EXTMIN', '10', '0.0', '20', '0.0',
    '9', '$EXTMAX', '10', fmt(w), '20', fmt(h),
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'LAYER', '70', '3',
    ...dxfLayer('0'),
    ...dxfLayer('PANEL'),
    ...dxfLayer('GROOVES'),
    '0', 'ENDTAB',
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
  ];
  parts.push(
    dxfPolyline(
      {
        points: [
          { x: 0, y: 0 },
          { x: w, y: 0 },
          { x: w, y: h },
          { x: 0, y: h },
        ],
        closed: true,
      },
      'PANEL',
      h,
    ),
  );
  for (const pl of polylines) {
    parts.push(dxfPolyline(pl, 'GROOVES', h));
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
  a.click();
  URL.revokeObjectURL(url);
}
