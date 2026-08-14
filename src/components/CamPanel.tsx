import type { CamSettings } from '../types/cam';
import { MACHINE_PRESETS, PATTERN_BITS, PROFILE_BITS, calculatePassDepths } from '../utils/cam';

interface NumberFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}
function NumberField({ label, value, min, max, step = 0.1, onChange }: NumberFieldProps) {
  return (
    <label className="block">
      <span className="mb-1 flex justify-between text-xs">
        <span>{label}</span>
        <span className="text-neutral-500">mm</span>
      </span>
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(event) => {
          const next = Number(event.target.value);
          if (Number.isFinite(next)) onChange(next);
        }}
        className="w-full border border-neutral-400 bg-white px-2 py-1.5 text-sm focus:border-orange-600 focus:outline-none"
      />
    </label>
  );
}

interface Props {
  settings: CamSettings;
  materialThickness: number;
  onChange: (settings: CamSettings) => void;
}

export default function CamPanel({ settings, materialThickness, onChange }: Props) {
  const set = <K extends keyof CamSettings>(key: K, value: CamSettings[K]): void => {
    onChange({ ...settings, [key]: value });
  };
  const preset = MACHINE_PRESETS[settings.machinePreset];
  const patternPasses = calculatePassDepths(Math.min(settings.patternDepth, materialThickness), settings.passDepth).length;
  const profilePasses = calculatePassDepths(materialThickness, settings.passDepth).length;

  return (
    <aside className="w-full shrink-0 border-t border-neutral-400 bg-neutral-100 lg:w-80 lg:border-l lg:border-t-0">
      <div className="border-b border-neutral-400 bg-neutral-800 px-4 py-3 text-white">
        <p className="text-[10px] uppercase tracking-[0.24em] text-orange-300">Toolpaths</p>
        <h2 className="mt-1 text-sm font-bold tracking-widest">ツールパス設定</h2>
      </div>

      <div className="space-y-5 p-4">
        <section className="border border-neutral-400 bg-white">
          <h3 className="border-b border-neutral-300 bg-neutral-200 px-3 py-2 text-xs font-bold">素材セットアップ</h3>
          <div className="space-y-3 p-3">
            <div className="flex justify-between text-xs">
              <span className="text-neutral-500">材料厚さ</span>
              <span className="font-bold">{materialThickness} mm</span>
            </div>
            <div>
              <span className="mb-1 block text-xs">Z0位置</span>
              <div className="grid grid-cols-2 border border-neutral-500 text-xs">
                <button
                  type="button"
                  onClick={() => set('zOrigin', 'material-top')}
                  className={`px-2 py-2 ${settings.zOrigin === 'material-top' ? 'bg-orange-600 text-white' : 'bg-white hover:bg-neutral-100'}`}
                >
                  材料上面
                </button>
                <button
                  type="button"
                  onClick={() => set('zOrigin', 'table-top')}
                  className={`border-l border-neutral-500 px-2 py-2 ${settings.zOrigin === 'table-top' ? 'bg-orange-600 text-white' : 'bg-white hover:bg-neutral-100'}`}
                >
                  テーブル上面
                </button>
              </div>
            </div>
            <p className="text-[10px] leading-relaxed text-neutral-500">
              実機でも同じ位置にZ0を合わせてください。テーブル上面の場合、材料表面は Z{materialThickness} です。
            </p>
          </div>
        </section>

        <section className="border border-neutral-400 bg-white">
          <h3 className="border-b border-neutral-300 bg-neutral-200 px-3 py-2 text-xs font-bold">ポストプロセッサー</h3>
          <div className="space-y-3 p-3">
            <label className="block text-xs">
              <span className="mb-1 block">マシンプリセット</span>
              <select
                value={settings.machinePreset}
                onChange={(event) => set('machinePreset', event.target.value as CamSettings['machinePreset'])}
                className="w-full border border-neutral-500 bg-white px-2 py-1.5"
              >
                {Object.values(MACHINE_PRESETS).map((machine) => (
                  <option key={machine.id} value={machine.id}>{machine.label}</option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2 bg-neutral-100 p-2 text-[10px]">
              <span>XY送り</span><span className="text-right font-bold">F{preset.cutFeed}</span>
              <span>Z送り</span><span className="text-right font-bold">F{preset.plungeFeed}</span>
              <span>安全高さ</span><span className="text-right font-bold">+{preset.safeClearance} mm</span>
            </div>
          </div>
        </section>

        <section className="border border-neutral-400 bg-white">
          <h3 className="border-b border-neutral-300 bg-neutral-200 px-3 py-2 text-xs font-bold">01　柄加工（線上）</h3>
          <div className="space-y-3 p-3">
            <label className="block text-xs">
              <span className="mb-1 block">柄用ビット</span>
              <select
                value={settings.patternBit}
                onChange={(event) => set('patternBit', event.target.value as CamSettings['patternBit'])}
                className="w-full border border-neutral-500 bg-white px-2 py-1.5"
              >
                {Object.entries(PATTERN_BITS).map(([id, bit]) => (
                  <option key={id} value={id}>{bit.label}</option>
                ))}
              </select>
            </label>
            <NumberField
              label="柄の加工深さ"
              value={settings.patternDepth}
              min={0.1}
              max={materialThickness}
              onChange={(value) => set('patternDepth', value)}
            />
            <div className="flex justify-between border-t border-neutral-200 pt-2 text-[10px]">
              <span className="text-neutral-500">工具経路</span>
              <span className="font-bold">線の中心 / {patternPasses} パス</span>
            </div>
          </div>
        </section>

        <section className="border border-neutral-400 bg-white">
          <h3 className="border-b border-neutral-300 bg-neutral-200 px-3 py-2 text-xs font-bold">02　外周加工（線の外側）</h3>
          <div className="space-y-3 p-3">
            <label className="block text-xs">
              <span className="mb-1 block">外周用ビット</span>
              <select
                value={settings.profileBit}
                onChange={(event) => set('profileBit', event.target.value as CamSettings['profileBit'])}
                className="w-full border border-neutral-500 bg-white px-2 py-1.5"
              >
                {Object.entries(PROFILE_BITS).map(([id, bit]) => (
                  <option key={id} value={id}>{bit.label}</option>
                ))}
              </select>
            </label>
            <NumberField
              label="1回の加工深さ"
              value={settings.passDepth}
              min={0.1}
              max={materialThickness}
              onChange={(value) => set('passDepth', value)}
            />
            <div className="grid grid-cols-2 gap-2">
              <NumberField
                label="タブ幅"
                value={settings.tabWidth}
                min={1}
                max={100}
                step={1}
                onChange={(value) => set('tabWidth', value)}
              />
              <NumberField
                label="タブ残し厚"
                value={settings.tabThickness}
                min={0.1}
                max={Math.max(materialThickness - 0.1, 0.1)}
                onChange={(value) => set('tabThickness', value)}
              />
            </div>
            <div className="flex justify-between border-t border-neutral-200 pt-2 text-[10px]">
              <span className="text-neutral-500">工具経路</span>
              <span className="font-bold">外側補正 / {profilePasses} パス</span>
            </div>
          </div>
        </section>

        <div className="border-l-4 border-orange-600 bg-orange-50 p-3 text-[10px] leading-relaxed">
          柄と外周は別ファイルです。ビット交換後は必ずZ原点を再設定し、空運転で経路を確認してください。
        </div>
      </div>
    </aside>
  );
}
