import { getEnabledItems } from '@dashdot/config';
import { motion, type Variants } from 'framer-motion';
import { type FC, useEffect } from 'react';
import SimpleBar from 'simplebar-react';
import 'simplebar-react/dist/simplebar.min.css';
import { GlassPane } from '../components/glass-pane';
import { useIsMobile } from '../services/mobile';
import { usePageData } from '../services/page-data';
import { cn } from '../utils/cn';
import { CpuWidget } from '../widgets/cpu';
import { ErrorWidget } from '../widgets/error';
import { GpuWidget } from '../widgets/gpu';
import { NetworkWidget } from '../widgets/network';
import { RamWidget } from '../widgets/ram';
import { ServerWidget } from '../widgets/server';
import { StorageWidget } from '../widgets/storage';
import { ThemedText } from './text';

const containerVariants = {
  animate: {
    transition: {
      staggerChildren: 0.06,
    },
  },
};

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

const getContentClasses = (isMobile: boolean) =>
  cn(
    'flex min-h-screen w-screen max-w-full',
    isMobile ? 'px-[25px] py-[50px]' : 'px-[4vw] py-[7vh]',
  );

const getFlexClasses = (isMobile: boolean) =>
  cn(
    'flex min-h-full w-full flex-row flex-wrap gap-x-[40px]',
    isMobile ? 'gap-y-[40px]' : 'gap-y-[70px]',
  );

export const MainWidgetContainer: FC = () => {
  const isMobile = useIsMobile();

  const {
    pageLoaded,
    error,
    serverInfo,
    config,
    cpuLoad,
    storageLoad,
    ramLoad,
    networkLoad,
    gpuLoad,
  } = usePageData();

  const osData = serverInfo?.os;
  const cpuData = serverInfo?.cpu;
  const ramData = serverInfo?.ram;
  const networkData = serverInfo?.network;
  const storageData = serverInfo?.storage;
  const gpuData = serverInfo?.gpu;

  useEffect(() => {
    if (config?.general?.page_title) {
      document.title = config.general.page_title;
    }
  }, [config?.general?.page_title]);

  if (error) {
    return (
      <SimpleBar style={{ height: '100%' }}>
        <div className={getContentClasses(isMobile)}>
          <motion.div
            className={cn(
              getFlexClasses(isMobile),
              'items-center justify-center',
            )}
            variants={containerVariants}
            initial="initial"
            animate="animate"
            exit="exit"
          >
            <GlassPane variants={itemVariants} grow={0} minWidth={500}>
              <ErrorWidget errorText={error.text} />
            </GlassPane>
          </motion.div>
        </div>
      </SimpleBar>
    );
  }

  if (!pageLoaded || !config) return null;

  const configs = {
    os: {
      grow: config.os.widget.grow,
      minWidth: config.os.widget.min_width,
      Widget: ServerWidget,
      data: osData,
    },
    cpu: {
      grow: config.cpu.widget.grow,
      minWidth: config.cpu.widget.min_width,
      Widget: CpuWidget,
      data: cpuData,
      load: cpuLoad,
    },
    storage: {
      grow: config.storage.widget.grow,
      minWidth: config.storage.widget.min_width,
      Widget: StorageWidget,
      data: storageData,
      load: storageLoad,
    },
    ram: {
      grow: config.ram.widget.grow,
      minWidth: config.ram.widget.min_width,
      Widget: RamWidget,
      data: ramData,
      load: ramLoad,
    },
    network: {
      grow: config.network.widget.grow,
      minWidth: config.network.widget.min_width,
      Widget: NetworkWidget,
      data: networkData,
      load: networkLoad,
    },
    gpu: {
      grow: config.gpu.widget.grow,
      minWidth: config.gpu.widget.min_width,
      Widget: GpuWidget,
      data: gpuData,
      load: gpuLoad,
    },
  };

  return (
    <SimpleBar style={{ height: '100%' }}>
      <div className={getContentClasses(isMobile)}>
        <motion.div
          className={getFlexClasses(isMobile)}
          variants={containerVariants}
          initial="initial"
          animate="animate"
          exit="exit"
        >
          {getEnabledItems(config.general.widgets).map((widget) => {
            const currentConfig = configs[widget];

            return (
              <GlassPane
                key={widget}
                variants={itemVariants}
                layoutId={`widget_${widget}`}
                grow={currentConfig.grow}
                minWidth={currentConfig.minWidth}
              >
                <currentConfig.Widget
                  // @ts-expect-error
                  data={currentConfig.data}
                  // @ts-expect-error
                  load={currentConfig.load}
                  config={config}
                />
              </GlassPane>
            );
          })}
        </motion.div>

        {config.general.show_dash_version === 'bottom_right' && (
          <ThemedText className="fixed right-[10px] bottom-[10px]">
            {osData?.dash_version}
          </ThemedText>
        )}
      </div>
    </SimpleBar>
  );
};
