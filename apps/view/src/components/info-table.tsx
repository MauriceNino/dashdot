import { Tooltip } from 'antd';
import { motion, type Variants } from 'framer-motion';
import type { FC } from 'react';
import { cn } from '../utils/cn';
import type { InfoTableArr } from '../utils/format';
import { ThemedText } from './text';

const itemVariants: Variants = {
  initial: {
    opacity: 0,
    scale: 0.9,
  },
  animate: {
    opacity: 1,
    scale: 1,
  },
};

export type InfoTableProps = {
  infos: InfoTableArr;
  className?: string;
};

export const InfoTable: FC<
  InfoTableProps & {
    page: number;
    itemsPerPage: number;
  }
> = (props) => {
  const itemsStart = props.page * props.itemsPerPage;
  const items = props.infos.slice(
    itemsStart,
    Math.min(itemsStart + props.itemsPerPage, props.infos.length),
  );

  return (
    <div
      className={cn(
        'table px-[30px] pt-[30px] pb-[15px] text-fg',
        props.className,
      )}
    >
      {items.map((info, i) => (
        <motion.div
          className="table-row"
          key={(itemsStart + i).toString()}
          variants={itemVariants}
          initial="initial"
          animate="animate"
          exit="initial"
        >
          <ThemedText className="table-cell w-auto pr-[15px] pb-[3px] text-[0.8rem] leading-[1.5] whitespace-pre">
            {info.label}
          </ThemedText>
          <ThemedText className="table-cell pb-[3px] text-[1rem] leading-[1.5] font-bold whitespace-pre-wrap">
            {info.value == null || info.value.trim().length === 0 ? (
              '/'
            ) : info.tooltip ? (
              <Tooltip title={info.tooltip}>{info.value}</Tooltip>
            ) : (
              info.value
            )}
          </ThemedText>
        </motion.div>
      ))}
    </div>
  );
};
