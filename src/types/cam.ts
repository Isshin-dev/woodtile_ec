export type MachinePresetId = 'gordix';

export type ZOrigin = 'material-top' | 'table-top';

export type PatternBitId = 'straight-3' | 'straight-6' | 'v90';

export type ProfileBitId = 'straight-3' | 'straight-6';

export type TabEdge = 'top' | 'right' | 'bottom' | 'left';

export interface TabPosition {
  id: string;
  edge: TabEdge;
  /** 各辺の表示上の始点（上/下は左、左/右は上）からの比率 0..1 */
  ratio: number;
}
export interface CamSettings {
  machinePreset: MachinePresetId;
  zOrigin: ZOrigin;
  patternBit: PatternBitId;
  profileBit: ProfileBitId;
  patternDepth: number;
  passDepth: number;
  tabWidth: number;
  tabThickness: number;
}

export interface MachinePreset {
  id: MachinePresetId;
  label: string;
  cutFeed: number;
  plungeFeed: number;
  safeClearance: number;
  extension: string;
}
