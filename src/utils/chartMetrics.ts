import type {
  CaptionOffset2D,
  CaptionOffset3D,
  ChartAnnotationSettings,
  ChartDataset,
  DatasetSummaryKPI,
  LabelSelectionMode,
  ValueLabelEdit,
  ViewMode,
} from '../types/chart';

export interface AxisScale {
  min: number;
  max: number;
  step: number;
  ticks: number[];
}

export interface ResolvedChartAnnotations {
  title: string;
  horizontalCaption: string;
  verticalCaption: string;
  autoTitle: string;
  autoHorizontalCaption: string;
  autoVerticalCaption: string;
}

export function computeNiceAxisScale(datasets: ChartDataset[], visibleSeriesIds?: Set<string>): AxisScale {
  let maxVal = 0;

  for (const ds of datasets) {
    for (const s of ds.series) {
      if (visibleSeriesIds && visibleSeriesIds.size > 0 && !visibleSeriesIds.has(s.id)) {
        continue;
      }
      for (const v of s.values) {
        if (Number.isFinite(v) && v > maxVal) {
          maxVal = v;
        }
      }
    }
  }

  if (maxVal <= 0) {
    return { min: 0, max: 10, step: 2, ticks: [0, 2, 4, 6, 8, 10] };
  }

  const targetTicks = 5;
  const rawStep = (maxVal * 1.12) / targetTicks;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;

  let niceNormalized: number;
  if (normalized <= 1) niceNormalized = 1;
  else if (normalized <= 2) niceNormalized = 2;
  else if (normalized <= 2.5) niceNormalized = 2.5;
  else if (normalized <= 5) niceNormalized = 5;
  else niceNormalized = 10;

  const step = niceNormalized * magnitude;
  const niceMax = Math.ceil((maxVal * 1.05) / step) * step;

  const ticks: number[] = [];
  const count = Math.round(niceMax / step);
  for (let i = 0; i <= count; i++) {
    ticks.push(Number((i * step).toFixed(4)));
  }

  return {
    min: 0,
    max: Number(niceMax.toFixed(4)),
    step: Number(step.toFixed(4)),
    ticks,
  };
}

export function computeZoomedAxisScale(
  datasets: ChartDataset[],
  visibleSeriesIds?: Set<string>,
): AxisScale {
  let minVal = Infinity;
  let maxVal = -Infinity;

  for (const ds of datasets) {
    for (const s of ds.series) {
      if (visibleSeriesIds && visibleSeriesIds.size > 0 && !visibleSeriesIds.has(s.id)) {
        continue;
      }
      for (const v of s.values) {
        if (Number.isFinite(v)) {
          if (v < minVal) minVal = v;
          if (v > maxVal) maxVal = v;
        }
      }
    }
  }

  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
    return { min: 0, max: 10, step: 2, ticks: [0, 2, 4, 6, 8, 10] };
  }

  if (minVal === maxVal) {
    const pad = Math.max(1, Math.abs(maxVal) * 0.15);
    minVal -= pad;
    maxVal += pad;
  }

  const span = maxVal - minVal;
  const paddedSpan = span * 1.35;
  const rawStep = paddedSpan / 5;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;

  let niceNormalized: number;
  if (normalized <= 1) niceNormalized = 1;
  else if (normalized <= 2) niceNormalized = 2;
  else if (normalized <= 2.5) niceNormalized = 2.5;
  else if (normalized <= 5) niceNormalized = 5;
  else niceNormalized = 10;

  const step = niceNormalized * magnitude;
  let niceMin = Math.floor((minVal - span * 0.18) / step) * step;
  if (minVal >= 0 && niceMin < 0) niceMin = 0;
  const niceMax = Math.ceil((maxVal + span * 0.18) / step) * step;

  const ticks: number[] = [];
  const count = Math.max(2, Math.round((niceMax - niceMin) / step));
  for (let i = 0; i <= count; i++) {
    ticks.push(Number((niceMin + i * step).toFixed(4)));
  }

  return {
    min: Number(niceMin.toFixed(4)),
    max: Number((niceMin + count * step).toFixed(4)),
    step: Number(step.toFixed(4)),
    ticks,
  };
}

export function computeStackedAxisScale(
  datasets: ChartDataset[],
  visibleSeriesIds?: Set<string>,
): AxisScale {
  let maxSum = 0;

  for (const ds of datasets) {
    const activeSeries = ds.series.filter((s) =>
      visibleSeriesIds && visibleSeriesIds.size > 0 ? visibleSeriesIds.has(s.id) : true,
    );
    for (let cIdx = 0; cIdx < ds.categories.length; cIdx++) {
      let colSum = 0;
      for (const s of activeSeries) {
        const v = s.values[cIdx] ?? 0;
        if (Number.isFinite(v) && v > 0) colSum += v;
      }
      if (colSum > maxSum) maxSum = colSum;
    }
  }

  if (maxSum <= 0) {
    return { min: 0, max: 10, step: 2, ticks: [0, 2, 4, 6, 8, 10] };
  }

  const targetTicks = 5;
  const rawStep = (maxSum * 1.12) / targetTicks;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;

  let niceNormalized: number;
  if (normalized <= 1) niceNormalized = 1;
  else if (normalized <= 2) niceNormalized = 2;
  else if (normalized <= 2.5) niceNormalized = 2.5;
  else if (normalized <= 5) niceNormalized = 5;
  else niceNormalized = 10;

  const step = niceNormalized * magnitude;
  const niceMax = Math.ceil((maxSum * 1.05) / step) * step;

  const ticks: number[] = [];
  const count = Math.round(niceMax / step);
  for (let i = 0; i <= count; i++) {
    ticks.push(Number((i * step).toFixed(4)));
  }

  return {
    min: 0,
    max: Number(niceMax.toFixed(4)),
    step: Number(step.toFixed(4)),
    ticks,
  };
}

export function parseOptionalNumber(raw?: string | number | null): number | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function resolveAxisScale(
  datasets: ChartDataset[],
  visibleSeriesIds?: Set<string>,
  mode: 'nice' | 'zoomed' | 'stacked' = 'nice',
  custom?: { yMin?: string; yMax?: string; yStep?: string },
): AxisScale {
  const base =
    mode === 'stacked'
      ? computeStackedAxisScale(datasets, visibleSeriesIds)
      : mode === 'zoomed'
        ? computeZoomedAxisScale(datasets, visibleSeriesIds)
        : computeNiceAxisScale(datasets, visibleSeriesIds);

  const customMin = parseOptionalNumber(custom?.yMin);
  const customMax = parseOptionalNumber(custom?.yMax);
  const customStep = parseOptionalNumber(custom?.yStep);

  if (customMin === null && customMax === null && (customStep === null || customStep <= 0)) {
    return base;
  }

  const min = customMin ?? base.min;
  let max = customMax ?? base.max;
  if (max <= min) {
    const fallbackSpan = Math.max(1, base.max - base.min || 10);
    max = min + fallbackSpan;
  }

  const span = max - min;
  let step: number;

  if (customStep !== null && customStep > 0) {
    step = customStep;
    while (span / step > 36) {
      step *= 2;
    }
  } else {
    const mag = Math.pow(10, Math.floor(Math.log10(span)));
    const tenth = mag / 10;
    const tenthCount = span / tenth;
    if (tenth > 0 && tenthCount <= 12 && Math.abs(tenthCount - Math.round(tenthCount)) < 1e-4) {
      step = tenth;
    } else {
      const rawStep = span / 5;
      const stepMag = Math.pow(10, Math.floor(Math.log10(rawStep)));
      const norm = rawStep / stepMag;
      let niceNorm: number;
      if (norm <= 1) niceNorm = 1;
      else if (norm <= 2) niceNorm = 2;
      else if (norm <= 2.5) niceNorm = 2.5;
      else if (norm <= 5) niceNorm = 5;
      else niceNorm = 10;
      step = niceNorm * stepMag;
    }
  }

  const ticks: number[] = [];
  const maxIter = 40;
  for (let i = 0; i <= maxIter; i++) {
    const val = Number((min + i * step).toFixed(4));
    if (val > max + step * 0.002) break;
    ticks.push(val);
  }
  if (ticks.length < 2 || ticks[ticks.length - 1] < max - step * 0.05) {
    ticks.push(Number(max.toFixed(4)));
  }

  return {
    min: Number(min.toFixed(4)),
    max: Number(max.toFixed(4)),
    step: Number(step.toFixed(4)),
    ticks,
  };
}

export function formatAxisTick(val: number, step?: number): string {
  if (Math.abs(val) >= 100 && (!step || step >= 1)) return val.toFixed(0);
  if (step !== undefined && step > 0 && step < 1) {
    return val.toFixed(2);
  }
  if (Number.isInteger(val)) return String(val);
  return val.toFixed(1);
}

export function sliceDatasetsByCategoryRange(
  datasets: ChartDataset[],
  startIndex?: number | null,
  endIndex?: number | null,
): ChartDataset[] {
  if (startIndex == null && endIndex == null) return datasets;
  return datasets.map((ds) => {
    const len = ds.categories.length;
    if (len === 0) return ds;
    const start = Math.max(0, Math.min(len - 1, startIndex ?? 0));
    const end = Math.max(start, Math.min(len - 1, endIndex ?? len - 1));
    if (start === 0 && end === len - 1) return ds;
    return {
      ...ds,
      categories: ds.categories.slice(start, end + 1),
      series: ds.series.map((s) => ({
        ...s,
        values: s.values.slice(start, end + 1),
      })),
    };
  });
}

export function resolveChartAnnotations(
  datasets: ChartDataset[],
  viewMode: ViewMode,
  compareMetric: 'generation' | 'plf',
  settings: ChartAnnotationSettings,
  options: { swapAxes?: boolean } = {},
): ResolvedChartAnnotations {
  const primary = datasets[0];
  if (!primary) {
    return {
      title: 'Wind Farm Performance Chart',
      horizontalCaption: 'Category',
      verticalCaption: 'Value',
      autoTitle: 'Wind Farm Performance Chart',
      autoHorizontalCaption: 'Category',
      autoVerticalCaption: 'Value',
    };
  }

  const autoTitle =
    viewMode === 'compare' && datasets.length >= 2
      ? `${datasets[0].siteName.split(',')[0]} vs ${datasets[1].siteName.split(',')[0]} — ${
          compareMetric === 'plf'
            ? 'Actual WF PLF vs Estimated PLF (%)'
            : 'Actual WF Gen vs Estimated AEP (GWh)'
        }`
      : `${primary.siteName} (${primary.capacity}) — ${primary.title}`;

  const looksLikeFiscalYear = primary.categories.some((c) =>
    /^(fy|20\d{2}|19\d{2})/i.test(c.trim()),
  );
  const baseHorizontal = looksLikeFiscalYear ? 'Fiscal Year' : 'Category';

  let baseVertical: string;
  if (primary.metricType === 'plf') {
    baseVertical = 'Plant Load Factor (PLF %)';
  } else if (primary.metricType === 'generation') {
    baseVertical = `Wind Farm Generation (${primary.unit || 'GWh'})`;
  } else {
    const unitTrimmed = primary.unit.trim();
    const titleLower = primary.title.toLowerCase();
    const unitLower = unitTrimmed.toLowerCase();
    const alreadyHasUnit =
      unitTrimmed.length > 0 &&
      (unitTrimmed.length >= 2 ? titleLower.includes(unitLower) : titleLower.includes(`(${unitLower})`));
    baseVertical = unitTrimmed && !alreadyHasUnit ? `${primary.title} (${unitTrimmed})` : primary.title;
  }

  const autoHorizontalCaption = options.swapAxes ? baseVertical : baseHorizontal;
  const autoVerticalCaption = options.swapAxes ? baseHorizontal : baseVertical;

  return {
    autoTitle,
    autoHorizontalCaption,
    autoVerticalCaption,
    title:
      settings.titleMode === 'manual' && settings.manualTitle.trim().length > 0
        ? settings.manualTitle
        : autoTitle,
    horizontalCaption:
      settings.horizontalCaptionMode === 'manual' &&
      settings.manualHorizontalCaption.trim().length > 0
        ? settings.manualHorizontalCaption
        : autoHorizontalCaption,
    verticalCaption:
      settings.verticalCaptionMode === 'manual' && settings.manualVerticalCaption.trim().length > 0
        ? settings.manualVerticalCaption
        : autoVerticalCaption,
  };
}

export function computeDatasetKPI(dataset: ChartDataset): DatasetSummaryKPI {
  const catCount = dataset.categories.length;
  const primarySeries = dataset.series[0];
  const firstEstSeries = dataset.series[1];
  const lastEstSeries = dataset.series[dataset.series.length - 1];

  const latestIdx = Math.max(0, catCount - 1);
  const latestCategory = dataset.categories[latestIdx] ?? '—';
  const latestActual = primarySeries?.values[latestIdx] ?? 0;

  const validValues = (primarySeries?.values ?? []).filter((v) => Number.isFinite(v));
  const fiveYearAvgActual =
    validValues.length > 0
      ? validValues.reduce((acc, v) => acc + v, 0) / validValues.length
      : 0;

  const firstEstLatest = firstEstSeries?.values[latestIdx];
  const vsFirstEstPct =
    firstEstSeries && Number.isFinite(firstEstLatest) && firstEstLatest !== 0
      ? ((latestActual - firstEstLatest) / firstEstLatest) * 100
      : null;

  const lastEstLatest = lastEstSeries?.values[latestIdx];
  const vsLastEstPct =
    lastEstSeries &&
    lastEstSeries !== primarySeries &&
    Number.isFinite(lastEstLatest) &&
    lastEstLatest !== 0
      ? ((latestActual - lastEstLatest) / lastEstLatest) * 100
      : null;

  let peakValue = -Infinity;
  let peakCategory = '—';
  let peakSeriesLabel = '—';

  for (const s of dataset.series) {
    s.values.forEach((v, idx) => {
      if (Number.isFinite(v) && v > peakValue) {
        peakValue = v;
        peakCategory = dataset.categories[idx] ?? '—';
        peakSeriesLabel = s.label;
      }
    });
  }

  if (peakValue === -Infinity) peakValue = 0;

  return {
    latestCategory,
    latestActual,
    fiveYearAvgActual,
    vsFirstEstPct,
    firstEstLabel: firstEstSeries?.label ?? null,
    vsLastEstPct,
    lastEstLabel: lastEstSeries && lastEstSeries !== primarySeries ? lastEstSeries.label : null,
    peakValue,
    peakCategory,
    peakSeriesLabel,
  };
}

export function computeSeriesMean(values: number[]): number | null {
  const valid = values.filter((v) => Number.isFinite(v));
  if (valid.length === 0) return null;
  return valid.reduce((acc, v) => acc + v, 0) / valid.length;
}

export function clampCaptionPosition2D(
  baseX: number,
  baseY: number,
  offset: CaptionOffset2D | undefined,
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
): { x: number; y: number; offset: CaptionOffset2D } {
  const dx = offset && Number.isFinite(offset.x) ? offset.x : 0;
  const dy = offset && Number.isFinite(offset.y) ? offset.y : 0;
  const clampedX = Math.max(bounds.minX, Math.min(bounds.maxX, baseX + dx));
  const clampedY = Math.max(bounds.minY, Math.min(bounds.maxY, baseY + dy));
  return {
    x: Number(clampedX.toFixed(2)),
    y: Number(clampedY.toFixed(2)),
    offset: {
      x: Number((clampedX - baseX).toFixed(2)),
      y: Number((clampedY - baseY).toFixed(2)),
    },
  };
}

export function hasNonZeroCaptionOffset(offset?: { x?: number; y?: number; z?: number }): boolean {
  if (!offset) return false;
  return (
    Math.abs(offset.x ?? 0) > 0.01 ||
    Math.abs(offset.y ?? 0) > 0.01 ||
    Math.abs(offset.z ?? 0) > 0.01
  );
}

export function makeValueLabelKey(datasetId: string, category: string, seriesId: string): string {
  return `${datasetId}::${category}::${seriesId}`;
}

export function toggleSelectedLabelKeys(
  current: string[],
  key: string,
  mode: LabelSelectionMode,
  shiftKey = false,
): string[] {
  if (mode === 'multiple' || shiftKey) {
    return current.includes(key) ? current.filter((k) => k !== key) : [...current, key];
  }
  return [key];
}

export function clampLabelScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Number(Math.min(1.8, Math.max(0.65, scale)).toFixed(2));
}

export function clampBarSizeScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Number(Math.min(1.65, Math.max(0.45, scale)).toFixed(2));
}

export function applyLabelScaleToKeys(
  edits: Record<string, ValueLabelEdit>,
  keys: string[],
  nextScale: number,
): Record<string, ValueLabelEdit> {
  const clamped = clampLabelScale(nextScale);
  const next = { ...edits };
  for (const key of keys) {
    next[key] = { ...next[key], sizeScale: clamped };
  }
  return next;
}

export function hasAnyLabelCustomization(
  labelSizeScale?: number,
  labelEdits?: Record<string, ValueLabelEdit>,
): boolean {
  if (labelSizeScale !== undefined && Math.abs(labelSizeScale - 1) > 0.01) {
    return true;
  }
  if (!labelEdits) return false;
  return Object.values(labelEdits).some(
    (edit) =>
      (edit.text !== undefined && edit.text.trim().length > 0) ||
      (edit.sizeScale !== undefined && Math.abs(edit.sizeScale - 1) > 0.01) ||
      hasNonZeroCaptionOffset(edit.offset2D) ||
      hasNonZeroCaptionOffset(edit.offset3D),
  );
}

export function formatMetricValue(value: number, unit: string): string {
  if (!Number.isFinite(value)) return '—';
  const formatted = Math.abs(value) >= 100 ? value.toFixed(1) : value.toFixed(2);
  return unit ? `${formatted} ${unit}` : formatted;
}

export function formatSignedPct(pct: number | null): string {
  if (pct === null || !Number.isFinite(pct)) return '—';
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(1)}%`;
}
