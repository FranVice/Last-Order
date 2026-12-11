'use client';

import { useEffect, useRef, useState } from 'react';
import type { AmmoType, GunId, ItemId, RifleMod, ShopResult, ShopState, SpecialAmmo } from '@/game/bridge';
import { AMMO_LOTS, ammoStatus, CATALOG, itemStatus, SELL_FRACTION, SELL_LOTS, sellStatus, type ItemStatus, type ShopItem } from '@/game/systems/economy';
import { MOD_SLOTS, SPECIAL_AMMO } from '@/game/systems/weapons';
import { CoinGlyph, ItemGlyph } from './ShopIcons';

const AMMO_LABEL: Record<AmmoType, string> = { normal: 'Normal', hollow: 'Punta hueca', explosive: 'Explosiva', piercing: 'Perforante' };
const GUN_LABEL: Record<GunId, string> = { pistol: 'Pistola', shotgun: 'Escopeta', rifle: 'Fusil', mg: 'Ametralladora' };
const GUN_ORDER: GunId[] = ['pistol', 'shotgun', 'rifle', 'mg'];
const MOD_OF_ITEM: Partial<Record<ItemId, RifleMod>> = { extMag: 'extMag', compensator: 'compensator', reloadKit: 'reloadKit' };

interface Props {
  state: ShopState | null;
  result: (ShopResult & { key: number }) | null;
  onClose: () => void;
  onBuy: (id: ItemId) => void;
  onEquip: (mod: RifleMod, on: boolean) => void;
  onAmmo: (kind: AmmoType) => void;
  onSell: (kind: SpecialAmmo, n: number) => void;
  onBuyAmmo: (id: GunId, n: number) => void;
}

/** Venta elegida y pendiente de confirmar. */
interface SellPick {
  kind: SpecialAmmo;
  n: number;
}

function statusText(st: ItemStatus): string {
  switch (st.kind) {
    case 'locked':
      return st.where;
    case 'needs':
      return st.what === 'rifle' ? 'Necesitas el fusil (está en el almacén)' : 'Necesitas la ametralladora';
    case 'full':
      return st.reason;
    case 'owned':
      return 'Comprado';
    case 'short':
      return `Faltan ${st.missing}`;
    default:
      return '';
  }
}

/**
 * Armamento: desplegable arriba a la derecha. Mientras está abierto el juego está en
 * pausa y el panel captura sus propios toques (nada pasa al escenario). Comprar pide
 * confirmación; la compra la valida el juego (saldo, límites, doble toque).
 */
export function ShopPanel({ state, result, onClose, onBuy, onEquip, onAmmo, onSell, onBuyAmmo }: Props) {
  const [tab, setTab] = useState<'buy' | 'sell'>('buy');
  const [pick, setPick] = useState<SellPick | null>(null);
  const [selling, setSelling] = useState(false);
  const [ammoPick, setAmmoPick] = useState<{ id: GunId; n: number } | null>(null);
  const [ammoBusy, setAmmoBusy] = useState(false);
  const [confirm, setConfirm] = useState<ItemId | null>(null);
  const [busy, setBusy] = useState<ItemId | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, []);
  // La respuesta del juego libera el botón (también si la compra se rechaza).
  useEffect(() => {
    if (!result) return;
    queueMicrotask(() => {
      setBusy(null);
      setConfirm(null);
      setSelling(false);
      setPick(null);
      setAmmoBusy(false);
      setAmmoPick(null);
    });
  }, [result]);

  const coins = state?.wallet.coins ?? 0;
  const owned = state?.owned;
  const ownedLike = { unlocked: { rifle: !!owned?.rifle, mg: !!owned?.mg }, grenades: owned?.grenades ?? 0 };
  const specials = owned ? (Object.entries(owned.special) as [Exclude<AmmoType, 'normal'>, number][]).filter(([, n]) => n > 0) : [];
  const ownedMods = owned ? (Object.entries(owned.mods) as [RifleMod, boolean][]).filter(([, on]) => on).map(([m]) => m) : [];

  const row = (item: ShopItem) => {
    const st = state ? itemStatus(item, state.wallet, ownedLike, state.tier) : ({ kind: 'locked', where: '' } as ItemStatus);
    const progress = Math.min(1, coins / item.price);
    const mod = MOD_OF_ITEM[item.id];
    const equipped = !!mod && !!owned?.equipped.includes(mod);
    const asking = confirm === item.id;
    return (
      <li key={item.id} className={`shop-item ${st.kind}`}>
        <span className="shop-icon">
          <ItemGlyph icon={item.icon} />
        </span>
        <span className="shop-info">
          <strong>{item.name}</strong>
          <span className="shop-text">{item.text}</span>
          {st.kind === 'locked' || st.kind === 'short' ? (
            <span className="shop-progress" aria-label={`Saldo ${coins} de ${item.price}`}>
              <i style={{ transform: `scaleX(${progress})` }} />
              <em>
                {Math.min(coins, item.price)} / {item.price}
              </em>
            </span>
          ) : null}
          {st.kind !== 'buy' && st.kind !== 'owned' ? <span className="shop-state">{statusText(st)}</span> : null}
        </span>
        <span className="shop-act">
          {st.kind === 'buy' && !asking ? (
            <button type="button" className="shop-btn buy" onClick={() => setConfirm(item.id)} aria-label={`Comprar ${item.name} por ${item.price} monedas`}>
              <CoinGlyph />
              {item.price}
            </button>
          ) : null}
          {asking ? (
            <span className="shop-confirm">
              <button
                type="button"
                className="shop-btn confirm"
                disabled={busy === item.id}
                onClick={() => {
                  if (busy) return;
                  setBusy(item.id);
                  onBuy(item.id);
                }}
              >
                Confirmar
              </button>
              <button type="button" className="shop-btn ghost" onClick={() => setConfirm(null)} disabled={busy === item.id}>
                No
              </button>
            </span>
          ) : null}
          {st.kind !== 'buy' && !asking ? (
            mod && owned?.mods[mod] ? (
              <button
                type="button"
                className={`shop-btn ${equipped ? 'on' : ''}`}
                onClick={() => onEquip(mod, !equipped)}
                disabled={!equipped && (owned?.equipped.length ?? 0) >= MOD_SLOTS}
                aria-pressed={equipped}
              >
                {equipped ? 'Equipado' : 'Equipar'}
              </button>
            ) : (
              <span className={`shop-price${st.kind === 'owned' ? ' done' : ''}`}>
                {st.kind === 'owned' ? 'Comprado' : (
                  <>
                    <CoinGlyph />
                    {item.price}
                  </>
                )}
              </span>
            )
          ) : null}
        </span>
      </li>
    );
  };

  const ammoSection = () => {
    const guns = owned?.guns;
    if (!state || !guns) return null;
    const list = GUN_ORDER.filter((g) => guns[g]?.unlocked);
    if (!list.length) return null;
    const like = { unlocked: Object.fromEntries(GUN_ORDER.map((g) => [g, !!guns[g]?.unlocked])) as Record<GunId, boolean>, guns };
    return (
      <>
        <h3>Munición</h3>
        <ul>
          {list.map((id) => {
            const g = guns[id];
            const room = Math.max(0, g.max - g.reserve);
            const lots = [...AMMO_LOTS.filter((n) => n < room), ...(room > 0 ? [room] : [])];
            const asking = ammoPick?.id === id;
            const quote = asking ? ammoStatus(state.wallet, like, id, ammoPick!.n) : null;
            return (
              <li key={id} className={`shop-item sell${room ? '' : ' owned'}`}>
                <span className="shop-info">
                  <strong>Balas de {GUN_LABEL[id].toLowerCase()}</strong>
                  <span className="shop-text">
                    Reserva {g.reserve} / {g.max}
                    {room ? '' : ' · llena'}
                  </span>
                  {room ? (
                    <span className="sell-lots" role="group" aria-label={`Comprar balas de ${GUN_LABEL[id].toLowerCase()}`}>
                      {lots.map((n) => {
                        const st = ammoStatus(state.wallet, like, id, n);
                        const fill = n === room;
                        const price = st.kind === 'buy' || st.kind === 'short' ? st.price : 0;
                        return (
                          <button
                            key={`${id}-${n}`}
                            type="button"
                            className={`chip${asking && ammoPick?.n === n ? ' on' : ''}`}
                            disabled={st.kind !== 'buy' || ammoBusy}
                            onClick={() => setAmmoPick({ id, n })}
                            aria-label={st.kind === 'buy' ? `Comprar ${n} balas de ${GUN_LABEL[id].toLowerCase()} por ${price} monedas` : `Lote de ${n}: no disponible`}
                          >
                            {fill ? `Llenar (${n})` : n}
                            {price ? <em>−{price}</em> : null}
                          </button>
                        );
                      })}
                    </span>
                  ) : null}
                  {asking && quote ? (
                    quote.kind === 'buy' ? (
                      <span className="sell-confirm">
                        <span>
                          {quote.n} balas → <b>−{quote.price}</b> · saldo {coins} → {coins - quote.price}
                        </span>
                        <button
                          type="button"
                          className="shop-btn confirm"
                          disabled={ammoBusy}
                          onClick={() => {
                            if (ammoBusy) return;
                            setAmmoBusy(true);
                            onBuyAmmo(id, quote.n);
                          }}
                        >
                          Confirmar compra
                        </button>
                        <button type="button" className="shop-btn ghost" onClick={() => setAmmoPick(null)} disabled={ammoBusy}>
                          No
                        </button>
                      </span>
                    ) : (
                      <span className="shop-state">{quote.kind === 'short' ? `Faltan ${quote.missing} monedas.` : 'La reserva ya está llena.'}</span>
                    )
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      </>
    );
  };

  const now = CATALOG.filter((i) => !i.group && state && i.tier <= state.tier);
  const later = CATALOG.filter((i) => !i.group && (!state || i.tier > state.tier));
  // 0.14 · Rex: apartado propio (mejoras caras de nivel 2; ninguna es necesaria para ganar).
  const rexItems = CATALOG.filter((i) => i.group === 'rex');

  return (
    <div className="shop-layer interactive" role="presentation" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="shop-panel" role="dialog" aria-modal="true" aria-label="Armamento" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <header className="shop-head">
          <div>
            <h2>Armamento</h2>
            <p>Juego en pausa{state?.testMode ? ' · modo de prueba' : ''}</p>
          </div>
          <div className="shop-balance" aria-label={`Saldo: ${coins} monedas`}>
            <CoinGlyph />
            <b>{coins}</b>
          </div>
          <button ref={closeRef} type="button" className="shop-close" onClick={onClose} aria-label="Cerrar Armamento y volver al juego">
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        {result ? (
          <p key={result.key} className={`shop-result${result.ok ? ' ok' : ''}`} role="status">
            {result.text}
          </p>
        ) : null}

        {specials.length || (owned?.grenades ?? 0) > 0 ? (
          <div className="shop-gear">
            {specials.length ? (
              <div className="shop-ammo" role="radiogroup" aria-label="Munición del fusil">
                <span className="shop-gear-label">Munición del fusil</span>
                {(['normal', ...specials.map(([k]) => k)] as AmmoType[]).map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={owned?.ammoType === k} className={`chip${owned?.ammoType === k ? ' on' : ''}`} onClick={() => onAmmo(k)}>
                    {AMMO_LABEL[k]}
                    {k !== 'normal' ? <em>{owned?.special[k as Exclude<AmmoType, 'normal'>]}</em> : null}
                  </button>
                ))}
              </div>
            ) : null}
            {(owned?.grenades ?? 0) > 0 ? <span className="shop-gear-label">Granadas: {owned?.grenades}</span> : null}
            {ownedMods.length ? <span className="shop-gear-label">Mejoras del fusil: {owned?.equipped.length}/{MOD_SLOTS} equipadas</span> : null}
          </div>
        ) : null}

        <div className="shop-tabs" role="tablist" aria-label="Armería">
          <button type="button" role="tab" aria-selected={tab === 'buy'} className={`chip${tab === 'buy' ? ' on' : ''}`} onClick={() => setTab('buy')}>
            Comprar
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'sell'}
            className={`chip${tab === 'sell' ? ' on' : ''}`}
            onClick={() => {
              setTab('sell');
              setConfirm(null);
              setAmmoPick(null);
            }}
          >
            Vender
          </button>
        </div>

        {tab === 'sell' ? (
          <div className="shop-scroll">
            <p className="shop-note">
              Vendes balas especiales de la reserva al {Math.round(SELL_FRACTION * 100)} % de lo que costaron (por lote, redondeado hacia abajo). La munición normal y la del Bonus Track no se venden.
            </p>
            <ul>
              {SPECIAL_AMMO.map((kind) => {
                const have = owned?.special[kind] ?? 0;
                const asking = pick?.kind === kind;
                const quote = asking ? sellStatus({ special: owned?.special ?? { hollow: 0, explosive: 0, piercing: 0 } }, kind, pick!.n) : null;
                return (
                  <li key={kind} className={`shop-item sell${have ? '' : ' locked'}`}>
                    <span className="shop-info">
                      <strong>{AMMO_LABEL[kind]}</strong>
                      <span className="shop-text">{have ? `Tienes ${have} en la reserva.` : 'No tienes balas de este tipo.'}</span>
                      {have ? (
                        <span className="sell-lots" role="group" aria-label={`Lote de ${AMMO_LABEL[kind]}`}>
                          {[...SELL_LOTS, ...(SELL_LOTS.includes(have as (typeof SELL_LOTS)[number]) ? [] : [have])].map((n) => {
                            const st = sellStatus({ special: owned!.special }, kind, n);
                            const all = n === have && !SELL_LOTS.includes(n as (typeof SELL_LOTS)[number]);
                            return (
                              <button
                                key={`${kind}-${n}`}
                                type="button"
                                className={`chip${asking && pick?.n === n ? ' on' : ''}`}
                                disabled={st.kind !== 'sell' || selling}
                                onClick={() => setPick({ kind, n })}
                                aria-label={st.kind === 'sell' ? `Vender ${n} por ${st.price} monedas` : `Lote de ${n}: no disponible`}
                              >
                                {all ? `Todo (${n})` : n}
                                {st.kind === 'sell' ? <em>+{st.price}</em> : null}
                              </button>
                            );
                          })}
                        </span>
                      ) : null}
                      {asking && quote ? (
                        quote.kind === 'sell' ? (
                          <span className="sell-confirm">
                            <span>
                              {pick!.n} × {AMMO_LABEL[kind]} → <b>+{quote.price}</b> · saldo {coins} → {coins + quote.price}
                            </span>
                            <button
                              type="button"
                              className="shop-btn confirm"
                              disabled={selling}
                              onClick={() => {
                                if (selling) return;
                                setSelling(true);
                                onSell(kind, pick!.n);
                              }}
                            >
                              Confirmar venta
                            </button>
                            <button type="button" className="shop-btn ghost" onClick={() => setPick(null)} disabled={selling}>
                              No
                            </button>
                          </span>
                        ) : (
                          <span className="shop-state">{quote.kind === 'short' ? `Solo tienes ${quote.have}.` : 'Ese lote no vale ninguna moneda.'}</span>
                        )
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
        <div className="shop-scroll">
          {ammoSection()}
          {now.length ? (
            <>
              <h3>Disponible ahora</h3>
              <ul>{now.map(row)}</ul>
            </>
          ) : null}
          <h3 className="shop-rex-head">Rex · compañero</h3>
          <p className="shop-note">Mejoras permanentes del perro: se conservan entre partidas. Se compran a partir de la Fase 2.</p>
          <ul>{rexItems.map(row)}</ul>
          {later.length ? (
            <>
              <h3>Más adelante</h3>
              <p className="shop-note">Se desbloquean en fases posteriores (el nivel 2 en el camino forestal): guárdalas como objetivo.</p>
              <ul>{later.map(row)}</ul>
            </>
          ) : null}
        </div>
        )}
      </section>
    </div>
  );
}
