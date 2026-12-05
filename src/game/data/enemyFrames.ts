/**
 * Last Order 0.8 · lienzos y cajas de impacto por pose (generado por
 * tools/prepare_v08_enemies.py: no editar a mano). Cajas normalizadas
 * [x, y, w, h] sobre el lienzo de cada pose; pies al pie del lienzo, centrado.
 */
export type FrameBox = readonly [number, number, number, number];
export interface PoseFrame { readonly body: FrameBox; readonly head: FrameBox; readonly foot: number }
export interface EnemyFrames { readonly w: number; readonly h: number; readonly poses: Readonly<Record<string, PoseFrame>> }

export const ENEMY_FRAMES = {
  "walker": {
    "w": 386,
    "h": 481,
    "poses": {
      "idle": {
        "body": [
          0.277,
          0.147,
          0.446,
          0.851
        ],
        "foot": 0.492,
        "head": [
          0.374,
          0.022,
          0.179,
          0.155
        ]
      },
      "stepL": {
        "body": [
          0.181,
          0.156,
          0.472,
          0.842
        ],
        "foot": 0.375,
        "head": [
          0.347,
          0.032,
          0.187,
          0.155
        ]
      },
      "stepR": {
        "body": [
          0.412,
          0.142,
          0.407,
          0.856
        ],
        "foot": 0.5,
        "head": [
          0.415,
          0.015,
          0.181,
          0.157
        ]
      },
      "attack": {
        "body": [
          0.321,
          0.138,
          0.324,
          0.86
        ],
        "foot": 0.508,
        "head": [
          0.458,
          0.011,
          0.193,
          0.157
        ]
      },
      "hit": {
        "body": [
          0.21,
          0.189,
          0.523,
          0.809
        ],
        "foot": 0.419,
        "head": [
          0.283,
          0.07,
          0.18,
          0.148
        ]
      },
      "fall": {
        "body": [
          0.026,
          0.489,
          0.943,
          0.509
        ],
        "foot": 0.5,
        "head": [
          0.163,
          0.489,
          0.571,
          0.407
        ]
      }
    }
  },
  "runner": {
    "w": 476,
    "h": 476,
    "poses": {
      "idle": {
        "body": [
          0.244,
          0.153,
          0.532,
          0.845
        ],
        "foot": 0.51,
        "head": [
          0.395,
          0.028,
          0.143,
          0.154
        ]
      },
      "stepL": {
        "body": [
          0.334,
          0.144,
          0.269,
          0.854
        ],
        "foot": 0.508,
        "head": [
          0.43,
          0.018,
          0.145,
          0.157
        ]
      },
      "stepR": {
        "body": [
          0.311,
          0.138,
          0.284,
          0.86
        ],
        "foot": 0.484,
        "head": [
          0.425,
          0.011,
          0.145,
          0.157
        ]
      },
      "attack": {
        "body": [
          0.212,
          0.151,
          0.363,
          0.847
        ],
        "foot": 0.393,
        "head": [
          0.351,
          0.026,
          0.151,
          0.154
        ]
      },
      "hit": {
        "body": [
          0.29,
          0.153,
          0.429,
          0.845
        ],
        "foot": 0.58,
        "head": [
          0.511,
          0.028,
          0.143,
          0.154
        ]
      },
      "fall": {
        "body": [
          0.021,
          0.637,
          0.954,
          0.361
        ],
        "foot": 0.5,
        "head": [
          0.352,
          0.637,
          0.325,
          0.289
        ]
      }
    }
  },
  "brute": {
    "w": 484,
    "h": 491,
    "poses": {
      "idle": {
        "body": [
          0.209,
          0.141,
          0.591,
          0.857
        ],
        "foot": 0.528,
        "head": [
          0.426,
          0.015,
          0.182,
          0.156
        ]
      },
      "stepL": {
        "body": [
          0.165,
          0.17,
          0.669,
          0.828
        ],
        "foot": 0.446,
        "head": [
          0.405,
          0.048,
          0.177,
          0.152
        ]
      },
      "stepR": {
        "body": [
          0.184,
          0.138,
          0.647,
          0.86
        ],
        "foot": 0.428,
        "head": [
          0.371,
          0.011,
          0.184,
          0.158
        ]
      },
      "attack": {
        "body": [
          0.233,
          0.166,
          0.626,
          0.832
        ],
        "foot": 0.607,
        "head": [
          0.348,
          0.044,
          0.177,
          0.152
        ]
      },
      "hit": {
        "body": [
          0.184,
          0.143,
          0.55,
          0.855
        ],
        "foot": 0.476,
        "head": [
          0.414,
          0.017,
          0.147,
          0.156
        ]
      },
      "fall": {
        "body": [
          0.021,
          0.521,
          0.955,
          0.477
        ],
        "foot": 0.5,
        "head": [
          0.27,
          0.521,
          0.435,
          0.381
        ]
      }
    }
  },
  "thrower": {
    "w": 446,
    "h": 485,
    "poses": {
      "idle": {
        "body": [
          0.283,
          0.138,
          0.433,
          0.86
        ],
        "foot": 0.52,
        "head": [
          0.444,
          0.011,
          0.161,
          0.158
        ]
      },
      "pickup": {
        "body": [
          0.276,
          0.352,
          0.435,
          0.646
        ],
        "foot": 0.468,
        "head": [
          0.413,
          0.257,
          0.147,
          0.118
        ]
      },
      "approach": {
        "body": [
          0.217,
          0.178,
          0.395,
          0.82
        ],
        "foot": 0.434,
        "head": [
          0.4,
          0.057,
          0.15,
          0.149
        ]
      },
      "windup": {
        "body": [
          0.233,
          0.192,
          0.401,
          0.806
        ],
        "foot": 0.512,
        "head": [
          0.451,
          0.073,
          0.183,
          0.147
        ]
      },
      "throw": {
        "body": [
          0.211,
          0.172,
          0.469,
          0.826
        ],
        "foot": 0.542,
        "head": [
          0.428,
          0.05,
          0.152,
          0.151
        ]
      },
      "fall": {
        "body": [
          0.022,
          0.46,
          0.951,
          0.538
        ],
        "foot": 0.5,
        "head": [
          0.369,
          0.46,
          0.527,
          0.431
        ]
      }
    }
  }
} as const satisfies Record<string, EnemyFrames>;
