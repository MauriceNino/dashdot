import {
  type CpuLoad,
  type GpuLoad,
  type NetworkLoad,
  type RamLoad,
  type ServerInfo,
  type StorageLoad,
  urlJoin,
} from '@dashdot/common';
import {
  createContext,
  type FC,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { io, type Socket } from 'socket.io-client';
import { environment } from '../environment';

const getFullyQualifiedSocket = (): Socket => {
  const { origin, pathname } = window.location;
  return io(environment.backendUrl, {
    path: new URL(urlJoin(origin, pathname, 'socket')).pathname,
  });
};

const appendLoad =
  <T,>(maxLength: number | undefined, data: T) =>
  (oldData: T[]): T[] =>
    oldData.length >= (maxLength ?? 0)
      ? [...oldData.slice(1), data]
      : [...oldData, data];

type PageData = {
  pageLoaded: boolean;
  error?: { condition: boolean; text: string };
  serverInfo?: ServerInfo;
  config?: ServerInfo['config'];
};

// Every stream of live data has its own context, so that a component only
// re-renders when the data it actually reads changes.
const PageDataContext = createContext<PageData | null>(null);
const CpuLoadContext = createContext<CpuLoad[]>([]);
const RamLoadContext = createContext<RamLoad[]>([]);
const NetworkLoadContext = createContext<NetworkLoad[]>([]);
const GpuLoadContext = createContext<GpuLoad[]>([]);
const StorageLoadContext = createContext<StorageLoad | undefined>(undefined);

export const PageDataProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const [pageLoaded, setPageLoaded] = useState(false);
  const [socketError, setSocketError] = useState(false);
  /** Only sent in the hardened setup, where the data comes from the agent */
  const [agentConnected, setAgentConnected] = useState<boolean>();
  const [serverInfo, setServerInfo] = useState<ServerInfo | undefined>();
  const [cpuLoad, setCpuLoad] = useState<CpuLoad[]>([]);
  const [ramLoad, setRamLoad] = useState<RamLoad[]>([]);
  const [networkLoad, setNetworkLoad] = useState<NetworkLoad[]>([]);
  const [gpuLoad, setGpuLoad] = useState<GpuLoad[]>([]);
  const [storageLoad, setStorageLoad] = useState<StorageLoad>();

  const config = serverInfo?.config;

  useEffect(() => {
    const socket = getFullyQualifiedSocket();

    socket.on('static-info', (data) => {
      setServerInfo(data);
    });

    socket.on('agent-status', ({ connected }: { connected: boolean }) => {
      setAgentConnected(connected);
      // The data from before the agent disconnected is outdated
      setServerInfo(undefined);
      setCpuLoad([]);
      setRamLoad([]);
      setNetworkLoad([]);
      setGpuLoad([]);
      setStorageLoad(undefined);
    });

    socket.on('connect', () => {
      setTimeout(() => setPageLoaded(true), 50);
      setSocketError(false);
    });
    socket.on('connect_error', () => {
      setSocketError(true);
    });

    return () => {
      socket.close();
    };
  }, []);

  useEffect(() => {
    let socket: Socket | undefined;
    if (config) {
      socket = getFullyQualifiedSocket();

      socket.on('cpu-load', (data) => {
        setCpuLoad(appendLoad(config.cpu.widget.shown_datapoints, data));
      });

      socket.on('ram-load', (data) => {
        setRamLoad(appendLoad(config.ram.widget.shown_datapoints, data));
      });

      socket.on('network-load', (data) => {
        setNetworkLoad(
          appendLoad(config.network.widget.shown_datapoints, data),
        );
      });

      socket.on('gpu-load', (data) => {
        setGpuLoad(appendLoad(config.gpu.widget.shown_datapoints, data));
      });

      socket.on('storage-load', (data) => {
        setStorageLoad(data);
      });
    }

    return () => {
      socket?.close();
    };
  }, [config]);

  // Only changes when the static data changes, not on every load update
  const pageData = useMemo<PageData>(() => {
    const errors = [
      {
        condition: socketError,
        text: 'Unable to connect to backend!',
      },
      {
        condition: agentConnected === false,
        text: 'Not connected to the Dashdot agent, retrying...',
      },
      {
        // Right after the agent (re)connected, its data follows shortly
        condition: !config,
        text:
          agentConnected === true
            ? 'Waiting for the data of the Dashdot agent...'
            : 'Invalid or incomplete static data loaded!',
      },
    ];

    return {
      pageLoaded,
      error: errors.find((e) => e.condition && pageLoaded === true),
      serverInfo,
      config,
    };
  }, [pageLoaded, socketError, agentConnected, serverInfo, config]);

  return (
    <PageDataContext.Provider value={pageData}>
      <CpuLoadContext.Provider value={cpuLoad}>
        <RamLoadContext.Provider value={ramLoad}>
          <NetworkLoadContext.Provider value={networkLoad}>
            <GpuLoadContext.Provider value={gpuLoad}>
              <StorageLoadContext.Provider value={storageLoad}>
                {children}
              </StorageLoadContext.Provider>
            </GpuLoadContext.Provider>
          </NetworkLoadContext.Provider>
        </RamLoadContext.Provider>
      </CpuLoadContext.Provider>
    </PageDataContext.Provider>
  );
};

/** The static data (server info and config). Does not change on live updates. */
export const usePageData = (): PageData => {
  const pageData = useContext(PageDataContext);
  if (!pageData) {
    throw new Error('usePageData must be used inside of a PageDataProvider');
  }
  return pageData;
};

export const useCpuLoad = () => useContext(CpuLoadContext);
export const useRamLoad = () => useContext(RamLoadContext);
export const useNetworkLoad = () => useContext(NetworkLoadContext);
export const useGpuLoad = () => useContext(GpuLoadContext);
export const useStorageLoad = () => useContext(StorageLoadContext);
