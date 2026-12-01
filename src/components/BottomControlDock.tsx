import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Layers,
  List,
  Minus,
  Moon,
  Move,
  Palette,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Type,
} from 'lucide-react';
import type {
  CameraPreset,
  Chart2DStyle,
  ChartAnnotationSettings,
  ChartDataset,
  ChartDimension,
  ChartGeometryStyle,
  SeriesLineStyle,
  SeriesRenderType,
  StageTheme,
  ViewMode,
} from '../types/chart';
import {
  hasNonZeroCaptionOffset,
  type ResolvedChartAnnotations,
} from '../utils/chartMetrics';

interface BottomControlDockProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  datasets: ChartDataset[];
  activeDatasetId: string;
  onSelectDataset: (id: string) => void;
  onUpdateDataset: (updated: ChartDataset) => void;
  viewMode: ViewMode;
  compareMetric: 'generation' | 'plf';
  onChangeCompareMetric: (metric: 'generation' | 'plf') => void;
  dimension: ChartDimension;
  onChangeDimension: (dim: ChartDimension) => void;
  geometryStyle: ChartGeometryStyle;
  onChangeGeometryStyle: (style: ChartGeometryStyle) => void;
  chart2DStyle: Chart2DStyle;
  onChangeChart2DStyle: (style: Chart2DStyle) => void;
  onSelectCameraPreset: (preset: CameraPreset) => void;
  visibleSeriesIds: Set<string>;
  onToggleSeries: (seriesId: string) => void;
  showValueLabels: boolean;
  onToggleValueLabels: () => void;
  stageTheme: StageTheme;
  onToggleStageTheme: () => void;
  annotations: ChartAnnotationSettings;
  resolvedAnnotations: ResolvedChartAnnotations;
  onUpdateAnnotations: (patch: Partial<ChartAnnotationSettings>) => void;
}

const CAMERA_PRESETS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'isometric', label: 'Iso' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'top', label: 'Top' },
];

const GEOMETRY_3D_STYLES: Array<{ id: ChartGeometryStyle; label: string }> = [
  { id: 'columns', label: 'Columns' },
  { id: 'refbar3d', label: 'Zoomed Bars 3D' },
  { id: 'barmean3d', label: 'Bar + Mean 3D' },
  { id: 'cylinders', label: 'Cylinders' },
  { id: 'ribbons', label: 'Ribbons' },
  { id: 'stacked', label: 'Stacked' },
  { id: 'cones', label: 'Cones' },
  { id: 'lollipops', label: 'Lollipops' },
  { id: 'tubes', label: '3D Lines' },
  { id: 'pyramids', label: 'Pyramids' },
  { id: 'rings', label: 'Rings' },
  { id: 'ref3d', label: 'Target Lines 3D' },
];

const CHART_2D_STYLES: Array<{ id: Chart2DStyle; label: string }> = [
  { id: 'bar', label: 'Grouped Bar' },
  { id: 'refbar', label: 'Zoomed Bars' },
  { id: 'barmean', label: 'Bar + Mean' },
  { id: 'horizontal', label: 'Horizontal' },
  { id: 'stacked', label: 'Stacked' },
  { id: 'line', label: 'Line' },
  { id: 'area', label: 'Area' },
  { id: 'combo', label: 'Combo' },
  { id: 'refline', label: 'Target Lines' },
  { id: 'scatter', label: 'Scatter' },
  { id: 'step', label: 'Step' },
  { id: 'lollipop2d', label: 'Lollipop' },
  { id: 'radar', label: 'Radar' },
  { id: 'donut', label: 'Donut' },
];

const QUICK_SERIES_COLORS = [
  '#0284C7',
  '#0D9488',
  '#D97706',
  '#64748B',
  '#3B2082',
  '#DC2626',
];

const QUICK_TEXT_COLORS = ['#0F172A', '#1E3A8A', '#3B2082', '#065F46', '#9A3412', '#E2E8F0'];

const RENDER_TYPE_OPTIONS: Array<{ value: SeriesRenderType; label: string }> = [
  { value: 'auto', label: 'Auto (Model)' },
  { value: 'bar', label: 'Bar / Column' },
  { value: 'line', label: 'Line / Tube' },
  { value: 'cylinder', label: 'Cylinder' },
  { value: 'cone', label: 'Cone' },
  { value: 'pyramid', label: 'Pyramid' },
  { value: 'lollipop', label: 'Lollipop' },
];

export function BottomControlDock({
  collapsed,
  onToggleCollapse,
  datasets,
  activeDatasetId,
  onSelectDataset,
  onUpdateDataset,
  viewMode,
  compareMetric,
  onChangeCompareMetric,
  dimension,
  onChangeDimension,
  geometryStyle,
  onChangeGeometryStyle,
  chart2DStyle,
  onChangeChart2DStyle,
  onSelectCameraPreset,
  visibleSeriesIds,
  onToggleSeries,
  showValueLabels,
  onToggleValueLabels,
  stageTheme,
  onToggleStageTheme,
  annotations,
  resolvedAnnotations,
  onUpdateAnnotations,
}: BottomControlDockProps) {
  const [captionsOpen, setCaptionsOpen] = useState(false);
  const [seriesEditorOpen, setSeriesEditorOpen] = useState(false);
  const [axisRangeOpen, setAxisRangeOpen] = useState(false);
  const activeDataset = datasets.find((d) => d.id === activeDatasetId) ?? datasets[0];
  const sizePct = Math.round(annotations.sizeScale * 100);
  const captionDragEnabled = annotations.captionDragEnabled ?? true;
  const hMoved =
    dimension === '3d'
      ? hasNonZeroCaptionOffset(annotations.horizontalCaptionOffset3D)
      : hasNonZeroCaptionOffset(annotations.horizontalCaptionOffset2D);
  const vMoved =
    dimension === '3d'
      ? hasNonZeroCaptionOffset(annotations.verticalCaptionOffset3D)
      : hasNonZeroCaptionOffset(annotations.verticalCaptionOffset2D);
  const anyCaptionMoved = hMoved || vMoved;
  const hasCustomAxisRange = Boolean(
    annotations.yMin?.trim() ||
      annotations.yMax?.trim() ||
      annotations.yStep?.trim() ||
      annotations.xStartIndex != null ||
      annotations.xEndIndex != null,
  );

  const adjustSize = (delta: number) => {
    const next = Math.min(1.4, Math.max(0.75, Number((annotations.sizeScale + delta).toFixed(2))));
    onUpdateAnnotations({ sizeScale: next });
  };

  const updateSeriesField = (
    seriesId: string,
    patch: Partial<{
      label: string;
      color: string;
      lineStyle: SeriesLineStyle | undefined;
      renderType: SeriesRenderType;
    }>,
  ) => {
    if (!activeDataset) return;
    const nextSeries = activeDataset.series.map((s) =>
      s.id === seriesId ? { ...s, ...patch } : s,
    );
    onUpdateDataset({ ...activeDataset, series: nextSeries });
  };

  const updateCategoryLabel = (idx: number, nextLabel: string) => {
    if (!activeDataset) return;
    const nextCats = activeDataset.categories.map((cat, i) => (i === idx ? nextLabel : cat));
    onUpdateDataset({ ...activeDataset, categories: nextCats });
  };

  const resetSeriesOverrides = () => {
    if (!activeDataset) return;
    const nextSeries = activeDataset.series.map((s) => ({
      ...s,
      lineStyle: undefined,
      renderType: 'auto' as SeriesRenderType,
    }));
    onUpdateDataset({ ...activeDataset, series: nextSeries });
  };

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 bottom-3 z-30 flex flex-col items-center px-3 transition-transform duration-200 ease-out ${
        collapsed ? 'translate-y-[calc(100%-26px)]' : 'translate-y-0'
      }`}
    >
      {/* Captions, Chart Name & Axis Auto/Manual Popover */}
      {captionsOpen && !collapsed && (
        <div
          role="dialog"
          aria-label="Chart title and axis captions"
          className="pointer-events-auto mb-2 max-h-[45vh] w-full max-w-[820px] overflow-y-auto rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg sm:max-h-none"
        >
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
            <span className="text-xs font-semibold text-slate-900">
              Chart Name &amp; Axis Captions (Auto / Manual)
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={captionDragEnabled}
                onClick={() => onUpdateAnnotations({ captionDragEnabled: !captionDragEnabled })}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  captionDragEnabled
                    ? 'border-sky-200 bg-sky-50 text-sky-900'
                    : 'border-slate-200 bg-slate-100 text-slate-600'
                }`}
              >
                <Move className="h-3 w-3" aria-hidden="true" />
                <span>Drag &amp; Place: {captionDragEnabled ? 'On' : 'Locked'}</span>
              </button>
              {anyCaptionMoved && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateAnnotations(
                      dimension === '3d'
                        ? {
                            horizontalCaptionOffset3D: { x: 0, y: 0, z: 0 },
                            verticalCaptionOffset3D: { x: 0, y: 0, z: 0 },
                          }
                        : {
                            horizontalCaptionOffset2D: { x: 0, y: 0 },
                            verticalCaptionOffset2D: { x: 0, y: 0 },
                          },
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Reset Positions</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setCaptionsOpen(false)}
                className="rounded-md px-2 py-0.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                Done
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {/* Chart Name */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="chart-name-input" className="text-xs font-medium text-slate-700">
                  Chart Name
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onUpdateAnnotations({ showTitle: !annotations.showTitle })}
                    className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                      annotations.showTitle
                        ? 'bg-sky-50 text-sky-800'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {annotations.showTitle ? 'Shown' : 'Hidden'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAnnotations({
                        titleMode: annotations.titleMode === 'auto' ? 'manual' : 'auto',
                        manualTitle:
                          annotations.titleMode === 'auto' && !annotations.manualTitle
                            ? resolvedAnnotations.autoTitle
                            : annotations.manualTitle,
                      })
                    }
                    className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                      annotations.titleMode === 'auto'
                        ? 'bg-slate-900 text-white'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {annotations.titleMode === 'auto' ? 'Auto' : 'Manual'}
                  </button>
                </div>
              </div>
              <input
                id="chart-name-input"
                type="text"
                value={
                  annotations.titleMode === 'auto'
                    ? resolvedAnnotations.autoTitle
                    : annotations.manualTitle
                }
                onChange={(e) =>
                  onUpdateAnnotations({
                    titleMode: 'manual',
                    manualTitle: e.target.value,
                    showTitle: true,
                  })
                }
                placeholder={resolvedAnnotations.autoTitle}
                className="h-8 w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none"
              />
            </div>

            {/* Horizontal Caption */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="horiz-caption-input" className="text-xs font-medium text-slate-700">
                  Horizontal Caption
                </label>
                <div className="flex items-center gap-1">
                  {hMoved && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAnnotations(
                          dimension === '3d'
                            ? { horizontalCaptionOffset3D: { x: 0, y: 0, z: 0 } }
                            : { horizontalCaptionOffset2D: { x: 0, y: 0 } },
                        )
                      }
                      className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-200"
                    >
                      Reset Pos
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAnnotations({
                        horizontalCaptionMode:
                          annotations.horizontalCaptionMode === 'auto' ? 'manual' : 'auto',
                        manualHorizontalCaption:
                          annotations.horizontalCaptionMode === 'auto' &&
                          !annotations.manualHorizontalCaption
                            ? resolvedAnnotations.autoHorizontalCaption
                            : annotations.manualHorizontalCaption,
                      })
                    }
                    className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                      annotations.horizontalCaptionMode === 'auto'
                        ? 'bg-slate-900 text-white'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {annotations.horizontalCaptionMode === 'auto' ? 'Auto' : 'Manual'}
                  </button>
                </div>
              </div>
              <input
                id="horiz-caption-input"
                type="text"
                value={
                  annotations.horizontalCaptionMode === 'auto'
                    ? resolvedAnnotations.autoHorizontalCaption
                    : annotations.manualHorizontalCaption
                }
                onChange={(e) =>
                  onUpdateAnnotations({
                    horizontalCaptionMode: 'manual',
                    manualHorizontalCaption: e.target.value,
                  })
                }
                placeholder={resolvedAnnotations.autoHorizontalCaption}
                className="h-8 w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none"
              />
            </div>

            {/* Vertical Caption */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="vert-caption-input" className="text-xs font-medium text-slate-700">
                  Vertical Caption
                </label>
                <div className="flex items-center gap-1">
                  {vMoved && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAnnotations(
                          dimension === '3d'
                            ? { verticalCaptionOffset3D: { x: 0, y: 0, z: 0 } }
                            : { verticalCaptionOffset2D: { x: 0, y: 0 } },
                        )
                      }
                      className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-200"
                    >
                      Reset Pos
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAnnotations({
                        verticalCaptionMode:
                          annotations.verticalCaptionMode === 'auto' ? 'manual' : 'auto',
                        manualVerticalCaption:
                          annotations.verticalCaptionMode === 'auto' &&
                          !annotations.manualVerticalCaption
                            ? resolvedAnnotations.autoVerticalCaption
                            : annotations.manualVerticalCaption,
                      })
                    }
                    className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                      annotations.verticalCaptionMode === 'auto'
                        ? 'bg-slate-900 text-white'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {annotations.verticalCaptionMode === 'auto' ? 'Auto' : 'Manual'}
                  </button>
                </div>
              </div>
              <input
                id="vert-caption-input"
                type="text"
                value={
                  annotations.verticalCaptionMode === 'auto'
                    ? resolvedAnnotations.autoVerticalCaption
                    : annotations.manualVerticalCaption
                }
                onChange={(e) =>
                  onUpdateAnnotations({
                    verticalCaptionMode: 'manual',
                    manualVerticalCaption: e.target.value,
                  })
                }
                placeholder={resolvedAnnotations.autoVerticalCaption}
                className="h-8 w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* Chart Text & Label Color */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-700">Text Color</span>
              <button
                type="button"
                onClick={() => onUpdateAnnotations({ textColor: '' })}
                className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                  !annotations.textColor
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Auto
              </button>
              <div className="flex items-center gap-1">
                {QUICK_TEXT_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => onUpdateAnnotations({ textColor: hex })}
                    aria-label={`Set chart text color ${hex}`}
                    className={`h-5 w-5 rounded-full border transition-transform hover:scale-110 ${
                      annotations.textColor?.toLowerCase() === hex.toLowerCase()
                        ? 'border-sky-600 ring-2 ring-sky-200'
                        : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <input
                type="color"
                aria-label="Custom chart text color"
                value={annotations.textColor || (stageTheme === 'slate' ? '#F8FAFC' : '#0F172A')}
                onChange={(e) => onUpdateAnnotations({ textColor: e.target.value })}
                className="h-6 w-7 cursor-pointer rounded border border-slate-200 bg-white p-0.5"
              />
            </div>
            <span className="text-[11px] text-slate-400">
              {captionDragEnabled
                ? 'Drag Horizontal or Vertical captions directly on the chart to place anywhere'
                : 'Caption placement locked · Toggle Drag & Place above to move captions'}
            </span>
          </div>
        </div>
      )}

      {/* Per-Series & X-Axis Character, Color, Line Type & Bar Type Editor Popover */}
      {seriesEditorOpen && !collapsed && activeDataset && (
        <div
          role="dialog"
          aria-label="Edit series labels, colors, line and bar types"
          className="pointer-events-auto mb-2 max-h-[45vh] w-full max-w-[920px] overflow-y-auto rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg sm:max-h-none"
        >
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-900">
                Edit Series, Character Labels, Color, Line &amp; Bar Type
              </span>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                {activeDataset.siteName.split(',')[0]}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={resetSeriesOverrides}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Reset Types</span>
              </button>
              <button
                type="button"
                onClick={() => setSeriesEditorOpen(false)}
                className="rounded-md bg-slate-900 px-2.5 py-0.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                Done
              </button>
            </div>
          </div>

          {/* Series Customization Rows */}
          <div className="space-y-2 sm:max-h-52 sm:overflow-y-auto sm:pr-1">
            {activeDataset.series.map((s, idx) => (
              <div
                key={s.id}
                className="grid grid-cols-1 items-center gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2 sm:grid-cols-[minmax(150px,1.2fr)_auto_minmax(130px,1fr)_minmax(115px,0.9fr)]"
              >
                {/* Editable Series Text Label */}
                <div className="flex items-center gap-1.5">
                  <span className="w-4 text-[11px] font-semibold text-slate-400">
                    {idx + 1}.
                  </span>
                  <input
                    type="text"
                    aria-label={`Series ${idx + 1} label`}
                    value={s.label}
                    onChange={(e) => updateSeriesField(s.id, { label: e.target.value })}
                    className="h-7 w-full rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </div>

                {/* Color Picker + Quick Swatches */}
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    aria-label={`Color for ${s.label}`}
                    value={s.color}
                    onChange={(e) => updateSeriesField(s.id, { color: e.target.value })}
                    className="h-7 w-7 shrink-0 cursor-pointer rounded border border-slate-200 bg-white p-0.5"
                  />
                  <div className="flex items-center gap-1">
                    {QUICK_SERIES_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => updateSeriesField(s.id, { color: hex })}
                        aria-label={`Set ${s.label} color to ${hex}`}
                        className={`h-4 w-4 rounded-full border transition-transform hover:scale-110 ${
                          s.color.toLowerCase() === hex.toLowerCase()
                            ? 'border-slate-900 ring-1 ring-slate-400'
                            : 'border-slate-300'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>

                {/* Bar / Shape Type */}
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor={`render-type-${s.id}`}
                    className="text-[11px] font-medium text-slate-500 whitespace-nowrap"
                  >
                    Shape
                  </label>
                  <select
                    id={`render-type-${s.id}`}
                    aria-label={`Bar type for ${s.label}`}
                    value={s.renderType ?? 'auto'}
                    onChange={(e) =>
                      updateSeriesField(s.id, {
                        renderType: e.target.value as SeriesRenderType,
                      })
                    }
                    className="h-7 w-full rounded-md border border-slate-200 bg-white px-1.5 text-xs font-medium text-slate-800 focus:border-sky-600 focus:outline-none"
                  >
                    {RENDER_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Line Style */}
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor={`line-style-${s.id}`}
                    className="text-[11px] font-medium text-slate-500 whitespace-nowrap"
                  >
                    Line
                  </label>
                  <select
                    id={`line-style-${s.id}`}
                    aria-label={`Line type for ${s.label}`}
                    value={s.lineStyle ?? ''}
                    onChange={(e) =>
                      updateSeriesField(s.id, {
                        lineStyle: (e.target.value || undefined) as SeriesLineStyle | undefined,
                      })
                    }
                    className="h-7 w-full rounded-md border border-slate-200 bg-white px-1.5 text-xs font-medium text-slate-800 focus:border-sky-600 focus:outline-none"
                  >
                    <option value="">Auto</option>
                    <option value="solid">Solid</option>
                    <option value="dashed">Dashed</option>
                    <option value="dotted">Dotted</option>
                  </select>
                </div>
              </div>
            ))}
          </div>

          {/* X-Axis Category Character Labels */}
          <div className="mt-2.5 border-t border-slate-100 pt-2.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                X-Axis Category Characters
              </span>
              <span className="text-[11px] text-slate-400">
                Edit any year or label directly
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {activeDataset.categories.map((cat, idx) => (
                <input
                  key={`cat-edit-${idx}`}
                  type="text"
                  aria-label={`X-axis label ${idx + 1}`}
                  value={cat}
                  onChange={(e) => updateCategoryLabel(idx, e.target.value)}
                  className="font-mono-num h-7 w-24 rounded-md border border-slate-200 bg-slate-50 px-2 text-xs font-medium text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none"
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Vertical & Horizontal Axis Range Customization Popover */}
      {axisRangeOpen && !collapsed && activeDataset && (
        <div
          role="dialog"
          aria-label="Vertical and horizontal axis range"
          className="pointer-events-auto mb-2 max-h-[45vh] w-full max-w-[820px] overflow-y-auto rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg sm:max-h-none"
        >
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
            <span className="text-xs font-semibold text-slate-900">
              Axis Range Customization (Vertical Value &amp; Horizontal Category / Year)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateAnnotations({
                    yMin: '',
                    yMax: '',
                    yStep: '',
                    xStartIndex: null,
                    xEndIndex: null,
                  })
                }
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Reset All</span>
              </button>
              <button
                type="button"
                onClick={() => setAxisRangeOpen(false)}
                className="rounded-md bg-slate-900 px-2.5 py-0.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                Done
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {/* Vertical (Y) Axis Range */}
            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">
                  Vertical Axis ({activeDataset.unit || 'Value'})
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateAnnotations({ yMin: '', yMax: '', yStep: '' })}
                  className="rounded px-1.5 py-0.5 text-[11px] font-medium text-sky-700 hover:bg-sky-50"
                >
                  Auto Y
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label
                    htmlFor="axis-y-min"
                    className="mb-1 block text-[11px] font-medium text-slate-500"
                  >
                    Min
                  </label>
                  <input
                    id="axis-y-min"
                    type="number"
                    step="any"
                    aria-label="Vertical axis minimum"
                    placeholder="Auto"
                    value={annotations.yMin ?? ''}
                    onChange={(e) => onUpdateAnnotations({ yMin: e.target.value })}
                    className="font-mono-num h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="axis-y-max"
                    className="mb-1 block text-[11px] font-medium text-slate-500"
                  >
                    Max
                  </label>
                  <input
                    id="axis-y-max"
                    type="number"
                    step="any"
                    aria-label="Vertical axis maximum"
                    placeholder="Auto"
                    value={annotations.yMax ?? ''}
                    onChange={(e) => onUpdateAnnotations({ yMax: e.target.value })}
                    className="font-mono-num h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="axis-y-step"
                    className="mb-1 block text-[11px] font-medium text-slate-500"
                  >
                    Step
                  </label>
                  <input
                    id="axis-y-step"
                    type="number"
                    step="any"
                    min="0"
                    aria-label="Vertical axis step"
                    placeholder="Auto"
                    value={annotations.yStep ?? ''}
                    onChange={(e) => onUpdateAnnotations({ yStep: e.target.value })}
                    className="font-mono-num h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </div>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-400">
                Example: Min 10, Max 30, Step 5 for PLF% or 6.1 to 7.2 step 0.1
              </p>
            </div>

            {/* Horizontal (X) Axis Year / Category Range */}
            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">
                  Horizontal Axis (Year / Category)
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateAnnotations({ xStartIndex: null, xEndIndex: null })}
                  className="rounded px-1.5 py-0.5 text-[11px] font-medium text-sky-700 hover:bg-sky-50"
                >
                  All X
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="axis-x-from"
                    className="mb-1 block text-[11px] font-medium text-slate-500"
                  >
                    From
                  </label>
                  <select
                    id="axis-x-from"
                    aria-label="Horizontal axis start category"
                    value={annotations.xStartIndex ?? 0}
                    onChange={(e) => {
                      const nextStart = Number(e.target.value);
                      const lastIdx = Math.max(0, activeDataset.categories.length - 1);
                      const curEnd = annotations.xEndIndex ?? lastIdx;
                      onUpdateAnnotations({
                        xStartIndex: nextStart === 0 && curEnd === lastIdx ? null : nextStart,
                        xEndIndex:
                          nextStart > curEnd
                            ? nextStart
                            : nextStart === 0 && curEnd === lastIdx
                              ? null
                              : curEnd,
                      });
                    }}
                    className="font-mono-num h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
                  >
                    {activeDataset.categories.map((cat, idx) => (
                      <option key={`x-from-${idx}`} value={idx}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="axis-x-to"
                    className="mb-1 block text-[11px] font-medium text-slate-500"
                  >
                    To
                  </label>
                  <select
                    id="axis-x-to"
                    aria-label="Horizontal axis end category"
                    value={
                      annotations.xEndIndex ?? Math.max(0, activeDataset.categories.length - 1)
                    }
                    onChange={(e) => {
                      const nextEnd = Number(e.target.value);
                      const lastIdx = Math.max(0, activeDataset.categories.length - 1);
                      const curStart = annotations.xStartIndex ?? 0;
                      onUpdateAnnotations({
                        xStartIndex:
                          curStart === 0 && nextEnd === lastIdx
                            ? null
                            : nextEnd < curStart
                              ? nextEnd
                              : curStart,
                        xEndIndex: curStart === 0 && nextEnd === lastIdx ? null : nextEnd,
                      });
                    }}
                    className="font-mono-num h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
                  >
                    {activeDataset.categories.map((cat, idx) => (
                      <option key={`x-to-${idx}`} value={idx}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-400">
                Slice displayed years or categories across both 2D &amp; 3D views
              </p>
            </div>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onToggleCollapse}
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Show chart controls' : 'Hide chart controls'}
        className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 rounded-t-lg border border-slate-200 bg-white/95 px-3 py-1 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-sky-600 whitespace-nowrap shrink-0"
      >
        {collapsed ? (
          <>
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Show Controls</span>
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Hide Controls</span>
          </>
        )}
      </button>

      <div
        aria-hidden={collapsed}
        className="pointer-events-auto w-full max-w-[1280px] rounded-xl border border-slate-200 bg-white/95 p-3 shadow-md"
      >
        {/* Row 1: Table / Dimension / Camera / Size -/+ / Labels, Legend, Captions, Stage */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Dataset / Compare Selector */}
          <div className="flex items-center gap-2">
            {viewMode === 'single' ? (
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="dataset-select"
                  className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0"
                >
                  Table
                </label>
                <select
                  id="dataset-select"
                  value={activeDatasetId}
                  onChange={(e) => onSelectDataset(e.target.value)}
                  className="h-9 max-w-[230px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
                >
                  {datasets.map((ds) => (
                    <option key={ds.id} value={ds.id}>
                      {ds.siteName.split(',')[0]} ·{' '}
                      {ds.metricType === 'plf'
                        ? 'PLF (%)'
                        : ds.metricType === 'generation'
                          ? 'Gen (GWh)'
                          : ds.title}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div
                role="group"
                aria-label="Comparison metric"
                className="flex items-center gap-1 rounded-lg bg-slate-100 p-1"
              >
                <button
                  type="button"
                  onClick={() => onChangeCompareMetric('generation')}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    compareMetric === 'generation'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Compare Gen (GWh)
                </button>
                <button
                  type="button"
                  onClick={() => onChangeCompareMetric('plf')}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    compareMetric === 'plf'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Compare PLF (%)
                </button>
              </div>
            )}
          </div>

          {/* Dimension Toggle: 3D vs 2D */}
          <div
            role="group"
            aria-label="Chart dimension"
            className="flex items-center gap-1 rounded-lg bg-slate-100 p-1"
          >
            <button
              type="button"
              onClick={() => onChangeDimension('3d')}
              aria-pressed={dimension === '3d'}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                dimension === '3d'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              3D Models
            </button>
            <button
              type="button"
              onClick={() => onChangeDimension('2d')}
              aria-pressed={dimension === '2d'}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                dimension === '2d'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              2D Models
            </button>
          </div>

          {/* Camera Angle Presets (3D only) */}
          {dimension === '3d' && (
            <div
              role="group"
              aria-label="Camera angle presets"
              className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-1"
            >
              {CAMERA_PRESETS.map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => onSelectCameraPreset(cam.id)}
                  className="rounded-md px-2 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-white hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  {cam.label}
                </button>
              ))}
            </div>
          )}

          {/* Size Increase & Decrease */}
          <div
            role="group"
            aria-label="Chart size controls"
            className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1"
          >
            <button
              type="button"
              onClick={() => adjustSize(-0.1)}
              aria-label="Decrease chart size"
              disabled={annotations.sizeScale <= 0.76}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-700 hover:bg-white disabled:opacity-40"
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onUpdateAnnotations({ sizeScale: 1 })}
              title="Reset chart size to 100%"
              className="font-mono-num min-w-[42px] text-center text-xs font-semibold text-slate-800 hover:text-sky-700"
            >
              {sizePct}%
            </button>
            <button
              type="button"
              onClick={() => adjustSize(0.1)}
              aria-label="Increase chart size"
              disabled={annotations.sizeScale >= 1.39}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-700 hover:bg-white disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Captions/Title, Axis Range, Edit Series, Legend, Labels & Stage Theme */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSeriesEditorOpen(false);
                setAxisRangeOpen(false);
                setCaptionsOpen((p) => !p);
              }}
              aria-expanded={captionsOpen}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                captionsOpen
                  ? 'border-sky-300 bg-sky-50 text-sky-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Type className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Captions</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCaptionsOpen(false);
                setSeriesEditorOpen(false);
                setAxisRangeOpen((p) => !p);
              }}
              aria-expanded={axisRangeOpen}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                axisRangeOpen || hasCustomAxisRange
                  ? 'border-sky-300 bg-sky-50 text-sky-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Axis Range</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCaptionsOpen(false);
                setAxisRangeOpen(false);
                setSeriesEditorOpen((p) => !p);
              }}
              aria-expanded={seriesEditorOpen}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                seriesEditorOpen
                  ? 'border-sky-300 bg-sky-50 text-sky-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Palette className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit Series</span>
            </button>

            <button
              type="button"
              onClick={() => onUpdateAnnotations({ showLegend: !annotations.showLegend })}
              aria-pressed={annotations.showLegend}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                annotations.showLegend
                  ? 'border-sky-200 bg-sky-50 text-sky-900'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Legend</span>
            </button>

            <button
              type="button"
              onClick={onToggleValueLabels}
              aria-pressed={showValueLabels}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                showValueLabels
                  ? 'border-sky-200 bg-sky-50 text-sky-900'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Labels</span>
            </button>

            <button
              type="button"
              onClick={onToggleStageTheme}
              aria-label={`Switch chart stage to ${stageTheme === 'daylight' ? 'dark slate' : 'daylight'} backdrop`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              {stageTheme === 'daylight' ? (
                <>
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Dark Stage</span>
                </>
              ) : (
                <>
                  <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Light Stage</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Row 2: Active Dimension Chart Model Switcher & Series Visibility */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-0.5 text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
              {dimension === '3d' ? '3D Model:' : '2D Model:'}
            </span>
            {dimension === '3d' ? (
              <div
                role="group"
                aria-label="3D chart model"
                className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1"
              >
                {GEOMETRY_3D_STYLES.map((style) => (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => onChangeGeometryStyle(style.id)}
                    aria-pressed={geometryStyle === style.id}
                    className={`rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      geometryStyle === style.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {style.label}
                  </button>
                ))}
              </div>
            ) : (
              <div
                role="group"
                aria-label="2D chart model"
                className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1"
              >
                {CHART_2D_STYLES.map((style) => (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => onChangeChart2DStyle(style.id)}
                    aria-pressed={chart2DStyle === style.id}
                    className={`rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      chart2DStyle === style.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {style.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Series Visibility Strip */}
          {activeDataset && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-xs font-medium text-slate-500">Series:</span>
              {activeDataset.series.map((s) => {
                const isVisible = visibleSeriesIds.size === 0 || visibleSeriesIds.has(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onToggleSeries(s.id)}
                    aria-pressed={isVisible}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isVisible
                        ? 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                        : 'border-slate-200 bg-slate-100 text-slate-400'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-xs"
                      style={{ backgroundColor: isVisible ? s.color : '#cbd5e1' }}
                      aria-hidden="true"
                    />
                    <span>{s.label}</span>
                    {isVisible ? (
                      <Eye className="h-3 w-3 text-slate-400" aria-hidden="true" />
                    ) : (
                      <EyeOff className="h-3 w-3 text-slate-400" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
