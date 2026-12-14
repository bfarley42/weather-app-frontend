// echarts-for-react bound to the tree-shaken ECharts in ./echarts (its default
// export pulls in the full library). Same props and ref API as 'echarts-for-react'.
import EChartsReactCore from 'echarts-for-react/esm/core';
import type { EChartsReactProps } from 'echarts-for-react/esm/types';
import * as echarts from './echarts';

export default class ReactECharts extends EChartsReactCore {
  constructor(props: EChartsReactProps) {
    super(props);
    this.echarts = echarts;
  }
}
