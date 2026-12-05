/** Last Order 0.8 · capas de cada punto (generado por tools/prepare_v08_scenes.py). */
export interface SceneLayer { readonly occ: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }; readonly coverH: number }

export const SCENE_LAYERS = {
  "car": {
    "occ": {
      "x": 0,
      "y": 487,
      "w": 506,
      "h": 793
    },
    "coverH": 547
  },
  "container": {
    "occ": {
      "x": 0,
      "y": 351,
      "w": 520,
      "h": 759
    },
    "coverH": 593
  },
  "van": {
    "occ": {
      "x": 0,
      "y": 426,
      "w": 506,
      "h": 386
    },
    "coverH": 557
  },
  "wall": {
    "occ": {
      "x": 0,
      "y": 807,
      "w": 467,
      "h": 473
    },
    "coverH": 707
  }
} as const satisfies Record<string, SceneLayer>;
