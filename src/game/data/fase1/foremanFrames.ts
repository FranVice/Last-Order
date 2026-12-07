/**
 * Last Order 0.10 · El Encargado y los empleados zombi: lienzos y cajas de impacto por
 * pose (generado por tools/v10_prepare_foreman.py: no editar a mano). Cajas normalizadas
 * [x, y, w, h] sobre el lienzo de cada pose; centro de los pies = `foot`, al pie del lienzo.
 */
import type { EnemyFrames } from '../comun/enemyFrames';

export const FOREMAN_FRAMES = {
  "foreman": {
    "w": 436,
    "h": 505,
    "poses": {
      "alert": {
        "body": [
          0.17,
          0.134,
          0.583,
          0.864
        ],
        "foot": 0.501,
        "head": [
          0.407,
          0.006,
          0.181,
          0.169
        ]
      },
      "prep": {
        "body": [
          0.103,
          0.17,
          0.677,
          0.828
        ],
        "foot": 0.5,
        "head": [
          0.27,
          0.048,
          0.216,
          0.163
        ]
      },
      "release": {
        "body": [
          0.096,
          0.179,
          0.656,
          0.819
        ],
        "foot": 0.504,
        "head": [
          0.417,
          0.058,
          0.184,
          0.16
        ]
      },
      "follow": {
        "body": [
          0.089,
          0.203,
          0.709,
          0.795
        ],
        "foot": 0.499,
        "head": [
          0.45,
          0.086,
          0.205,
          0.154
        ]
      },
      "crouch": {
        "body": [
          0.186,
          0.362,
          0.667,
          0.636
        ],
        "foot": 0.504,
        "head": [
          0.532,
          0.268,
          0.165,
          0.124
        ]
      },
      "peek": {
        "body": [
          0.163,
          0.336,
          0.683,
          0.662
        ],
        "foot": 0.501,
        "head": [
          0.529,
          0.238,
          0.171,
          0.128
        ]
      },
      "rise": {
        "body": [
          0.211,
          0.217,
          0.755,
          0.781
        ],
        "foot": 0.27,
        "head": [
          0.658,
          0.102,
          0.202,
          0.152
        ]
      },
      "hit": {
        "body": [
          0.069,
          0.148,
          0.865,
          0.85
        ],
        "foot": 0.48,
        "head": [
          0.242,
          0.022,
          0.209,
          0.167
        ]
      },
      "kneel": {
        "body": [
          0.0,
          0.301,
          0.839,
          0.697
        ],
        "foot": 0.762,
        "head": [
          0.407,
          0.294,
          0.219,
          0.165
        ]
      }
    }
  },
  "worker": {
    "w": 264,
    "h": 430,
    "poses": {
      "idle": {
        "body": [
          0.265,
          0.144,
          0.485,
          0.851
        ],
        "foot": 0.504,
        "head": [
          0.432,
          0.018,
          0.25,
          0.166
        ]
      },
      "stepL": {
        "body": [
          0.265,
          0.144,
          0.485,
          0.851
        ],
        "foot": 0.504,
        "head": [
          0.432,
          0.018,
          0.25,
          0.166
        ]
      },
      "stepR": {
        "body": [
          0.208,
          0.138,
          0.617,
          0.86
        ],
        "foot": 0.499,
        "head": [
          0.388,
          0.011,
          0.254,
          0.168
        ]
      },
      "attack": {
        "body": [
          0.144,
          0.136,
          0.477,
          0.862
        ],
        "foot": 0.519,
        "head": [
          0.309,
          0.009,
          0.254,
          0.168
        ]
      },
      "fall": {
        "body": [
          0.091,
          0.149,
          0.803,
          0.849
        ],
        "foot": 0.502,
        "head": [
          0.299,
          0.14,
          0.303,
          0.201
        ]
      }
    }
  },
  "clerk": {
    "w": 272,
    "h": 435,
    "poses": {
      "idle": {
        "body": [
          0.349,
          0.14,
          0.386,
          0.858
        ],
        "foot": 0.501,
        "head": [
          0.428,
          0.013,
          0.246,
          0.166
        ]
      },
      "stepL": {
        "body": [
          0.349,
          0.14,
          0.386,
          0.858
        ],
        "foot": 0.501,
        "head": [
          0.428,
          0.013,
          0.246,
          0.166
        ]
      },
      "stepR": {
        "body": [
          0.324,
          0.138,
          0.39,
          0.86
        ],
        "foot": 0.501,
        "head": [
          0.404,
          0.011,
          0.25,
          0.169
        ]
      },
      "attack": {
        "body": [
          0.136,
          0.146,
          0.507,
          0.85
        ],
        "foot": 0.5,
        "head": [
          0.296,
          0.02,
          0.246,
          0.166
        ]
      },
      "fall": {
        "body": [
          0.074,
          0.138,
          0.798,
          0.86
        ],
        "foot": 0.499,
        "head": [
          0.283,
          0.129,
          0.301,
          0.204
        ]
      }
    }
  }
} as const satisfies Record<string, EnemyFrames>;
