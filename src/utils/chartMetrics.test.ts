import test from 'node:test';
import assert from 'node:assert/strict';
import { WIND_FARM_SEED_DATASETS } from '../data/windFarmSeed';
import {
  applyLabelScaleToKeys,
  clampBarSizeScale,
  clampCaptionPosition2D,
  clampLabelScale,
  computeDatasetKPI,
  computeNiceAxisScale,
  computeSeriesMean,
  computeStackedAxisScale,
  computeZoomedAxisScale,
  formatAxisTick,
  formatSignedPct,
  hasAnyLabelCustomization,
  hasNonZeroCaptionOffset,
  makeValueLabelKey,
  resolveAxisScale,
  resolveChartAnnotations,
  sliceDatasetsByCategoryRange,
  toggleSelectedLabelKeys,
} from './chartMetrics';

test('seed datasets match exact reference values from wind farm tables', () => {
  assert.equal(WIND_FARM_SEED_DATASETS.length, 4);

  const hGen = WIND_FARM_SEED_DATASETS[0];
  assert.equal(hGen.siteName, 'Hanumanthappa, Karnataka');
  assert.equal(hGen.capacity, '33.6 MW');
  assert.equal(hGen.unit, 'GWh');
  assert.deepEqual(hGen.series[0].values, [4.19, 4.26, 4.23, 4.39, 4.93]);
  assert.deepEqual(hGen.series[1].values, [4.49, 4.61, 4.45, 4.46, 5.26]);

  const bPlf = WIND_FARM_SEED_DATASETS[3];
  assert.equal(bPlf.siteName, 'Beluguppa, Andhra Pradesh');
  assert.equal(bPlf.capacity, '5.4 MW');
  assert.equal(bPlf.unit, '%');
  assert.deepEqual(bPlf.series[0].values, [17.66, 18.63, 22.14, 20.56, 21.82]);
  assert.deepEqual(bPlf.series[3].values, [17.31, 17.49, 20.17, 18.99, 20.27]);
});

test('computeDatasetKPI calculates 5-year average, latest actual, and P75/P90 variance', () => {
  const kpi = computeDatasetKPI(WIND_FARM_SEED_DATASETS[0]);
  assert.equal(kpi.latestCategory, '2025-26');
  assert.equal(kpi.latestActual, 4.93);
  assert.ok(Math.abs(kpi.fiveYearAvgActual - 4.4) < 0.001);
  // 4.93 vs 5.26 => -6.2737%
  assert.ok(kpi.vsFirstEstPct !== null && Math.abs(kpi.vsFirstEstPct - (-6.2738)) < 0.05);
  // 4.93 vs 4.63 => +6.479%
  assert.ok(kpi.vsLastEstPct !== null && Math.abs(kpi.vsLastEstPct - 6.479) < 0.05);
  assert.equal(kpi.peakValue, 5.26);
  assert.equal(kpi.peakCategory, '2025-26');
});

test('computeNiceAxisScale, computeStackedAxisScale, and computeZoomedAxisScale produce clean tick intervals', () => {
  const scaleGen = computeNiceAxisScale([WIND_FARM_SEED_DATASETS[0]]);
  assert.ok(scaleGen.max >= 5.26);
  assert.equal(scaleGen.min, 0);
  assert.equal(scaleGen.ticks[0], 0);
  assert.equal(scaleGen.ticks[scaleGen.ticks.length - 1], scaleGen.max);

  const scalePlf = computeNiceAxisScale([WIND_FARM_SEED_DATASETS[2]]);
  assert.ok(scalePlf.max >= 28.58);

  // Stacked sum for 2025-26: 4.93 + 5.26 + 4.99 + 4.63 = 19.81
  const stackedGen = computeStackedAxisScale([WIND_FARM_SEED_DATASETS[0]]);
  assert.ok(stackedGen.max >= 19.81);
  assert.equal(stackedGen.ticks[0], 0);

  // Zoomed scale for Beluguppa PLF (17.31..23.28) should have non-zero floor near 16
  const zoomedPlf = computeZoomedAxisScale([WIND_FARM_SEED_DATASETS[3]]);
  assert.ok(zoomedPlf.min >= 14 && zoomedPlf.min <= 17);
  assert.ok(zoomedPlf.max >= 23.5);
  assert.equal(zoomedPlf.ticks[0], zoomedPlf.min);
  assert.equal(zoomedPlf.ticks[zoomedPlf.ticks.length - 1], zoomedPlf.max);
});

test('resolveAxisScale honors custom vertical min, max, and step ranges', () => {
  const plf10to30 = resolveAxisScale([WIND_FARM_SEED_DATASETS[2]], undefined, 'nice', {
    yMin: '10',
    yMax: '30',
    yStep: '5',
  });
  assert.equal(plf10to30.min, 10);
  assert.equal(plf10to30.max, 30);
  assert.deepEqual(plf10to30.ticks, [10, 15, 20, 25, 30]);

  const windSpeedScale = resolveAxisScale([WIND_FARM_SEED_DATASETS[0]], undefined, 'zoomed', {
    yMin: '6.1',
    yMax: '7.2',
  });
  assert.equal(windSpeedScale.min, 6.1);
  assert.equal(windSpeedScale.max, 7.2);
  assert.equal(windSpeedScale.step, 0.1);
  assert.equal(formatAxisTick(windSpeedScale.ticks[0], windSpeedScale.step), '6.10');
  assert.equal(formatAxisTick(windSpeedScale.ticks[windSpeedScale.ticks.length - 1], windSpeedScale.step), '7.20');
});

test('sliceDatasetsByCategoryRange filters horizontal X-axis categories and values cleanly', () => {
  const sliced = sliceDatasetsByCategoryRange([WIND_FARM_SEED_DATASETS[0]], 1, 3);
  assert.deepEqual(sliced[0].categories, ['2022-23', '2023-24', '2024-25']);
  assert.deepEqual(sliced[0].series[0].values, [4.26, 4.23, 4.39]);
  assert.deepEqual(sliced[0].series[1].values, [4.61, 4.45, 4.46]);
});

test('resolveChartAnnotations supports automatic and manual captions and titles', () => {
  const baseSettings = {
    titleMode: 'auto' as const,
    manualTitle: '',
    showTitle: true,
    horizontalCaptionMode: 'auto' as const,
    manualHorizontalCaption: '',
    verticalCaptionMode: 'auto' as const,
    manualVerticalCaption: '',
    showLegend: true,
    sizeScale: 1,
  };

  const autoRes = resolveChartAnnotations(
    [WIND_FARM_SEED_DATASETS[3]],
    'single',
    'plf',
    baseSettings,
  );
  assert.match(autoRes.title, /Beluguppa/);
  assert.equal(autoRes.horizontalCaption, 'Fiscal Year');
  assert.equal(autoRes.verticalCaption, 'Plant Load Factor (PLF %)');

  const manualRes = resolveChartAnnotations(
    [WIND_FARM_SEED_DATASETS[3]],
    'single',
    'plf',
    {
      ...baseSettings,
      titleMode: 'manual',
      manualTitle: 'Custom PLF Report',
      horizontalCaptionMode: 'manual',
      manualHorizontalCaption: 'Operating FY',
      verticalCaptionMode: 'manual',
      manualVerticalCaption: 'Net vs Gross PLF (%)',
    },
  );
  assert.equal(manualRes.title, 'Custom PLF Report');
  assert.equal(manualRes.horizontalCaption, 'Operating FY');
  assert.equal(manualRes.verticalCaption, 'Net vs Gross PLF (%)');

  const customWithUnitRes = resolveChartAnnotations(
    [
      {
        id: 'wind-speed-1',
        siteName: 'Pasted Sheet',
        capacity: '20 Periods',
        title: 'LT Corrected Wind Speed (m/s)',
        metricType: 'custom',
        unit: 'm/s',
        categories: ['2006-07', '2007-08'],
        series: [{ id: 's1', label: 'LT Corrected Wind Speed (m/s)', color: '#0284C7', values: [7.05, 6.78] }],
      },
    ],
    'single',
    'generation',
    baseSettings,
  );
  assert.equal(customWithUnitRes.verticalCaption, 'LT Corrected Wind Speed (m/s)');
});

test('formatSignedPct formats positive and negative percentages cleanly', () => {
  assert.equal(formatSignedPct(6.48), '+6.5%');
  assert.equal(formatSignedPct(-6.27), '-6.3%');
  assert.equal(formatSignedPct(null), '—');
});

test('computeSeriesMean computes arithmetic mean of valid series values', () => {
  const mean = computeSeriesMean([7.2, 7.08, 6.53, 6.95, 6.75, 6.9, 6.73, 6.74, 6.7, 6.53, 6.82]);
  assert.ok(mean !== null && Math.abs(mean - 74.93 / 11) < 1e-6);
  assert.equal(computeSeriesMean([]), null);
});

test('clampCaptionPosition2D clamps dragged positions inside chart bounds and detects offsets', () => {
  const bounds = { minX: 20, maxX: 1260, minY: 20, maxY: 560 };
  const normal = clampCaptionPosition2D(640, 500, { x: 120, y: -80 }, bounds);
  assert.equal(normal.x, 760);
  assert.equal(normal.y, 420);
  assert.deepEqual(normal.offset, { x: 120, y: -80 });

  const clamped = clampCaptionPosition2D(36, 260, { x: -100, y: 500 }, bounds);
  assert.equal(clamped.x, 20);
  assert.equal(clamped.y, 560);
  assert.deepEqual(clamped.offset, { x: -16, y: 300 });

  assert.equal(hasNonZeroCaptionOffset(undefined), false);
  assert.equal(hasNonZeroCaptionOffset({ x: 0, y: 0, z: 0 }), false);
  assert.equal(hasNonZeroCaptionOffset({ x: 12, y: 0 }), true);
  assert.equal(hasNonZeroCaptionOffset({ x: 0, y: 0, z: -0.4 }), true);
});

test('value label key, single/multiple selection, resizing, and bar size clamping work cleanly', () => {
  const k1 = makeValueLabelKey('ds1', '2021-22', 'actual');
  const k2 = makeValueLabelKey('ds1', '2022-23', 'actual');
  assert.equal(k1, 'ds1::2021-22::actual');

  // Single selection replaces current selection
  assert.deepEqual(toggleSelectedLabelKeys([k1], k2, 'single', false), [k2]);
  // Multiple mode (or Shift+click) toggles membership
  assert.deepEqual(toggleSelectedLabelKeys([k1], k2, 'multiple', false), [k1, k2]);
  assert.deepEqual(toggleSelectedLabelKeys([k1, k2], k1, 'multiple', false), [k2]);
  assert.deepEqual(toggleSelectedLabelKeys([k1], k2, 'single', true), [k1, k2]);

  const updated = applyLabelScaleToKeys({}, [k1, k2], 1.45);
  assert.equal(updated[k1].sizeScale, 1.45);
  assert.equal(updated[k2].sizeScale, 1.45);
  assert.equal(hasAnyLabelCustomization(1, updated), true);
  assert.equal(hasAnyLabelCustomization(1, {}), false);
  assert.equal(clampLabelScale(3), 1.8);
  assert.equal(clampBarSizeScale(0.1), 0.45);
  assert.equal(clampBarSizeScale(2.5), 1.65);
});
