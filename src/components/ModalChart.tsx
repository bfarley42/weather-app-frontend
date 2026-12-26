import { useLayoutEffect, useRef } from 'react';
import * as echarts from '../utils/echarts';
import { motionQuery, openingDuration, revealDelay } from '../utils/chartMotion';

// ECharts animates line clips and bar heights natively. Its attached labels and
// mark lines need their own delay to follow that clip instead of appearing first.
function revealLabels(chart: echarts.ECharts, duration: number) {
  const zr = chart.getZr();
  zr.storage.getDisplayList(true);
  const axes = chart.getOption().xAxis as { data?: unknown[]; boundaryGap?: boolean; type?: string; min?: number; max?: number }[];
  const time = axes[0]?.type === 'time' || axes[0]?.type === 'value';
  const first = chart.convertToPixel({ xAxisIndex: 0 }, time ? axes[0].min! : 0);
  const step = chart.convertToPixel({ xAxisIndex: 0 }, time ? axes[0].max! : 1) - first;
  const count = axes[0]?.data?.length ?? 0;
  const edge = time || axes[0]?.boundaryGap === false ? 0 : .5;
  const left = first - edge * step;
  const width = time ? step : (count - 1 + edge * 2) * step;
  zr.storage.traverse(el => {
    const label = el.getTextContent();
    if (!label || !label.style.text) return;
    // ECharts starts bar labels at zero opacity. Finish its built-in fade
    // before taking that final opacity as the target of our timed reveal.
    label.stopAnimation(undefined, true);
    const bounds = label.getBoundingRect();
    const [x] = label.transformCoordToGlobal(bounds.x + bounds.width / 2, bounds.y);
    const timing = { duration: 110, delay: revealDelay(width > 0 ? (x - left) / width : x / chart.getWidth(), duration) };
    label.animateFrom({ style: { opacity: 0 } }, timing);
    if (label.style.text === 'Now' && el instanceof echarts.graphic.Group) {
      const line = el.childOfName('line') as InstanceType<typeof echarts.graphic.Line> | undefined;
      line?.animateFrom({ style: { opacity: 0 } }, timing);
    }
  });
}

interface Props {
  option: echarts.EChartsOption;
  height?: number;
  label?: string;
  inputs?: unknown[];
  onHour?: (time: number) => void;
}

// Key by local day (and the temperature switch). A refresh updates this
// instance without replaying its entrance, even if the option is rebuilt.
export default function ModalChart({ option, height, label, inputs, onHour }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const instance = useRef<echarts.ECharts | null>(null);
  const previous = useRef<unknown[] | null>(null);
  useLayoutEffect(() => {
    const el = root.current!;
    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    instance.current = chart;
    if (onHour) chart.on('updateAxisPointer', event => {
      const axis = (event as { axesInfo?: { axisDim: string; value: number }[] }).axesInfo?.find(a => a.axisDim === 'x');
      if (axis) onHour(axis.value);
    });
    const observer = new ResizeObserver(() => {
      // The initial delivery is not a resize. A redundant resize stops ECharts' clip.
      if (Math.abs(el.clientWidth - chart.getWidth()) >= 1 || Math.abs(el.clientHeight - chart.getHeight()) >= 1)
        chart.resize();
    });
    observer.observe(el);
    const media = window.matchMedia(motionQuery);
    const stop = () => { if (media.matches) chart.setOption({ animation: false }); };
    media.addEventListener('change', stop);
    return () => {
      observer.disconnect();
      media.removeEventListener('change', stop);
      chart.dispose();
      instance.current = null;
      previous.current = null;
    };
  }, [onHour]);
  useLayoutEffect(() => {
    const chart = instance.current!;
    const next = inputs ?? [option];
    const prev = previous.current;
    if (prev && prev.length === next.length && next.every((item, i) => Object.is(item, prev[i]))) return;
    const duration = openingDuration(Number(option.animationDuration), window.matchMedia(motionQuery).matches, !prev);
    previous.current = next;
    chart.setOption({ ...option, animation: duration > 0, animationDuration: duration,
      animationEasing: 'cubicOut', animationDurationUpdate: 0 }, true);
    if (duration) revealLabels(chart, duration);
  }, [option, inputs]);
  return <div ref={root} style={{ height: height ?? '100%', width: '100%' }}
    role={label ? 'img' : undefined} aria-label={label} />;
}
