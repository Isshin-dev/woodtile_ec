import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { CamSettings, TabEdge, TabPosition } from '../types/cam';
import type { PatternParams } from '../types/tile';
import { PROFILE_BITS } from '../utils/cam';

interface Props {
  params: PatternParams;
  settings: CamSettings;
  tabs: TabPosition[];
  onChange: (tabs: TabPosition[]) => void;
}
const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

function tabPoint(tab: TabPosition, width: number, height: number): { x: number; y: number } {
  if (tab.edge === 'top') return { x: tab.ratio * width, y: 0 };
  if (tab.edge === 'right') return { x: width, y: tab.ratio * height };
  if (tab.edge === 'bottom') return { x: tab.ratio * width, y: height };
  return { x: 0, y: tab.ratio * height };
}

export default function TabPlacementEditor({ params, settings, tabs, onChange }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const movedRef = useRef(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const pad = Math.max(Math.min(params.panelWidth, params.panelHeight) * 0.07, 15);
  const bitRadius = PROFILE_BITS[settings.profileBit].diameter / 2;
  const markerRadius = Math.max(Math.min(params.panelWidth, params.panelHeight) * 0.018, 5);

  const eventPoint = (event: ReactPointerEvent<SVGSVGElement>): { x: number; y: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    return {
      x: -pad + ((event.clientX - rect.left) / rect.width) * (params.panelWidth + pad * 2),
      y: -pad + ((event.clientY - rect.top) / rect.height) * (params.panelHeight + pad * 2),
    };
  };

  const nearestTabPosition = (point: { x: number; y: number }): Omit<TabPosition, 'id'> => {
    const distances: Array<[TabEdge, number]> = [
      ['top', Math.abs(point.y)],
      ['right', Math.abs(point.x - params.panelWidth)],
      ['bottom', Math.abs(point.y - params.panelHeight)],
      ['left', Math.abs(point.x)],
    ];
    distances.sort((a, b) => a[1] - b[1]);
    const edge = distances[0][0];
    const ratio = edge === 'top' || edge === 'bottom'
      ? point.x / params.panelWidth
      : point.y / params.panelHeight;
    return { edge, ratio: clamp(ratio, 0.03, 0.97) };
  };

  const addTab = (event: ReactPointerEvent<SVGSVGElement>): void => {
    if (draggingId) return;
    const point = eventPoint(event);
    if (!point) return;
    const position = nearestTabPosition(point);
    onChange([...tabs, { id: `tab-${Date.now()}-${Math.random().toString(16).slice(2)}`, ...position }]);
  };

  const moveTab = (event: ReactPointerEvent<SVGSVGElement>): void => {
    if (!draggingId) return;
    const point = eventPoint(event);
    if (!point) return;
    movedRef.current = true;
    const position = nearestTabPosition(point);
    onChange(tabs.map((tab) => tab.id === draggingId ? { ...tab, ...position } : tab));
  };

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-[0.24em] text-orange-700">2D Toolpath</p>
          <h2 className="mt-1 text-sm font-bold tracking-widest">外周とタブ位置</h2>
          <p className="mt-1 text-xs text-neutral-500">外周をクリックして追加／青いタブをクリックして削除／ドラッグして移動</p>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span>{tabs.length} タブ</span>
          <button
            type="button"
            onClick={() => onChange([])}
            className="border border-neutral-500 bg-white px-3 py-1.5 hover:bg-neutral-100"
          >
            すべて削除
          </button>
        </div>
      </div>
      <div className="border border-neutral-500 bg-neutral-200 p-4">
        <svg
          ref={svgRef}
          viewBox={`${-pad} ${-pad} ${params.panelWidth + pad * 2} ${params.panelHeight + pad * 2}`}
          className="max-h-[560px] w-full touch-none bg-neutral-700"
          onClick={addTab}
          onPointerMove={moveTab}
          onPointerUp={() => setDraggingId(null)}
          onPointerCancel={() => setDraggingId(null)}
          role="img"
          aria-label="外周ツールパスとタブ位置の編集"
        >
          <rect x="0" y="0" width={params.panelWidth} height={params.panelHeight} fill="#f4efe5" stroke="#6b7280" strokeWidth={1} />
          <rect
            x={-bitRadius}
            y={-bitRadius}
            width={params.panelWidth + bitRadius * 2}
            height={params.panelHeight + bitRadius * 2}
            fill="none"
            stroke="#f97316"
            strokeWidth={Math.max(bitRadius * 0.45, 1.5)}
          />
          <text x="0" y={params.panelHeight + pad * 0.72} fill="#ffffff" fontSize={Math.max(pad * 0.42, 8)}>X0 Y0</text>
          {tabs.map((tab) => {
            const point = tabPoint(tab, params.panelWidth, params.panelHeight);
            return (
              <g key={tab.id}>
                <circle
                  cx={point.x}
                  cy={point.y}
                  r={markerRadius * 1.8}
                  fill="#dbeafe"
                  opacity="0.75"
                />
                <circle
                  cx={point.x}
                  cy={point.y}
                  r={markerRadius}
                  fill="#2563eb"
                  stroke="#ffffff"
                  strokeWidth={Math.max(markerRadius * 0.25, 1)}
                  className="cursor-grab active:cursor-grabbing"
                  onPointerDown={(event) => {
                    event.stopPropagation();
                    movedRef.current = false;
                    setDraggingId(tab.id);
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (!movedRef.current) onChange(tabs.filter((candidate) => candidate.id !== tab.id));
                  }}
                />
              </g>
            );
          })}
        </svg>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[10px] text-neutral-600">
        <span><i className="mr-1 inline-block h-2 w-5 bg-orange-500" />工具中心（仕上がり線の外側）</span>
        <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-blue-600" />タブ中心</span>
      </div>
    </section>
  );
}
