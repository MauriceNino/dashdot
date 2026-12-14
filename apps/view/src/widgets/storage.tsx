import type { StorageInfo, StorageLoad } from '@dashdot/common';
import { type Config, getEnabledItems } from '@dashdot/config';
import { faHdd } from '@fortawesome/free-solid-svg-icons';
import type { Variants } from 'framer-motion';
import { type FC, useMemo, useState } from 'react';
import { Bar, Cell, LabelList } from 'recharts';
import {
  DefaultPieChart,
  DefaultVertBarChart,
  VertBarStartLabel,
} from '../components/chart-components';
import {
  ChartContainer,
  MultiChartContainer,
} from '../components/chart-container';
import { HardwareInfoContainer } from '../components/hardware-info-container';
import { ThemedText } from '../components/text';
import { WidgetSwitch } from '../components/widget-switch';
import { useIsMobile } from '../services/mobile';
import { useSetting } from '../services/settings';
import { useTheme } from '../theme/theme-provider';
import { bytePrettyPrint } from '../utils/calculations';
import { toInfoTable } from '../utils/format';

const itemVariants: Variants = {
  initial: {
    opacity: 0,
    scale: 0.8,
  },
  animate: {
    opacity: 1,
    scale: 1,
  },
};

const removeDuplicates = (arr: string[] = []): string => {
  const amounts: Record<string, number> = {};
  for (const el of arr) {
    if (amounts[el]) amounts[el] = amounts[el] + 1;
    else amounts[el] = 1;
  }

  return Object.entries(amounts)
    .map(([key, val]) => (val === 1 ? key : `${val}x ${key}`))
    .join(', ');
};

type StorageChartProps = {
  load?: StorageLoad;
  index?: number;
  data: StorageInfo;
  config: Config;
  multiView: boolean;
  showPercentages: boolean;
  textOffset?: string;
  textSize?: string;
};
export const StorageChart: FC<StorageChartProps> = ({
  load,
  index,
  data,
  config,
  multiView,
  showPercentages,
  textOffset,
  textSize,
}) => {
  const theme = useTheme();

  const layoutNoVirtual = data.filter((l) => !l.virtual);
  const loadNoVirtual = load?.slice(0, layoutNoVirtual.length) ?? [];

  const totalSize = layoutNoVirtual.reduce((acc, s) => acc + s.size, 0);
  const totalUsed =
    loadNoVirtual.reduce((acc, curr) => acc + (curr >= 0 ? curr : 0), 0) ?? 0;
  const totalInvalid =
    loadNoVirtual.reduce(
      (acc, curr, i) => acc + (curr === -1 ? layoutNoVirtual[i].size : 0),
      0,
    ) ?? 0;
  const totalAvailable = Math.max(0, totalSize - totalUsed - totalInvalid);

  const usageArr = useMemo(() => {
    if (!multiView) return [];

    return data.map((d, i) => {
      const invalid = load?.[i] === -1;
      const used = invalid ? 0 : (load?.[i] ?? 0);
      const available = d.size - used;
      // e.g. a virtual drive whose mounts were not found
      const realPercent = d.size > 0 ? used / d.size : 0,
        usedPercent = Math.min(realPercent, 1);

      return {
        used,
        invalid,
        available,
        realPercent,
        usedPercent,
        availablePercent: 1 - usedPercent,
      };
    });
  }, [data, load, multiView]);

  const activeUsageArr =
    index != null
      ? usageArr.slice(
          index * config.storage.widget.items_per_page,
          index * config.storage.widget.items_per_page +
            config.storage.widget.items_per_page,
        )
      : usageArr;

  return (
    <MultiChartContainer layout>
      {multiView ? (
        <ChartContainer
          variants={itemVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          key="storage-chart-multi"
          contentLoaded={load != null}
          renderChart={(size) => (
            <DefaultVertBarChart
              width={size.width}
              height={size.height}
              data={activeUsageArr}
              tooltipRenderer={(x) => {
                const value = x.payload?.[0]?.payload as
                  | (typeof usageArr)[0]
                  | undefined;

                if (!value) {
                  return <ThemedText>? % Used</ThemedText>;
                }

                if (value.invalid)
                  return <ThemedText>No mount found</ThemedText>;

                return (
                  <>
                    <ThemedText>
                      {(value.realPercent * 100).toFixed(1)} % Used
                    </ThemedText>

                    <ThemedText>
                      {bytePrettyPrint(value.used)} /{' '}
                      {bytePrettyPrint(value.available + value.used)}
                    </ThemedText>
                  </>
                );
              }}
            >
              <Bar
                dataKey="usedPercent"
                stackId="stack"
                fill={theme.colors.storagePrimary}
                style={{ stroke: theme.colors.surface, strokeWidth: 4 }}
                radius={10}
                isAnimationActive={!showPercentages}
              >
                {showPercentages && (
                  <LabelList
                    position="insideLeft"
                    offset={15}
                    dataKey="realPercent"
                    content={
                      <VertBarStartLabel
                        labelRenderer={(value) =>
                          `%: ${(value * 100).toFixed(1)}`
                        }
                      />
                    }
                  />
                )}
              </Bar>
              <Bar
                dataKey="availablePercent"
                stackId="stack"
                opacity={0.2}
                radius={10}
              >
                {activeUsageArr.map((entry, index) => (
                  <Cell
                    fill={
                      entry.invalid ? theme.colors.surface : theme.colors.text
                    }
                    style={
                      entry.invalid
                        ? {
                            //TODO: Find out how to make the stroke width inset
                            stroke: theme.colors.text,
                            strokeWidth: 2,
                            paintOrder: 'fill',
                            strokeDasharray: '10',
                          }
                        : {
                            stroke: theme.colors.surface,
                            strokeWidth: 4,
                          }
                    }
                    // biome-ignore lint/suspicious/noArrayIndexKey: No better key available
                    key={`cell-${index}`}
                  />
                ))}
              </Bar>
            </DefaultVertBarChart>
          )}
        ></ChartContainer>
      ) : (
        <ChartContainer
          textLeft={
            showPercentages
              ? `%: ${((totalUsed / totalSize) * 100).toFixed(1)}`
              : undefined
          }
          textOffset={textOffset}
          textSize={textSize}
          variants={itemVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          key="storage-chart-single"
          contentLoaded={load != null}
          renderChart={(size) => (
            <DefaultPieChart
              data={[
                {
                  name: 'Used',
                  value: totalUsed,
                },
                {
                  name: 'Free',
                  value: totalAvailable,
                },
                {
                  name: 'No mount found',
                  value: totalInvalid,
                },
              ]}
              width={size.width}
              height={size.height}
              color={theme.colors.storagePrimary}
              hoverLabelRenderer={(label, value) =>
                `${((value / totalSize) * 100).toFixed(
                  1,
                )} % ${label}\n${bytePrettyPrint(value)} / ${bytePrettyPrint(
                  totalSize,
                )}`
              }
            >
              <Cell
                key="cell-used"
                fill={theme.colors.storagePrimary}
                style={{
                  transition: 'all .3s cubic-bezier(0.175, 0.885, 0.32, 1.275)',
                }}
              />
              <Cell
                key="cell-free"
                fill={theme.colors.text}
                opacity={0.2}
                style={{
                  transition: 'all .3s cubic-bezier(0.175, 0.885, 0.32, 1.275)',
                }}
              />
              <Cell
                key="cell-invalid"
                fill={theme.colors.surface}
                style={{
                  //TODO: Find out how to make the stroke width inset
                  stroke: theme.colors.text,
                  strokeWidth: 2,
                  paintOrder: 'fill',
                  strokeDasharray: '10',
                  transition: 'all .3s cubic-bezier(0.175, 0.885, 0.32, 1.275)',
                }}
                opacity={0.2}
              />
            </DefaultPieChart>
          )}
        ></ChartContainer>
      )}
    </MultiChartContainer>
  );
};

type StorageWidgetProps = {
  load?: StorageLoad;
  data: StorageInfo;
  config: Config;
};

export const StorageWidget: FC<StorageWidgetProps> = ({
  load,
  data,
  config,
}) => {
  const theme = useTheme();
  const isMobile = useIsMobile();
  const [page, setPage] = useState(0);

  const [splitView, setSplitView] = useSetting('splitStorage', false);
  const canHaveSplitView = data.length > 1;

  const infos = useMemo(() => {
    if (data.length > 1) {
      const brandShown = config.storage.labels.brand;
      const typeShown = config.storage.labels.type;
      const sizeShown = config.storage.labels.size;
      const raidShown = config.storage.labels.raid;

      return data.map((s) => {
        const brand = s.virtual
          ? s.disks[0].brand
          : removeDuplicates(
              s.disks.map((d) =>
                [
                  brandShown ? d.brand : undefined,
                  typeShown ? d.type : undefined,
                ]
                  .filter((x) => x)
                  .join(' '),
              ),
            );
        const size = s.size;
        const raidGroup = s.raidLabel;

        return {
          label: s.virtual
            ? 'VIRT'
            : raidGroup
              ? `RAID${raidShown ? `\n=> ${raidGroup}` : ''}`
              : 'Drive',
          value: [
            brandShown || typeShown ? brand : undefined,
            sizeShown ? bytePrettyPrint(size) : undefined,
          ]
            .filter((x) => x)
            .join('\n=> '),
        };
      });
    } else {
      const brand = removeDuplicates(data[0]?.disks?.map(({ brand }) => brand));
      const size = data[0]?.size;
      const type = removeDuplicates(data[0]?.disks?.map(({ type }) => type));
      const isRaid = data[0]?.raidLabel != null;

      return toInfoTable(
        isRaid
          ? getEnabledItems(config.storage.labels)
          : getEnabledItems(config.storage.labels).filter((x) => x !== 'raid'),
        {
          brand: { label: 'Brand', value: brand },
          size: { label: 'Size', value: size ? bytePrettyPrint(size) : '' },
          type: { label: 'Type', value: type },
          raid: { label: 'Raid', value: data[0]?.raidLabel },
        },
      );
    }
  }, [config.storage.labels, data]);

  return (
    <HardwareInfoContainer
      color={theme.colors.storagePrimary}
      heading="Storage"
      infos={infos}
      infosPerPage={data.length > 1 ? config.storage.widget.items_per_page : 7}
      icon={faHdd}
      extraContent={
        canHaveSplitView ? (
          <WidgetSwitch
            label="Split View"
            checked={splitView}
            onChange={() => setSplitView(!splitView)}
          />
        ) : undefined
      }
      onPageChange={setPage}
    >
      <StorageChart
        showPercentages={config.general.always_show_percentages || isMobile}
        load={load}
        index={page}
        config={config}
        data={data}
        multiView={canHaveSplitView && splitView}
      />
    </HardwareInfoContainer>
  );
};
