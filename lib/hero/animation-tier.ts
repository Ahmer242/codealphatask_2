export type HeroAnimationTier = 'full' | 'lite' | 'static';

export interface HeroDeviceCapabilities {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  saveData: boolean;
  reducedData: boolean;
  reducedMotion: boolean;
}

export function resolveHeroAnimationTier(
  capabilities: HeroDeviceCapabilities,
): HeroAnimationTier {
  if (
    capabilities.reducedMotion ||
    capabilities.saveData ||
    capabilities.reducedData ||
    (capabilities.hardwareConcurrency !== undefined && capabilities.hardwareConcurrency <= 2) ||
    (capabilities.deviceMemory !== undefined && capabilities.deviceMemory <= 2)
  ) {
    return 'static';
  }

  if (
    (capabilities.hardwareConcurrency !== undefined && capabilities.hardwareConcurrency >= 6) ||
    (capabilities.deviceMemory !== undefined && capabilities.deviceMemory >= 4)
  ) {
    return 'full';
  }

  return 'lite';
}
