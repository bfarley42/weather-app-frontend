// ECharts with only the parts this app uses (tree-shaken), instead of the full
// 'echarts' build. Import as: import * as echarts from '../utils/echarts';
// Add a chart or component here before using it in an option, or ECharts will
// warn and skip it.
import { use as registerECharts } from 'echarts/core';
import { BarChart, CustomChart, LineChart, ScatterChart } from 'echarts/charts';
import {
  AxisPointerComponent, DataZoomComponent, GeoComponent, GridComponent, LegendComponent,
  MarkAreaComponent, MarkLineComponent, MarkPointComponent, TitleComponent, TooltipComponent,
  VisualMapComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

registerECharts([
  BarChart, CustomChart, LineChart, ScatterChart,
  AxisPointerComponent, DataZoomComponent, GeoComponent, GridComponent, LegendComponent,
  MarkAreaComponent, MarkLineComponent, MarkPointComponent, TitleComponent, TooltipComponent,
  VisualMapComponent,
  CanvasRenderer,
]);

export * from 'echarts/core';
export type { EChartsOption } from 'echarts';
