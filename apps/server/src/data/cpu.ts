import type { CpuInfo, CpuLoad } from '@dashdot/common';
import * as si from 'systeminformation';
import type { CpuTemperatureData } from 'systeminformation/common/types';
import { CONFIG } from '../config';
import { getStaticServerInfo } from '../static-info';

const normalizeCpuModel = (cpuModel: string) => {
  return cpuModel
    .replace(/Processor/g, '')
    .replace(/[A-Za-z0-9]*-Core/g, '')
    .trim();
};

export default {
  dynamic: async (): Promise<CpuLoad> => {
    const { cpu } = await getStaticServerInfo();
    const cpuLoad = (await si.currentLoad()).cpus;

    let temps: CpuTemperatureData['cores'] = [];
    let mainTemp = 0;
    if (CONFIG.cpu.temps.enabled) {
      const cpuTemp = await si.cpuTemperature();
      const threadsPerCore = (cpu.threads - cpu.ecores) / cpu.pcores;
      temps = cpuTemp.cores.flatMap((temp, i) =>
        i < cpu.pcores ? Array(threadsPerCore).fill(temp) : temp,
      );
      mainTemp = cpuTemp.main ?? 0; // AVG temp of all cores, in case no per-core data is found
    }

    return cpuLoad.map(({ load }, i) => ({
      load,
      temp: temps[i] ?? mainTemp,
      core: i,
    }));
  },
  static: async (): Promise<CpuInfo> => {
    const cpuInfo = await si.cpu();

    return {
      brand: cpuInfo.manufacturer,
      model: normalizeCpuModel(cpuInfo.brand),
      cores: cpuInfo.physicalCores,
      ecores: cpuInfo.efficiencyCores ?? 0,
      pcores: cpuInfo.performanceCores ?? 0,
      threads: cpuInfo.cores,
      frequency: cpuInfo.speedMax,
    };
  },
};
