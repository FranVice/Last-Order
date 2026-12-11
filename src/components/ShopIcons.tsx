import type { ItemIcon } from '@/game/systems/economy';

/**
 * Iconos de inventario de Armamento: símbolos legibles en tamaño pequeño (siempre
 * acompañados del nombre del artículo). Siguen el atlas del concepto: doble chevrón
 * plateado, círculo ámbar, rombo azul, hexágono plateado, bolsa de tela, cajas con
 * estrella ámbar / anillo granate / marca azul y moneda de latón.
 */
export function ItemGlyph({ icon }: { icon: ItemIcon }) {
  const box = (mark: React.ReactNode) => (
    <>
      <rect x="4" y="8" width="24" height="18" rx="2" fill="#4a4237" stroke="#a89880" strokeWidth="1.5" />
      <path d="M4 13h24" stroke="#2a251f" strokeWidth="1.5" />
      {mark}
    </>
  );
  let body: React.ReactNode;
  switch (icon) {
    case 'mg':
      body = (
        <g fill="none" stroke="#cfd6dd" strokeWidth="3.4" strokeLinejoin="round" strokeLinecap="round">
          <path d="M7 8l8 8-8 8" />
          <path d="M16 8l8 8-8 8" />
        </g>
      );
      break;
    case 'grenade':
      body = (
        <>
          <circle cx="16" cy="18" r="9" fill="#e8a33d" stroke="#7a4f12" strokeWidth="1.6" />
          <rect x="13" y="5.5" width="6" height="4" rx="1" fill="#8b8f96" />
          <path d="M19 7.5c3 0 4.5 1.5 4.5 4" stroke="#8b8f96" strokeWidth="1.8" fill="none" />
        </>
      );
      break;
    case 'mag':
      body = <path d="M16 3l10 13-10 13L6 16z" fill="#3d7fd0" stroke="#bcd7ff" strokeWidth="1.6" />;
      break;
    case 'compensator':
      body = <path d="M16 4l10.4 6v12L16 28 5.6 22V10z" fill="#5d646c" stroke="#d6dce2" strokeWidth="1.8" />;
      break;
    case 'reloadKit':
      body = (
        <>
          <path d="M8 12c0-3 2-5 8-5s8 2 8 5l2 13c0 2-2 3-4 3H10c-2 0-4-1-4-3z" fill="#8a7658" stroke="#d2bf9c" strokeWidth="1.4" />
          <path d="M11 10c2 2 8 2 10 0" stroke="#4a3d2a" strokeWidth="1.6" fill="none" />
        </>
      );
      break;
    case 'explosiveBox':
      body = box(<path d="M16 15l1.8 3.6 4 .4-3 2.6.9 3.9L16 23.4l-3.7 2.1.9-3.9-3-2.6 4-.4z" fill="#e8a33d" />);
      break;
    case 'hollowBox':
      body = box(<circle cx="16" cy="19.5" r="4.4" fill="none" stroke="#a3202c" strokeWidth="2.6" />);
      break;
    case 'piercingBox':
      body = box(<path d="M10 23l12-7M19 15h3.5v3.5" stroke="#6eb4ff" strokeWidth="2.6" fill="none" strokeLinecap="round" />);
      break;
    // 0.14 · mejoras de Rex (lámina: chaleco, cronómetro, zarpazo y estrella, en ámbar).
    case 'rexVest':
      body = (
        <>
          <path d="M9 5h4l3 3 3-3h4l3 6-2 2v14H8V13l-2-2z" fill="#3a3a36" stroke="#e8a33d" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M11 16h10M11 20h10" stroke="#e8a33d" strokeWidth="1.4" />
        </>
      );
      break;
    case 'rexRecovery':
      body = (
        <>
          <circle cx="16" cy="18" r="9.5" fill="none" stroke="#e8a33d" strokeWidth="2.4" />
          <path d="M13 4h6M16 4v4.5M16 18l4-4" stroke="#e8a33d" strokeWidth="2.4" strokeLinecap="round" />
        </>
      );
      break;
    case 'rexMulti':
      body = <path d="M8 26c3-6 6-13 10-20M13 27c3-6 6-12 10-19M18 28c3-5 5-10 8-16" stroke="#e8a33d" strokeWidth="2.6" fill="none" strokeLinecap="round" />;
      break;
    case 'rexTactical':
      body = (
        <>
          <circle cx="16" cy="16" r="11.5" fill="#2a2a26" stroke="#e8a33d" strokeWidth="1.6" />
          <path d="M16 8.5l2.2 4.6 5 .6-3.7 3.4 1 5L16 19.6l-4.5 2.5 1-5-3.7-3.4 5-.6z" fill="#e8a33d" />
        </>
      );
      break;
  }
  return (
    <svg viewBox="0 0 32 32" aria-hidden className="item-glyph">
      {body}
    </svg>
  );
}

/** Moneda de latón (saldo). */
export function CoinGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="coin-glyph">
      <circle cx="12" cy="12" r="10" fill="#c8963a" stroke="#f3d27e" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="6.4" fill="none" stroke="#8a5f1c" strokeWidth="1.4" />
      <path d="M12 8.2v7.6M9.8 10h3.6a1.6 1.6 0 0 1 0 3.2h-2.8a1.6 1.6 0 0 0 0 3.2h3.6" stroke="#5a3c10" strokeWidth="1.2" fill="none" transform="scale(.9) translate(1.3 .4)" />
    </svg>
  );
}
