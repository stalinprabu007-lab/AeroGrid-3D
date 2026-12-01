import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { WIND_FARM_SEED_DATASETS } from './data/windFarmSeed';
import type {
  CameraPreset,
  Chart2DStyle,
  ChartAnnotationSettings,
  ChartDataset,
  ChartDimension,
  ChartGeometryStyle,
  StageTheme,
  ViewMode,
} from './types/chart';
import { Chart3DCanvas, type Chart3DCanvasHandle } from './components/Chart3DCanvas';
import { Chart2DCanvas, type Chart2DCanvasHandle } from './components/Chart2DCanvas';
import { BottomControlDock } from './components/BottomControlDock';
import { DataSheetDrawer } from './components/DataSheetDrawer';
import {
  computeDatasetKPI,
  formatMetricValue,
  formatSignedPct,
  resolveChartAnnotations,
  sliceDatasetsByCategoryRange,
} from './utils/chartMetrics';

const DEFAULT_ANNOTATIONS: ChartAnnotationSettings = {
  titleMode: 'auto',
  manualTitle: '',
  showTitle: true,
  horizontalCaptionMode: 'auto',
  manualHorizontalCaption: '',
  verticalCaptionMode: 'auto',
  manualVerticalCaption: '',
  showLegend: true,
  sizeScale: 1,
  textColor: '',
  yMin: '',
  yMax: '',
  yStep: '',
  xStartIndex: null,
  xEndIndex: null,
  captionDragEnabled: true,
  horizontalCaptionOffset2D: { x: 0, y: 0 },
  verticalCaptionOffset2D: { x: 0, y: 0 },
  horizontalCaptionOffset3D: { x: 0, y: 0, z: 0 },
  verticalCaptionOffset3D: { x: 0, y: 0, z: 0 },
};

export default function App() {
  const [datasets, setDatasets] = useState<ChartDataset[]>(WIND_FARM_SEED_DATASETS);
  const [activeDatasetId, setActiveDatasetId] = useState<string>(WIND_FARM_SEED_DATASETS[0].id);
  const [viewMode, setViewMode] = useState<ViewMode>('single');
  const [compareMetric, setCompareMetric] = useState<'generation' | 'plf'>('generation');
  const [dimension, setDimension] = useState<ChartDimension>('3d');
  const [geometryStyle, setGeometryStyle] = useState<ChartGeometryStyle>('columns');
  const [chart2DStyle, setChart2DStyle] = useState<Chart2DStyle>('bar');
  const [stageTheme, setStageTheme] = useState<StageTheme>('daylight');
  const [showValueLabels, setShowValueLabels] = useState<boolean>(true);
  const [visibleSeriesIds, setVisibleSeriesIds] = useState<Set<string>>(new Set());
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [annotations, setAnnotations] = useState<ChartAnnotationSettings>(DEFAULT_ANNOTATIONS);

  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [drawerTab, setDrawerTab] = useState<'sheet' | 'import'>('sheet');

  const chart3DRef = useRef<Chart3DCanvasHandle | null>(null);
  const chart2DRef = useRef<Chart2DCanvasHandle | null>(null);

  const activeDataset = useMemo(
    () => datasets.find((d) => d.id === activeDatasetId) ?? datasets[0],
    [datasets, activeDatasetId],
  );

  const displayedDatasets = useMemo(() => {
    if (viewMode === 'single') {
      return activeDataset ? [activeDataset] : [];
    }
    const matching = datasets.filter((d) => d.metricType === compareMetric);
    if (matching.length >= 2) return matching.slice(0, 2);
    return datasets.slice(0, 2);
  }, [datasets, activeDataset, viewMode, compareMetric]);

  const chartedDatasets = useMemo(
    () =>
      sliceDatasetsByCategoryRange(
        displayedDatasets,
        annotations.xStartIndex,
        annotations.xEndIndex,
      ),
    [displayedDatasets, annotations.xStartIndex, annotations.xEndIndex],
  );

  const resolvedAnnotations = useMemo(
    () =>
      resolveChartAnnotations(chartedDatasets, viewMode, compareMetric, annotations, {
        swapAxes: dimension === '2d' && chart2DStyle === 'horizontal',
      }),
    [chartedDatasets, viewMode, compareMetric, annotations, dimension, chart2DStyle],
  );

  const handleUpdateAnnotations = useCallback((patch: Partial<ChartAnnotationSettings>) => {
    setAnnotations((prev) => ({ ...prev, ...patch }));
  }, []);

  const kpi = useMemo(
    () => (chartedDatasets[0] ? computeDatasetKPI(chartedDatasets[0]) : null),
    [chartedDatasets],
  );

  const handleToggleSeries = useCallback(
    (seriesId: string) => {
      if (!activeDataset) return;
      setVisibleSeriesIds((prev) => {
        const currentAll =
          prev.size === 0 ? new Set(activeDataset.series.map((s) => s.id)) : new Set(prev);
        if (currentAll.has(seriesId)) {
          if (currentAll.size <= 1) return currentAll;
          currentAll.delete(seriesId);
        } else {
          currentAll.add(seriesId);
        }
        return currentAll;
      });
    },
    [activeDataset],
  );

  const handleSelectDataset = useCallback((id: string) => {
    setActiveDatasetId(id);
    setVisibleSeriesIds(new Set());
    setAnnotations((prev) => ({
      ...prev,
      yMin: '',
      yMax: '',
      yStep: '',
      xStartIndex: null,
      xEndIndex: null,
    }));
  }, []);

  const handleUpdateDataset = useCallback((updated: ChartDataset) => {
    setDatasets((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
  }, []);

  const handleImportDatasets = useCallback((imported: ChartDataset[]) => {
    setDatasets(imported);
    setActiveDatasetId(imported[0].id);
    setVisibleSeriesIds(new Set());
    setViewMode('single');
    setAnnotations((prev) => ({
      ...DEFAULT_ANNOTATIONS,
      sizeScale: prev.sizeScale,
      showLegend: prev.showLegend,
      textColor: prev.textColor,
      captionDragEnabled: prev.captionDragEnabled,
    }));
  }, []);

  const handleRestoreSeed = useCallback(() => {
    setDatasets(WIND_FARM_SEED_DATASETS);
    setActiveDatasetId(WIND_FARM_SEED_DATASETS[0].id);
    setVisibleSeriesIds(new Set());
    setViewMode('single');
    setAnnotations((prev) => ({
      ...DEFAULT_ANNOTATIONS,
      sizeScale: prev.sizeScale,
      showLegend: prev.showLegend,
      textColor: prev.textColor,
      captionDragEnabled: prev.captionDragEnabled,
    }));
  }, []);

  const handleExportPng = useCallback(async () => {
    const dataUrl =
      dimension === '3d'
        ? (await chart3DRef.current?.exportSnapshotDataUrl()) ?? null
        : (await chart2DRef.current?.exportSnapshotDataUrl()) ?? null;
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    const slug = activeDataset?.siteName.toLowerCase().replace(/[^a-z0-9]+/g, '-') ?? 'chart';
    const model = dimension === '3d' ? geometryStyle : chart2DStyle;
    link.download = `aerogrid-${dimension}-${model}-${slug}.png`;
    link.click();
  }, [activeDataset, dimension, geometryStyle, chart2DStyle]);

  const handleCameraPreset = useCallback((preset: CameraPreset) => {
    chart3DRef.current?.setCameraPreset(preset);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const openDrawer = (tab: 'sheet' | 'import') => {
    setDrawerTab(tab);
    setDrawerOpen(true);
  };

  return (
    <div
      data-state={`${viewMode}-${dimension}`}
      className="flex h-screen w-full flex-col overflow-hidden bg-slate-50 text-slate-900"
    >
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="z-20 flex shrink-0 items-center justify-between gap-8 border-b border-slate-200 bg-white px-6 py-3">
        {/* Zone 1: Brand Wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setViewMode('single');
          }}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          AeroGrid 3D
        </a>

        {/* Zone 2: 4 Clean Single-Line Nav Controls */}
        <nav
          aria-label="Primary workspace navigation"
          className="hidden items-center gap-6 text-sm font-medium md:flex"
        >
          <button
            type="button"
            onClick={() => setViewMode('single')}
            className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
              viewMode === 'single'
                ? 'border-sky-700 text-slate-900'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Chart Studio
          </button>
          <button
            type="button"
            onClick={() => setViewMode('compare')}
            className={`border-b-2 py-1 transition-colors whitespace-nowrap shrink-0 ${
              viewMode === 'compare'
                ? 'border-sky-700 text-slate-900'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Compare Sites
          </button>
          <button
            type="button"
            onClick={() => openDrawer('sheet')}
            className="border-b-2 border-transparent py-1 text-slate-600 transition-colors hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            Data Sheet
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            className="border-b-2 border-transparent py-1 text-slate-600 transition-colors hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            Export PNG
          </button>
        </nav>

        {/* Zone 3: 1 Primary Action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => openDrawer('import')}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Import Excel</span>
          </button>
        </div>
      </header>

      {/* Context & Tabular KPI Bar */}
      <section
        aria-label="Active dataset summary"
        className="z-10 flex shrink-0 flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-2.5"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-slate-900">
              {viewMode === 'compare'
                ? 'Multi-Site Comparison'
                : activeDataset?.siteName ?? 'No Dataset'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">
              {viewMode === 'compare'
                ? `${displayedDatasets.length} Sites`
                : activeDataset?.capacity}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {viewMode === 'compare'
                ? compareMetric === 'plf'
                  ? 'Actual WF PLF vs Estimated PLF (%)'
                  : 'Actual WF Gen vs Estimated AEP (GWh)'
                : activeDataset?.title}
            </span>
          </div>
        </div>

        {/* Mobile quick view switcher */}
        <div className="flex items-center gap-2 md:hidden">
          <button
            type="button"
            onClick={() => setViewMode(viewMode === 'single' ? 'compare' : 'single')}
            className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700"
          >
            {viewMode === 'single' ? 'Compare' : 'Single'}
          </button>
          <button
            type="button"
            onClick={() => openDrawer('sheet')}
            className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700"
          >
            Data Sheet
          </button>
        </div>

        {kpi && activeDataset && (
          <div className="hidden items-center gap-6 lg:flex">
            <div className="flex items-baseline gap-2">
              <span className="text-xs text-slate-500">Latest ({kpi.latestCategory})</span>
              <span className="font-mono-num text-sm font-bold text-slate-900">
                {formatMetricValue(kpi.latestActual, activeDataset.unit)}
              </span>
            </div>
            <div className="h-4 w-px bg-slate-200" aria-hidden="true" />
            <div className="flex items-baseline gap-2">
              <span className="text-xs text-slate-500">5-Yr Avg Actual</span>
              <span className="font-mono-num text-sm font-semibold text-slate-900">
                {formatMetricValue(kpi.fiveYearAvgActual, activeDataset.unit)}
              </span>
            </div>
            {kpi.firstEstLabel && (
              <>
                <div className="h-4 w-px bg-slate-200" aria-hidden="true" />
                <div className="flex items-baseline gap-2">
                  <span className="text-xs text-slate-500">vs {kpi.firstEstLabel}</span>
                  <span
                    className={`font-mono-num text-sm font-semibold ${
                      (kpi.vsFirstEstPct ?? 0) >= 0 ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {formatSignedPct(kpi.vsFirstEstPct)}
                  </span>
                </div>
              </>
            )}
            {kpi.lastEstLabel && (
              <>
                <div className="h-4 w-px bg-slate-200" aria-hidden="true" />
                <div className="flex items-baseline gap-2">
                  <span className="text-xs text-slate-500">vs {kpi.lastEstLabel}</span>
                  <span
                    className={`font-mono-num text-sm font-semibold ${
                      (kpi.vsLastEstPct ?? 0) >= 0 ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {formatSignedPct(kpi.vsLastEstPct)}
                  </span>
                </div>
              </>
            )}
          </div>
        )}
      </section>

      {/* Main Unobstructed 3D / 2D Chart Stage */}
      <main className="relative min-h-0 flex-1">
        {dimension === '3d' ? (
          <Chart3DCanvas
            ref={chart3DRef}
            datasets={chartedDatasets}
            visibleSeriesIds={visibleSeriesIds}
            geometryStyle={geometryStyle}
            stageTheme={stageTheme}
            showValueLabels={showValueLabels}
            chartTitle={resolvedAnnotations.title}
            showTitle={annotations.showTitle}
            horizontalCaption={resolvedAnnotations.horizontalCaption}
            verticalCaption={resolvedAnnotations.verticalCaption}
            showLegend={annotations.showLegend}
            sizeScale={annotations.sizeScale}
            textColor={annotations.textColor || undefined}
            yMin={annotations.yMin}
            yMax={annotations.yMax}
            yStep={annotations.yStep}
            captionDragEnabled={annotations.captionDragEnabled ?? true}
            horizontalCaptionOffset={annotations.horizontalCaptionOffset3D}
            verticalCaptionOffset={annotations.verticalCaptionOffset3D}
            onCaptionOffsetChange={(kind, offset) =>
              handleUpdateAnnotations(
                kind === 'horizontal'
                  ? { horizontalCaptionOffset3D: offset }
                  : { verticalCaptionOffset3D: offset },
              )
            }
          />
        ) : (
          <Chart2DCanvas
            ref={chart2DRef}
            datasets={chartedDatasets}
            visibleSeriesIds={visibleSeriesIds}
            chartStyle={chart2DStyle}
            stageTheme={stageTheme}
            showValueLabels={showValueLabels}
            chartTitle={resolvedAnnotations.title}
            showTitle={annotations.showTitle}
            horizontalCaption={resolvedAnnotations.horizontalCaption}
            verticalCaption={resolvedAnnotations.verticalCaption}
            showLegend={annotations.showLegend}
            sizeScale={annotations.sizeScale}
            textColor={annotations.textColor || undefined}
            yMin={annotations.yMin}
            yMax={annotations.yMax}
            yStep={annotations.yStep}
            captionDragEnabled={annotations.captionDragEnabled ?? true}
            horizontalCaptionOffset={annotations.horizontalCaptionOffset2D}
            verticalCaptionOffset={annotations.verticalCaptionOffset2D}
            onCaptionOffsetChange={(kind, offset) =>
              handleUpdateAnnotations(
                kind === 'horizontal'
                  ? { horizontalCaptionOffset2D: offset }
                  : { verticalCaptionOffset2D: offset },
              )
            }
          />
        )}

        <BottomControlDock
          collapsed={dockCollapsed}
          onToggleCollapse={() => setDockCollapsed((p) => !p)}
          datasets={datasets}
          activeDatasetId={activeDatasetId}
          onSelectDataset={handleSelectDataset}
          onUpdateDataset={handleUpdateDataset}
          viewMode={viewMode}
          compareMetric={compareMetric}
          onChangeCompareMetric={setCompareMetric}
          dimension={dimension}
          onChangeDimension={setDimension}
          geometryStyle={geometryStyle}
          onChangeGeometryStyle={setGeometryStyle}
          chart2DStyle={chart2DStyle}
          onChangeChart2DStyle={setChart2DStyle}
          onSelectCameraPreset={handleCameraPreset}
          visibleSeriesIds={visibleSeriesIds}
          onToggleSeries={handleToggleSeries}
          showValueLabels={showValueLabels}
          onToggleValueLabels={() => setShowValueLabels((p) => !p)}
          stageTheme={stageTheme}
          onToggleStageTheme={() => setStageTheme((p) => (p === 'daylight' ? 'slate' : 'daylight'))}
          annotations={annotations}
          resolvedAnnotations={resolvedAnnotations}
          onUpdateAnnotations={handleUpdateAnnotations}
        />
      </main>

      <DataSheetDrawer
        key={`${drawerOpen}-${drawerTab}`}
        open={drawerOpen}
        initialTab={drawerTab}
        onClose={() => setDrawerOpen(false)}
        datasets={datasets}
        activeDatasetId={activeDatasetId}
        onSelectDataset={handleSelectDataset}
        onUpdateDataset={handleUpdateDataset}
        onImportDatasets={handleImportDatasets}
        onRestoreSeed={handleRestoreSeed}
      />
    </div>
  );
}
