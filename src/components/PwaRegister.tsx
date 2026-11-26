'use client';

import { useEffect } from 'react';

/** Registra el service worker solo en producción (en desarrollo estorbaría a la recarga). */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
  }, []);
  return null;
}
