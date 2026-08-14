import type { PatternParams, Point, Polyline } from '../types/tile';
import { clipPolylineToRect } from './geometry';
import type { Rect } from './geometry';

/** サブロク板の公称寸法（mm）。板は90°回転して使用できる。 */
export const SUBROKU_WIDTH = 910;
export const SUBROKU_HEIGHT = 1820;

const EPS = 1e-5;
const GRAPH_KEY_SCALE = 1000;
const MAX_GRAPH_SEGMENTS = 1800;

export type PanelSplitMode = 'none' | 'pattern' | 'mixed' | 'straight';

export interface PanelPartBounds {
  id: string;
  index: number;
  row: number;
  col: number;
  sourceRect: Rect;
}

export interface PanelSplitLayout {
  cols: number;
  rows: number;
  partCount: number;
  /** 各パーツを収めるサブロクの向き。 */
  maxPartWidth: number;
  maxPartHeight: number;
  rotated: boolean;
  parts: PanelPartBounds[];
}

export interface MachiningPanelPart extends PanelPartBounds {
  params: PatternParams;
  /** 全体パネル座標での、柄に沿ったパーツ外周。 */
  globalOutline: Point[];
  /** パーツのバウンディングボックス左上を原点にした外周。 */
  outline: Point[];
  /** 全体柄をパーツ外周で切り出し、ローカル原点へ移した加工線。 */
  polylines: Polyline[];
}

export interface PanelSplitResult {
  layout: PanelSplitLayout;
  parts: MachiningPanelPart[];
  mode: PanelSplitMode;
  /** 柄の目地ネットワークから採用できた分割線数。 */
  patternSeamCount: number;
  seamCount: number;
}

interface LayoutCandidate {
  cols: number;
  rows: number;
  partCount: number;
  maxPartWidth: number;
  maxPartHeight: number;
  rotated: boolean;
  cutLength: number;
}

interface Segment {
  a: Point;
  b: Point;
}

interface GraphEdge {
  to: number;
  length: number;
}

interface GraphNode {
  point: Point;
  edges: GraphEdge[];
}

interface PathLocation {
  point: Point;
  distance: number;
}

const samePoint = (a: Point, b: Point, tolerance = 1e-3): boolean =>
  Math.abs(a.x - b.x) <= tolerance && Math.abs(a.y - b.y) <= tolerance;

const cross = (a: Point, b: Point): number => a.x * b.y - a.y * b.x;

const subtract = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });

const interpolate = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

function candidate(
  panelWidth: number,
  panelHeight: number,
  maxPartWidth: number,
  maxPartHeight: number,
  rotated: boolean,
): LayoutCandidate {
  const cols = Math.max(1, Math.ceil(panelWidth / maxPartWidth - EPS));
  const rows = Math.max(1, Math.ceil(panelHeight / maxPartHeight - EPS));
  return {
    cols,
    rows,
    partCount: cols * rows,
    maxPartWidth,
    maxPartHeight,
    rotated,
    cutLength: (cols - 1) * panelHeight + (rows - 1) * panelWidth,
  };
}

/** 公称向きと90°回転を比較し、パーツ数 → 分割線長の順で少ない方を選ぶ。 */
export function getPanelSplitLayout(panelWidth: number, panelHeight: number): PanelSplitLayout {
  const width = Math.max(panelWidth, EPS);
  const height = Math.max(panelHeight, EPS);
  const selected = [
    candidate(width, height, SUBROKU_WIDTH, SUBROKU_HEIGHT, false),
    candidate(width, height, SUBROKU_HEIGHT, SUBROKU_WIDTH, true),
  ].sort((a, b) =>
    a.partCount - b.partCount ||
    a.cutLength - b.cutLength ||
    Number(a.rotated) - Number(b.rotated),
  )[0];

  const parts: PanelPartBounds[] = [];
  for (let row = 0; row < selected.rows; row += 1) {
    const y0 = (height * row) / selected.rows;
    const y1 = (height * (row + 1)) / selected.rows;
    for (let col = 0; col < selected.cols; col += 1) {
      const x0 = (width * col) / selected.cols;
      const x1 = (width * (col + 1)) / selected.cols;
      parts.push({
        id: `r${String(row + 1).padStart(2, '0')}-c${String(col + 1).padStart(2, '0')}`,
        index: row * selected.cols + col,
        row,
        col,
        sourceRect: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
      });
    }
  }
  return { ...selected, parts };
}

function polylineSegments(polylines: Polyline[]): Segment[] {
  const segments: Segment[] = [];
  for (const polyline of polylines) {
    const count = polyline.points.length;
    const end = polyline.closed ? count : count - 1;
    for (let i = 0; i < end; i += 1) {
      const a = polyline.points[i];
      const b = polyline.points[(i + 1) % count];
      if (Math.hypot(b.x - a.x, b.y - a.y) > EPS) segments.push({ a, b });
    }
  }
  return segments;
}

interface IntersectionParam {
  point: Point;
  ta: number;
  tb: number;
}

/** 交差または共線接触する線分の交点。共線時は重なり区間の端点を返す。 */
function segmentIntersections(first: Segment, second: Segment): IntersectionParam[] {
  const r = subtract(first.b, first.a);
  const s = subtract(second.b, second.a);
  const qp = subtract(second.a, first.a);
  const denominator = cross(r, s);
  const scale = Math.max(Math.hypot(r.x, r.y), Math.hypot(s.x, s.y), 1);
  const tolerance = EPS * scale;
  if (Math.abs(denominator) > tolerance) {
    const ta = cross(qp, s) / denominator;
    const tb = cross(qp, r) / denominator;
    if (ta < -EPS || ta > 1 + EPS || tb < -EPS || tb > 1 + EPS) return [];
    const safeTa = Math.min(Math.max(ta, 0), 1);
    const safeTb = Math.min(Math.max(tb, 0), 1);
    return [{ point: interpolate(first.a, first.b, safeTa), ta: safeTa, tb: safeTb }];
  }
  if (Math.abs(cross(qp, r)) > tolerance) return [];

  const rLength2 = r.x * r.x + r.y * r.y;
  const sLength2 = s.x * s.x + s.y * s.y;
  if (rLength2 < EPS || sLength2 < EPS) return [];
  const candidates: IntersectionParam[] = [];
  const add = (point: Point): void => {
    const ta = ((point.x - first.a.x) * r.x + (point.y - first.a.y) * r.y) / rLength2;
    const tb = ((point.x - second.a.x) * s.x + (point.y - second.a.y) * s.y) / sLength2;
    if (ta < -EPS || ta > 1 + EPS || tb < -EPS || tb > 1 + EPS) return;
    if (!candidates.some((item) => samePoint(item.point, point))) {
      candidates.push({
        point,
        ta: Math.min(Math.max(ta, 0), 1),
        tb: Math.min(Math.max(tb, 0), 1),
      });
    }
  };
  add(first.a);
  add(first.b);
  add(second.a);
  add(second.b);
  return candidates;
}

function boxesOverlap(first: Segment, second: Segment): boolean {
  return !(
    Math.max(first.a.x, first.b.x) < Math.min(second.a.x, second.b.x) - EPS ||
    Math.max(second.a.x, second.b.x) < Math.min(first.a.x, first.b.x) - EPS ||
    Math.max(first.a.y, first.b.y) < Math.min(second.a.y, second.b.y) - EPS ||
    Math.max(second.a.y, second.b.y) < Math.min(first.a.y, first.b.y) - EPS
  );
}

function buildPatternGraph(segments: Segment[]): GraphNode[] | null {
  if (segments.length === 0 || segments.length > MAX_GRAPH_SEGMENTS) return null;
  const splitParams = segments.map(() => [0, 1]);
  for (let i = 0; i < segments.length; i += 1) {
    for (let j = i + 1; j < segments.length; j += 1) {
      if (!boxesOverlap(segments[i], segments[j])) continue;
      for (const hit of segmentIntersections(segments[i], segments[j])) {
        splitParams[i].push(hit.ta);
        splitParams[j].push(hit.tb);
      }
    }
  }

  const nodes: GraphNode[] = [];
  const nodeByKey = new Map<string, number>();
  const nodeIndex = (point: Point): number => {
    const key = `${Math.round(point.x * GRAPH_KEY_SCALE)},${Math.round(point.y * GRAPH_KEY_SCALE)}`;
    const existing = nodeByKey.get(key);
    if (existing !== undefined) return existing;
    const index = nodes.length;
    nodes.push({ point, edges: [] });
    nodeByKey.set(key, index);
    return index;
  };

  for (let i = 0; i < segments.length; i += 1) {
    const values = [...splitParams[i]]
      .sort((a, b) => a - b)
      .filter((value, index, all) => index === 0 || Math.abs(value - all[index - 1]) > EPS);
    for (let j = 0; j < values.length - 1; j += 1) {
      const a = interpolate(segments[i].a, segments[i].b, values[j]);
      const b = interpolate(segments[i].a, segments[i].b, values[j + 1]);
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length <= EPS) continue;
      const ai = nodeIndex(a);
      const bi = nodeIndex(b);
      nodes[ai].edges.push({ to: bi, length });
      nodes[bi].edges.push({ to: ai, length });
    }
  }
  return nodes;
}

class MinHeap {
  private items: Array<{ index: number; distance: number }> = [];

  push(item: { index: number; distance: number }): void {
    this.items.push(item);
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = Math.floor((i - 1) / 2);
      if (this.items[parent].distance <= item.distance) break;
      this.items[i] = this.items[parent];
      i = parent;
    }
    this.items[i] = item;
  }

  pop(): { index: number; distance: number } | undefined {
    const first = this.items[0];
    const last = this.items.pop();
    if (!first || !last || this.items.length === 0) return first;
    let i = 0;
    while (true) {
      const left = i * 2 + 1;
      const right = left + 1;
      if (left >= this.items.length) break;
      const child = right < this.items.length && this.items[right].distance < this.items[left].distance
        ? right
        : left;
      if (this.items[child].distance >= last.distance) break;
      this.items[i] = this.items[child];
      i = child;
    }
    this.items[i] = last;
    return first;
  }
}

function findMonotoneSeam(
  nodes: GraphNode[],
  axis: 'vertical' | 'horizontal',
  target: number,
  corridor: number,
  panelWidth: number,
  panelHeight: number,
): Point[] | null {
  const along = (point: Point): number => axis === 'vertical' ? point.y : point.x;
  const across = (point: Point): number => axis === 'vertical' ? point.x : point.y;
  const extent = axis === 'vertical' ? panelHeight : panelWidth;
  const boundaryTolerance = 0.02;
  const corridorTolerance = Math.max(corridor, 0.02);
  const insideCorridor = (point: Point): boolean => Math.abs(across(point) - target) <= corridorTolerance + EPS;
  const starts = nodes
    .map((node, index) => ({ node, index }))
    .filter(({ node }) => along(node.point) <= boundaryTolerance && insideCorridor(node.point));
  const endSet = new Set(nodes
    .map((node, index) => ({ node, index }))
    .filter(({ node }) => along(node.point) >= extent - boundaryTolerance && insideCorridor(node.point))
    .map(({ index }) => index));
  if (starts.length === 0 || endSet.size === 0) return null;

  const distances = Array(nodes.length).fill(Infinity) as number[];
  const previous = Array(nodes.length).fill(-1) as number[];
  const heap = new MinHeap();
  for (const { node, index } of starts) {
    const distance = Math.abs(across(node.point) - target) * 2;
    distances[index] = distance;
    heap.push({ index, distance });
  }

  let reached = -1;
  while (true) {
    const current = heap.pop();
    if (!current) break;
    if (current.distance > distances[current.index] + EPS) continue;
    if (endSet.has(current.index)) {
      reached = current.index;
      break;
    }
    const currentPoint = nodes[current.index].point;
    for (const edge of nodes[current.index].edges) {
      const nextPoint = nodes[edge.to].point;
      if (!insideCorridor(nextPoint) || along(nextPoint) < along(currentPoint) - EPS) continue;
      const deviation = Math.abs(across(nextPoint) - target) / corridorTolerance;
      const lateral = Math.abs(across(nextPoint) - across(currentPoint));
      const nextDistance = current.distance + edge.length * (1 + deviation * 1.5) + lateral * 0.25;
      if (nextDistance + EPS >= distances[edge.to]) continue;
      distances[edge.to] = nextDistance;
      previous[edge.to] = current.index;
      heap.push({ index: edge.to, distance: nextDistance });
    }
  }
  if (reached < 0) return null;

  const path: Point[] = [];
  for (let index = reached; index >= 0; index = previous[index]) {
    path.push(nodes[index].point);
    if (previous[index] < 0) break;
  }
  path.reverse();
  return path.filter((point, index) => index === 0 || !samePoint(point, path[index - 1]));
}

const verticalLine = (x: number, height: number): Point[] => [{ x, y: 0 }, { x, y: height }];
const horizontalLine = (y: number, width: number): Point[] => [{ x: 0, y }, { x: width, y }];

function pathCumulative(path: Point[]): number[] {
  const cumulative = [0];
  for (let i = 1; i < path.length; i += 1) {
    cumulative.push(cumulative[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
  }
  return cumulative;
}

function closestPathIntersection(first: Point[], second: Point[], target: Point): [PathLocation, PathLocation] | null {
  const firstDistances = pathCumulative(first);
  const secondDistances = pathCumulative(second);
  let best: { score: number; first: PathLocation; second: PathLocation } | null = null;
  for (let i = 0; i < first.length - 1; i += 1) {
    const firstSegment = { a: first[i], b: first[i + 1] };
    const firstLength = firstDistances[i + 1] - firstDistances[i];
    for (let j = 0; j < second.length - 1; j += 1) {
      const secondSegment = { a: second[j], b: second[j + 1] };
      const secondLength = secondDistances[j + 1] - secondDistances[j];
      for (const hit of segmentIntersections(firstSegment, secondSegment)) {
        const score = (hit.point.x - target.x) ** 2 + (hit.point.y - target.y) ** 2;
        if (!best || score < best.score) {
          best = {
            score,
            first: { point: hit.point, distance: firstDistances[i] + firstLength * hit.ta },
            second: { point: hit.point, distance: secondDistances[j] + secondLength * hit.tb },
          };
        }
      }
    }
  }
  return best ? [best.first, best.second] : null;
}

function pointAtPathDistance(path: Point[], cumulative: number[], distance: number): Point {
  const total = cumulative[cumulative.length - 1];
  const safeDistance = Math.min(Math.max(distance, 0), total);
  for (let i = 0; i < cumulative.length - 1; i += 1) {
    if (safeDistance <= cumulative[i + 1] + EPS) {
      const length = cumulative[i + 1] - cumulative[i];
      return interpolate(path[i], path[i + 1], length <= EPS ? 0 : (safeDistance - cumulative[i]) / length);
    }
  }
  return path[path.length - 1];
}

function pathSlice(path: Point[], start: number, end: number): Point[] {
  const cumulative = pathCumulative(path);
  const result = [pointAtPathDistance(path, cumulative, start)];
  for (let i = 1; i < path.length - 1; i += 1) {
    if (cumulative[i] > start + EPS && cumulative[i] < end - EPS) result.push(path[i]);
  }
  result.push(pointAtPathDistance(path, cumulative, end));
  return result.filter((point, index) => index === 0 || !samePoint(point, result[index - 1]));
}

function appendPath(target: Point[], source: Point[]): void {
  for (const point of source) {
    if (target.length === 0 || !samePoint(target[target.length - 1], point)) target.push(point);
  }
}

interface Crossing {
  horizontalDistance: number;
  verticalDistance: number;
  point: Point;
}

function buildOutlines(
  verticals: Point[][],
  horizontals: Point[][],
  panelWidth: number,
  panelHeight: number,
): Point[][] | null {
  const rows = horizontals.length - 1;
  const cols = verticals.length - 1;
  const crossings: Crossing[][] = Array.from({ length: rows + 1 }, () => Array<Crossing>(cols + 1));
  for (let row = 0; row <= rows; row += 1) {
    for (let col = 0; col <= cols; col += 1) {
      const hit = closestPathIntersection(
        horizontals[row],
        verticals[col],
        { x: (panelWidth * col) / cols, y: (panelHeight * row) / rows },
      );
      if (!hit) return null;
      crossings[row][col] = {
        horizontalDistance: hit[0].distance,
        verticalDistance: hit[1].distance,
        point: hit[0].point,
      };
    }
  }

  for (let row = 0; row <= rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      if (crossings[row][col + 1].horizontalDistance <= crossings[row][col].horizontalDistance + EPS) return null;
    }
  }
  for (let col = 0; col <= cols; col += 1) {
    for (let row = 0; row < rows; row += 1) {
      if (crossings[row + 1][col].verticalDistance <= crossings[row][col].verticalDistance + EPS) return null;
    }
  }

  const outlines: Point[][] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const outline: Point[] = [];
      appendPath(outline, pathSlice(
        horizontals[row],
        crossings[row][col].horizontalDistance,
        crossings[row][col + 1].horizontalDistance,
      ));
      appendPath(outline, pathSlice(
        verticals[col + 1],
        crossings[row][col + 1].verticalDistance,
        crossings[row + 1][col + 1].verticalDistance,
      ));
      appendPath(outline, pathSlice(
        horizontals[row + 1],
        crossings[row + 1][col].horizontalDistance,
        crossings[row + 1][col + 1].horizontalDistance,
      ).reverse());
      appendPath(outline, pathSlice(
        verticals[col],
        crossings[row][col].verticalDistance,
        crossings[row + 1][col].verticalDistance,
      ).reverse());
      if (outline.length > 1 && samePoint(outline[0], outline[outline.length - 1])) outline.pop();
      if (outline.length < 3) return null;
      outlines.push(outline);
    }
  }
  return outlines;
}

function boundsOf(points: Point[]): Rect {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);
  return { x, y, w: maxX - x, h: maxY - y };
}

function pointOnSegment(point: Point, segment: Segment, tolerance = 1e-4): boolean {
  const ab = subtract(segment.b, segment.a);
  const ap = subtract(point, segment.a);
  const length = Math.hypot(ab.x, ab.y);
  if (length <= EPS) return samePoint(point, segment.a, tolerance);
  if (Math.abs(cross(ab, ap)) / length > tolerance) return false;
  const dot = ap.x * ab.x + ap.y * ab.y;
  return dot >= -tolerance && dot <= length * length + tolerance;
}

function pointOnPolygonBoundary(point: Point, polygon: Point[]): boolean {
  for (let i = 0; i < polygon.length; i += 1) {
    if (pointOnSegment(point, { a: polygon[i], b: polygon[(i + 1) % polygon.length] })) return true;
  }
  return false;
}

function pointInPolygon(point: Point, polygon: Point[]): boolean {
  if (pointOnPolygonBoundary(point, polygon)) return true;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i];
    const b = polygon[j];
    if ((a.y > point.y) !== (b.y > point.y)) {
      const x = ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x;
      if (point.x < x) inside = !inside;
    }
  }
  return inside;
}

function clipSegmentToPolygon(segment: Segment, polygon: Point[]): Segment[] {
  const params = [0, 1];
  for (let i = 0; i < polygon.length; i += 1) {
    const edge = { a: polygon[i], b: polygon[(i + 1) % polygon.length] };
    for (const hit of segmentIntersections(segment, edge)) params.push(hit.ta);
  }
  const sorted = params
    .sort((a, b) => a - b)
    .filter((value, index, all) => index === 0 || Math.abs(value - all[index - 1]) > EPS);
  const pieces: Segment[] = [];
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const start = sorted[i];
    const end = sorted[i + 1];
    if (end - start <= EPS) continue;
    const midpoint = interpolate(segment.a, segment.b, (start + end) / 2);
    // パーツ外周になった目地は、外周加工との二重切削を避ける。
    if (pointInPolygon(midpoint, polygon) && !pointOnPolygonBoundary(midpoint, polygon)) {
      pieces.push({ a: interpolate(segment.a, segment.b, start), b: interpolate(segment.a, segment.b, end) });
    }
  }
  return pieces;
}

function clipPolylineToPolygon(polyline: Polyline, polygon: Point[]): Polyline[] {
  if (
    polyline.points.length >= 2 &&
    polyline.points.every((point) => pointInPolygon(point, polygon) && !pointOnPolygonBoundary(point, polygon))
  ) return [polyline];

  const segments = polylineSegments([polyline]);
  const result: Polyline[] = [];
  let current: Point[] = [];
  for (const segment of segments) {
    const pieces = clipSegmentToPolygon(segment, polygon);
    if (pieces.length === 0) {
      if (current.length >= 2) result.push({ points: current, closed: false });
      current = [];
      continue;
    }
    for (const piece of pieces) {
      if (current.length > 0 && samePoint(current[current.length - 1], piece.a)) current.push(piece.b);
      else {
        if (current.length >= 2) result.push({ points: current, closed: false });
        current = [piece.a, piece.b];
      }
    }
  }
  if (current.length >= 2) result.push({ points: current, closed: false });
  return result;
}

function localizePolyline(polyline: Polyline, bounds: Rect): Polyline {
  return {
    ...polyline,
    points: polyline.points.map((point) => ({ x: point.x - bounds.x, y: point.y - bounds.y })),
  };
}

function liesOnInternalRectEdge(
  polyline: Polyline,
  rect: Rect,
  panelWidth: number,
  panelHeight: number,
): boolean {
  const all = (test: (point: Point) => boolean): boolean => polyline.points.length >= 2 && polyline.points.every(test);
  return (
    (rect.x > EPS && all((point) => Math.abs(point.x - rect.x) <= EPS)) ||
    (rect.x + rect.w < panelWidth - EPS && all((point) => Math.abs(point.x - rect.x - rect.w) <= EPS)) ||
    (rect.y > EPS && all((point) => Math.abs(point.y - rect.y) <= EPS)) ||
    (rect.y + rect.h < panelHeight - EPS && all((point) => Math.abs(point.y - rect.y - rect.h) <= EPS))
  );
}

function straightOutlines(layout: PanelSplitLayout): Point[][] {
  return layout.parts.map(({ sourceRect: r }) => [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y },
    { x: r.x + r.w, y: r.y + r.h },
    { x: r.x, y: r.y + r.h },
  ]);
}

function outlinesFit(outlines: Point[][], layout: PanelSplitLayout): boolean {
  return outlines.every((outline) => {
    const bounds = boundsOf(outline);
    return bounds.w <= layout.maxPartWidth + 1e-3 && bounds.h <= layout.maxPartHeight + 1e-3;
  });
}

/** 全体柄をサブロクへ収まるパーツに分け、可能なら分割外周を目地へ沿わせる。 */
export function splitPanelForMachining(params: PatternParams, polylines: Polyline[]): PanelSplitResult {
  const layout = getPanelSplitLayout(params.panelWidth, params.panelHeight);
  const seamCount = Math.max(layout.cols - 1, 0) + Math.max(layout.rows - 1, 0);
  let mode: PanelSplitMode = seamCount === 0 ? 'none' : 'straight';
  let patternSeamCount = 0;
  let outlines = straightOutlines(layout);

  if (seamCount > 0) {
    const graph = buildPatternGraph(polylineSegments(polylines));
    if (graph) {
      const partWidth = params.panelWidth / layout.cols;
      const partHeight = params.panelHeight / layout.rows;
      const xCorridor = Math.max((layout.maxPartWidth - partWidth) / 2, 0);
      const yCorridor = Math.max((layout.maxPartHeight - partHeight) / 2, 0);
      const verticals: Point[][] = [verticalLine(0, params.panelHeight)];
      const horizontals: Point[][] = [horizontalLine(0, params.panelWidth)];

      for (let col = 1; col < layout.cols; col += 1) {
        const target = (params.panelWidth * col) / layout.cols;
        const seam = findMonotoneSeam(
          graph,
          'vertical',
          target,
          xCorridor,
          params.panelWidth,
          params.panelHeight,
        );
        if (seam) patternSeamCount += 1;
        verticals.push(seam ?? verticalLine(target, params.panelHeight));
      }
      verticals.push(verticalLine(params.panelWidth, params.panelHeight));

      for (let row = 1; row < layout.rows; row += 1) {
        const target = (params.panelHeight * row) / layout.rows;
        const seam = findMonotoneSeam(
          graph,
          'horizontal',
          target,
          yCorridor,
          params.panelWidth,
          params.panelHeight,
        );
        if (seam) patternSeamCount += 1;
        horizontals.push(seam ?? horizontalLine(target, params.panelWidth));
      }
      horizontals.push(horizontalLine(params.panelHeight, params.panelWidth));

      const patternedOutlines = buildOutlines(verticals, horizontals, params.panelWidth, params.panelHeight);
      if (patternedOutlines && outlinesFit(patternedOutlines, layout)) {
        outlines = patternedOutlines;
        mode = patternSeamCount === seamCount ? 'pattern' : patternSeamCount > 0 ? 'mixed' : 'straight';
      } else {
        patternSeamCount = 0;
      }
    }
  }

  const parts = outlines.map((globalOutline, index): MachiningPanelPart => {
    const layoutPart = layout.parts[index];
    const sourceRect = boundsOf(globalOutline);
    const localOutline = globalOutline.map((point) => ({
      x: point.x - sourceRect.x,
      y: point.y - sourceRect.y,
    }));
    const clipped = mode === 'straight' || mode === 'none'
      ? polylines
          .flatMap((polyline) => clipPolylineToRect(polyline, sourceRect))
          .filter((polyline) => mode === 'none' || !liesOnInternalRectEdge(
            polyline,
            sourceRect,
            params.panelWidth,
            params.panelHeight,
          ))
      : polylines.flatMap((polyline) => clipPolylineToPolygon(polyline, globalOutline));
    return {
      ...layoutPart,
      sourceRect,
      globalOutline,
      outline: localOutline,
      params: { ...params, panelWidth: sourceRect.w, panelHeight: sourceRect.h },
      polylines: clipped.map((polyline) => localizePolyline(polyline, sourceRect)),
    };
  });

  return { layout, parts, mode, patternSeamCount, seamCount };
}
