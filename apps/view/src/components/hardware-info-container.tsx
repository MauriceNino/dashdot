import type { IconProp } from '@fortawesome/fontawesome-svg-core';
import { faArrowLeft, faArrowRight } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { AnimatePresence, motion } from 'framer-motion';
import { type FC, type ReactNode, useState } from 'react';
import { useIsMobile } from '../services/mobile';
import { cn } from '../utils/cn';
import { InfoTable, type InfoTableProps } from './info-table';
import { ThemedText } from './text';

type HardwareInfoProps = {
  color: string;
  heading: string;
  icon: IconProp;
  extraContent?: ReactNode;
  children?: ReactNode;
  infosPerPage: number;
  onPageChange?: (page: number) => void;
} & InfoTableProps;

export const HardwareInfoContainer: FC<HardwareInfoProps> = (props) => {
  const isMobile = useIsMobile();
  const [page, setPage] = useState(0);

  const changePage = (page: number) => {
    setPage(page);
    props.onPageChange?.(page);
  };

  return (
    <div className="relative flex w-full flex-col">
      <div
        className="relative top-[-10px] left-[20px] flex h-[100px] min-h-[100px] w-[100px] items-center justify-center rounded-[10px] shadow-[13px_13px_35px_0px_rgba(0,0,0,0.15)] transition-[background-color] duration-500 ease-[ease]"
        style={{ backgroundColor: props.color }}
      >
        <FontAwesomeIcon className="text-fg" icon={props.icon} size="2x" />
      </div>

      <div
        className={cn(
          'flex flex-auto',
          isMobile ? 'flex-col-reverse py-[20px]' : 'flex-row',
        )}
      >
        <div className="flex w-[300px] min-w-[300px] flex-col grow-0!">
          <div className="mx-[30px] mt-[30px] flex flex-row justify-between">
            <ThemedText className="text-[1.5rem] font-bold">
              {props.heading}
            </ThemedText>

            <div className="flex flex-row gap-[15px]">
              <AnimatePresence>
                {page > 0 && (
                  <motion.div layout>
                    <FontAwesomeIcon
                      className="cursor-pointer text-fg"
                      icon={faArrowLeft}
                      onClick={() => changePage(page - 1)}
                    />
                  </motion.div>
                )}
                {(page + 1) * props.infosPerPage < props.infos.length && (
                  <motion.div layout>
                    <FontAwesomeIcon
                      className="cursor-pointer text-fg"
                      icon={faArrowRight}
                      onClick={() => changePage(page + 1)}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          <InfoTable
            infos={props.infos}
            page={page}
            itemsPerPage={props.infosPerPage}
          />
        </div>

        {props.extraContent}

        {props.children}
      </div>
    </div>
  );
};
