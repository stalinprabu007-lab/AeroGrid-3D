import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExcelWorkbookBlob,
  parseCsvString,
  parseSheetGrid,
  parseWorkbookArrayBuffer,
  type CellGrid,
} from './excelParser';
import { WIND_FARM_SEED_DATASETS } from '../data/windFarmSeed';

test('parseSheetGrid extracts 2x2 side-by-side wind farm multi-table Excel layout', () => {
  const grid: CellGrid = [
    ['Site Name', 'Hanumanthappa, Karnataka', null, null, null, null, 'Site Name', 'Beluguppa, Andhra Pradesh', null, null, null],
    ['Capacity', '33.6 MW', null, null, null, null, 'Capacity', '5.4 MW', null, null, null],
    ['Actual WF Gen. Vs Estimated WF Gen.', null, null, null, null, null, 'Actual WF Gen. Vs Estimated WF Gen.', null, null, null, null],
    ['Year', 'Actual WF Gen. Avg (GWh)', 'Estimated AEP GWh', null, null, null, 'Year', 'Actual WF Gen. Avg (GWh)', 'Estimated AEP GWh', null, null],
    [null, null, 'P75', 'P82.5', 'P90', null, null, null, 'P75', 'P82.5', 'P90'],
    ['2021-22', 4.19, 4.49, 4.25, 3.93, null, '2021-22', 3.25, 3.68, 3.47, 3.18],
    ['2022-23', 4.26, 4.61, 4.36, 4.02, null, '2022-23', 3.43, 3.73, 3.51, 3.22],
    [],
    ['Site Name', 'Hanumanthappa, Karnataka', null, null, null, null, 'Site Name', 'Beluguppa, Andhra Pradesh', null, null, null],
    ['Capacity', '33.6 MW', null, null, null, null, 'Capacity', '5.4 MW', null, null, null],
    ['Actual WF PLF. Vs Estimated WF PLF', null, null, null, null, null, 'Actual WF PLF. Vs Estimated WF PLF', null, null, null, null],
    ['Year', 'Actual WF PLF (%)', 'Estimated PLF', null, null, null, 'Year', 'Actual WF PLF (%)', 'Estimated PLF', null, null],
    [null, null, 'P75 (%)', 'P82.5 (%)', 'P90 (%)', null, null, null, 'P75 (%)', 'P82.5 (%)', 'P90 (%)'],
    ['2021-22', 22.8, 24.42, 23.11, 21.35, null, '2021-22', 17.66, 20.0, 18.85, 17.31],
  ];

  const res = parseSheetGrid(grid, 'WindFarms');
  assert.equal(res.error, undefined);
  assert.equal(res.datasets.length, 4);
  assert.equal(res.datasets[0].siteName, 'Hanumanthappa, Karnataka');
  assert.equal(res.datasets[0].unit, 'GWh');
  assert.deepEqual(res.datasets[0].series.map((s) => s.label), [
    'Actual WF Gen. Avg',
    'P75',
    'P82.5',
    'P90',
  ]);
  assert.equal(res.datasets[1].siteName, 'Beluguppa, Andhra Pradesh');
  assert.equal(res.datasets[2].unit, '%');
  assert.deepEqual(res.datasets[3].series[0].values, [17.66]);
});

test('parseCsvString parses standard flat CSV tables', () => {
  const csv = `Year,Actual Output,Target Output,Lower Bound\n2023-24,12.4,13.0,11.5\n2024-25,14.2,14.0,12.8`;
  const res = parseCsvString(csv, 'Solar_Test.csv');
  assert.equal(res.error, undefined);
  assert.equal(res.datasets.length, 1);
  assert.deepEqual(res.datasets[0].categories, ['2023-24', '2024-25']);
  assert.equal(res.datasets[0].series.length, 3);
  assert.deepEqual(res.datasets[0].series[0].values, [12.4, 14.2]);
});

test('parseSheetGrid returns clean error on empty or non-numeric grids', () => {
  const emptyRes = parseSheetGrid([], 'Empty');
  assert.ok(emptyRes.error);
  const textOnly = parseSheetGrid([['Name', 'Region'], ['Alpha', 'South']], 'TextOnly');
  assert.ok(textOnly.error);
});

test('buildExcelWorkbookBlob round-trips back through parseWorkbookArrayBuffer', async () => {
  const blob = buildExcelWorkbookBlob(WIND_FARM_SEED_DATASETS);
  const buffer = await blob.arrayBuffer();
  const parsed = parseWorkbookArrayBuffer(buffer, 'roundtrip.xlsx');
  assert.equal(parsed.error, undefined);
  assert.ok(parsed.datasets.length >= 4);
  assert.equal(parsed.datasets[0].siteName, 'Hanumanthappa, Karnataka');
  assert.deepEqual(parsed.datasets[0].series[0].values, [4.19, 4.26, 4.23, 4.39, 4.93]);
});

test('parseCsvString parses pasted Excel TSV even when top-left header cell is blank', () => {
  const tsv = `\tLT Corrected Wind Speed (m/s)\n2006-07\t7.05\n2007-08\t6.78\n2008-09\t6.76\n2009-10\t6.96`;
  const res = parseCsvString(tsv, 'Pasted Sheet');
  assert.equal(res.error, undefined);
  assert.equal(res.datasets.length, 1);
  assert.equal(res.datasets[0].unit, 'm/s');
  assert.deepEqual(res.datasets[0].categories, ['2006-07', '2007-08', '2008-09', '2009-10']);
  assert.equal(res.datasets[0].series[0].label, 'LT Corrected Wind Speed (m/s)');
  assert.deepEqual(res.datasets[0].series[0].values, [7.05, 6.78, 6.76, 6.96]);
});
