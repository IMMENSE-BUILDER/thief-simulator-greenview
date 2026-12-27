import type { Quality } from '../core/types';

/** What each graphics setting costs. Pixel density is set by the interface together with the canvas size. */
export interface QualityLevel {
  /** Multisampling of the scene buffer; 0 falls back to blue-noise dithering for fades. */ samples: 0 | 2 | 4;
  /** Shadow map sizes; 0 turns that light's shadow off. */ sun: number; lamp: number; torch: number;
  /** Outdoor lamps shaded per pixel and point lights for people, loot and vehicles. */ lamps: number; points: number;
  /** Puddles that mirror the sky and lamps. */ wet: number; bloom: boolean; grass: boolean;
  /** Half the visible height in metres above which small details are skipped. */ fine: number;
}
export const QUALITY: Record<Quality, QualityLevel> = {
  low: { samples: 0, sun: 1024, lamp: 0, torch: 512, lamps: 4, points: 2, wet: 0, bloom: false, grass: false, fine: 8 },
  medium: { samples: 2, sun: 2048, lamp: 512, torch: 1024, lamps: 6, points: 3, wet: 1, bloom: true, grass: true, fine: 11 },
  high: { samples: 4, sun: 2048, lamp: 1024, torch: 1024, lamps: 8, points: 4, wet: 1, bloom: true, grass: true, fine: 14 },
};
