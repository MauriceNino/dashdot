import type { GpuInfo, GpuLoad } from '@dashdot/common';
import { toNumber } from '@dashdot/config-loader';
import * as si from 'systeminformation';
import { CONFIG, CONFIG_META } from '../config';
import { selectDevices, syncDevices } from '../config/devices';

type Controller = si.Systeminformation.GraphicsControllerData;

const normalizeGpuBrand = (brand: string) => {
  return brand ? brand.replace(/(corporation)/gi, '').trim() : undefined;
};

const normalizeGpuName = (name: string) => {
  return name ? name.replace(/(nvidia|amd|intel)/gi, '').trim() : undefined;
};

const normalizeGpuModel = (model: string) => {
  return model ? model.replace(/\[.*\]/gi, '').trim() : undefined;
};

const isValidController = (controller: Controller) => {
  const blacklist = ['monitor'];
  const model = controller.model.toLowerCase();
  return blacklist.every((w) => !model.includes(w));
};

/**
 * The id of a GPU: its PCI bus address, or its index as a fallback.
 */
export const getGpuId = (controller: Controller, index: number) => {
  const address = (controller.busAddress ?? controller.pciBus ?? '').trim();
  return address !== '' ? address : String(index);
};

export const getDetectedGpus = (controllers: Controller[]) =>
  controllers.filter(isValidController).map((controller, i) => ({
    id: getGpuId(controller, i),
    controller,
    brand: normalizeGpuBrand(controller.vendor) ?? '',
    model:
      normalizeGpuName(controller.name ?? '') ??
      normalizeGpuModel(controller.model) ??
      '',
  }));

type DetectedGpu = ReturnType<typeof getDetectedGpus>[number];

/**
 * Whether a detected GPU matches the filters of `gpu.auto_add_new_devices`
 * (empty filters match all GPUs).
 */
export const isInGpuFilter = (
  gpu: DetectedGpu,
  filters = CONFIG.gpu.auto_add_new_devices,
) =>
  (filters.brand_filter.length === 0 ||
    filters.brand_filter.includes(gpu.brand)) &&
  (filters.model_filter.length === 0 ||
    filters.model_filter.includes(gpu.model));

/**
 * Converts the legacy GPU override environment variables (by index of the
 * GPUs that match the filters) to device settings.
 */
export const getLegacyGpuConfig = (
  gpus: DetectedGpu[],
  legacyRuntime = CONFIG_META.legacyRuntime,
  filters = CONFIG.gpu.auto_add_new_devices,
) => {
  const {
    OVERRIDE_GPU_BRANDS: brandOverrides,
    OVERRIDE_GPU_MODELS: modelOverrides,
    OVERRIDE_GPU_MEMORIES: memoryOverrides,
  } = legacyRuntime;
  if (!brandOverrides && !modelOverrides && !memoryOverrides) {
    return undefined;
  }

  const shown = gpus.filter((gpu) => isInGpuFilter(gpu, filters));
  const devices = shown.flatMap((gpu, i): Record<string, unknown>[] => {
    const override = Object.fromEntries(
      Object.entries({
        brand: brandOverrides?.[i],
        model: modelOverrides?.[i],
        memory: toNumber(memoryOverrides?.[i]),
      }).filter(([, value]) => value != null),
    );
    return Object.keys(override).length > 0 ? [{ id: gpu.id, override }] : [];
  });

  return { gpu: { devices } };
};

const getShownGpus = (controllers: Controller[]) =>
  selectDevices(getDetectedGpus(controllers), CONFIG.gpu.devices);

export default {
  dynamic: async (): Promise<GpuLoad> => {
    const gpuInfo = await si.graphics();

    return {
      layout: getShownGpus(gpuInfo.controllers).map(
        ({ item: { controller } }) => ({
          load: controller.utilizationGpu ?? 0,
          memory: controller.utilizationMemory ?? 0,
        }),
      ),
    };
  },
  static: async (): Promise<GpuInfo> => {
    const gpuInfo = await si.graphics();
    const gpus = getDetectedGpus(gpuInfo.controllers);

    syncDevices(
      'gpu',
      {
        'gpu.devices': gpus.map((gpu) => ({
          id: gpu.id,
          label: [gpu.brand, gpu.model].filter(Boolean).join(' '),
          values: isInGpuFilter(gpu) ? undefined : { enabled: false },
        })),
      },
      getLegacyGpuConfig(gpus),
    );

    return {
      layout: getShownGpus(gpuInfo.controllers).map(({ item, device }) => ({
        brand: device?.override.brand ?? item.brand,
        model: device?.override.model ?? item.model,
        memory:
          device?.override.memory ??
          item.controller.memoryTotal ??
          item.controller.vram ??
          0,
      })),
    };
  },
};
