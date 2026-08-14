import { useState } from 'react';
import type { CamSettings, TabPosition } from '../types/cam';
import { buildPatternGCode, buildProfileGCode, MACHINE_PRESETS } from '../utils/cam';
import { buildDXF, buildSVG, downloadText } from '../utils/export';
import type { MachiningPanelPart } from '../utils/panelSplit';
import type { PanelSplitResult } from '../utils/panelSplit';

interface Props {
  split: PanelSplitResult;
  isFabMode: boolean;
  materialThickness: number;
  camSettings: CamSettings;
  tabs: TabPosition[];
}

const sanitizeFilename = (name: string): string => name.trim().replace(/[\\/:*?"<>|]/g, '_') || 'tile-panel';

const filenameDimension = (value: number): string =>
  String(Math.round(value * 1000) / 1000).replace('.', '-');

function partStem(base: string, part: MachiningPanelPart, partCount: number): string {
  if (partCount === 1) return base;
  return `${base}_${part.id}_${filenameDimension(part.params.panelWidth)}x${filenameDimension(part.params.panelHeight)}mm`;
}

export default function ExportPanel({
  split,
  isFabMode,
  materialThickness,
  camSettings,
  tabs,
}: Props) {
  const [showModal, setShowModal] = useState(false);
  const [filename, setFilename] = useState('tile-panel');
  const downloadParts = (
    extension: string,
    mime: string,
    build: (part: MachiningPanelPart) => string,
    operation = '',
  ): void => {
    const base = sanitizeFilename(filename);
    for (const part of split.parts) {
      const stem = partStem(base, part, split.layout.partCount);
      downloadText(`${stem}${operation}.${extension}`, build(part), mime);
    }
  };

  const splitDescription = split.layout.partCount === 1
    ? 'サブロク1枚に収まります'
    : split.mode === 'pattern'
      ? `目地沿いに自動分割：${split.layout.partCount}パーツ`
      : split.mode === 'mixed'
        ? `目地優先で自動分割：${split.layout.partCount}パーツ（一部は直線）`
        : `サブロク自動分割：${split.layout.partCount}パーツ（連続する目地がないため直線）`;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className={`hidden text-xs sm:block ${isFabMode ? 'text-neutral-300' : 'text-neutral-500'}`}>
        <p>
          {isFabMode
            ? `GORDIX ／ ${materialThickness} mm ／ 柄・外周は工具交換用に別ファイル`
            : `書き出し単位：mm ／ 材料厚：${materialThickness} mm（CAM 加工は工房側で行います）`}
        </p>
        <p className={split.layout.partCount > 1 ? 'mt-1 font-bold text-orange-500' : 'mt-1'}>
          {splitDescription}{split.layout.partCount > 1 && ' ／ タブ設定は各パーツに共通適用'}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <input
          type="text"
          value={filename}
          onChange={(e) => setFilename(e.target.value)}
          placeholder="ファイル名"
          className={`w-32 border px-3 py-2 text-sm text-black focus:outline-none ${isFabMode ? 'border-neutral-400' : 'border-black'}`}
        />
        <button
          type="button"
          onClick={() => downloadParts('svg', 'image/svg+xml', (part) => buildSVG(part.polylines, part.params, part.outline))}
          className={`border px-4 py-2 text-sm ${isFabMode ? 'border-neutral-400 bg-white text-black hover:bg-neutral-100' : 'border-black hover:bg-neutral-100'}`}
        >
          SVG書き出し{split.layout.partCount > 1 && ` ×${split.layout.partCount}`}
        </button>
        <button
          type="button"
          onClick={() => downloadParts('dxf', 'application/dxf', (part) => buildDXF(part.polylines, part.params, part.outline))}
          className={`border px-4 py-2 text-sm ${isFabMode ? 'border-neutral-400 bg-white text-black hover:bg-neutral-100' : 'border-black hover:bg-neutral-100'}`}
        >
          DXF書き出し{split.layout.partCount > 1 && ` ×${split.layout.partCount}`}
        </button>
        {isFabMode ? (
          <>
            <button
              type="button"
              onClick={() => downloadParts(
                MACHINE_PRESETS[camSettings.machinePreset].extension,
                'text/plain',
                (part) => buildPatternGCode(part.polylines, part.params, materialThickness, camSettings),
                '_01_pattern',
              )}
              className="border border-orange-500 bg-neutral-800 px-4 py-2 text-sm text-white hover:bg-neutral-700"
            >
              01 柄G-code{split.layout.partCount > 1 && ` ×${split.layout.partCount}`}
            </button>
            <button
              type="button"
              onClick={() => downloadParts(
                MACHINE_PRESETS[camSettings.machinePreset].extension,
                'text/plain',
                (part) => buildProfileGCode(part.params, materialThickness, camSettings, tabs, part.outline),
                '_02_profile',
              )}
              className="bg-orange-600 px-4 py-2 text-sm font-bold text-white hover:bg-orange-500"
            >
              02 外周G-code{split.layout.partCount > 1 && ` ×${split.layout.partCount}`}
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="bg-black px-6 py-2 text-sm text-white hover:bg-neutral-800"
          >
            注文する
          </button>
        )}
      </div>
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
          onClick={() => setShowModal(false)}
        >
          <div
            className="border border-black bg-white p-10 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-lg font-bold tracking-widest">近日公開予定</p>
            <p className="mt-3 text-sm text-neutral-600">注文機能は現在準備中です。</p>
            <button
              type="button"
              className="mt-6 border border-black px-8 py-2 text-sm hover:bg-neutral-100"
              onClick={() => setShowModal(false)}
            >
              閉じる
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
