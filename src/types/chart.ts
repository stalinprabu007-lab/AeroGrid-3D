export type ChartDimension = '3d' | '2d';

export type ChartGeometryStyle =
  | 'columns'
  | 'refbar3d'
  | 'barmean3d'
  | 'cylinders'
  | 'ribbons'
  | 'stacked'
  | 'cones'
  | 'lollipops'
  | 'tubes'
  | 'pyramids'
  | 'rings'
  | 'ref3d';

export type Chart2DStyle =
  | 'bar'
  | 'refbar'
  | 'barmean'
  | 'horizontal'
  | 'stacked'
  | 'line'
  | 'area'
  | 'combo'
  | 'radar'
  | 'donut'
  | 'refline'
  | 'scatter'
  | 'step'
  | 'lollipop2d';

export type CameraPreset = 'isometric' | 'front' | 'side' | 'top';

export type StageTheme = 'daylight' | 'slate';

export type ViewMode = 'single' | 'compare';

export type CaptionMode = 'auto' | 'manual';

export interface CaptionOffset2D {
  x: number;
  y: number;
}

export interface CaptionOffset3D {
  x: number;
  y: number;
  z: number;
}

export type LabelSelectionMode = 'single' | 'multiple';

export interface ValueLabelEdit {
  text?: string;
  sizeScale?: number;
  offset2D?: CaptionOffset2D;
  offset3D?: CaptionOffset3D;
}

export interface ChartAnnotationSettings {
  titleMode: CaptionMode;
  manualTitle: string;
  showTitle: boolean;
  horizontalCaptionMode: CaptionMode;
  manualHorizontalCaption: string;
  verticalCaptionMode: CaptionMode;
  manualVerticalCaption: string;
  showLegend: boolean;
  sizeScale: number;
  barSizeScale?: number;
  labelSizeScale?: number;
  labelDragEnabled?: boolean;
  labelSelectionMode?: LabelSelectionMode;
  labelEdits?: Record<string, ValueLabelEdit>;
  textColor?: string;
  yMin?: string;
  yMax?: string;
  yStep?: string;
  xStartIndex?: number | null;
  xEndIndex?: number | null;
  captionDragEnabled?: boolean;
  horizontalCaptionOffset2D?: CaptionOffset2D;
  verticalCaptionOffset2D?: CaptionOffset2D;
  horizontalCaptionOffset3D?: CaptionOffset3D;
  verticalCaptionOffset3D?: CaptionOffset3D;
}

export type SeriesLineStyle = 'solid' | 'dashed' | 'dotted';

export type SeriesRenderType =
  | 'auto'
  | 'bar'
  | 'line'
  | 'cylinder'
  | 'cone'
  | 'pyramid'
  | 'lollipop';

export interface ChartSeries {
  id: string;
  label: string;
  color: string;
  values: number[];
  lineStyle?: SeriesLineStyle;
  renderType?: SeriesRenderType;
}

export interface ChartDataset {
  id: string;
  siteName: string;
  capacity: string;
  title: string;
  metricType: 'generation' | 'plf' | 'custom';
  unit: string;
  categories: string[]; // e.g. ['2021-22', '2022-23', ...]
  series: ChartSeries[];
  sourceLabel?: string;
}

export interface HoveredBarInfo {
  datasetId: string;
  siteName: string;
  category: string;
  seriesId: string;
  seriesLabel: string;
  seriesColor: string;
  value: number;
  unit: string;
  deltaVsBaselinePct: number | null;
  baselineLabel: string | null;
}

export interface DatasetSummaryKPI {
  latestCategory: string;
  latestActual: number;
  fiveYearAvgActual: number;
  vsFirstEstPct: number | null;
  firstEstLabel: string | null;
  vsLastEstPct: number | null;
  lastEstLabel: string | null;
  peakValue: number;
  peakCategory: string;
  peakSeriesLabel: string;
}
