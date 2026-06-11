import { useMemo, useState } from 'react';
import ExportPanel from './components/ExportPanel';
import ParameterPanel from './components/ParameterPanel';
import PatternSelector from './components/PatternSelector';
import PhotoOverlay from './components/PhotoOverlay';
import PreviewCanvas from './components/PreviewCanvas';
import TileEditor from './components/TileEditor';
import { generatePattern } from './patterns';
import type { EditableTile, PatternParams, PatternType } from './types/tile';
import { createDefaultTile } from './utils/editableTile';

const clamp = (v: number, min: number, max: number): number => Math.min(Math.max(v, min), max);

export default function App() {
  const [patternType, setPatternType] = useState<PatternType>('brick');
  const [tile, setTile] = useState<EditableTile>(() => createDefaultTile());
  const [params, setParams] = useState<PatternParams>({
    panelWidth: 900,
    panelHeight: 600,
    tileSize: 100,
    rotation: 0,
    groutWidth: 6,
    tileColor: '#ffffff',
    groutColor: '#000000',
  });

  // 入力途中の極端な値で固まらないよう、生成前にレンジへ収める
  const safeParams = useMemo<PatternParams>(
    () => ({
      ...params,
      panelWidth: clamp(params.panelWidth, 50, 3000),
      panelHeight: clamp(params.panelHeight, 50, 3000),
      tileSize: clamp(params.tileSize, 10, 1000),
      rotation: clamp(params.rotation, -90, 90),
      groutWidth: clamp(params.groutWidth, 0.5, 30),
    }),
    [params],
  );

  const polylines = useMemo(
    () => generatePattern(patternType, safeParams, tile),
    [patternType, safeParams, tile],
  );

  return (
    <div className="flex min-h-screen flex-col bg-white text-black">
      <header className="border-b border-black px-6 py-4">
        <h1 className="text-xl font-bold tracking-widest">オーダータイルデザイン</h1>
        <p className="mt-1 text-xs text-neutral-600">
          合板パネル CNC 加工用 オリジナルタイルパターン作成ツール
        </p>
      </header>
      <main className="flex flex-1 flex-col lg:flex-row">
        <aside className="w-full shrink-0 space-y-8 border-b border-black p-5 lg:w-80 lg:border-b-0 lg:border-r">
          <PatternSelector value={patternType} onChange={setPatternType} />
          <ParameterPanel params={params} onChange={setParams} />
          <TileEditor
            tile={tile}
            onChange={(next) => {
              setTile(next);
              setPatternType('custom');
            }}
          />
        </aside>
        <section className="flex-1 space-y-10 p-6">
          <PreviewCanvas params={safeParams} polylines={polylines} />
          <PhotoOverlay params={safeParams} polylines={polylines} />
        </section>
      </main>
      <footer className="sticky bottom-0 border-t border-black bg-white px-6 py-3">
        <ExportPanel params={safeParams} polylines={polylines} />
      </footer>
    </div>
  );
}
