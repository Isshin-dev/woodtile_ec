import type {
  CamSettings,
  MachinePreset,
  PatternBitId,
  ProfileBitId,
  TabEdge,
  TabPosition,
} from '../types/cam';
import type { PatternParams, Point, Polyline } from '../types/tile';

export const MACHINE_PRESETS: Record<MachinePreset['id'], MachinePreset> = {
  gordix: {
    id: 'gordix',
    label: 'GORDIX',
    cutFeed: 2000,
    plungeFeed: 200,
    safeClearance: 2,
    extension: 'gcode',
  },
};

export const PATTERN_BITS: Record<PatternBitId, { label: string; diameter?: number }> = {
  'straight-3': { label: '3 mm ストレート', diameter: 3 },
  'straight-6': { label: '6 mm ストレート', diameter: 6 },
  v90: { label: '90° Vビット' },
};

export const PROFILE_BITS: Record<ProfileBitId, { label: string; diameter: number }> = {
  'straight-3': { label: '3 mm ストレート', diameter: 3 },
  'straight-6': { label: '6 mm ストレート', diameter: 6 },
};

export const DEFAULT_TABS: TabPosition[] = [
  { id: 'tab-top', edge: 'top', ratio: 0.5 },
  { id: 'tab-right', edge: 'right', ratio: 0.5 },
  { id: 'tab-bottom', edge: 'bottom', ratio: 0.5 },
  { id: 'tab-left', edge: 'left', ratio: 0.5 },
];

export function createDefaultCamSettings(): CamSettings {
  return {
    machinePreset: 'gordix',
    zOrigin: 'material-top',
    patternBit: 'straight-3',
    profileBit: 'straight-6',
    patternDepth: 3,
    passDepth: 3,
    tabWidth: 12,
    tabThickness: 2,
  };
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

const fmt = (value: number): string => {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? '0' : String(rounded);
};

export function calculatePassDepths(totalDepth: number, passDepth: number): number[] {
  const safeTotal = Math.max(totalDepth, 0);
  const safeStep = Math.max(passDepth, 0.1);
  const depths: number[] = [];
  for (let depth = safeStep; depth < safeTotal - 0.0001; depth += safeStep) {
    depths.push(depth);
  }
  if (safeTotal > 0) depths.push(safeTotal);
  return depths;
}

function surfaceZ(settings: CamSettings, materialThickness: number): number {
  return settings.zOrigin === 'table-top' ? materialThickness : 0;
}

function zAtDepth(settings: CamSettings, materialThickness: number, depth: number): number {
  return surfaceZ(settings, materialThickness) - depth;
}

function toMachinePoint(point: Point, panelHeight: number): Point {
  return { x: point.x, y: panelHeight - point.y };
}

function header(): string[] {
  // ユーザー指定の GORDIX ヘッダー。機種追加時はポストプロセッサー単位で分離する。
  return ['G21 G90', 'G1 F2000'];
}

function footer(settings: CamSettings, materialThickness: number): string[] {
  const preset = MACHINE_PRESETS[settings.machinePreset];
  const safeZ = surfaceZ(settings, materialThickness) + preset.safeClearance;
  return [
    'M5 ; Disable Laser/Spindle',
    `G1 Z${fmt(safeZ)} F${preset.plungeFeed}`,
    `G0 X0 Y0 F${preset.cutFeed}`,
  ];
}

function operationComment(rows: Array<[string, string | number]>): string[] {
  return ['', ';', ...rows.map(([key, value]) => `; ${key.padEnd(14)} ${value}`), ';'];
}

export function buildPatternGCode(
  polylines: Polyline[],
  params: PatternParams,
  materialThickness: number,
  settings: CamSettings,
): string {
  const preset = MACHINE_PRESETS[settings.machinePreset];
  const cutDepth = clamp(settings.patternDepth, 0, materialThickness);
  const depths = calculatePassDepths(cutDepth, settings.passDepth);
  const safeZ = surfaceZ(settings, materialThickness) + preset.safeClearance;
  const startZ = surfaceZ(settings, materialThickness);
  const bit = PATTERN_BITS[settings.patternBit];
  const lines = header();

  lines.push(
    ...operationComment([
      ['Machine:', preset.label],
      ['Operation:', 'Pattern Centerline'],
      ['Paths:', polylines.length],
      ['Tool:', bit.label],
      ['Z zero:', settings.zOrigin === 'material-top' ? 'Material surface' : 'Table surface'],
      ['Start Z:', fmt(startZ)],
      ['End Z:', fmt(zAtDepth(settings, materialThickness, cutDepth))],
      ['Pass Depth:', `${fmt(settings.passDepth)} mm`],
      ['Plunge rate:', `${preset.plungeFeed} mm/min`],
      ['Cut rate:', `${preset.cutFeed} mm/min`],
      ['Toolpath:', 'On vector centreline'],
    ]),
  );

  for (const [pathIndex, polyline] of polylines.entries()) {
    if (polyline.points.length < 2) continue;
    const machinePoints = polyline.points.map((point) => toMachinePoint(point, params.panelHeight));
    const first = machinePoints[0];
    for (const [passIndex, depth] of depths.entries()) {
      lines.push(
        '',
        `; Path ${pathIndex} / Pass ${passIndex + 1}: Z ${fmt(zAtDepth(settings, materialThickness, depth))}`,
        `G0 Z${fmt(safeZ)}`,
        `G0 X${fmt(first.x)} Y${fmt(first.y)}`,
        `G0 Z${fmt(startZ)}`,
        `G1 Z${fmt(zAtDepth(settings, materialThickness, depth))} F${preset.plungeFeed}`,
      );
      for (let i = 1; i < machinePoints.length; i += 1) {
        const point = machinePoints[i];
        lines.push(`G1 X${fmt(point.x)} Y${fmt(point.y)}${i === 1 ? ` F${preset.cutFeed}` : ''}`);
      }
      if (polyline.closed) {
        lines.push(`G1 X${fmt(first.x)} Y${fmt(first.y)}`);
      }
      lines.push(`G0 Z${fmt(safeZ)}`);
    }
  }

  lines.push('', ...footer(settings, materialThickness));
  // 実機サンプルと同じ CRLF 改行で保存する。
  return `${lines.join('\r\n')}\r\n`;
}

interface EdgePath {
  edge: TabEdge;
  start: Point;
  end: Point;
  length: number;
  /** UI 上の ratio を、この工具経路の進行方向に変換する */
  pathRatio: (ratio: number) => number;
}

function interpolate(start: Point, end: Point, ratio: number): Point {
  return {
    x: start.x + (end.x - start.x) * ratio,
    y: start.y + (end.y - start.y) * ratio,
  };
}

function mergedTabIntervals(edge: EdgePath, tabs: TabPosition[], tabWidth: number): Array<[number, number]> {
  const intervals = tabs
    .filter((tab) => tab.edge === edge.edge)
    .map((tab): [number, number] => {
      const center = clamp(edge.pathRatio(tab.ratio), 0, 1) * edge.length;
      return [clamp(center - tabWidth / 2, 0, edge.length), clamp(center + tabWidth / 2, 0, edge.length)];
    })
    .sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const interval of intervals) {
    const previous = merged[merged.length - 1];
    if (previous && interval[0] <= previous[1]) previous[1] = Math.max(previous[1], interval[1]);
    else merged.push([...interval]);
  }
  return merged;
}

function xyLine(point: Point, feed?: number): string {
  return `G1 X${fmt(point.x)} Y${fmt(point.y)}${feed ? ` F${feed}` : ''}`;
}

function polygonArea(points: Point[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const next = points[(i + 1) % points.length];
    area += points[i].x * next.y - next.x * points[i].y;
  }
  return area / 2;
}

function lineIntersection(a: Point, directionA: Point, b: Point, directionB: Point): Point | null {
  const denominator = directionA.x * directionB.y - directionA.y * directionB.x;
  if (Math.abs(denominator) < 1e-8) return null;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = (dx * directionB.y - dy * directionB.x) / denominator;
  return { x: a.x + directionA.x * t, y: a.y + directionA.y * t };
}

/** 柄沿い外周を工具半径ぶん外側へミッターオフセットする。 */
function offsetClosedOutline(points: Point[], distance: number): Point[] {
  const winding = polygonArea(points) >= 0 ? 1 : -1;
  const edge = (a: Point, b: Point): { direction: Point; normal: Point } => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.max(Math.hypot(dx, dy), 1e-8);
    const direction = { x: dx / length, y: dy / length };
    return {
      direction,
      normal: winding > 0
        ? { x: direction.y, y: -direction.x }
        : { x: -direction.y, y: direction.x },
    };
  };

  return points.map((point, index) => {
    const previous = points[(index - 1 + points.length) % points.length];
    const next = points[(index + 1) % points.length];
    const incoming = edge(previous, point);
    const outgoing = edge(point, next);
    const incomingPoint = {
      x: point.x + incoming.normal.x * distance,
      y: point.y + incoming.normal.y * distance,
    };
    const outgoingPoint = {
      x: point.x + outgoing.normal.x * distance,
      y: point.y + outgoing.normal.y * distance,
    };
    const intersection = lineIntersection(
      incomingPoint,
      incoming.direction,
      outgoingPoint,
      outgoing.direction,
    );
    if (intersection && Math.hypot(intersection.x - point.x, intersection.y - point.y) <= distance * 8 + 0.01) {
      return intersection;
    }
    const nx = incoming.normal.x + outgoing.normal.x;
    const ny = incoming.normal.y + outgoing.normal.y;
    const length = Math.hypot(nx, ny);
    return length > 1e-8
      ? { x: point.x + (nx / length) * distance, y: point.y + (ny / length) * distance }
      : incomingPoint;
  });
}

function closedPathMetrics(points: Point[]): { cumulative: number[]; perimeter: number } {
  const cumulative = [0];
  for (let i = 0; i < points.length; i += 1) {
    const next = points[(i + 1) % points.length];
    cumulative.push(cumulative[i] + Math.hypot(next.x - points[i].x, next.y - points[i].y));
  }
  return { cumulative, perimeter: cumulative[cumulative.length - 1] };
}

function closedPathPoint(points: Point[], cumulative: number[], distance: number): Point {
  const perimeter = cumulative[cumulative.length - 1];
  const safeDistance = Math.min(Math.max(distance, 0), perimeter);
  for (let i = 0; i < points.length; i += 1) {
    if (safeDistance <= cumulative[i + 1] + 1e-8) {
      const next = points[(i + 1) % points.length];
      const length = cumulative[i + 1] - cumulative[i];
      const ratio = length <= 1e-8 ? 0 : (safeDistance - cumulative[i]) / length;
      return interpolate(points[i], next, ratio);
    }
  }
  return points[0];
}

function targetForTab(tab: TabPosition, width: number, height: number): Point {
  if (tab.edge === 'top') return { x: tab.ratio * width, y: 0 };
  if (tab.edge === 'right') return { x: width, y: tab.ratio * height };
  if (tab.edge === 'bottom') return { x: tab.ratio * width, y: height };
  return { x: 0, y: tab.ratio * height };
}

function closestOutlineRatio(target: Point, points: Point[]): number {
  const { cumulative, perimeter } = closedPathMetrics(points);
  let bestDistance2 = Infinity;
  let bestAlong = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length2 = dx * dx + dy * dy;
    const ratio = length2 <= 1e-8
      ? 0
      : clamp(((target.x - a.x) * dx + (target.y - a.y) * dy) / length2, 0, 1);
    const point = { x: a.x + dx * ratio, y: a.y + dy * ratio };
    const distance2 = (point.x - target.x) ** 2 + (point.y - target.y) ** 2;
    if (distance2 < bestDistance2) {
      bestDistance2 = distance2;
      bestAlong = cumulative[i] + Math.sqrt(length2) * ratio;
    }
  }
  return perimeter > 0 ? bestAlong / perimeter : 0;
}

function mergeIntervals(intervals: Array<[number, number]>): Array<[number, number]> {
  const sorted = intervals.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const interval of sorted) {
    const previous = merged[merged.length - 1];
    if (previous && interval[0] <= previous[1]) previous[1] = Math.max(previous[1], interval[1]);
    else merged.push([...interval]);
  }
  return merged;
}

function buildShapedProfileGCode(
  params: PatternParams,
  materialThickness: number,
  settings: CamSettings,
  tabs: TabPosition[],
  outline: Point[],
): string {
  const preset = MACHINE_PRESETS[settings.machinePreset];
  const tool = PROFILE_BITS[settings.profileBit];
  const radius = tool.diameter / 2;
  const profile = offsetClosedOutline(outline, radius);
  const machineProfile = profile.map((point) => toMachinePoint(point, params.panelHeight));
  const { cumulative, perimeter } = closedPathMetrics(machineProfile);
  const safeZ = surfaceZ(settings, materialThickness) + preset.safeClearance;
  const startZ = surfaceZ(settings, materialThickness);
  const totalDepth = Math.max(materialThickness, 0);
  const depths = calculatePassDepths(totalDepth, settings.passDepth);
  const remainingTab = clamp(settings.tabThickness, 0, Math.max(materialThickness - 0.1, 0));
  const tabDepth = Math.max(materialThickness - remainingTab, 0);
  const tabZ = zAtDepth(settings, materialThickness, tabDepth);
  const tabIntervals = mergeIntervals(tabs.map((tab): [number, number] => {
    const ratio = closestOutlineRatio(targetForTab(tab, params.panelWidth, params.panelHeight), outline);
    const center = ratio * perimeter;
    return [clamp(center - settings.tabWidth / 2, 0, perimeter), clamp(center + settings.tabWidth / 2, 0, perimeter)];
  }));
  const breakpoints = [...new Set([
    0,
    perimeter,
    ...cumulative.slice(1, -1),
    ...tabIntervals.flatMap(([start, end]) => [start, end]),
  ])].sort((a, b) => a - b);
  const inTab = (distance: number): boolean =>
    tabIntervals.some(([start, end]) => distance > start - 1e-8 && distance < end + 1e-8);

  const lines = header();
  lines.push(...operationComment([
    ['Machine:', preset.label],
    ['Operation:', 'Pattern seam profile'],
    ['Paths:', 1],
    ['Direction:', 'Clockwise'],
    ['Tool:', tool.label],
    ['Offset:', `Outside ${fmt(radius)} mm`],
    ['Z zero:', settings.zOrigin === 'material-top' ? 'Material surface' : 'Table surface'],
    ['Start Z:', fmt(startZ)],
    ['End Z:', fmt(zAtDepth(settings, materialThickness, totalDepth))],
    ['Pass Depth:', `${fmt(settings.passDepth)} mm`],
    ['Tabs:', `${tabs.length} / W ${fmt(settings.tabWidth)} / T ${fmt(remainingTab)} mm`],
    ['Plunge rate:', `${preset.plungeFeed} mm/min`],
    ['Cut rate:', `${preset.cutFeed} mm/min`],
  ]));

  const first = machineProfile[0];
  for (const [passIndex, depth] of depths.entries()) {
    const cutZ = zAtDepth(settings, materialThickness, depth);
    const tabsActive = depth > tabDepth + 0.0001 && tabs.length > 0;
    lines.push(
      '',
      `; Profile / Pass ${passIndex + 1}: Z ${fmt(cutZ)}`,
      `G0 Z${fmt(safeZ)}`,
      `G0 X${fmt(first.x)} Y${fmt(first.y)}`,
      `G0 Z${fmt(startZ)}`,
      `G1 Z${fmt(cutZ)} F${preset.plungeFeed}`,
    );
    let tabActive = false;
    for (let i = 1; i < breakpoints.length; i += 1) {
      const start = breakpoints[i - 1];
      const end = breakpoints[i];
      const nextTabActive = tabsActive && inTab((start + end) / 2);
      if (nextTabActive !== tabActive) {
        lines.push(`; ${nextTabActive ? 'Tab' : 'Resume profile'}`);
        lines.push(`G1 Z${fmt(nextTabActive ? tabZ : cutZ)} F${preset.plungeFeed}`);
        tabActive = nextTabActive;
      }
      lines.push(xyLine(closedPathPoint(machineProfile, cumulative, end), i === 1 ? preset.cutFeed : undefined));
    }
    lines.push(`G0 Z${fmt(safeZ)}`);
  }
  lines.push('', ...footer(settings, materialThickness));
  return `${lines.join('\r\n')}\r\n`;
}

export function buildProfileGCode(
  params: PatternParams,
  materialThickness: number,
  settings: CamSettings,
  tabs: TabPosition[],
  outline?: Point[],
): string {
  if (outline && outline.length >= 3) {
    return buildShapedProfileGCode(params, materialThickness, settings, tabs, outline);
  }
  const preset = MACHINE_PRESETS[settings.machinePreset];
  const tool = PROFILE_BITS[settings.profileBit];
  const radius = tool.diameter / 2;
  const safeZ = surfaceZ(settings, materialThickness) + preset.safeClearance;
  const startZ = surfaceZ(settings, materialThickness);
  const totalDepth = Math.max(materialThickness, 0);
  const depths = calculatePassDepths(totalDepth, settings.passDepth);
  const remainingTab = clamp(settings.tabThickness, 0, Math.max(materialThickness - 0.1, 0));
  const tabDepth = Math.max(materialThickness - remainingTab, 0);
  const tabZ = zAtDepth(settings, materialThickness, tabDepth);
  const w = params.panelWidth;
  const h = params.panelHeight;

  // 時計回り。矩形の仕上がり線から工具半径ぶん外側を通す。
  const edgePaths: EdgePath[] = [
    {
      edge: 'left',
      start: { x: -radius, y: -radius },
      end: { x: -radius, y: h + radius },
      length: h + tool.diameter,
      pathRatio: (ratio) => 1 - ratio,
    },
    {
      edge: 'top',
      start: { x: -radius, y: h + radius },
      end: { x: w + radius, y: h + radius },
      length: w + tool.diameter,
      pathRatio: (ratio) => ratio,
    },
    {
      edge: 'right',
      start: { x: w + radius, y: h + radius },
      end: { x: w + radius, y: -radius },
      length: h + tool.diameter,
      pathRatio: (ratio) => ratio,
    },
    {
      edge: 'bottom',
      start: { x: w + radius, y: -radius },
      end: { x: -radius, y: -radius },
      length: w + tool.diameter,
      pathRatio: (ratio) => 1 - ratio,
    },
  ];

  const lines = header();
  lines.push(
    ...operationComment([
      ['Machine:', preset.label],
      ['Operation:', 'Mill Cut Outside'],
      ['Paths:', 1],
      ['Direction:', 'Clockwise'],
      ['Tool:', tool.label],
      ['Offset:', `Outside ${fmt(radius)} mm`],
      ['Z zero:', settings.zOrigin === 'material-top' ? 'Material surface' : 'Table surface'],
      ['Start Z:', fmt(startZ)],
      ['End Z:', fmt(zAtDepth(settings, materialThickness, totalDepth))],
      ['Pass Depth:', `${fmt(settings.passDepth)} mm`],
      ['Tabs:', `${tabs.length} / W ${fmt(settings.tabWidth)} / T ${fmt(remainingTab)} mm`],
      ['Plunge rate:', `${preset.plungeFeed} mm/min`],
      ['Cut rate:', `${preset.cutFeed} mm/min`],
    ]),
  );

  const first = edgePaths[0].start;
  for (const [passIndex, depth] of depths.entries()) {
    const cutZ = zAtDepth(settings, materialThickness, depth);
    const tabsActive = depth > tabDepth + 0.0001 && tabs.length > 0;
    lines.push(
      '',
      `; Profile / Pass ${passIndex + 1}: Z ${fmt(cutZ)}`,
      `G0 Z${fmt(safeZ)}`,
      `G0 X${fmt(first.x)} Y${fmt(first.y)}`,
      `G0 Z${fmt(startZ)}`,
      `G1 Z${fmt(cutZ)} F${preset.plungeFeed}`,
    );

    let firstCutMove = true;
    for (const edge of edgePaths) {
      const intervals = tabsActive ? mergedTabIntervals(edge, tabs, settings.tabWidth) : [];
      let cursor = 0;
      for (const [tabStart, tabEnd] of intervals) {
        if (tabStart > cursor + 0.0001) {
          lines.push(xyLine(interpolate(edge.start, edge.end, tabStart / edge.length), firstCutMove ? preset.cutFeed : undefined));
          firstCutMove = false;
        }
        lines.push(`; Tab ${edge.edge}`, `G1 Z${fmt(tabZ)} F${preset.plungeFeed}`);
        lines.push(xyLine(interpolate(edge.start, edge.end, tabEnd / edge.length), preset.cutFeed));
        lines.push(`G1 Z${fmt(cutZ)} F${preset.plungeFeed}`);
        firstCutMove = false;
        cursor = tabEnd;
      }
      if (cursor < edge.length - 0.0001) {
        lines.push(xyLine(edge.end, firstCutMove ? preset.cutFeed : undefined));
        firstCutMove = false;
      }
    }
    lines.push(`G0 Z${fmt(safeZ)}`);
  }

  lines.push('', ...footer(settings, materialThickness));
  // 実機サンプルと同じ CRLF 改行で保存する。
  return `${lines.join('\r\n')}\r\n`;
}
