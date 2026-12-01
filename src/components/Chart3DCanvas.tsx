import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import type {
  CameraPreset,
  CaptionOffset3D,
  ChartDataset,
  ChartGeometryStyle,
  HoveredBarInfo,
  StageTheme,
} from '../types/chart';
import { WindFarmChart3DScene } from '../three/chartScene';
import { computeSeriesMean, formatMetricValue, formatSignedPct } from '../utils/chartMetrics';

export interface Chart3DCanvasHandle {
  setCameraPreset: (preset: CameraPreset) => void;
  exportSnapshotDataUrl: () => Promise<string | null>;
}

interface Chart3DCanvasProps {
  datasets: ChartDataset[];
  visibleSeriesIds: Set<string>;
  geometryStyle: ChartGeometryStyle;
  stageTheme: StageTheme;
  showValueLabels: boolean;
  chartTitle: string;
  showTitle: boolean;
  horizontalCaption: string;
  verticalCaption: string;
  showLegend: boolean;
  sizeScale: number;
  textColor?: string;
  yMin?: string;
  yMax?: string;
  yStep?: string;
  captionDragEnabled?: boolean;
  horizontalCaptionOffset?: CaptionOffset3D;
  verticalCaptionOffset?: CaptionOffset3D;
  onCaptionOffsetChange?: (kind: 'horizontal' | 'vertical', offset: CaptionOffset3D) => void;
  onSelectBar?: (info: HoveredBarInfo | null) => void;
}

export const Chart3DCanvas = forwardRef<Chart3DCanvasHandle, Chart3DCanvasProps>(
  function Chart3DCanvas(
    {
      datasets,
      visibleSeriesIds,
      geometryStyle,
      stageTheme,
      showValueLabels,
      chartTitle,
      showTitle,
      horizontalCaption,
      verticalCaption,
      showLegend,
      sizeScale,
      textColor,
      yMin,
      yMax,
      yStep,
      captionDragEnabled = true,
      horizontalCaptionOffset,
      verticalCaptionOffset,
      onCaptionOffsetChange,
      onSelectBar,
    },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const sceneRef = useRef<WindFarmChart3DScene | null>(null);
    const onSelectRef = useRef(onSelectBar);
    onSelectRef.current = onSelectBar;
    const onCaptionOffsetChangeRef = useRef(onCaptionOffsetChange);
    onCaptionOffsetChangeRef.current = onCaptionOffsetChange;
    const captionPlacementRef = useRef({
      captionDragEnabled,
      horizontalCaptionOffset,
      verticalCaptionOffset,
    });
    captionPlacementRef.current = {
      captionDragEnabled,
      horizontalCaptionOffset,
      verticalCaptionOffset,
    };

    const [hovered, setHovered] = useState<{
      info: HoveredBarInfo;
      pos: { x: number; y: number };
    } | null>(null);
    const [selectedInfo, setSelectedInfo] = useState<HoveredBarInfo | null>(null);
    const [webglError, setWebglError] = useState<string | null>(null);
    const datasetSignature = datasets.map((d) => d.id).join('|');

    const legendSeries = (datasets[0]?.series ?? []).filter((s) =>
      visibleSeriesIds.size === 0 ? true : visibleSeriesIds.has(s.id),
    );
    const activeLegendSeries =
      legendSeries.length > 0 ? legendSeries : datasets[0]?.series ?? [];

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      try {
        const instance = new WindFarmChart3DScene({
          container,
          onHoverBar: (info, pos) => {
            if (!info || !pos) {
              setHovered(null);
            } else {
              setHovered({ info, pos });
            }
          },
          onSelectBar: (info) => {
            setSelectedInfo(info);
            onSelectRef.current?.(info);
          },
          onCaptionOffsetChange: (kind, offset) => {
            onCaptionOffsetChangeRef.current?.(kind, offset);
          },
        });
        sceneRef.current = instance;
        return () => {
          instance.dispose();
          sceneRef.current = null;
        };
      } catch (err) {
        setWebglError(err instanceof Error ? err.message : 'Unable to initialize 3D WebGL viewport.');
      }
    }, []);

    useEffect(() => {
      setHovered(null);
      setSelectedInfo(null);
    }, [datasetSignature]);

    useEffect(() => {
      if (!sceneRef.current) return;
      sceneRef.current.updateChart({
        datasets,
        visibleSeriesIds,
        geometryStyle,
        stageTheme,
        showValueLabels,
        horizontalCaption,
        verticalCaption,
        sizeScale,
        textColor,
        yMin,
        yMax,
        yStep,
        captionDragEnabled: captionPlacementRef.current.captionDragEnabled,
        horizontalCaptionOffset: captionPlacementRef.current.horizontalCaptionOffset,
        verticalCaptionOffset: captionPlacementRef.current.verticalCaptionOffset,
      });
    }, [
      datasets,
      visibleSeriesIds,
      geometryStyle,
      stageTheme,
      showValueLabels,
      horizontalCaption,
      verticalCaption,
      sizeScale,
      textColor,
      yMin,
      yMax,
      yStep,
    ]);

    useEffect(() => {
      if (!sceneRef.current) return;
      sceneRef.current.updateCaptionPlacement({
        captionDragEnabled,
        horizontalCaptionOffset,
        verticalCaptionOffset,
      });
    }, [captionDragEnabled, horizontalCaptionOffset, verticalCaptionOffset]);

    const primaryMeanVal =
      geometryStyle === 'barmean3d' && activeLegendSeries[0]
        ? (() => {
            const explicitMean =
              activeLegendSeries.length > 1 && /mean|avg|average/i.test(activeLegendSeries[1].label)
                ? activeLegendSeries[1]
                : null;
            return explicitMean
              ? computeSeriesMean(explicitMean.values)
              : computeSeriesMean(activeLegendSeries[0].values);
          })()
        : null;

    useImperativeHandle(ref, () => ({
      setCameraPreset: (preset) => {
        sceneRef.current?.setCameraPreset(preset);
      },
      exportSnapshotDataUrl: async () => {
        const rawUrl = sceneRef.current?.exportSnapshotDataUrl() ?? null;
        if (!rawUrl || (!showTitle && !showLegend)) return rawUrl;

        try {
          const img = new Image();
          await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('4K 3D export image load failed'));
            img.src = rawUrl;
          });
          const out = document.createElement('canvas');
          out.width = 3840;
          out.height = 2160;
          const ctx = out.getContext('2d');
          if (!ctx) return rawUrl;
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, out.width, out.height);

          const isDark = stageTheme === 'slate';
          const resolvedTitleColor =
            textColor && textColor.trim() ? textColor.trim() : isDark ? '#f1f5f9' : '#0f172a';
          ctx.textAlign = 'center';
          if (showTitle && chartTitle.trim()) {
            ctx.font = '700 62px "Plus Jakarta Sans", sans-serif';
            ctx.fillStyle = resolvedTitleColor;
            ctx.fillText(chartTitle, out.width / 2, 102);
          }

          const legendItems =
            geometryStyle === 'barmean3d' && activeLegendSeries[0]
              ? [
                  {
                    label: activeLegendSeries[0].label,
                    color:
                      activeLegendSeries[0].color.toUpperCase() === '#0284C7'
                        ? '#4472C4'
                        : activeLegendSeries[0].color,
                    isLine: false,
                  },
                  ...(primaryMeanVal !== null
                    ? [
                        {
                          label: `Mean — ${primaryMeanVal.toFixed(2)}${datasets[0]?.unit ? ` ${datasets[0].unit}` : ''}`,
                          color: '#ED7D31',
                          isLine: true,
                        },
                      ]
                    : []),
                ]
              : activeLegendSeries.map((s, idx) => ({
                  label: s.label,
                  color:
                    geometryStyle === 'refbar3d' && idx === 0 && s.color.toUpperCase() === '#0284C7'
                      ? '#6DA2D8'
                      : s.color,
                  isLine: false,
                }));

          if (showLegend && legendItems.length > 0) {
            ctx.font = '600 38px "DM Sans", sans-serif';
            const itemWidths = legendItems.map((s) => ctx.measureText(s.label).width + 112);
            const totalW = itemWidths.reduce((a, b) => a + b, 0);
            let cx = out.width / 2 - totalW / 2;
            const cy = showTitle ? 174 : 92;
            legendItems.forEach((s, idx) => {
              if (s.isLine) {
                ctx.strokeStyle = s.color;
                ctx.lineWidth = 8;
                ctx.beginPath();
                ctx.moveTo(cx, cy - 8);
                ctx.lineTo(cx + 48, cy - 8);
                ctx.stroke();
              } else {
                ctx.fillStyle = s.color;
                ctx.fillRect(cx, cy - 22, 40, 26);
              }
              ctx.fillStyle =
                textColor && textColor.trim()
                  ? textColor.trim()
                  : isDark
                    ? '#cbd5e1'
                    : '#334155';
              ctx.textAlign = 'left';
              ctx.fillText(s.label, cx + 56, cy + 4);
              cx += itemWidths[idx];
            });
          }
          return out.toDataURL('image/png');
        } catch {
          return rawUrl;
        }
      },
    }));

    const activeInspector = hovered?.info ?? selectedInfo;
    const isDark = stageTheme === 'slate';
    const customTitleStyle = textColor && textColor.trim() ? { color: textColor.trim() } : undefined;

    return (
      <div className="relative h-full w-full overflow-hidden">
        <div
          ref={mountRef}
          data-testid="chart-3d-canvas"
          data-h-offset={`${(horizontalCaptionOffset?.x ?? 0).toFixed(2)},${(horizontalCaptionOffset?.y ?? 0).toFixed(2)},${(horizontalCaptionOffset?.z ?? 0).toFixed(2)}`}
          data-v-offset={`${(verticalCaptionOffset?.x ?? 0).toFixed(2)},${(verticalCaptionOffset?.y ?? 0).toFixed(2)},${(verticalCaptionOffset?.z ?? 0).toFixed(2)}`}
          aria-label="Interactive 3D Excel Chart Viewport"
          className="h-full w-full"
        />

        {/* Chart Name & Legend Stage Header */}
        {(showTitle || showLegend) && (
          <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex flex-col items-center gap-1.5 px-4 text-center">
            {showTitle && chartTitle.trim() && (
              <h2
                style={customTitleStyle}
                className={`max-w-3xl truncate font-display text-sm font-bold tracking-tight sm:text-base ${
                  isDark ? 'text-slate-100' : 'text-slate-900'
                }`}
              >
                {chartTitle}
              </h2>
            )}
            {showLegend && activeLegendSeries.length > 0 && (
              <div
                aria-label="Chart series legend"
                style={customTitleStyle}
                className={`inline-flex flex-wrap items-center justify-center gap-x-4 gap-y-1 rounded-md px-3 py-1 text-xs font-medium ${
                  isDark
                    ? 'bg-slate-900/75 text-slate-200'
                    : 'bg-white/85 text-slate-700 shadow-2xs'
                }`}
              >
                {(geometryStyle === 'barmean3d' ? activeLegendSeries.slice(0, 1) : activeLegendSeries).map(
                  (s, idx) => {
                    const isDashed =
                      s.lineStyle === 'dashed' ||
                      s.lineStyle === 'dotted' ||
                      (!s.lineStyle && geometryStyle === 'ref3d' && idx > 0);
                    const isLine =
                      s.renderType === 'line' ||
                      ((!s.renderType || s.renderType === 'auto') &&
                        (geometryStyle === 'ref3d' || geometryStyle === 'tubes'));

                    const swatchColor =
                      geometryStyle === 'refbar3d' && idx === 0 && s.color.toUpperCase() === '#0284C7'
                        ? '#6DA2D8'
                        : geometryStyle === 'barmean3d' &&
                            idx === 0 &&
                            s.color.toUpperCase() === '#0284C7'
                          ? '#4472C4'
                          : s.color;

                    return (
                      <span key={s.id} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        {isLine ? (
                          isDashed ? (
                            <span
                              className={`w-4 border-t-2 ${s.lineStyle === 'dotted' ? 'border-dotted' : 'border-dashed'}`}
                              style={{ borderColor: swatchColor }}
                              aria-hidden="true"
                            />
                          ) : (
                            <span className="inline-flex items-center">
                              <span
                                className="h-0.5 w-4"
                                style={{ backgroundColor: swatchColor }}
                                aria-hidden="true"
                              />
                              <span
                                className="-ml-2.5 h-2 w-2 rounded-full"
                                style={{ backgroundColor: swatchColor }}
                                aria-hidden="true"
                              />
                            </span>
                          )
                        ) : (
                          <span
                            className="h-2.5 w-2.5 rounded-xs"
                            style={{ backgroundColor: swatchColor }}
                            aria-hidden="true"
                          />
                        )}
                        <span>{s.label}</span>
                      </span>
                    );
                  },
                )}
                {geometryStyle === 'barmean3d' && primaryMeanVal !== null && (
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span
                      className="h-0.5 w-5 rounded-full"
                      style={{ backgroundColor: '#ED7D31' }}
                      aria-hidden="true"
                    />
                    <span>
                      Mean — {primaryMeanVal.toFixed(2)}
                      {datasets[0]?.unit ? ` ${datasets[0].unit}` : ''}
                    </span>
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {webglError && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-100 p-6 text-center">
            <div className="max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-semibold text-slate-900">3D Viewport Unavailable</h2>
              <p className="mt-2 text-sm text-slate-600">{webglError}</p>
            </div>
          </div>
        )}

        {/* Floating Bar Inspection Readout (no backdrop-filter over WebGL) */}
        {activeInspector && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute top-4 right-5 z-20 w-64 rounded-lg border border-slate-200 bg-white/95 p-3.5 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="truncate font-medium">{activeInspector.siteName}</span>
              <span className="font-mono-num shrink-0 font-semibold text-slate-700">
                {activeInspector.category}
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-sm"
                style={{ backgroundColor: activeInspector.seriesColor }}
                aria-hidden="true"
              />
              <span className="text-sm font-semibold text-slate-900">
                {activeInspector.seriesLabel}
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between border-t border-slate-100 pt-2">
              <span className="font-mono-num text-xl font-bold text-slate-900">
                {formatMetricValue(activeInspector.value, activeInspector.unit)}
              </span>
              {activeInspector.deltaVsBaselinePct !== null && activeInspector.baselineLabel && (
                <span
                  className={`font-mono-num text-xs font-medium ${
                    activeInspector.deltaVsBaselinePct >= 0 ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {formatSignedPct(activeInspector.deltaVsBaselinePct)} vs{' '}
                  {activeInspector.baselineLabel}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Discrete interaction hint at top-left of canvas */}
        <div
          className={`pointer-events-none absolute top-3.5 left-5 z-10 hidden text-xs xl:block ${
            isDark ? 'text-slate-400' : 'text-slate-600'
          }`}
        >
          {captionDragEnabled
            ? 'Drag to orbit · Drag captions to place · Scroll to zoom'
            : 'Drag to orbit · Scroll to zoom · Click bar to pin readout'}
        </div>
      </div>
    );
  },
);
