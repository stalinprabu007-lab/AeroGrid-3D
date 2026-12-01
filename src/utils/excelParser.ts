import * as XLSX from 'xlsx';
import { SERIES_PALETTE } from '../data/windFarmSeed';
import type { ChartDataset, ChartSeries } from '../types/chart';

export type CellValue = string | number | boolean | null | undefined;
export type CellGrid = CellValue[][];

export interface ParseResult {
  datasets: ChartDataset[];
  warnings: string[];
  error?: string;
}

function cleanStr(val: CellValue): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function toNumber(val: CellValue): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === 'string') {
    const cleaned = val.replace(/[%,$\s]/g, '').replace(/,/g, '');
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'series'
  );
}

function detectUnitFromHeader(headers: string[], title: string): { unit: string; metricType: 'generation' | 'plf' | 'custom' } {
  const joined = `${title} ${headers.join(' ')}`.toLowerCase();
  if (joined.includes('plf') || joined.includes('%')) {
    return { unit: '%', metricType: 'plf' };
  }
  if (joined.includes('gwh')) {
    return { unit: 'GWh', metricType: 'generation' };
  }
  if (joined.includes('mwh')) {
    return { unit: 'MWh', metricType: 'generation' };
  }
  if (joined.includes('m/s')) {
    return { unit: 'm/s', metricType: 'custom' };
  }
  if (joined.includes('mw')) {
    return { unit: 'MW', metricType: 'generation' };
  }
  return { unit: '', metricType: 'custom' };
}

/**
 * Parses a structured Wind-Farm style multi-table sheet (e.g., blocks anchored by "Site Name")
 * OR falls back to a standard flat tabular sheet.
 */
export function parseSheetGrid(grid: CellGrid, sheetName = 'Sheet1'): ParseResult {
  const warnings: string[] = [];
  if (!grid || grid.length === 0) {
    return { datasets: [], warnings, error: `Worksheet "${sheetName}" is empty.` };
  }

  // 1. Scan for "Site Name" anchors (supports 2x2 or stacked multi-table workbooks like the reference Excel)
  const anchors: Array<{ row: number; col: number }> = [];
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r] ?? [];
    for (let c = 0; c < row.length; c++) {
      if (cleanStr(row[c]).toLowerCase() === 'site name') {
        anchors.push({ row: r, col: c });
      }
    }
  }

  if (anchors.length > 0) {
    const datasets: ChartDataset[] = [];
    anchors.forEach((anchor, idx) => {
      const parsed = parseSiteBlock(grid, anchor.row, anchor.col, sheetName, idx);
      if (parsed) {
        datasets.push(parsed);
      } else {
        warnings.push(`Skipped incomplete "Site Name" table at row ${anchor.row + 1}, column ${anchor.col + 1}.`);
      }
    });

    if (datasets.length > 0) {
      return { datasets, warnings };
    }
  }

  // 2. Fall back to standard flat Excel / CSV table parsing
  const flatDataset = parseFlatTable(grid, sheetName);
  if (flatDataset) {
    return { datasets: [flatDataset], warnings };
  }

  return {
    datasets: [],
    warnings,
    error: `Could not find a valid numeric chart table in "${sheetName}". Include a category column (e.g. Year) followed by numeric data columns.`,
  };
}

function parseSiteBlock(
  grid: CellGrid,
  startRow: number,
  startCol: number,
  sheetName: string,
  index: number,
): ChartDataset | null {
  // Determine horizontal span of this block (stop before an empty gap or next block's "Site Name")
  let maxCol = startCol + 4;
  for (let c = startCol + 1; c < (grid[startRow]?.length ?? 0); c++) {
    const val = cleanStr(grid[startRow]?.[c]).toLowerCase();
    if (val === 'site name') {
      maxCol = c - 1;
      break;
    }
    if (c > startCol + 1 && val === '' && cleanStr(grid[startRow + 1]?.[c]) === '' && cleanStr(grid[startRow + 3]?.[c]) === '') {
      // check if this column is a separator before another block
      const nextVal = cleanStr(grid[startRow]?.[c + 1]).toLowerCase();
      if (nextVal === 'site name') {
        maxCol = c - 1;
        break;
      }
    }
    maxCol = Math.max(maxCol, c);
  }

  // Find non-empty site name in startRow to the right of startCol
  let siteName = '';
  for (let c = startCol + 1; c <= maxCol; c++) {
    const v = cleanStr(grid[startRow]?.[c]);
    if (v) {
      siteName = v;
      break;
    }
  }
  if (!siteName) siteName = `${sheetName} Site ${index + 1}`;

  // Look for Capacity row and Title row within next 3 rows
  let capacity = '';
  let title = '';
  let headerRowIdx = -1;

  for (let r = startRow + 1; r < Math.min(grid.length, startRow + 7); r++) {
    const firstCell = cleanStr(grid[r]?.[startCol]).toLowerCase();
    if (firstCell === 'capacity') {
      for (let c = startCol + 1; c <= maxCol; c++) {
        const v = cleanStr(grid[r]?.[c]);
        if (v) {
          capacity = v;
          break;
        }
      }
    } else if (firstCell === 'year' || firstCell === 'period' || firstCell === 'month') {
      headerRowIdx = r;
      break;
    } else {
      // Possibly merged title row across startCol..maxCol
      const rowTexts: string[] = [];
      for (let c = startCol; c <= maxCol; c++) {
        const v = cleanStr(grid[r]?.[c]);
        if (v) rowTexts.push(v);
      }
      if (rowTexts.length === 1 && !title) {
        title = rowTexts[0];
      }
    }
  }

  if (headerRowIdx === -1) return null;

  // Determine exact column count of the table from headerRowIdx and headerRowIdx + 1 (sub-headers like P75, P82.5, P90)
  const subHeaderRow = grid[headerRowIdx + 1] ?? [];
  const hasSubHeader = toNumber(subHeaderRow[startCol + 1]) === null && cleanStr(subHeaderRow[startCol]) === '';

  const colHeaders: string[] = [];
  let dataStartRow = hasSubHeader ? headerRowIdx + 2 : headerRowIdx + 1;

  // Find last valid column inside block
  let tableEndCol = startCol + 1;
  for (let c = startCol + 1; c <= maxCol; c++) {
    const topH = cleanStr(grid[headerRowIdx]?.[c]);
    const subH = hasSubHeader ? cleanStr(subHeaderRow[c]) : '';
    const sampleData = cleanStr(grid[dataStartRow]?.[c]);
    if (!topH && !subH && !sampleData) {
      break;
    }
    tableEndCol = c;
  }

  for (let c = startCol + 1; c <= tableEndCol; c++) {
    const topH = cleanStr(grid[headerRowIdx]?.[c]);
    const subH = hasSubHeader ? cleanStr(subHeaderRow[c]) : '';
    const label = subH || topH || `Series ${c - startCol}`;
    colHeaders.push(label.replace(/\s*\(GWh\)|\s*\(%\)/gi, '').trim() || label);
  }

  if (colHeaders.length === 0) return null;

  const categories: string[] = [];
  const seriesValues: number[][] = colHeaders.map(() => []);

  for (let r = dataStartRow; r < grid.length; r++) {
    const cat = cleanStr(grid[r]?.[startCol]);
    if (!cat || cat.toLowerCase() === 'site name') break;

    const rowNums: number[] = [];
    let hasNumeric = false;
    for (let i = 0; i < colHeaders.length; i++) {
      const n = toNumber(grid[r]?.[startCol + 1 + i]);
      if (n !== null) {
        hasNumeric = true;
        rowNums.push(n);
      } else {
        rowNums.push(0);
      }
    }

    if (!hasNumeric) break;
    categories.push(cat);
    rowNums.forEach((v, idx) => seriesValues[idx].push(v));
  }

  if (categories.length === 0) return null;

  const rawHeaderRowTexts = [];
  for (let c = startCol; c <= tableEndCol; c++) {
    rawHeaderRowTexts.push(cleanStr(grid[headerRowIdx]?.[c]));
    if (hasSubHeader) rawHeaderRowTexts.push(cleanStr(subHeaderRow[c]));
  }

  const { unit, metricType } = detectUnitFromHeader(rawHeaderRowTexts, title);

  const series: ChartSeries[] = colHeaders.map((label, i) => ({
    id: `${slugify(label)}-${i}`,
    label,
    color: SERIES_PALETTE[i % SERIES_PALETTE.length],
    values: seriesValues[i],
  }));

  return {
    id: `${slugify(siteName)}-${metricType}-${index}-${Date.now()}`,
    siteName,
    capacity: capacity || 'Custom Capacity',
    title: title || `${sheetName} Dataset ${index + 1}`,
    metricType,
    unit,
    categories,
    series,
    sourceLabel: `${sheetName} · Imported`,
  };
}

function parseFlatTable(grid: CellGrid, sheetName: string): ChartDataset | null {
  // Locate the first header row where the following row has a category cell + >= 1 numeric data column
  // Supports blank top-left header cells (e.g. "\tWind Speed (m/s)\n2006-07\t7.05")
  let headerIdx = -1;
  let startCol = 0;
  let hasHeaderRow = true;

  for (let r = 0; r < Math.min(grid.length - 1, 25); r++) {
    const row = grid[r] ?? [];
    const nextRow = grid[r + 1] ?? [];
    const maxLen = Math.max(row.length, nextRow.length);

    for (let catCol = 0; catCol < maxLen; catCol++) {
      const catCandidate = cleanStr(nextRow[catCol]);
      if (!catCandidate) continue;

      let numericFollowCount = 0;
      for (let c = catCol + 1; c < maxLen; c++) {
        if (cleanStr(row[c]) !== '' && toNumber(nextRow[c]) !== null) {
          numericFollowCount++;
        }
      }

      if (numericFollowCount >= 1) {
        headerIdx = r;
        startCol = catCol;
        break;
      }
    }

    if (headerIdx !== -1) break;
  }

  // Fallback for headerless pasted rows (e.g. "2006-07\t7.05\n2007-08\t6.78")
  if (headerIdx === -1) {
    for (let r = 0; r < Math.min(grid.length, 25); r++) {
      const row = grid[r] ?? [];
      for (let catCol = 0; catCol < row.length - 1; catCol++) {
        if (cleanStr(row[catCol]) !== '' && toNumber(row[catCol + 1]) !== null) {
          headerIdx = r;
          startCol = catCol;
          hasHeaderRow = false;
          break;
        }
      }
      if (headerIdx !== -1) break;
    }
  }

  if (headerIdx === -1) return null;

  const headerRow = grid[headerIdx] ?? [];
  const dataStartRow = hasHeaderRow ? headerIdx + 1 : headerIdx;
  const colIndices: number[] = [];
  const headers: string[] = [];
  const maxWidth = grid.reduce((m, r) => Math.max(m, r?.length ?? 0), 0);

  for (let c = startCol + 1; c < maxWidth; c++) {
    const h = hasHeaderRow ? cleanStr(headerRow[c]) : `Series ${c - startCol}`;
    if (!h) continue;
    let hasNum = false;
    for (let r = dataStartRow; r < grid.length; r++) {
      if (toNumber(grid[r]?.[c]) !== null) {
        hasNum = true;
        break;
      }
    }
    if (hasNum) {
      colIndices.push(c);
      headers.push(h);
    }
  }

  if (colIndices.length === 0) return null;

  const categories: string[] = [];
  const seriesValues: number[][] = headers.map(() => []);

  for (let r = dataStartRow; r < grid.length; r++) {
    const cat = cleanStr(grid[r]?.[startCol]);
    if (!cat) continue;
    let anyNum = false;
    const rowVals = colIndices.map((colIdx) => {
      const n = toNumber(grid[r]?.[colIdx]);
      if (n !== null) {
        anyNum = true;
        return n;
      }
      return 0;
    });
    if (!anyNum) continue;
    categories.push(cat);
    rowVals.forEach((v, idx) => seriesValues[idx].push(v));
  }

  if (categories.length === 0) return null;

  const { unit, metricType } = detectUnitFromHeader(headers, sheetName);

  const series: ChartSeries[] = headers.map((label, i) => ({
    id: `${slugify(label)}-${i}`,
    label,
    color: SERIES_PALETTE[i % SERIES_PALETTE.length],
    values: seriesValues[i],
  }));

  return {
    id: `${slugify(sheetName)}-${Date.now()}`,
    siteName: sheetName,
    capacity: `${categories.length} Periods`,
    title: headers.length === 1 ? headers[0] : `${sheetName} Performance`,
    metricType,
    unit,
    categories,
    series,
    sourceLabel: `${sheetName} · Imported`,
  };
}

export function parseWorkbookArrayBuffer(buffer: ArrayBuffer, fileName = 'workbook.xlsx'): ParseResult {
  try {
    const workbook = XLSX.read(buffer, { type: 'array' });
    const allDatasets: ChartDataset[] = [];
    const allWarnings: string[] = [];

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      const grid = XLSX.utils.sheet_to_json<CellValue[]>(sheet, { header: 1, defval: null });
      const res = parseSheetGrid(grid, sheetName);
      allDatasets.push(...res.datasets);
      allWarnings.push(...res.warnings);
    }

    if (allDatasets.length === 0) {
      return {
        datasets: [],
        warnings: allWarnings,
        error: `No valid chart tables found in "${fileName}". Ensure at least one category column and one numeric value column.`,
      };
    }

    return { datasets: allDatasets, warnings: allWarnings };
  } catch (err) {
    return {
      datasets: [],
      warnings: [],
      error: err instanceof Error ? err.message : 'Failed to read spreadsheet file.',
    };
  }
}

export function parseCsvString(csvText: string, fileName = 'data.csv'): ParseResult {
  try {
    const trimmed = csvText.replace(/^(?:\r?\n)+|(?:\r?\n)+$/g, '');
    if (!trimmed.trim()) {
      return { datasets: [], warnings: [], error: 'Pasted text or CSV file is empty.' };
    }
    const cleanName = fileName.replace(/\.[^.]+$/, '');
    if (trimmed.includes('\t')) {
      const grid: CellGrid = trimmed
        .split(/\r?\n/)
        .map((line) =>
          line.split('\t').map((cell) => {
            const unquoted = cell.trim().replace(/^"(.*)"$/, '$1');
            return unquoted;
          }),
        );
      return parseSheetGrid(grid, cleanName);
    }

    const workbook = XLSX.read(csvText, { type: 'string' });
    const firstSheet = workbook.SheetNames[0];
    if (!firstSheet) {
      return { datasets: [], warnings: [], error: 'CSV file is empty.' };
    }
    const grid = XLSX.utils.sheet_to_json<CellValue[]>(workbook.Sheets[firstSheet], {
      header: 1,
      defval: null,
    });
    return parseSheetGrid(grid, cleanName);
  } catch (err) {
    return {
      datasets: [],
      warnings: [],
      error: err instanceof Error ? err.message : 'Failed to parse CSV text.',
    };
  }
}

export function buildExcelWorkbookBlob(datasets: ChartDataset[]): Blob {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Combined Wind-Farm / Multi-Table Overview matching user reference layout
  const overviewRows: CellValue[][] = [];
  datasets.forEach((ds, idx) => {
    if (idx > 0) overviewRows.push([]);
    overviewRows.push(['Site Name', ds.siteName]);
    overviewRows.push(['Capacity', ds.capacity]);
    overviewRows.push([ds.title]);
    overviewRows.push(['Year', ...ds.series.map((s) => (ds.unit ? `${s.label} (${ds.unit})` : s.label))]);
    ds.categories.forEach((cat, rIdx) => {
      overviewRows.push([cat, ...ds.series.map((s) => s.values[rIdx] ?? 0)]);
    });
  });

  const overviewSheet = XLSX.utils.aoa_to_sheet(overviewRows);
  XLSX.utils.book_append_sheet(wb, overviewSheet, 'All Datasets');

  // Individual tabs per dataset
  datasets.forEach((ds, idx) => {
    const rows: CellValue[][] = [
      ['Site Name', ds.siteName],
      ['Capacity', ds.capacity],
      [ds.title],
      ['Year', ...ds.series.map((s) => (ds.unit ? `${s.label} (${ds.unit})` : s.label))],
      ...ds.categories.map((cat, rIdx) => [cat, ...ds.series.map((s) => s.values[rIdx] ?? 0)]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    const safeName = `${idx + 1}_${ds.siteName.split(',')[0].slice(0, 18)}_${ds.metricType}`.replace(
      /[\\/?*[\]:]/g,
      '',
    );
    XLSX.utils.book_append_sheet(wb, ws, safeName.slice(0, 31));
  });

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
