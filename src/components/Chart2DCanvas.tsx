import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type {
  CaptionOffset2D,
  Chart2DStyle,
  ChartDataset,
  HoveredBarInfo,
  StageTheme,
} from '../types/chart';
import {
  clampCaptionPosition2D,
  computeSeriesMean,
  formatAxisTick,
  formatMetricValue,
  formatSignedPct,
  resolveAxisScale,
} from '../utils/chartMetrics';

export interface Chart2DCanvasHandle {
  exportSnapshotDataUrl: () => Promise<string | null>;
}

interface Chart2DCanvasProps {
  datasets: ChartDataset[];
  visibleSeriesIds: Set<string>;
  chartStyle: Chart2DStyle;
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
  horizontalCaptionOffset?: CaptionOffset2D;
  verticalCaptionOffset?: CaptionOffset2D;
  onCaptionOffsetChange?: (kind: 'horizontal' | 'vertical', offset: CaptionOffset2D) => void;
}

function formatValLabel(val: number, unit?: string, compactPercent = false): string {
  if (compactPercent && unit === '%') {
    return `${val.toFixed(1)}%`;
  }
  const numStr = Math.abs(val) >= 100 ? val.toFixed(1) : val.toFixed(2);
  return compactPercent && unit ? `${numStr} ${unit}` : numStr;
}

function getDashArray(
  lineStyle: ChartDataset['series'][number]['lineStyle'],
  fallbackDash?: string,
): string | undefined {
  if (lineStyle === 'solid') return undefined;
  if (lineStyle === 'dashed') return '11 7';
  if (lineStyle === 'dotted') return '3 6';
  return fallbackDash;
}

export const Chart2DCanvas = forwardRef<Chart2DCanvasHandle, Chart2DCanvasProps>(
  function Chart2DCanvas(
    {
      datasets,
      visibleSeriesIds,
      chartStyle,
      stageTheme,
      showValueLabels,
      chartTitle,
      showTitle,
      horizontalCaption,
      verticalCaption,
      showLegend,
      sizeScale,
      textColor: customTextColor,
      yMin,
      yMax,
      yStep,
      captionDragEnabled = true,
      horizontalCaptionOffset,
      verticalCaptionOffset,
      onCaptionOffsetChange,
    },
    ref,
  ) {
    const svgRef = useRef<SVGSVGElement | null>(null);
    const [hovered, setHovered] = useState<HoveredBarInfo | null>(null);
    const [selected, setSelected] = useState<HoveredBarInfo | null>(null);
    const [hoveredCaption, setHoveredCaption] = useState<'horizontal' | 'vertical' | null>(null);
    const [dragCaption, setDragCaption] = useState<{
      kind: 'horizontal' | 'vertical';
      startSvg: { x: number; y: number };
      basePos: { x: number; y: number };
      startOffset: CaptionOffset2D;
      draftOffset: CaptionOffset2D;
    } | null>(null);
    const datasetSignature = datasets.map((d) => d.id).join('|');

    useEffect(() => {
      setHovered(null);
      setSelected(null);
    }, [datasetSignature]);

    const isDark = stageTheme === 'slate';
    const fs = Math.min(1.4, Math.max(0.75, sizeScale || 1));
    const viewW = 1280;
    const viewH = 580;
    const svgBounds = { minX: 18, maxX: viewW - 18, minY: 18, maxY: viewH - 18 };

    const clientToSvg = (clientX: number, clientY: number): { x: number; y: number } | null => {
      const svg = svgRef.current;
      if (!svg) return null;
      const ctm = svg.getScreenCTM();
      if (ctm) {
        const pt = svg.createSVGPoint();
        pt.x = clientX;
        pt.y = clientY;
        const transformed = pt.matrixTransform(ctm.inverse());
        return { x: transformed.x, y: transformed.y };
      }
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      return {
        x: ((clientX - rect.left) / rect.width) * viewW,
        y: ((clientY - rect.top) / rect.height) * viewH,
      };
    };

    const startCaptionDrag = (
      kind: 'horizontal' | 'vertical',
      basePos: { x: number; y: number },
      e: ReactPointerEvent<SVGGElement>,
    ) => {
      if (!captionDragEnabled || e.button !== 0) return;
      const svgPt = clientToSvg(e.clientX, e.clientY);
      if (!svgPt) return;
      e.stopPropagation();
      e.preventDefault();
      try {
        svgRef.current?.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if synthetic event has no pointerId
      }
      const currentOffset =
        (kind === 'horizontal' ? horizontalCaptionOffset : verticalCaptionOffset) ?? { x: 0, y: 0 };
      setDragCaption({
        kind,
        startSvg: svgPt,
        basePos,
        startOffset: currentOffset,
        draftOffset: currentOffset,
      });
    };

    const handleSvgPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!dragCaption) return;
      const svgPt = clientToSvg(e.clientX, e.clientY);
      if (!svgPt) return;
      const rawOffset: CaptionOffset2D = {
        x: dragCaption.startOffset.x + (svgPt.x - dragCaption.startSvg.x),
        y: dragCaption.startOffset.y + (svgPt.y - dragCaption.startSvg.y),
      };
      const clamped = clampCaptionPosition2D(
        dragCaption.basePos.x,
        dragCaption.basePos.y,
        rawOffset,
        svgBounds,
      );
      setDragCaption((prev) => (prev ? { ...prev, draftOffset: clamped.offset } : null));
    };

    const finishCaptionDrag = (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!dragCaption) return;
      try {
        if (svgRef.current?.hasPointerCapture(e.pointerId)) {
          svgRef.current.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore synthetic pointer errors
      }
      const { kind, draftOffset } = dragCaption;
      setDragCaption(null);
      onCaptionOffsetChange?.(kind, draftOffset);
    };

    const activeHorizontalOffset =
      dragCaption?.kind === 'horizontal'
        ? dragCaption.draftOffset
        : horizontalCaptionOffset ?? { x: 0, y: 0 };
    const activeVerticalOffset =
      dragCaption?.kind === 'vertical'
        ? dragCaption.draftOffset
        : verticalCaptionOffset ?? { x: 0, y: 0 };

    const scale = useMemo(() => {
      const mode =
        chartStyle === 'stacked'
          ? 'stacked'
          : chartStyle === 'refline' || chartStyle === 'refbar'
            ? 'zoomed'
            : 'nice';
      return resolveAxisScale(datasets, visibleSeriesIds, mode, { yMin, yMax, yStep });
    }, [datasets, visibleSeriesIds, chartStyle, yMin, yMax, yStep]);

    useImperativeHandle(ref, () => ({
      exportSnapshotDataUrl: async () => {
        const svg = svgRef.current;
        if (!svg) return null;
        const serializer = new XMLSerializer();
        const svgStr = serializer.serializeToString(svg);
        const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        try {
          const img = new Image();
          await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('SVG export failed'));
            img.src = url;
          });
          const w = 3840;
          const h = 2160;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return null;
          ctx.fillStyle = isDark ? '#0b1120' : '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          const drawH = Math.round(w * (580 / 1280));
          const drawY = Math.round((h - drawH) / 2);
          ctx.drawImage(img, 0, drawY, w, drawH);
          return canvas.toDataURL('image/png');
        } finally {
          URL.revokeObjectURL(url);
        }
      },
    }));

    if (!datasets.length) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-slate-100 text-sm text-slate-600">
          No dataset loaded.
        </div>
      );
    }

    const activeInspector = hovered ?? selected;
    const isCompare = datasets.length > 1;
    const stageBg = isDark ? 'bg-[#0b1120]' : 'bg-[#eef2f7]';
    const cardBg = isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200';
    const gridStroke = isDark ? 'rgba(148,163,184,0.16)' : 'rgba(100,116,139,0.16)';
    const axisStroke = isDark ? 'rgba(148,163,184,0.38)' : 'rgba(71,85,105,0.38)';
    const defaultTextFill = isDark ? '#e2e8f0' : '#0f172a';
    const textFill =
      customTextColor && customTextColor.trim() ? customTextColor.trim() : defaultTextFill;
    const mutedFill =
      customTextColor && customTextColor.trim()
        ? customTextColor.trim()
        : isDark
          ? '#94a3b8'
          : '#64748b';
    const haloStroke = isDark ? '#0f172a' : '#ffffff';
    const badgeFill = isDark ? 'rgba(15,23,42,0.92)' : 'rgba(255,255,255,0.92)';

    const primaryLegendSeries = (datasets[0]?.series ?? []).filter((s) =>
      visibleSeriesIds.size === 0 ? true : visibleSeriesIds.has(s.id),
    );
    const legendSeries =
      primaryLegendSeries.length > 0 ? primaryLegendSeries : datasets[0]?.series ?? [];

    const makeMeta = (
      ds: ChartDataset,
      cat: string,
      cIdx: number,
      series: ChartDataset['series'][number],
      val: number,
    ): HoveredBarInfo => {
      const baseline = ds.series[1];
      const baseVal = baseline?.values[cIdx];
      const deltaVsBaselinePct =
        baseline && series.id !== baseline.id && Number.isFinite(baseVal) && baseVal !== 0
          ? ((val - baseVal) / baseVal) * 100
          : null;
      return {
        datasetId: ds.id,
        siteName: ds.siteName,
        category: cat,
        seriesId: series.id,
        seriesLabel: series.label,
        seriesColor: series.color,
        value: val,
        unit: ds.unit,
        deltaVsBaselinePct,
        baselineLabel: baseline && series.id !== baseline.id ? baseline.label : null,
      };
    };

    const normY = (val: number, plotY: number, plotH: number) => {
      const span = Math.max(0.0001, scale.max - scale.min);
      const frac = Math.max(0, Math.min(1, (val - scale.min) / span));
      return plotY + plotH - frac * plotH;
    };

    const normYRaw = (val: number, plotY: number, plotH: number) => {
      const span = Math.max(0.0001, scale.max - scale.min);
      const frac = (val - scale.min) / span;
      return plotY + plotH - frac * plotH;
    };

    const renderSinglePanel = (
      ds: ChartDataset,
      panelX: number,
      panelY: number,
      panelW: number,
      panelH: number,
    ) => {
      const activeSeries = ds.series.filter((s) =>
        visibleSeriesIds.size === 0 ? true : visibleSeriesIds.has(s.id),
      );
      const seriesList = activeSeries.length > 0 ? activeSeries : ds.series;

      // Radar Chart
      if (chartStyle === 'radar') {
        const cx = panelX + panelW / 2;
        const cy = panelY + panelH / 2 + 10;
        const radius = Math.min(panelW, panelH) * (0.34 * (0.85 + fs * 0.15));
        const count = Math.max(3, ds.categories.length);
        const ringCount = Math.max(2, scale.ticks.length - 1);

        const polarPoint = (idx: number, rFrac: number) => {
          const angle = -Math.PI / 2 + (idx / count) * Math.PI * 2;
          return {
            x: cx + Math.cos(angle) * radius * rFrac,
            y: cy + Math.sin(angle) * radius * rFrac,
          };
        };

        return (
          <g key={ds.id}>
            {isCompare && (
              <text
                x={cx}
                y={panelY + 14}
                textAnchor="middle"
                fill={textFill}
                fontSize={13 * fs}
                fontWeight="600"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {ds.siteName} ({ds.capacity})
              </text>
            )}

            {Array.from({ length: ringCount }, (_, rIdx) => {
              const frac = (rIdx + 1) / ringCount;
              const pts = ds.categories
                .map((_, cIdx) => {
                  const p = polarPoint(cIdx, frac);
                  return `${p.x},${p.y}`;
                })
                .join(' ');
              const ringVal = scale.ticks[rIdx + 1] ?? 0;
              return (
                <g key={rIdx}>
                  <polygon points={pts} fill="none" stroke={gridStroke} strokeWidth="1.2" />
                  <text
                    x={cx + 6}
                    y={cy - radius * frac + 4}
                    fill={mutedFill}
                    fontSize={10 * fs}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {formatAxisTick(ringVal, scale.step)}
                    {ds.unit === '%' ? '%' : ds.unit ? ` ${ds.unit}` : ''}
                  </text>
                </g>
              );
            })}

            {ds.categories.map((cat, cIdx) => {
              const outer = polarPoint(cIdx, 1);
              const labelPt = polarPoint(cIdx, 1.17);
              return (
                <g key={cat}>
                  <line x1={cx} y1={cy} x2={outer.x} y2={outer.y} stroke={gridStroke} strokeWidth="1.2" />
                  <text
                    x={labelPt.x}
                    y={labelPt.y + 4}
                    textAnchor="middle"
                    fill={textFill}
                    fontSize={11.5 * fs}
                    fontWeight="600"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {cat}
                  </text>
                </g>
              );
            })}

            {seriesList.map((s) => {
              const pts = ds.categories.map((_, cIdx) => {
                const v = s.values[cIdx] ?? 0;
                const frac = Math.min(1, Math.max(0.02, v / scale.max));
                return polarPoint(cIdx, frac);
              });
              const polyStr = pts.map((p) => `${p.x},${p.y}`).join(' ');
              return (
                <g key={s.id}>
                  <polygon
                    points={polyStr}
                    fill={s.color}
                    fillOpacity="0.14"
                    stroke={s.color}
                    strokeWidth={2.4 * fs}
                    strokeDasharray={getDashArray(s.lineStyle)}
                  />
                  {pts.map((p, cIdx) => {
                    const val = s.values[cIdx] ?? 0;
                    const meta = makeMeta(ds, ds.categories[cIdx], cIdx, s, val);
                    return (
                      <g key={`${s.id}-${cIdx}`}>
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r={4.8 * fs}
                          fill={s.color}
                          stroke={haloStroke}
                          strokeWidth="1.8"
                          className="cursor-pointer"
                          onMouseEnter={() => setHovered(meta)}
                          onMouseLeave={() => setHovered(null)}
                          onClick={() =>
                            setSelected((prev) =>
                              prev?.datasetId === meta.datasetId &&
                              prev?.category === meta.category &&
                              prev?.seriesId === meta.seriesId
                                ? null
                                : meta,
                            )
                          }
                        />
                        {showValueLabels && s.id === seriesList[0].id && (() => {
                          const angle = (Math.PI * 2 * cIdx) / ds.categories.length - Math.PI / 2;
                          const lx = p.x + Math.cos(angle) * (14 * fs);
                          const ly = p.y + Math.sin(angle) * (14 * fs);
                          return (
                            <text
                              x={lx}
                              y={ly + 3.5}
                              textAnchor="middle"
                              fill={textFill}
                              stroke={haloStroke}
                              strokeWidth="3.5"
                              strokeLinejoin="round"
                              style={{ paintOrder: 'stroke' }}
                              fontSize={10.5 * fs}
                              fontWeight="600"
                              fontFamily="JetBrains Mono, monospace"
                            >
                              {formatValLabel(val)}
                            </text>
                          );
                        })()}
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </g>
        );
      }

      // Donut Chart (5-Yr Mean Split)
      if (chartStyle === 'donut') {
        const cx = panelX + panelW / 2;
        const cy = panelY + panelH / 2 + 8;
        const outerR = Math.min(panelW, panelH) * (0.33 * (0.85 + fs * 0.15));
        const innerR = outerR * 0.58;

        const averages = seriesList.map((s) => {
          const valid = s.values.filter((v) => Number.isFinite(v));
          const avg = valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : 0;
          return { series: s, avg };
        });
        const total = averages.reduce((acc, item) => acc + Math.max(0, item.avg), 0) || 1;

        let currentAngle = -Math.PI / 2;
        return (
          <g key={ds.id}>
            <text
              x={cx}
              y={panelY + 14}
              textAnchor="middle"
              fill={textFill}
              fontSize={13.5 * fs}
              fontWeight="600"
              fontFamily="Plus Jakarta Sans, sans-serif"
            >
              {isCompare ? `${ds.siteName} (${ds.capacity}) · ` : ''}5-Yr Mean Split
            </text>

            {averages.map(({ series, avg }) => {
              const frac = Math.max(0, avg) / total;
              const angleSpan = frac * Math.PI * 2;
              const startA = currentAngle;
              const endA = currentAngle + angleSpan;
              currentAngle = endA;

              const x1 = cx + Math.cos(startA) * outerR;
              const y1 = cy + Math.sin(startA) * outerR;
              const x2 = cx + Math.cos(endA) * outerR;
              const y2 = cy + Math.sin(endA) * outerR;
              const x3 = cx + Math.cos(endA) * innerR;
              const y3 = cy + Math.sin(endA) * innerR;
              const x4 = cx + Math.cos(startA) * innerR;
              const y4 = cy + Math.sin(startA) * innerR;
              const largeArc = angleSpan > Math.PI ? 1 : 0;

              const pathD = [
                `M ${x1} ${y1}`,
                `A ${outerR} ${outerR} 0 ${largeArc} 1 ${x2} ${y2}`,
                `L ${x3} ${y3}`,
                `A ${innerR} ${innerR} 0 ${largeArc} 0 ${x4} ${y4}`,
                'Z',
              ].join(' ');

              const midA = (startA + endA) / 2;
              const labelR = outerR + 24;
              const lx = cx + Math.cos(midA) * labelR;
              const ly = cy + Math.sin(midA) * labelR;

              const meta = makeMeta(ds, '5-Yr Avg', ds.categories.length - 1, series, avg);

              return (
                <g key={series.id}>
                  <path
                    d={pathD}
                    fill={series.color}
                    stroke={haloStroke}
                    strokeWidth="2.5"
                    className="cursor-pointer transition-opacity hover:opacity-85"
                    onMouseEnter={() => setHovered(meta)}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => setSelected(meta)}
                  />
                  {showValueLabels && frac > 0.06 && (
                    <text
                      x={lx}
                      y={ly + 4}
                      textAnchor={lx >= cx ? 'start' : 'end'}
                      fill={textFill}
                      fontSize={11 * fs}
                      fontWeight="600"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {series.label}: {formatValLabel(avg)} {ds.unit} ({(frac * 100).toFixed(0)}%)
                    </text>
                  )}
                </g>
              );
            })}

            <text
              x={cx}
              y={cy - 6}
              textAnchor="middle"
              fill={mutedFill}
              fontSize={11 * fs}
              fontFamily="DM Sans, sans-serif"
            >
              Primary Avg
            </text>
            <text
              x={cx}
              y={cy + 16}
              textAnchor="middle"
              fill={textFill}
              fontSize={17 * fs}
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
            >
              {formatMetricValue(averages[0]?.avg ?? 0, ds.unit)}
            </text>
          </g>
        );
      }

      // Cartesian Charts (bar, refbar, barmean, horizontal, stacked, line, area, combo, refline, scatter, step, lollipop2d)
      const rotateXLabels =
        chartStyle !== 'horizontal' &&
        (chartStyle === 'refbar' ||
          (chartStyle === 'barmean' ? ds.categories.length > 14 : ds.categories.length > 7));
      const hasVerticalCap = verticalCaption.trim().length > 0;
      const hasHorizontalCap = horizontalCaption.trim().length > 0;
      const padLeft = (chartStyle === 'horizontal' ? 86 : 78) + (hasVerticalCap ? 26 : 0);
      const padRight = 26;
      const padTop = isCompare ? 34 : 18;
      const padBottom = 34 + (rotateXLabels ? 28 : 0) + (hasHorizontalCap ? 26 : 0);
      const plotX = panelX + padLeft;
      const plotY = panelY + padTop;
      const plotW = Math.max(120, panelW - padLeft - padRight);
      const plotH = Math.max(120, panelH - padTop - padBottom);
      const clipId = `plot-clip-${ds.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;

      const resolveSeriesColor = (s: ChartDataset['series'][number], sIdx: number) =>
        chartStyle === 'refbar' && sIdx === 0 && s.color.toUpperCase() === '#0284C7'
          ? '#6DA2D8'
          : chartStyle === 'barmean' && sIdx === 0 && s.color.toUpperCase() === '#0284C7'
            ? '#4472C4'
            : s.color;

      const renderAxisCaptions = () => {
        const baseVX = panelX + 16;
        const baseVY = plotY + plotH / 2;
        const vPos = clampCaptionPosition2D(baseVX, baseVY, activeVerticalOffset, svgBounds);
        const vBoxW = Math.max(80, verticalCaption.length * 7.4 * fs + 24);
        const vBoxH = 26 * fs;
        const vHighlight =
          captionDragEnabled && (hoveredCaption === 'vertical' || dragCaption?.kind === 'vertical');

        const baseHX = plotX + plotW / 2;
        const baseHY = plotY + plotH + (rotateXLabels ? 68 : 46);
        const hPos = clampCaptionPosition2D(baseHX, baseHY, activeHorizontalOffset, svgBounds);
        const hBoxW = Math.max(84, horizontalCaption.length * 7.4 * fs + 24);
        const hBoxH = 26 * fs;
        const hHighlight =
          captionDragEnabled &&
          (hoveredCaption === 'horizontal' || dragCaption?.kind === 'horizontal');

        return (
          <>
            {hasVerticalCap && (
              <g
                data-testid="caption-vertical-2d"
                transform={`rotate(-90 ${vPos.x} ${vPos.y})`}
                style={{
                  cursor: captionDragEnabled
                    ? dragCaption?.kind === 'vertical'
                      ? 'grabbing'
                      : 'grab'
                    : 'default',
                }}
                onPointerDown={(e) => startCaptionDrag('vertical', { x: baseVX, y: baseVY }, e)}
                onPointerEnter={() => captionDragEnabled && setHoveredCaption('vertical')}
                onPointerLeave={() =>
                  setHoveredCaption((prev) => (prev === 'vertical' ? null : prev))
                }
              >
                <rect
                  x={vPos.x - vBoxW / 2}
                  y={vPos.y - vBoxH / 2}
                  width={vBoxW}
                  height={vBoxH}
                  rx="5"
                  fill={vHighlight ? 'rgba(2, 132, 199, 0.08)' : 'transparent'}
                  stroke={vHighlight ? '#0284C7' : 'none'}
                  strokeWidth={vHighlight ? '1.3' : '0'}
                  strokeDasharray={vHighlight ? '4 3' : undefined}
                />
                <text
                  x={vPos.x}
                  y={vPos.y}
                  dominantBaseline="central"
                  textAnchor="middle"
                  fill={mutedFill}
                  fontSize={11.5 * fs}
                  fontWeight="600"
                  fontFamily="DM Sans, sans-serif"
                >
                  {verticalCaption}
                </text>
              </g>
            )}
            {hasHorizontalCap && (
              <g
                data-testid="caption-horizontal-2d"
                style={{
                  cursor: captionDragEnabled
                    ? dragCaption?.kind === 'horizontal'
                      ? 'grabbing'
                      : 'grab'
                    : 'default',
                }}
                onPointerDown={(e) => startCaptionDrag('horizontal', { x: baseHX, y: baseHY }, e)}
                onPointerEnter={() => captionDragEnabled && setHoveredCaption('horizontal')}
                onPointerLeave={() =>
                  setHoveredCaption((prev) => (prev === 'horizontal' ? null : prev))
                }
              >
                <rect
                  x={hPos.x - hBoxW / 2}
                  y={hPos.y - hBoxH / 2 - 3.5 * fs}
                  width={hBoxW}
                  height={hBoxH}
                  rx="5"
                  fill={hHighlight ? 'rgba(2, 132, 199, 0.08)' : 'transparent'}
                  stroke={hHighlight ? '#0284C7' : 'none'}
                  strokeWidth={hHighlight ? '1.3' : '0'}
                  strokeDasharray={hHighlight ? '4 3' : undefined}
                />
                <text
                  x={hPos.x}
                  y={hPos.y}
                  textAnchor="middle"
                  fill={mutedFill}
                  fontSize={11.5 * fs}
                  fontWeight="600"
                  fontFamily="DM Sans, sans-serif"
                >
                  {horizontalCaption}
                </text>
              </g>
            )}
          </>
        );
      };

      // Horizontal Bar Chart
      if (chartStyle === 'horizontal') {
        const catCount = ds.categories.length;
        const bandH = plotH / Math.max(1, catCount);
        const innerPad = bandH * 0.16;
        const barH = Math.max(4, (bandH - innerPad * 2) / Math.max(1, seriesList.length) - 2);

        return (
          <g key={ds.id}>
            {isCompare && (
              <text
                x={plotX}
                y={panelY + 14}
                fill={textFill}
                fontSize={13 * fs}
                fontWeight="600"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {ds.siteName} ({ds.capacity})
              </text>
            )}

            {scale.ticks.map((t) => {
              const span = Math.max(0.0001, scale.max - scale.min);
              const gx = plotX + Math.max(0, Math.min(1, (t - scale.min) / span)) * plotW;
              return (
                <g key={t}>
                  <line
                    x1={gx}
                    y1={plotY}
                    x2={gx}
                    y2={plotY + plotH}
                    stroke={t === scale.min ? axisStroke : gridStroke}
                    strokeWidth={t === scale.min ? '1.5' : '1'}
                  />
                  <text
                    x={gx}
                    y={plotY + plotH + 18}
                    textAnchor="middle"
                    fill={mutedFill}
                    fontSize={11 * fs}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {formatAxisTick(t, scale.step)}
                    {ds.unit === '%' ? '%' : ds.unit ? ` ${ds.unit}` : ''}
                  </text>
                </g>
              );
            })}

            {ds.categories.map((cat, cIdx) => {
              const cy = plotY + cIdx * bandH;
              return (
                <g key={cat}>
                  <text
                    x={plotX - 10}
                    y={cy + bandH / 2 + 4}
                    textAnchor="end"
                    fill={textFill}
                    fontSize={11.5 * fs}
                    fontWeight="600"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {cat}
                  </text>
                  {seriesList.map((s, sIdx) => {
                    const val = s.values[cIdx] ?? 0;
                    const span = Math.max(0.0001, scale.max - scale.min);
                    const bw = Math.max(0, Math.min(1, (val - scale.min) / span) * plotW);
                    const by = cy + innerPad + sIdx * (barH + 2);
                    const meta = makeMeta(ds, cat, cIdx, s, val);
                    const isActive =
                      activeInspector?.datasetId === meta.datasetId &&
                      activeInspector?.category === meta.category &&
                      activeInspector?.seriesId === meta.seriesId;

                    return (
                      <g key={`${s.id}-${cat}`}>
                        <rect
                          x={plotX}
                          y={by}
                          width={bw}
                          height={barH}
                          rx="3"
                          fill={s.color}
                          opacity={isActive ? 1 : 0.9}
                          stroke={isActive ? textFill : 'none'}
                          strokeWidth={isActive ? 1.5 : 0}
                          className="cursor-pointer"
                          onMouseEnter={() => setHovered(meta)}
                          onMouseLeave={() => setHovered(null)}
                          onClick={() => setSelected(meta)}
                        />
                        {showValueLabels && (
                          <text
                            x={plotX + bw + 6}
                            y={by + barH / 2 + 3.5}
                            fill={textFill}
                            fontSize={10 * fs}
                            fontWeight="600"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {formatValLabel(val)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })}

            {renderAxisCaptions()}
          </g>
        );
      }

      // Vertical Gridlines & Y Ticks (bar, stacked, line, area, combo, refline, scatter, step, lollipop2d)
      const catCount = ds.categories.length;
      const bandW = plotW / Math.max(1, catCount);

      return (
        <g key={ds.id}>
          {isCompare && (
            <text
              x={plotX}
              y={panelY + 14}
              fill={textFill}
              fontSize={13 * fs}
              fontWeight="600"
              fontFamily="Plus Jakarta Sans, sans-serif"
            >
              {ds.siteName} ({ds.capacity})
            </text>
          )}

          <defs>
            <clipPath id={clipId}>
              <rect x={plotX} y={plotY - 2} width={plotW} height={plotH + 4} />
            </clipPath>
          </defs>

          {/* Horizontal Y ticks */}
          {scale.ticks.map((t, tIdx) => {
            const gy = normY(t, plotY, plotH);
            const isBase = tIdx === 0;
            const tickText =
              chartStyle === 'barmean' && scale.max <= 50 && ds.unit !== '%'
                ? t.toFixed(2)
                : formatAxisTick(t, scale.step);
            return (
              <g key={t}>
                <line
                  x1={plotX}
                  y1={gy}
                  x2={plotX + plotW}
                  y2={gy}
                  stroke={isBase ? axisStroke : gridStroke}
                  strokeWidth={isBase ? '1.6' : '1'}
                />
                <text
                  x={plotX - 10}
                  y={gy + 4}
                  textAnchor="end"
                  fill={mutedFill}
                  fontSize={11 * fs}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {tickText}
                  {ds.unit === '%' ? '%' : ds.unit && chartStyle !== 'barmean' ? ` ${ds.unit}` : ''}
                </text>
              </g>
            );
          })}

          {/* Full Excel Boxed Vertical Gridlines for Bar + Mean */}
          {chartStyle === 'barmean' && (
            <g>
              {Array.from({ length: catCount + 1 }, (_, idx) => {
                const gx = plotX + idx * bandW;
                return (
                  <line
                    key={`vgrid-${idx}`}
                    x1={gx}
                    y1={plotY}
                    x2={gx}
                    y2={plotY + plotH}
                    stroke={gridStroke}
                    strokeWidth="1"
                  />
                );
              })}
              <line
                x1={plotX}
                y1={plotY}
                x2={plotX + plotW}
                y2={plotY}
                stroke={gridStroke}
                strokeWidth="1"
              />
            </g>
          )}

          {/* Reference baseline X-axis ticks */}
          {chartStyle === 'refline' &&
            ds.categories.map((_, cIdx) => {
              const tx = plotX + cIdx * bandW;
              return (
                <line
                  key={`xtick-${cIdx}`}
                  x1={tx}
                  y1={plotY + plotH}
                  x2={tx}
                  y2={plotY + plotH + 5}
                  stroke={axisStroke}
                  strokeWidth="1.2"
                />
              );
            })}
          {chartStyle === 'refline' && (
            <line
              x1={plotX + plotW}
              y1={plotY + plotH}
              x2={plotX + plotW}
              y2={plotY + plotH + 5}
              stroke={axisStroke}
              strokeWidth="1.2"
            />
          )}

          {/* X-axis category labels */}
          {ds.categories.map((cat, cIdx) => {
            const cx = plotX + cIdx * bandW + bandW / 2;
            const cy = plotY + plotH + (rotateXLabels ? 14 : 22);
            return (
              <text
                key={`${cat}-${cIdx}`}
                x={cx}
                y={cy}
                transform={rotateXLabels ? `rotate(-42 ${cx} ${cy})` : undefined}
                textAnchor={rotateXLabels ? 'end' : 'middle'}
                fill={textFill}
                fontSize={(rotateXLabels && ds.categories.length > 12 ? 10.5 : 11.5) * fs}
                fontWeight="600"
                fontFamily="JetBrains Mono, monospace"
              >
                {cat}
              </text>
            );
          })}

          {/* Mixed / Per-Series Cartesian Renderer for bar, refbar, barmean, line, area, step, combo, refline, lollipop2d */}
          {(chartStyle === 'bar' ||
            chartStyle === 'refbar' ||
            chartStyle === 'barmean' ||
            chartStyle === 'line' ||
            chartStyle === 'area' ||
            chartStyle === 'step' ||
            chartStyle === 'combo' ||
            chartStyle === 'refline' ||
            chartStyle === 'lollipop2d') &&
            (() => {
              const effectiveSeriesList =
                chartStyle === 'barmean' ? seriesList.slice(0, 1) : seriesList;
              const resolveEffective = (s: ChartDataset['series'][number], sIdx: number) => {
                if (s.renderType && s.renderType !== 'auto') return s.renderType;
                if (chartStyle === 'bar' || chartStyle === 'refbar' || chartStyle === 'barmean') {
                  return 'bar';
                }
                if (chartStyle === 'lollipop2d') return 'lollipop';
                if (chartStyle === 'combo') return sIdx === 0 ? 'bar' : 'line';
                return 'line';
              };

              const barSeries = effectiveSeriesList.filter((s, idx) => {
                const eff = resolveEffective(s, idx);
                return eff === 'bar' || eff === 'cylinder' || eff === 'cone' || eff === 'pyramid';
              });
              const lollipopSeries = effectiveSeriesList.filter(
                (s, idx) => resolveEffective(s, idx) === 'lollipop',
              );
              const lineSeries = effectiveSeriesList.filter(
                (s, idx) => resolveEffective(s, idx) === 'line',
              );

              const pendingLabels: Array<{
                key: string;
                x: number;
                y: number;
                fill: string;
                text: string;
                halo: boolean;
              }> = [];

              return (
                <g>
                  <g clipPath={`url(#${clipId})`}>
                  {/* 1. Bar / Cylinder / Cone / Pyramid series */}
                  {barSeries.length > 0 &&
                    ds.categories.map((cat, cIdx) => {
                      const groupX = plotX + cIdx * bandW;
                      const isRefBarSingle =
                        (chartStyle === 'refbar' || chartStyle === 'barmean') &&
                        barSeries.length === 1;
                      const innerPad = bandW * (isRefBarSingle ? 0.28 : barSeries.length === 1 ? 0.28 : 0.14);
                      const gap = isRefBarSingle ? 0 : 4;
                      const barW = Math.max(
                        6,
                        (bandW - innerPad * 2 - gap * (barSeries.length - 1)) /
                          Math.max(1, barSeries.length),
                      );

                      return barSeries.map((s, bIdx) => {
                        const origIdx = seriesList.findIndex((item) => item.id === s.id);
                        const eff = resolveEffective(s, origIdx);
                        const val = s.values[cIdx] ?? 0;
                        const by = normY(val, plotY, plotH);
                        const bh = Math.max(0, plotY + plotH - by);
                        const bx = groupX + innerPad + bIdx * (barW + gap);
                        const fillHex = resolveSeriesColor(s, origIdx);
                        const meta = makeMeta(ds, cat, cIdx, { ...s, color: fillHex }, val);
                        const isActive =
                          activeInspector?.datasetId === meta.datasetId &&
                          activeInspector?.category === meta.category &&
                          activeInspector?.seriesId === meta.seriesId;

                        const insideComboBar =
                          chartStyle === 'combo' && barSeries.length === 1 && eff !== 'cone' && eff !== 'pyramid';
                        const showRefBarLbl =
                          (chartStyle !== 'refbar' && chartStyle !== 'barmean') ||
                          ds.categories.length <= 12;
                        if (showValueLabels && showRefBarLbl && bh > 0 && chartStyle !== 'barmean') {
                          pendingLabels.push({
                            key: `blbl-${s.id}-${cat}`,
                            x: bx + barW / 2,
                            y: insideComboBar ? by + bh - 13 : Math.max(plotY + 11, by - 7),
                            fill: insideComboBar ? '#ffffff' : textFill,
                            text: formatValLabel(val),
                            halo: !insideComboBar,
                          });
                        }

                        return (
                          <g key={`bar-${s.id}-${cat}`}>
                            {eff === 'cone' || eff === 'pyramid' ? (
                              <polygon
                                points={`${bx},${plotY + plotH} ${bx + barW / 2},${by} ${bx + barW},${plotY + plotH}`}
                                fill={fillHex}
                                opacity={isActive ? 1 : 0.92}
                                stroke={isActive ? textFill : 'none'}
                                strokeWidth={isActive ? 1.5 : 0}
                                className="cursor-pointer"
                                onMouseEnter={() => setHovered(meta)}
                                onMouseLeave={() => setHovered(null)}
                                onClick={() => setSelected(meta)}
                              />
                            ) : (
                              <rect
                                x={bx}
                                y={by}
                                width={barW}
                                height={bh}
                                rx={
                                  chartStyle === 'refbar'
                                    ? 0
                                    : chartStyle === 'barmean'
                                      ? 1
                                      : eff === 'cylinder'
                                        ? Math.min(18, barW / 2)
                                        : 4
                                }
                                fill={fillHex}
                                opacity={
                                  isActive ? 1 : chartStyle === 'refbar' || chartStyle === 'barmean' ? 0.96 : 0.92
                                }
                                stroke={
                                  isActive
                                    ? textFill
                                    : chartStyle === 'barmean'
                                      ? '#2F5597'
                                      : 'none'
                                }
                                strokeWidth={isActive ? 1.8 : chartStyle === 'barmean' ? 1.2 : 0}
                                className="cursor-pointer"
                                onMouseEnter={() => setHovered(meta)}
                                onMouseLeave={() => setHovered(null)}
                                onClick={() => setSelected(meta)}
                              />
                            )}
                          </g>
                        );
                      });
                    })}

                  {/* Horizontal Orange Mean Line for Bar + Mean */}
                  {chartStyle === 'barmean' &&
                    ds.categories.length > 0 &&
                    seriesList[0] &&
                    (() => {
                      const explicitMean =
                        seriesList.length > 1 && /mean|avg|average/i.test(seriesList[1].label)
                          ? seriesList[1]
                          : null;
                      const meanVal = explicitMean
                        ? computeSeriesMean(explicitMean.values.slice(0, ds.categories.length))
                        : computeSeriesMean(seriesList[0].values.slice(0, ds.categories.length));
                      if (meanVal === null) return null;
                      const my = normYRaw(meanVal, plotY, plotH);
                      const xStart = plotX + bandW / 2;
                      const xEnd = plotX + (ds.categories.length - 0.5) * bandW;
                      return (
                        <g>
                          <line
                            x1={xStart}
                            y1={my}
                            x2={xEnd}
                            y2={my}
                            stroke="#ED7D31"
                            strokeWidth={3.8 * fs}
                            strokeLinecap="round"
                          />
                        </g>
                      );
                    })()}

                  {/* 2. Lollipop series */}
                  {lollipopSeries.length > 0 &&
                    ds.categories.map((cat, cIdx) => {
                      const groupX = plotX + cIdx * bandW;
                      const innerPad = bandW * 0.16;
                      const stepW =
                        (bandW - innerPad * 2) / Math.max(1, lollipopSeries.length);

                      return lollipopSeries.map((s, lIdx) => {
                        const val = s.values[cIdx] ?? 0;
                        const py = normY(val, plotY, plotH);
                        const px = groupX + innerPad + stepW * (lIdx + 0.5);
                        const meta = makeMeta(ds, cat, cIdx, s, val);

                        if (showValueLabels) {
                          pendingLabels.push({
                            key: `llbl-${s.id}-${cat}`,
                            x: px,
                            y: py - 12,
                            fill: textFill,
                            text: formatValLabel(val),
                            halo: true,
                          });
                        }

                        return (
                          <g key={`lolli-${s.id}-${cat}`}>
                            <line
                              x1={px}
                              y1={plotY + plotH}
                              x2={px}
                              y2={py}
                              stroke={s.color}
                              strokeWidth={3.2 * fs}
                              strokeLinecap="round"
                            />
                            <circle
                              cx={px}
                              cy={py}
                              r={6.5 * fs}
                              fill={s.color}
                              stroke={haloStroke}
                              strokeWidth="2"
                              className="cursor-pointer"
                              onMouseEnter={() => setHovered(meta)}
                              onMouseLeave={() => setHovered(null)}
                              onClick={() => setSelected(meta)}
                            />
                          </g>
                        );
                      });
                    })}

                  {/* 3. Line / Area / Step / Target Lines (render dashed/target lines first, primary solid on top) */}
                  {[...lineSeries]
                    .sort((a, b) => {
                      const aIdx = seriesList.findIndex((x) => x.id === a.id);
                      const bIdx = seriesList.findIndex((x) => x.id === b.id);
                      return bIdx - aIdx;
                    })
                    .map((s) => {
                      const sIdx = seriesList.findIndex((x) => x.id === s.id);
                      const isPrimaryRef = chartStyle === 'refline' && sIdx === 0;
                      const pts = ds.categories.map((_, cIdx) => {
                        const val = s.values[cIdx] ?? 0;
                        return {
                          x: plotX + cIdx * bandW + bandW / 2,
                          y: normYRaw(val, plotY, plotH),
                          val,
                        };
                      });

                      const linePath =
                        chartStyle === 'step'
                          ? pts
                              .map((p, idx) =>
                                idx === 0 ? `M ${p.x} ${p.y}` : `H ${p.x} V ${p.y}`,
                              )
                              .join(' ')
                          : pts
                              .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
                              .join(' ');
                      const areaPath =
                        pts.length > 0
                          ? `${linePath} L ${pts[pts.length - 1].x} ${plotY + plotH} L ${pts[0].x} ${plotY + plotH} Z`
                          : '';

                      const defaultDash =
                        chartStyle === 'refline'
                          ? sIdx === 0
                            ? undefined
                            : '11 8'
                          : chartStyle === 'combo'
                            ? sIdx === 2
                              ? '6 4'
                              : sIdx >= 3
                                ? '3 3'
                                : undefined
                            : undefined;
                      const dash = getDashArray(s.lineStyle, defaultDash);
                      const showDots =
                        chartStyle !== 'refline' || isPrimaryRef || s.lineStyle === 'solid';

                      return (
                        <g key={`line-${s.id}`}>
                          {chartStyle === 'area' && areaPath && (
                            <path d={areaPath} fill={s.color} fillOpacity="0.16" />
                          )}
                          <path
                            d={linePath}
                            fill="none"
                            stroke={s.color}
                            strokeWidth={(isPrimaryRef ? 3.8 : chartStyle === 'refline' ? 3.1 : 2.8) * fs}
                            strokeDasharray={dash}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          {pts.map((p, cIdx) => {
                            const meta = makeMeta(ds, ds.categories[cIdx], cIdx, s, p.val);
                            const shouldShowLabel =
                              showValueLabels &&
                              (chartStyle === 'refline'
                                ? isPrimaryRef
                                : sIdx === 0 || sIdx === 1 || s.renderType === 'line');
                            return (
                              <g key={`${s.id}-${cIdx}`}>
                                <circle
                                  cx={p.x}
                                  cy={p.y}
                                  r={showDots ? (isPrimaryRef ? 5.8 : 4.8) * fs : 7}
                                  fill={showDots ? s.color : 'transparent'}
                                  stroke={showDots ? haloStroke : 'none'}
                                  strokeWidth={showDots ? '1.8' : '0'}
                                  className="cursor-pointer"
                                  onMouseEnter={() => setHovered(meta)}
                                  onMouseLeave={() => setHovered(null)}
                                  onClick={() => setSelected(meta)}
                                />
                                {shouldShowLabel && (
                                  <text
                                    x={p.x}
                                    y={p.y - (sIdx === 0 ? 13 : -17)}
                                    textAnchor="middle"
                                    fill={
                                      customTextColor && customTextColor.trim()
                                        ? customTextColor.trim()
                                        : s.color
                                    }
                                    stroke={haloStroke}
                                    strokeWidth="4"
                                    strokeLinejoin="round"
                                    style={{ paintOrder: 'stroke' }}
                                    fontSize={(isPrimaryRef ? 12.2 : 10.5) * fs}
                                    fontWeight="700"
                                    fontFamily="JetBrains Mono, monospace"
                                  >
                                    {formatValLabel(p.val, ds.unit, chartStyle === 'refline')}
                                  </text>
                                )}
                              </g>
                            );
                          })}
                        </g>
                      );
                    })}

                  </g>

                  {/* 4. Top-layer Bar / Cone / Lollipop Value Labels with crisp halo */}
                  {pendingLabels.map((lbl) => (
                    <text
                      key={lbl.key}
                      x={lbl.x}
                      y={lbl.y}
                      textAnchor="middle"
                      fill={lbl.fill}
                      stroke={lbl.halo ? haloStroke : 'none'}
                      strokeWidth={lbl.halo ? '4.5' : '0'}
                      strokeLinejoin="round"
                      style={lbl.halo ? { paintOrder: 'stroke' } : undefined}
                      fontSize={10 * fs}
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {lbl.text}
                    </text>
                  ))}
                </g>
              );
            })()}

          {/* Stacked Bar */}
          {chartStyle === 'stacked' &&
            ds.categories.map((cat, cIdx) => {
              const barW = Math.min(72, bandW * (0.48 * (0.85 + fs * 0.15)));
              const bx = plotX + cIdx * bandW + (bandW - barW) / 2;
              let runningY = plotY + plotH;
              let total = 0;

              return (
                <g key={cat}>
                  {seriesList.map((s) => {
                    const val = s.values[cIdx] ?? 0;
                    total += val;
                    const bh = Math.max(2, (val / scale.max) * plotH);
                    runningY -= bh;
                    const meta = makeMeta(ds, cat, cIdx, s, val);
                    return (
                      <rect
                        key={`${s.id}-${cat}`}
                        x={bx}
                        y={runningY}
                        width={barW}
                        height={Math.max(1, bh - 1.5)}
                        rx="2"
                        fill={s.color}
                        className="cursor-pointer"
                        onMouseEnter={() => setHovered(meta)}
                        onMouseLeave={() => setHovered(null)}
                        onClick={() => setSelected(meta)}
                      />
                    );
                  })}
                  {showValueLabels && (
                    <text
                      x={bx + barW / 2}
                      y={runningY - 7}
                      textAnchor="middle"
                      fill={textFill}
                      fontSize={11 * fs}
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {formatValLabel(total)}
                    </text>
                  )}
                </g>
              );
            })}

          {/* Scatter / Dot Plot */}
          {chartStyle === 'scatter' &&
            ds.categories.map((cat, cIdx) =>
              seriesList.map((s, sIdx) => {
                const val = s.values[cIdx] ?? 0;
                const spread = (sIdx - (seriesList.length - 1) / 2) * (14 * fs);
                const px = plotX + cIdx * bandW + bandW / 2 + spread;
                const py = normY(val, plotY, plotH);
                const meta = makeMeta(ds, cat, cIdx, s, val);
                return (
                  <g key={`scatter-${s.id}-${cat}`}>
                    <line
                      x1={px}
                      y1={py}
                      x2={px}
                      y2={plotY + plotH}
                      stroke={gridStroke}
                      strokeDasharray="2 3"
                    />
                    <circle
                      cx={px}
                      cy={py}
                      r={7.5 * fs}
                      fill={s.color}
                      fillOpacity="0.9"
                      stroke={haloStroke}
                      strokeWidth="2"
                      className="cursor-pointer"
                      onMouseEnter={() => setHovered(meta)}
                      onMouseLeave={() => setHovered(null)}
                      onClick={() => setSelected(meta)}
                    />
                    {showValueLabels && sIdx === 0 && (
                      <text
                        x={px}
                        y={py - 12}
                        textAnchor="middle"
                        fill={textFill}
                        stroke={haloStroke}
                        strokeWidth="3"
                        style={{ paintOrder: 'stroke' }}
                        fontSize={10.5 * fs}
                        fontWeight="700"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {formatValLabel(val)}
                      </text>
                    )}
                  </g>
                );
              }),
            )}

          {renderAxisCaptions()}
        </g>
      );
    };

    const titleBand = showTitle && chartTitle.trim() ? 34 : 0;
    const legendBand = showLegend && legendSeries.length > 0 ? 36 : 0;
    const contentTop = 10 + titleBand;
    const contentH = viewH - contentTop - legendBand - 8;

    return (
      <div className={`relative flex h-full w-full items-start justify-center p-4 pb-36 pt-5 sm:px-8 ${stageBg}`}>
        <div
          data-testid="chart-2d-canvas"
          className={`relative flex h-full w-full max-w-6xl flex-col rounded-xl border p-4 shadow-xs ${cardBg}`}
        >
          {captionDragEnabled && (
            <div
              className={`pointer-events-none absolute top-2.5 left-4 z-10 hidden text-[11px] xl:block ${
                isDark ? 'text-slate-400' : 'text-slate-400'
              }`}
            >
              Drag axis captions to place
            </div>
          )}
          <svg
            ref={svgRef}
            viewBox={`0 0 ${viewW} ${viewH}`}
            preserveAspectRatio="xMidYMid meet"
            shapeRendering="geometricPrecision"
            textRendering="geometricPrecision"
            role="img"
            aria-label={`2D ${chartStyle} chart for ${datasets.map((d) => d.siteName).join(' and ')}`}
            onPointerMove={handleSvgPointerMove}
            onPointerUp={finishCaptionDrag}
            onPointerCancel={finishCaptionDrag}
            className="h-full w-full select-none"
          >
            {/* Chart Name */}
            {showTitle && chartTitle.trim() && (
              <text
                x={viewW / 2}
                y={26}
                textAnchor="middle"
                fill={textFill}
                fontSize={16 * fs}
                fontWeight="700"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {chartTitle}
              </text>
            )}

            {/* Chart Panels */}
            {isCompare && datasets.length >= 2 ? (
              <>
                {renderSinglePanel(datasets[0], 16, contentTop, viewW / 2 - 28, contentH)}
                <line
                  x1={viewW / 2}
                  y1={contentTop + 10}
                  x2={viewW / 2}
                  y2={contentTop + contentH - 10}
                  stroke={gridStroke}
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                {renderSinglePanel(datasets[1], viewW / 2 + 12, contentTop, viewW / 2 - 28, contentH)}
              </>
            ) : (
              renderSinglePanel(datasets[0], 20, contentTop, viewW - 40, contentH)
            )}

            {/* Centered Bottom Legend with Proportional Spacing */}
            {showLegend && legendSeries.length > 0 && (() => {
              const legendY = viewH - 16;
              const primaryDs = datasets[0];
              const meanVal =
                chartStyle === 'barmean' && primaryDs && legendSeries[0]
                  ? (() => {
                      const explicitMean =
                        legendSeries.length > 1 && /mean|avg|average/i.test(legendSeries[1].label)
                          ? legendSeries[1]
                          : null;
                      return explicitMean
                        ? computeSeriesMean(explicitMean.values.slice(0, primaryDs.categories.length))
                        : computeSeriesMean(legendSeries[0].values.slice(0, primaryDs.categories.length));
                    })()
                  : null;

              const legendEntries =
                chartStyle === 'barmean' && legendSeries[0]
                  ? [
                      {
                        id: legendSeries[0].id,
                        label: legendSeries[0].label,
                        color:
                          legendSeries[0].color.toUpperCase() === '#0284C7'
                            ? '#4472C4'
                            : legendSeries[0].color,
                        isLine: false,
                        dash: undefined as string | undefined,
                        isDot: false,
                      },
                      ...(meanVal !== null
                        ? [
                            {
                              id: '__barmean-line__',
                              label: `Mean — ${meanVal.toFixed(2)}${primaryDs?.unit ? ` ${primaryDs.unit}` : ''}`,
                              color: '#ED7D31',
                              isLine: true,
                              dash: undefined as string | undefined,
                              isDot: false,
                            },
                          ]
                        : []),
                    ]
                  : legendSeries.map((s, idx) => {
                      const effType =
                        s.renderType && s.renderType !== 'auto'
                          ? s.renderType
                          : chartStyle === 'combo'
                            ? idx === 0
                              ? 'bar'
                              : 'line'
                            : chartStyle === 'line' ||
                                chartStyle === 'area' ||
                                chartStyle === 'step' ||
                                chartStyle === 'refline'
                              ? 'line'
                              : 'bar';

                      const defaultDash =
                        chartStyle === 'refline' && idx > 0
                          ? '7 5'
                          : chartStyle === 'combo' && idx >= 2
                            ? '6 4'
                            : undefined;
                      const dash = getDashArray(s.lineStyle, defaultDash);

                      const legendSwatchHex =
                        chartStyle === 'refbar' && idx === 0 && s.color.toUpperCase() === '#0284C7'
                          ? '#6DA2D8'
                          : s.color;

                      return {
                        id: s.id,
                        label: s.label,
                        color: legendSwatchHex,
                        isLine: effType === 'line',
                        dash,
                        isDot: !dash,
                      };
                    });

              const itemWidths = legendEntries.map((s) => 44 + s.label.length * 7.2 * fs + 20);
              const totalW = itemWidths.reduce((a, b) => a + b, 0);
              let cursorX = viewW / 2 - totalW / 2;

              return (
                <g aria-label="2D chart legend">
                  {legendEntries.map((entry, idx) => {
                    const lx = cursorX;
                    cursorX += itemWidths[idx];

                    return (
                      <g key={`legend-${entry.id}`}>
                        {entry.isLine ? (
                          <>
                            <line
                              x1={lx}
                              y1={legendY - 4}
                              x2={lx + 26}
                              y2={legendY - 4}
                              stroke={entry.color}
                              strokeWidth="3.2"
                              strokeDasharray={entry.dash}
                              strokeLinecap="round"
                            />
                            {entry.isDot && (
                              <circle cx={lx + 13} cy={legendY - 4} r="4" fill={entry.color} />
                            )}
                          </>
                        ) : (
                          <rect
                            x={lx + 4}
                            y={legendY - 10}
                            width="14"
                            height="12"
                            rx={chartStyle === 'refbar' ? '0' : chartStyle === 'barmean' ? '1' : '3'}
                            fill={entry.color}
                          />
                        )}
                        <text
                          x={lx + 32}
                          y={legendY}
                          fill={textFill}
                          fontSize={12 * fs}
                          fontWeight="500"
                          fontFamily="DM Sans, sans-serif"
                        >
                          {entry.label}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })()}
          </svg>
        </div>

        {/* Floating Bar/Point Inspection Readout */}
        {activeInspector && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute top-7 right-10 z-20 w-64 rounded-lg border border-slate-200 bg-white/95 p-3.5 shadow-sm"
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
      </div>
    );
  },
);
