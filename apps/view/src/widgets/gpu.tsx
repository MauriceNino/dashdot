import type { GpuInfo } from '@dashdot/common';
import { type Config, getEnabledItems } from '@dashdot/config';
import { faDesktop } from '@fortawesome/free-solid-svg-icons';
import { type FC, useMemo, useState } from 'react';
import { YAxis } from 'recharts';
import { DefaultAreaChart } from '../components/chart-components';
import {
  ChartContainer,
  MultiChartContainer,
} from '../components/chart-container';
import { HardwareInfoContainer } from '../components/hardware-info-container';
import { useIsMobile } from '../services/mobile';
import { useGpuLoad } from '../services/page-data';
import { useTheme } from '../theme/theme-provider';
import { bytePrettyPrint } from '../utils/calculations';
import { toInfoTable } from '../utils/format';
import type { ChartVal } from '../utils/types';

type GpuChartProps = {
  index: number;
  showPercentages: boolean;
  textOffset?: string;
  textSize?: string;
  filter?: string;
};

export const GpuChart: FC<GpuChartProps> = ({
  index,
  showPercentages,
  textOffset,
  textSize,
  filter,
}) => {
  const load = useGpuLoad();
  const theme = useTheme();

  const chartDataLoad = load.map((load, i) => ({
    x: i,
    y: load.layout[index].load,
  })) as ChartVal[];
  const chartDataMemory = load.map((load, i) => ({
    x: i,
    y: load.layout[index].memory,
  })) as ChartVal[];

  const chartLoad = (
    <ChartContainer
      contentLoaded={chartDataLoad.length > 1}
      textLeft={
        showPercentages
          ? `%: ${(chartDataLoad.at(-1)?.y as number)?.toFixed(1)} (Load)`
          : undefined
      }
      textOffset={textOffset}
      textSize={textSize}
      renderChart={(size) => (
        <DefaultAreaChart
          data={chartDataLoad}
          height={size.height}
          width={size.width}
          color={theme.colors.gpuPrimary}
          renderTooltip={(val) => `${val.payload?.[0]?.value?.toFixed(1)} %`}
        >
          <YAxis hide={true} type="number" domain={[-5, 105]} />
        </DefaultAreaChart>
      )}
    ></ChartContainer>
  );

  const chartMemory = (
    <ChartContainer
      contentLoaded={chartDataMemory.length > 1}
      textLeft={`%: ${(chartDataMemory.at(-1)?.y as number)?.toFixed(
        1,
      )} (Memory)`}
      textOffset={textOffset}
      textSize={textSize}
      renderChart={(size) => (
        <DefaultAreaChart
          data={chartDataMemory}
          height={size.height}
          width={size.width}
          color={theme.colors.gpuPrimary}
          renderTooltip={(val) => `${val.payload?.[0]?.value?.toFixed(1)} %`}
        >
          <YAxis hide={true} type="number" domain={[-5, 105]} />
        </DefaultAreaChart>
      )}
    ></ChartContainer>
  );

  if (filter === 'load')
    return <MultiChartContainer columns={1}>{chartLoad}</MultiChartContainer>;
  else if (filter === 'memory')
    return <MultiChartContainer columns={1}>{chartMemory}</MultiChartContainer>;
  else
    return (
      <MultiChartContainer columns={2}>
        {chartLoad}
        {chartMemory}
      </MultiChartContainer>
    );
};

type GpuWidgetProps = {
  data: GpuInfo;
  config: Config;
};

export const GpuWidget: FC<GpuWidgetProps> = ({ data, config }) => {
  const theme = useTheme();
  const isMobile = useIsMobile();
  const [page, setPage] = useState(0);
  // Device overrides are already applied by the server
  const infos = useMemo(
    () =>
      data.layout.flatMap(({ brand, model, memory }) =>
        toInfoTable(getEnabledItems(config.gpu.labels), {
          brand: { label: 'Brand', value: brand },
          model: { label: 'Model', value: model },
          memory: {
            label: 'Memory',
            value: memory ? bytePrettyPrint(memory * 1024 * 1024) : memory,
          },
        }),
      ),
    [config.gpu.labels, data.layout],
  );

  return (
    <HardwareInfoContainer
      color={theme.colors.gpuPrimary}
      heading="Graphics"
      infos={infos}
      infosPerPage={getEnabledItems(config.gpu.labels).length}
      icon={faDesktop}
      onPageChange={setPage}
    >
      <GpuChart
        showPercentages={config.general.always_show_percentages || isMobile}
        index={page}
      />
    </HardwareInfoContainer>
  );
};
