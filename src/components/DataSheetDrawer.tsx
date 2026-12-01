import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  X,
  Upload,
  Download,
  Plus,
  Trash2,
  RotateCcw,
  FileSpreadsheet,
  ClipboardPaste,
} from 'lucide-react';
import type { ChartDataset } from '../types/chart';
import {
  buildExcelWorkbookBlob,
  parseCsvString,
  parseWorkbookArrayBuffer,
} from '../utils/excelParser';

interface DataSheetDrawerProps {
  open: boolean;
  initialTab?: 'sheet' | 'import';
  onClose: () => void;
  datasets: ChartDataset[];
  activeDatasetId: string;
  onSelectDataset: (id: string) => void;
  onUpdateDataset: (updated: ChartDataset) => void;
  onImportDatasets: (imported: ChartDataset[]) => void;
  onRestoreSeed: () => void;
}

export function DataSheetDrawer({
  open,
  initialTab = 'sheet',
  onClose,
  datasets,
  activeDatasetId,
  onSelectDataset,
  onUpdateDataset,
  onImportDatasets,
  onRestoreSeed,
}: DataSheetDrawerProps) {
  const [tab, setTab] = useState<'sheet' | 'import'>(initialTab);
  const [dragOver, setDragOver] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const activeDataset = datasets.find((d) => d.id === activeDatasetId) ?? datasets[0];

  const handleFile = async (file: File) => {
    setImportError(null);
    setImportSuccess(null);
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    try {
      if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
        const text = await file.text();
        const res = parseCsvString(text, file.name);
        if (res.error || res.datasets.length === 0) {
          setImportError(res.error ?? 'No chartable numeric tables detected.');
          return;
        }
        onImportDatasets(res.datasets);
        setImportSuccess(null);
        setTab('sheet');
        onClose();
      } else {
        const buf = await file.arrayBuffer();
        const res = parseWorkbookArrayBuffer(buf, file.name);
        if (res.error || res.datasets.length === 0) {
          setImportError(res.error ?? 'No chartable numeric tables detected.');
          return;
        }
        onImportDatasets(res.datasets);
        setImportSuccess(null);
        setTab('sheet');
        onClose();
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Unable to read spreadsheet file.');
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) handleFile(f);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) handleFile(f);
  };

  const handlePasteImport = () => {
    setImportError(null);
    setImportSuccess(null);
    if (!pasteText.trim()) {
      setImportError('Paste CSV or tab-separated spreadsheet rows before importing.');
      return;
    }
    const res = parseCsvString(pasteText, 'Pasted Sheet');
    if (res.error || res.datasets.length === 0) {
      setImportError(res.error ?? 'Could not parse pasted rows.');
      return;
    }
    onImportDatasets(res.datasets);
    setImportSuccess(null);
    setPasteText('');
    setTab('sheet');
    onClose();
  };

  const handleDownloadWorkbook = () => {
    const blob = buildExcelWorkbookBlob(datasets);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wind-farm-3d-data.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCellChange = (seriesIdx: number, rowIdx: number, raw: string) => {
    if (!activeDataset) return;
    const num = Number(raw);
    if (!Number.isFinite(num)) return;
    const nextSeries = activeDataset.series.map((s, sI) =>
      sI === seriesIdx
        ? { ...s, values: s.values.map((v, rI) => (rI === rowIdx ? num : v)) }
        : s,
    );
    onUpdateDataset({ ...activeDataset, series: nextSeries });
  };

  const handleCategoryChange = (rowIdx: number, val: string) => {
    if (!activeDataset) return;
    const nextCats = activeDataset.categories.map((c, idx) => (idx === rowIdx ? val : c));
    onUpdateDataset({ ...activeDataset, categories: nextCats });
  };

  const handleAddRow = () => {
    if (!activeDataset) return;
    const nextLabel = `Row ${activeDataset.categories.length + 1}`;
    const nextCats = [...activeDataset.categories, nextLabel];
    const nextSeries = activeDataset.series.map((s) => ({
      ...s,
      values: [...s.values, s.values[s.values.length - 1] ?? 0],
    }));
    onUpdateDataset({ ...activeDataset, categories: nextCats, series: nextSeries });
  };

  const handleDeleteRow = (rowIdx: number) => {
    if (!activeDataset || activeDataset.categories.length <= 1) return;
    const nextCats = activeDataset.categories.filter((_, idx) => idx !== rowIdx);
    const nextSeries = activeDataset.series.map((s) => ({
      ...s,
      values: s.values.filter((_, idx) => idx !== rowIdx),
    }));
    onUpdateDataset({ ...activeDataset, categories: nextCats, series: nextSeries });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Excel Data Sheet and Import Workbench"
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/35"
    >
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <FileSpreadsheet className="h-5 w-5 text-sky-700" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Excel Data Workbench
              </h2>
              <p className="text-xs text-slate-500">
                Edit cells live or upload any .xlsx / .xls / .csv workbook
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Excel Data Workbench"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-navigation tabs */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-2.5">
          <div role="tablist" className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'sheet'}
              onClick={() => setTab('sheet')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === 'sheet'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Spreadsheet Editor
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'import'}
              onClick={() => setTab('import')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === 'import'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Upload / Paste Excel
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadWorkbook}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export .xlsx</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onRestoreSeed();
                setImportError(null);
                setImportSuccess('Restored original Wind Farm benchmark tables.');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Sample</span>
            </button>
          </div>
        </div>

        {/* Status Messages */}
        {(importError || importSuccess) && (
          <div className="px-6 pt-4">
            {importError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800"
              >
                {importError}
              </div>
            )}
            {importSuccess && (
              <div
                role="status"
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800"
              >
                {importSuccess}
              </div>
            )}
          </div>
        )}

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {tab === 'import' ? (
            <div className="space-y-6">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                className={`rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
                  dragOver
                    ? 'border-sky-600 bg-sky-50'
                    : 'border-slate-300 bg-slate-50 hover:border-slate-400'
                }`}
              >
                <Upload className="mx-auto h-8 w-8 text-slate-500" aria-hidden="true" />
                <h3 className="mt-3 text-sm font-semibold text-slate-900">
                  Drop an Excel (.xlsx, .xls) or CSV file here
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Supports multi-table Wind Farm workbooks (Site Name / Capacity / Year / P75–P90) as well as standard flat tables.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Choose Spreadsheet File</span>
                </button>
              </div>

              <div className="border-t border-slate-200 pt-5">
                <label
                  htmlFor="paste-csv-area"
                  className="flex items-center gap-2 text-xs font-semibold text-slate-800"
                >
                  <ClipboardPaste className="h-4 w-4 text-slate-500" aria-hidden="true" />
                  <span>Or paste cells directly from Excel / CSV</span>
                </label>
                <textarea
                  id="paste-csv-area"
                  rows={6}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={`Year\tActual (GWh)\tP75\tP82.5\tP90\n2021-22\t4.19\t4.49\t4.25\t3.93\n2022-23\t4.26\t4.61\t4.36\t4.02`}
                  className="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none"
                />
                <div className="mt-2.5 flex justify-end">
                  <button
                    type="button"
                    onClick={handlePasteImport}
                    className="rounded-lg bg-sky-700 px-4 py-2 text-xs font-medium text-white hover:bg-sky-800"
                  >
                    Generate 3D Chart from Pasted Data
                  </button>
                </div>
              </div>
            </div>
          ) : activeDataset ? (
            <div className="space-y-5">
              {/* Table Picker */}
              <div>
                <label
                  htmlFor="workbench-dataset-select"
                  className="block text-xs font-medium text-slate-500"
                >
                  Active Sheet Table
                </label>
                <select
                  id="workbench-dataset-select"
                  value={activeDataset.id}
                  onChange={(e) => onSelectDataset(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
                >
                  {datasets.map((ds) => (
                    <option key={ds.id} value={ds.id}>
                      {ds.siteName} ({ds.capacity}) — {ds.title}
                    </option>
                  ))}
                </select>
              </div>

              {/* Site Metadata Row */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="site-name-input"
                    className="block text-xs font-medium text-slate-500"
                  >
                    Site Name
                  </label>
                  <input
                    id="site-name-input"
                    type="text"
                    value={activeDataset.siteName}
                    onChange={(e) =>
                      onUpdateDataset({ ...activeDataset, siteName: e.target.value })
                    }
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="capacity-input"
                    className="block text-xs font-medium text-slate-500"
                  >
                    Capacity
                  </label>
                  <input
                    id="capacity-input"
                    type="text"
                    value={activeDataset.capacity}
                    onChange={(e) =>
                      onUpdateDataset({ ...activeDataset, capacity: e.target.value })
                    }
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="unit-input" className="block text-xs font-medium text-slate-500">
                    Unit
                  </label>
                  <input
                    id="unit-input"
                    type="text"
                    value={activeDataset.unit}
                    onChange={(e) => onUpdateDataset({ ...activeDataset, unit: e.target.value })}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Editable Spreadsheet Table */}
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                      <th className="px-3 py-2.5 font-semibold">Year / Category</th>
                      {activeDataset.series.map((s) => (
                        <th key={s.id} className="min-w-[108px] px-2 py-2 text-right font-semibold">
                          <div className="inline-flex items-center justify-end gap-1">
                            <input
                              type="color"
                              value={s.color}
                              onChange={(e) => {
                                const nextSeries = activeDataset.series.map((item) =>
                                  item.id === s.id ? { ...item, color: e.target.value } : item,
                                );
                                onUpdateDataset({ ...activeDataset, series: nextSeries });
                              }}
                              aria-label={`Color for ${s.label}`}
                              title={`Change color for ${s.label}`}
                              className="h-5 w-5 shrink-0 cursor-pointer rounded border border-slate-200 bg-white p-0.5"
                            />
                            <input
                              type="text"
                              value={s.label}
                              onChange={(e) => {
                                const nextSeries = activeDataset.series.map((item) =>
                                  item.id === s.id ? { ...item, label: e.target.value } : item,
                                );
                                onUpdateDataset({ ...activeDataset, series: nextSeries });
                              }}
                              aria-label={`Series name for ${s.id}`}
                              className="h-7 w-24 rounded border border-transparent bg-transparent px-1 text-right text-xs font-semibold text-slate-800 hover:border-slate-200 focus:border-sky-600 focus:bg-white focus:outline-none"
                            />
                          </div>
                        </th>
                      ))}
                      <th className="w-10 px-2 py-2.5" aria-label="Row actions" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeDataset.categories.map((cat, rIdx) => (
                      <tr key={`${cat}-${rIdx}`} className="hover:bg-slate-50/70">
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            aria-label={`Category row ${rIdx + 1}`}
                            value={cat}
                            onChange={(e) => handleCategoryChange(rIdx, e.target.value)}
                            className="h-8 w-24 rounded border border-transparent bg-transparent px-1.5 font-mono-num font-medium text-slate-900 hover:border-slate-200 focus:border-sky-600 focus:bg-white focus:outline-none"
                          />
                        </td>
                        {activeDataset.series.map((s, sIdx) => (
                          <td key={s.id} className="px-2 py-1.5 text-right">
                            <input
                              type="number"
                              step="0.01"
                              aria-label={`${cat} ${s.label}`}
                              value={s.values[rIdx] ?? 0}
                              onChange={(e) => handleCellChange(sIdx, rIdx, e.target.value)}
                              className="h-8 w-20 rounded border border-transparent bg-transparent px-1.5 text-right font-mono-num text-slate-900 hover:border-slate-200 focus:border-sky-600 focus:bg-white focus:outline-none"
                            />
                          </td>
                        ))}
                        <td className="px-2 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleDeleteRow(rIdx)}
                            disabled={activeDataset.categories.length <= 1}
                            aria-label={`Delete row ${cat}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-700 disabled:opacity-30"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={handleAddRow}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Row</span>
                </button>
                <span className="text-xs text-slate-500">
                  Changes sync instantaneously to the 3D viewport
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center">
              <p className="text-sm font-medium text-slate-700">No dataset loaded.</p>
              <button
                type="button"
                onClick={onRestoreSeed}
                className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white"
              >
                Restore Wind Farm Sample
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
