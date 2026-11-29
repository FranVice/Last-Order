'use client';

import { useEffect } from 'react';

/** Registra el service worker solo en producción (en desarrollo estorbaría a la recarga). */
export function PwaRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV !== 'production') {
      // En desarrollo, un SW de una prueba de producción anterior serviría CSS/JS viejos desde caché.
      void navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => void r.unregister()));
      if ('caches' in window) void caches.keys().then((ks) => ks.filter((k) => k.startsWith('lo-')).forEach((k) => void caches.delete(k)));
      return;
    }
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
  }, []);
  return null;
}
