import React, { useEffect, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type IPrimitivePaneRenderer,
  type IPrimitivePaneView,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type ISeriesPrimitive,
  type SeriesAttachedParameter,
  type SeriesMarker,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import type {
  Candle,
  LunarEvent,
  MarketStructureAnalysis,
  TimezoneOption,
} from '../shared/types.ts';
import { formatTimestampInTimezone } from '../engine/astronomy.ts';

export interface ChartLayerToggles {
  lunarMarkers: boolean;
  keyLevels: boolean;
  swings: boolean;
  sweeps: boolean;
  mss: boolean;
  fvgs: boolean;
  amd: boolean;
}

interface GoldChartProps {
  candles: Candle[];
  lunarEvents: LunarEvent[];
  structure: MarketStructureAnalysis | null;
  layers: ChartLayerToggles;
  timezone: TimezoneOption;
  focusTimestamp?: number | null;
  visibleRangeDays?: number | null;
  onSelectLunarEvent?: (event: LunarEvent) => void;
}

interface FvgBox {
  startTime: UTCTimestamp;
  endTime: UTCTimestamp;
  low: number;
  high: number;
  direction: 'bullish' | 'bearish';
}

class FvgZonesPrimitive implements ISeriesPrimitive<Time> {
  private _zones: FvgBox[] = [];
  private _chart: SeriesAttachedParameter<Time, SeriesType>['chart'] | null = null;
  private _series: SeriesAttachedParameter<Time, SeriesType>['series'] | null = null;
  private _requestUpdate: (() => void) | null = null;
  private _paneViews: readonly IPrimitivePaneView[];

  constructor() {
    const view: IPrimitivePaneView = {
      zOrder: () => 'bottom',
      renderer: (): IPrimitivePaneRenderer | null => {
        if (!this._chart || !this._series || this._zones.length === 0) return null;
        const timeScale = this._chart.timeScale();
        const series = this._series;
        const zones = this._zones;

        return {
          draw: (target) => {
            target.useMediaCoordinateSpace(({ context, mediaSize }) => {
              context.save();
              for (const z of zones) {
                const x1Raw = timeScale.timeToCoordinate(z.startTime);
                const x2Raw = timeScale.timeToCoordinate(z.endTime);
                const yTop = series.priceToCoordinate(z.high);
                const yBot = series.priceToCoordinate(z.low);
                if (yTop === null || yBot === null) continue;

                const x1 = x1Raw !== null ? x1Raw : 0;
                const x2 = x2Raw !== null ? Math.max(x1 + 12, x2Raw) : Math.min(mediaSize.width, x1 + 64);
                if (x2 < 0 || x1 > mediaSize.width) continue;

                const top = Math.min(yTop, yBot);
                const height = Math.max(2, Math.abs(yBot - yTop));
                const width = Math.max(4, x2 - x1);

                const isBull = z.direction === 'bullish';
                context.fillStyle = isBull
                  ? 'rgba(54, 181, 138, 0.14)'
                  : 'rgba(214, 109, 114, 0.14)';
                context.strokeStyle = isBull
                  ? 'rgba(54, 181, 138, 0.45)'
                  : 'rgba(214, 109, 114, 0.45)';
                context.lineWidth = 1;

                context.fillRect(x1, top, width, height);
                context.beginPath();
                context.moveTo(x1, top);
                context.lineTo(x1 + width, top);
                context.moveTo(x1, top + height);
                context.lineTo(x1 + width, top + height);
                context.stroke();
              }
              context.restore();
            });
          },
        };
      },
    };
    this._paneViews = [view];
  }

  attached(param: SeriesAttachedParameter<Time, SeriesType>): void {
    this._chart = param.chart;
    this._series = param.series;
    this._requestUpdate = param.requestUpdate;
  }

  detached(): void {
    this._chart = null;
    this._series = null;
    this._requestUpdate = null;
  }

  setZones(zones: FvgBox[]): void {
    this._zones = zones;
    this._requestUpdate?.();
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this._paneViews;
  }
}

function snapTimeToClosestCandle(targetTime: number, candles: Candle[]): number | null {
  if (candles.length === 0) return null;
  let best = candles[0].time;
  let minDiff = Math.abs(candles[0].time - targetTime);
  for (let i = 1; i < candles.length; i++) {
    const diff = Math.abs(candles[i].time - targetTime);
    if (diff < minDiff) {
      minDiff = diff;
      best = candles[i].time;
    }
  }
  return best;
}

export const GoldChart: React.FC<GoldChartProps> = ({
  candles,
  lunarEvents,
  structure,
  layers,
  timezone,
  focusTimestamp,
  visibleRangeDays = 180,
  onSelectLunarEvent,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick', Time> | null>(null);
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const fvgPrimitiveRef = useRef<FvgZonesPrimitive | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const disposedRef = useRef<boolean>(false);

  const candlesRef = useRef<Candle[]>(candles);
  const candleByTimeRef = useRef<Map<number, Candle>>(new Map());
  const lunarEventsRef = useRef<LunarEvent[]>(lunarEvents);
  const onSelectLunarEventRef = useRef(onSelectLunarEvent);

  const [hoverCandle, setHoverCandle] = useState<Candle | null>(
    candles[candles.length - 1] ?? null
  );

  useEffect(() => {
    onSelectLunarEventRef.current = onSelectLunarEvent;
  }, [onSelectLunarEvent]);

  // Mount and dispose chart strictly once per component lifecycle
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    disposedRef.current = false;

    const chart = createChart(container, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: '#10151D' },
        textColor: '#8D99AE',
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#192535' },
        horzLines: { color: '#192535' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#4A596E', width: 1, style: LineStyle.Dashed },
        horzLine: { color: '#4A596E', width: 1, style: LineStyle.Dashed },
      },
      rightPriceScale: {
        borderColor: '#253447',
      },
      timeScale: {
        borderColor: '#253447',
        timeVisible: true,
        secondsVisible: false,
      },
      width: container.clientWidth || 640,
      height: container.clientHeight || 460,
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#36B58A',
      downColor: '#D66D72',
      borderVisible: false,
      wickUpColor: '#36B58A',
      wickDownColor: '#D66D72',
    });

    const markersPlugin = createSeriesMarkers(candleSeries, []);
    const fvgPrimitive = new FvgZonesPrimitive();
    candleSeries.attachPrimitive(fvgPrimitive);

    chartRef.current = chart;
    seriesRef.current = candleSeries;
    markersPluginRef.current = markersPlugin;
    fvgPrimitiveRef.current = fvgPrimitive;

    const crosshairHandler = (param: { time?: Time }) => {
      if (disposedRef.current) return;
      const latestCandles = candlesRef.current;
      if (!param.time || typeof param.time !== 'number') {
        setHoverCandle(latestCandles[latestCandles.length - 1] ?? null);
        return;
      }
      const match = candleByTimeRef.current.get(param.time);
      if (match) setHoverCandle(match);
    };

    const clickHandler = (param: { time?: Time }) => {
      if (disposedRef.current) return;
      const cb = onSelectLunarEventRef.current;
      const events = lunarEventsRef.current;
      if (!param.time || !cb || events.length === 0) return;

      const clickedSec = Number(param.time);
      let closest: LunarEvent | null = null;
      let minDiff = Infinity;
      for (const ev of events) {
        const d = Math.abs(ev.timestamp - clickedSec);
        if (d < minDiff) {
          minDiff = d;
          closest = ev;
        }
      }
      if (closest && minDiff <= 86400 * 3) {
        cb(closest);
      }
    };

    chart.subscribeCrosshairMove(crosshairHandler);
    chart.subscribeClick(clickHandler);

    return () => {
      disposedRef.current = true;
      try {
        chart.unsubscribeCrosshairMove(crosshairHandler);
        chart.unsubscribeClick(clickHandler);
      } catch {
        // Ignore if already torn down
      }
      try {
        markersPlugin.detach();
      } catch {
        // Ignore if already disposed
      }
      try {
        candleSeries.detachPrimitive(fvgPrimitive);
      } catch {
        // Ignore if already disposed
      }
      priceLinesRef.current = [];
      fvgPrimitiveRef.current = null;
      markersPluginRef.current = null;
      seriesRef.current = null;
      chartRef.current = null;
      try {
        chart.remove();
      } catch {
        // Ignore if already disposed
      }
    };
  }, []);

  // Update chart series, markers, shaded FVG boxes, and price lines
  useEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    const markersPlugin = markersPluginRef.current;
    const fvgPrimitive = fvgPrimitiveRef.current;
    if (
      disposedRef.current ||
      !chart ||
      !series ||
      !markersPlugin ||
      !fvgPrimitive ||
      candles.length === 0
    ) {
      return;
    }

    candlesRef.current = candles;
    lunarEventsRef.current = lunarEvents;

    const byTime = new Map<number, Candle>();
    const idxByTime = new Map<number, number>();
    candles.forEach((c, idx) => {
      byTime.set(c.time, c);
      idxByTime.set(c.time, idx);
    });
    candleByTimeRef.current = byTime;

    const formatted = candles.map((c) => ({
      time: c.time as UTCTimestamp,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));
    series.setData(formatted);
    setHoverCandle(candles[candles.length - 1]);

    // Clear previous price lines safely
    for (const line of priceLinesRef.current) {
      try {
        series.removePriceLine(line);
      } catch {
        // Ignore stale price line
      }
    }
    priceLinesRef.current = [];

    // Deduplicate markers per candle timestamp + side (aboveBar / belowBar) using strict priority:
    // Lunar (5) > Sweep (4) > MSS (3) > Structural Swing (2) > AMD (1)
    type MarkerSlot = { priority: number; marker: SeriesMarker<Time> };
    const aboveByTime = new Map<number, MarkerSlot>();
    const belowByTime = new Map<number, MarkerSlot>();

    const placeMarker = (
      timeSec: number,
      position: 'aboveBar' | 'belowBar',
      priority: number,
      marker: SeriesMarker<Time>
    ) => {
      const slotMap = position === 'aboveBar' ? aboveByTime : belowByTime;
      const existing = slotMap.get(timeSec);
      if (!existing || priority > existing.priority) {
        slotMap.set(timeSec, { priority, marker });
      }
    };

    if (layers.lunarMarkers) {
      for (const ev of lunarEvents) {
        const snapped = snapTimeToClosestCandle(ev.timestamp, candles);
        if (snapped === null) continue;
        const shortLabel =
          ev.phase === 'New Moon'
            ? 'NM'
            : ev.phase === 'First Quarter'
              ? 'FQ'
              : ev.phase === 'Full Moon'
                ? 'FM'
                : 'LQ';
        placeMarker(snapped, 'aboveBar', 5, {
          time: snapped as UTCTimestamp,
          position: 'aboveBar',
          color: '#C6A66A',
          shape: 'circle',
          text: shortLabel,
        });
      }
    }

    if (structure && layers.sweeps) {
      for (const sw of structure.sweeps.slice(-40)) {
        const pos = sw.direction === 'bullish_sweep' ? 'belowBar' : 'aboveBar';
        placeMarker(sw.time, pos, 4, {
          time: sw.time as UTCTimestamp,
          position: pos,
          color: sw.direction === 'bullish_sweep' ? '#36B58A' : '#D66D72',
          shape: sw.direction === 'bullish_sweep' ? 'arrowUp' : 'arrowDown',
          text: 'SW',
        });
      }
    }

    if (structure && layers.mss) {
      const displacedMss = structure.mssEvents.filter((m) => m.hasDisplacement);
      for (const ms of displacedMss.slice(-24)) {
        const pos = ms.direction === 'bullish' ? 'belowBar' : 'aboveBar';
        placeMarker(ms.time, pos, 3, {
          time: ms.time as UTCTimestamp,
          position: pos,
          color: '#D9DDE4',
          shape: 'square',
          text: 'MSS',
        });
      }
    }

    if (structure && layers.swings) {
      for (const sw of structure.swings.slice(-36)) {
        const isHigh = sw.type === 'high';
        const pos = isHigh ? 'aboveBar' : 'belowBar';
        placeMarker(sw.time, pos, 2, {
          time: sw.time as UTCTimestamp,
          position: pos,
          color: isHigh ? '#E2B86B' : '#7BA4CC',
          shape: isHigh ? 'arrowDown' : 'arrowUp',
          text: isHigh ? 'H' : 'L',
        });
      }
    }

    if (structure && layers.amd) {
      for (const amd of structure.amdSequences.slice(-14)) {
        const snapped = snapTimeToClosestCandle(amd.startTime, candles);
        if (snapped === null) continue;
        placeMarker(snapped, 'belowBar', 1, {
          time: snapped as UTCTimestamp,
          position: 'belowBar',
          color: amd.distributionCompleted ? '#C6A66A' : '#8D99AE',
          shape: 'circle',
          text: 'AMD',
        });
      }
    }

    const markers: SeriesMarker<Time>[] = [
      ...Array.from(aboveByTime.values()).map((s) => s.marker),
      ...Array.from(belowByTime.values()).map((s) => s.marker),
    ].sort((a, b) => Number(a.time) - Number(b.time));
    markersPlugin.setMarkers(markers);

    // Event-anchored PDH/PDL/PWH/PWL lines
    const nextLines: IPriceLine[] = [];
    if (structure && layers.keyLevels) {
      const { pdh, pdl, pwh, pwl } = structure.keyLevels;
      if (pdh !== null) {
        nextLines.push(
          series.createPriceLine({
            price: pdh,
            color: '#6D7B91',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: 'PDH',
          })
        );
      }
      if (pdl !== null) {
        nextLines.push(
          series.createPriceLine({
            price: pdl,
            color: '#6D7B91',
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: 'PDL',
          })
        );
      }
      if (pwh !== null) {
        nextLines.push(
          series.createPriceLine({
            price: pwh,
            color: '#C6A66A',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: 'PWH',
          })
        );
      }
      if (pwl !== null) {
        nextLines.push(
          series.createPriceLine({
            price: pwl,
            color: '#C6A66A',
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: 'PWL',
          })
        );
      }
    }
    priceLinesRef.current = nextLines;

    // Shaded FVG Rectangular Zones (scoped around focused window or latest bars)
    if (structure && layers.fvgs && structure.fvgs.length > 0) {
      const anchorSec = focusTimestamp ?? candles[candles.length - 1].time;
      const nearbyFvgs = structure.fvgs
        .filter((f) => Math.abs(f.startTime - anchorSec) <= (visibleRangeDays ?? 365) * 86400)
        .slice(-8);
      const selectedFvgs = nearbyFvgs.length > 0 ? nearbyFvgs : structure.fvgs.slice(-6);

      const boxes: FvgBox[] = selectedFvgs.map((f) => {
        const startIdx = idxByTime.get(f.startTime) ?? 0;
        const endIdx = Math.min(candles.length - 1, startIdx + 16);
        return {
          startTime: f.startTime as UTCTimestamp,
          endTime: candles[endIdx].time as UTCTimestamp,
          low: f.low,
          high: f.high,
          direction: f.direction,
        };
      });
      fvgPrimitive.setZones(boxes);
    } else {
      fvgPrimitive.setZones([]);
    }

    if (visibleRangeDays === null || candles.length < 2) {
      chart.timeScale().fitContent();
      return;
    }

    const firstTime = candles[0].time;
    const lastTime = candles[candles.length - 1].time;
    const spanSec = visibleRangeDays * 86400;

    let fromTime = Math.max(firstTime, lastTime - spanSec);
    let toTime = lastTime;

    if (focusTimestamp) {
      const snappedFocus = snapTimeToClosestCandle(focusTimestamp, candles) ?? focusTimestamp;
      const halfSpan = spanSec / 2;
      fromTime = snappedFocus - halfSpan;
      toTime = snappedFocus + halfSpan;

      if (fromTime < firstTime) {
        fromTime = firstTime;
        toTime = Math.min(lastTime, firstTime + spanSec);
      } else if (toTime > lastTime) {
        toTime = lastTime;
        fromTime = Math.max(firstTime, lastTime - spanSec);
      }
    }

    const snappedFrom = snapTimeToClosestCandle(fromTime, candles) ?? firstTime;
    const snappedTo = snapTimeToClosestCandle(toTime, candles) ?? lastTime;

    if (snappedFrom < snappedTo) {
      chart.timeScale().setVisibleRange({
        from: snappedFrom as UTCTimestamp,
        to: snappedTo as UTCTimestamp,
      });
    } else {
      chart.timeScale().fitContent();
    }
  }, [candles, lunarEvents, structure, layers, focusTimestamp, visibleRangeDays]);

  const activeBar = hoverCandle ?? candles[candles.length - 1] ?? null;

  return (
    <div className="flex flex-col h-full">
      {/* Live OHLC Crosshair Readout */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-[#253447] bg-[#141D29] text-xs font-mono tabular-nums">
        <div className="flex flex-wrap items-center gap-4">
          <span className="font-semibold text-[#D9DDE4]">XAUUSD</span>
          {activeBar ? (
            <>
              <span className="text-[#8D99AE]">
                {formatTimestampInTimezone(activeBar.time, timezone)}
              </span>
              <span>
                O <span className="text-[#D9DDE4]">{activeBar.open.toFixed(2)}</span>
              </span>
              <span>
                H <span className="text-[#D9DDE4]">{activeBar.high.toFixed(2)}</span>
              </span>
              <span>
                L <span className="text-[#D9DDE4]">{activeBar.low.toFixed(2)}</span>
              </span>
              <span>
                C{' '}
                <span
                  className={
                    activeBar.close >= activeBar.open ? 'text-[#36B58A]' : 'text-[#D66D72]'
                  }
                >
                  {activeBar.close.toFixed(2)}
                </span>
              </span>
            </>
          ) : (
            <span className="text-[#8D99AE]">No candles loaded</span>
          )}
        </div>
        <div className="text-[11px] text-[#8D99AE] flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="text-[#C6A66A]">NM/FQ/FM/LQ Lunar</span>
          <span>·</span>
          <span>
            <span className="text-[#E2B86B]">H</span>/<span className="text-[#7BA4CC]">L</span> Swings
          </span>
          <span>·</span>
          <span className="text-[#36B58A]">SW Sweep</span>
          <span>·</span>
          <span className="text-[#D9DDE4]">MSS</span>
          <span>·</span>
          <span>FVG</span>
        </div>
      </div>

      {/* Chart Canvas */}
      <div ref={containerRef} className="w-full flex-1 min-h-[420px] cursor-crosshair relative" />
    </div>
  );
};
