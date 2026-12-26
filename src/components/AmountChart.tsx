import { useMemo, useState, type ComponentProps } from 'react';
import ModalChart from './ModalChart';

type Props = Omit<ComponentProps<typeof ModalChart>, 'height' | 'onHour'> & {
  height: number | string;
  readouts: string[];
  darkMode: boolean;
};

export default function AmountChart({ readouts, height, option, darkMode, ...props }: Props) {
  const [index, select] = useState<number>();
  const chart = useMemo<Props['option']>(() => ({
    ...option,
    tooltip: {
      trigger: 'axis' as const, triggerOn: 'click', showContent: false,
      axisPointer: { type: 'line' as const, lineStyle: {
        width: 1, type: 'solid' as const, color: darkMode ? '#cbd5e1' : '#475569',
      } },
    },
  }), [option, darkMode]);
  return <>
    <div style={{ height }}>
      <ModalChart {...props} option={chart} onHour={select} />
    </div>
    <div role="status" className="amount-readout" style={{
      minHeight: readouts.some(line => line.includes('\n')) ? 36 : 18,
      whiteSpace: 'pre-line', textAlign: 'center', fontSize: 13, lineHeight: '18px',
      color: darkMode ? '#e2e8f0' : '#334155',
    }}>{index == null ? '' : readouts[index]}</div>
  </>;
}
