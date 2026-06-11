import type { PatternParams } from '../types/tile';

interface NumberFieldProps {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}

function NumberField({ label, unit, value, min, max, step = 1, onChange }: NumberFieldProps) {
  return (
    <label className="block">
      <span className="flex justify-between text-xs">
        <span>{label}</span>
        <span className="text-neutral-500">{unit}</span>
      </span>
      <input
        type="number"
        className="mt-1 w-full border border-black px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-black"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (!Number.isNaN(v)) onChange(v);
        }}
      />
    </label>
  );
}

interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
}

function ColorField({ label, value, onChange }: ColorFieldProps) {
  return (
    <label className="block">
      <span className="text-xs">{label}</span>
      <span className="mt-1 flex items-center gap-2">
        <input
          type="color"
          className="h-8 w-12 cursor-pointer border border-black bg-white p-0.5"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <span className="text-xs text-neutral-500">{value}</span>
      </span>
    </label>
  );
}

interface Props {
  params: PatternParams;
  onChange: (params: PatternParams) => void;
}

export default function ParameterPanel({ params, onChange }: Props) {
  const set = <K extends keyof PatternParams>(key: K, value: PatternParams[K]): void => {
    onChange({ ...params, [key]: value });
  };
  return (
    <section>
      <h2 className="mb-3 text-sm font-bold tracking-widest">パラメータ</h2>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            label="パネル幅"
            unit="mm"
            value={params.panelWidth}
            min={50}
            max={3000}
            step={10}
            onChange={(v) => set('panelWidth', v)}
          />
          <NumberField
            label="パネル高さ"
            unit="mm"
            value={params.panelHeight}
            min={50}
            max={3000}
            step={10}
            onChange={(v) => set('panelHeight', v)}
          />
        </div>
        <NumberField
          label="タイルサイズ"
          unit="mm"
          value={params.tileSize}
          min={10}
          max={1000}
          step={5}
          onChange={(v) => set('tileSize', v)}
        />
        <div>
          <span className="flex justify-between text-xs">
            <span>回転角度</span>
            <span className="text-neutral-500">{params.rotation}°</span>
          </span>
          <input
            type="range"
            className="mt-1 w-full accent-black"
            min={-90}
            max={90}
            step={1}
            value={params.rotation}
            onChange={(e) => set('rotation', Number(e.target.value))}
          />
        </div>
        <NumberField
          label="目地幅"
          unit="mm"
          value={params.groutWidth}
          min={0.5}
          max={30}
          step={0.5}
          onChange={(v) => set('groutWidth', v)}
        />
        <div className="grid grid-cols-2 gap-3">
          <ColorField label="タイル色" value={params.tileColor} onChange={(v) => set('tileColor', v)} />
          <ColorField label="目地色" value={params.groutColor} onChange={(v) => set('groutColor', v)} />
        </div>
      </div>
    </section>
  );
}
