"""Pruebas de juego de la 0.11 · Fase 2 · camino forestal (lobos, cazador y oso).

Uso: python scripts/e2e_v11.py http://localhost:3000
Reutiliza las utilidades de e2e_v08.py (no ejecuta sus pruebas).
"""
import os
import sys
import time
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000'
_src = open(os.path.join(os.path.dirname(__file__), 'e2e_v08.py'), encoding='utf-8').read().split('\nwith sync_playwright')[0]
_argv = sys.argv
sys.argv = ['e2e_v08', BASE]
H = {}
exec(compile(_src, 'e2e_v08', 'exec'), H)
sys.argv = _argv
st, tg, wait_game, wait_for, click_canvas = H['st'], H['tg'], H['wait_game'], H['wait_for'], H['click_canvas']
SHOTS = 'shots'
os.makedirs(SHOTS, exist_ok=True)
results = []

FOREST = ['trail', 'pines', 'stream', 'pass', 'descent', 'village']


def check(name, ok, info=''):
    results.append(bool(ok))
    print(('✔ ' if ok else '✖ ') + name + ('' if ok else f'  — {info}'))


def fresh(b, mobile=True):
    ctx, page = H['new_page'](b, mobile=mobile)
    H['boot'](page)
    H['start_skip'](page)
    return ctx, page


def at_stage(page, stage, wave=0, clear=True):
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate(f'window.__lastOrder.stage("{stage}", {wave})')
    wait_game(page, 300)
    if clear:
        page.evaluate('window.__lastOrder.clearWave()')
    wait_game(page, 100)


def pass_bonus(page):
    """0.13: si aparece el puesto de feria (Bonus Track) en la transición, se omite y se sigue."""
    c = page.evaluate('window.__lastOrder.carnival()')
    if not c or not c['armed']:
        return False
    if not c['attempt']['done']:
        click_canvas(page, 360, 1160)  # «Omitir»
        page.wait_for_timeout(500)
    click_canvas(page, 360, 1160)  # «Seguir el camino»
    page.wait_for_timeout(700)
    return True


def bear(page):
    return next((t for t in tg(page) if t['kind'] == 'bear'), None)


def shoot_body(page, t):
    b = t['body']
    click_canvas(page, b['x'] + b['w'] / 2, b['y'] + b['h'] * 0.45)


def reload_if_empty(page):
    s = st(page)
    if s['mag'] == 0:
        if s['reserve'] == 0:
            page.evaluate('window.__lastOrder.ammo(0, 45)')
        page.keyboard.press('r')
        wait_game(page, 1200)
        return True
    return False


with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True)

    # ------------------------------------------------------------------ escenas en móvil
    print('— Seis escenas del bosque en móvil')
    ctx, page = fresh(b)
    bad = []
    page.on('response', lambda r: bad.append((r.status, r.url)) if '/assets/' in r.url and r.status >= 400 else None)
    for i, sid in enumerate(FOREST):
        at_stage(page, sid)
        s = st(page)
        page.screenshot(path=f'{SHOTS}/v11_escena_{i + 1}_{sid}.png')
        check(f'{sid}: carga su fondo (v11-forest-0{i + 1}) en móvil', s['stage'] == sid and s['bg'] == f'v11-forest-0{i + 1}', (s['stage'], s['bg']))
        check(f'{sid}: sin mirilla ni arma en pantalla; tienda de nivel 2', not s['crosshair'] and s['weaponView'] is None and s['shopTier'] == 2, (s['crosshair'], s['shopTier']))
    check('recursos del bosque servidos sin errores', not bad, bad[:3])
    check('escenas: sin errores de consola', not page.errors, page.errors[:3])
    ctx.close()

    # ------------------------------------------------------------------ lobos
    print('— Lobos: manada de tres o más, rápidos, contacto escalonado')
    ctx, page = fresh(b)
    at_stage(page, 'pines')
    page.evaluate('window.__lastOrder.hp(100)')
    for lane in (-0.5, 0.05, 0.6):
        page.evaluate(f'window.__lastOrder.spawn("wolf", 16, {lane})')
    t0 = st(page)['elapsed']
    s0 = st(page)['strikes']
    first_attack, strike_times, peak_lift = None, [], 0
    end = time.time() + 20
    while time.time() < end and len(strike_times) < 3:
        s = st(page)
        ws = [t for t in tg(page) if t['kind'] == 'wolf']
        if first_attack is None and any(t['state'] == 'attacking' for t in ws):
            first_attack = s['elapsed'] - t0
        while s['strikes'] - s0 > len(strike_times):
            strike_times.append(s['elapsed'] - t0)
        if s['hp'] < 40:
            page.evaluate('window.__lastOrder.hp(100)')
        wait_game(page, 40)
    page.screenshot(path=f'{SHOTS}/v11_lobos.png')
    check('16 m recorridos en menos de 2,6 s (mucho más rápido que un corredor)', first_attack is not None and first_attack < 2600, first_attack)
    gaps = [b_ - a for a, b_ in zip(strike_times, strike_times[1:])]
    check('la manada muerde: tres contactos', len(strike_times) >= 3, strike_times)
    check('embestida muy veloz: primer contacto < 1,2 s tras agazaparse', first_attack is not None and strike_times and strike_times[0] - first_attack < 1200, (first_attack, strike_times[:1]))
    check('contacto escalonado (nunca los tres a la vez)', len(gaps) >= 2 and all(g >= 150 for g in gaps), gaps)
    # Manada de la oleada real: entra entera aunque haya otros vivos.
    at_stage(page, 'pines', 0, clear=False)
    page.evaluate('window.__lastOrder.holdWaves(false)')
    seen = {}
    end = time.time() + 25
    while time.time() < end:
        for t in tg(page):
            if t['kind'] == 'wolf' and t['pack']:
                seen.setdefault(t['pack'], set()).add(t['id'])
        if seen and all(len(v) >= 3 for v in seen.values()) and st(page)['forest']['packs'] >= 1:
            break
        page.evaluate('window.__lastOrder.hp(100)')
        wait_game(page, 80)
    check('oleada «La manada»: al menos tres lobos de la misma manada en el encuentro', seen and all(len(v) >= 3 for v in seen.values()), {k: len(v) for k, v in seen.items()})
    check('lobos: sin errores', not page.errors, page.errors[:3])
    ctx.close()

    # ------------------------------------------------------------------ cazador
    print('— Cazador: un fallo deliberado por cada tres disparos')
    ctx, page = fresh(b)
    at_stage(page, 'pass')
    page.evaluate('window.__lastOrder.spawn("hunter", 14, 0.3)')
    hid = next(t['id'] for t in tg(page) if t['kind'] == 'hunter')
    log, last = [], 0
    hp_after_miss_ok = True
    end = time.time() + 70
    while time.time() < end and len(log) < 9:
        page.evaluate('window.__lastOrder.hp(100)')
        f = st(page)['forest']
        if f['hunterShots'] > last:
            last = f['hunterShots']
            log.append(f['hunterMisses'])
        pr = page.evaluate('window.__lastOrder.projectiles()')['projectiles']
        for q in pr:
            if q['kind'] == 'shot' and q['miss'] and q['progress'] > 0.6:
                hp0 = st(page)['hp']
                wait_game(page, 250)
                if st(page)['hp'] < hp0:
                    hp_after_miss_ok = False
        wait_game(page, 60)
    blocks = [log[i + 2] - (log[i - 1] if i else 0) for i in range(0, len(log) - 2, 3)]
    page.screenshot(path=f'{SHOTS}/v11_cazador.png')
    check('nueve disparos del mismo cazador', len(log) >= 9, len(log))
    check('exactamente un fallo en cada bloque de tres', blocks and all(x == 1 for x in blocks), (log, blocks))
    check('el fallo nunca daña', hp_after_miss_ok)
    plan = next((t['missPlan'] for t in tg(page) if t['id'] == hid), None)
    check('la cuenta va por instancia', plan and plan['fired'] == len(log) and plan['misses'] == st(page)['forest']['hunterMisses'], plan)
    # Cubierto: los disparos normales se bloquean.
    btn = page.get_by_role('button', name='Cubrirse')
    btn.hover()
    page.mouse.down()
    wait_game(page, 600)
    b0, h0, sh0 = st(page)['blocked'], st(page)['forest']['hunterHits'], st(page)['forest']['hunterShots']
    covers = []
    end = time.time() + 30
    while time.time() < end and st(page)['forest']['hunterShots'] - sh0 < 3:
        covers.append(st(page)['cover'])
        page.evaluate('window.__lastOrder.hp(100)')
        wait_game(page, 100)
    wait_game(page, 600)
    page.mouse.up()
    f = st(page)['forest']
    check('cubierto, el cazador no acierta (tres disparos: bloqueados o el fallo)', f['hunterShots'] - sh0 >= 3 and f['hunterHits'] == h0 and st(page)['blocked'] > b0, (f, st(page)['blocked'] - b0, min(covers or [0])))
    # Reinicio del encuentro: un cazador nuevo empieza su cuenta de cero.
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate('window.__lastOrder.spawn("hunter", 14, -0.3)')
    plan2 = next((t['missPlan'] for t in tg(page) if t['kind'] == 'hunter'), None)
    check('reinicio: cuenta nueva (0 disparos)', plan2 and plan2['fired'] == 0 and plan2['misses'] == 0, plan2)
    check('cazador: sin errores', not page.errors, page.errors[:3])
    ctx.close()

    # ------------------------------------------------------------------ oso
    print('— El Oso: resistencia, retiradas, zarpazos, bandadas, derrota, reintento y pueblo')
    ctx, page = fresh(b)
    at_stage(page, 'village', 1, clear=False)
    page.evaluate('window.__lastOrder.holdWaves(false)')
    ok = wait_for(page, '!!window.__lastOrder.targets().find(t => t.kind === "bear")', 10)
    s = st(page)
    check('aparece en la entrada del pueblo como jefe (punto de control)', ok and s['stage'] == 'village' and s['checkpoint'] and s['checkpoint']['stage'] == 'village', s['checkpoint'])
    # Muchos disparos de pistola: sigue en pie.
    page.evaluate('window.__lastOrder.ammo(15, 90)')
    shots0, hits0 = st(page)['shots'], st(page)['hits']
    hp_start = bear(page)['hp']
    end = time.time() + 40
    while time.time() < end and st(page)['hits'] - hits0 < 40:
        page.evaluate('window.__lastOrder.hp(100)')
        if reload_if_empty(page):
            continue
        br = bear(page)
        if br and br['body']['w'] > 0:
            shoot_body(page, br)
        wait_game(page, 210)
    br = bear(page)
    hits = st(page)['hits'] - hits0
    check(f'aguanta {hits} impactos de pistola y sigue en pie', br and br['hp'] > 0 and hits >= 40, (hits, br and br['hp']))
    check('su vida baja con cada impacto (progreso visible)', br and br['hp'] < hp_start, (hp_start, br and br['hp']))
    # Conserva el daño al retirarse.
    end = time.time() + 30
    while time.time() < end and (bear(page) or {}).get('phase') != 'retreat':
        page.evaluate('window.__lastOrder.hp(100)')
        wait_game(page, 100)
    hp_ret = bear(page)['hp']
    end = time.time() + 30
    while time.time() < end and (bear(page) or {}).get('phase') != 'approach':
        page.evaluate('window.__lastOrder.hp(100)')
        wait_game(page, 100)
    check('tras la retirada conserva el daño', bear(page)['hp'] == hp_ret and hp_ret < hp_start, (hp_start, hp_ret, bear(page)['hp']))
    # Varias bandadas.
    end = time.time() + 45
    while time.time() < end and st(page)['forest']['flocks'] < 2:
        page.evaluate('window.__lastOrder.hp(100)')
        wait_game(page, 150)
    crows = len([t for t in tg(page) if t['kind'] == 'crow'])
    page.screenshot(path=f'{SHOTS}/v11_oso_bandada.png')
    check('varias bandadas de cuervos con sus retiradas', st(page)['forest']['flocks'] >= 2, st(page)['forest'])
    # Cubierto en el aviso: se estrella.
    page.evaluate('window.__lastOrder.hp(100)')
    end = time.time() + 30
    while time.time() < end and (bear(page) or {}).get('phase') != 'raise':
        page.evaluate('window.__lastOrder.hp(100)')
        wait_game(page, 60)
    page.screenshot(path=f'{SHOTS}/v11_oso_pata_alzada.png')
    blk0 = st(page)['forest']['bearSwipesBlocked']
    btn = page.get_by_role('button', name='Cubrirse')
    btn.hover()
    page.mouse.down()
    end = time.time() + 6
    while time.time() < end and st(page)['forest']['bearSwipesBlocked'] == blk0:
        wait_game(page, 60)
    page.mouse.up()
    check('aviso visible y, cubierto, el zarpazo se bloquea sin daño', st(page)['forest']['bearSwipesBlocked'] == blk0 + 1 and st(page)['hp'] == 100, (st(page)['forest'], st(page)['hp']))
    # Dos zarpazos conectados matan desde vida completa.
    for c in [t for t in tg(page) if t['kind'] == 'crow']:
        pass
    page.evaluate('window.__lastOrder.hp(100)')
    landed0 = st(page)['forest']['bearSwipesLanded']
    hps = []
    end = time.time() + 70
    while time.time() < end and not page.query_selector('.menu.over'):
        s = st(page)
        n = s['forest']['bearSwipesLanded'] - landed0
        if n > len(hps):
            hps.append(s['hp'])
        # Los cuervos no cuentan para esta prueba: se les quita su daño curando lo exacto.
        cr = [t for t in tg(page) if t['kind'] == 'crow']
        for t in cr:
            click_canvas(page, t['body']['x'] + t['body']['w'] / 2, t['body']['y'] + t['body']['h'] / 2)
        if n == 0 and s['hp'] < 100:
            page.evaluate('window.__lastOrder.hp(100)')
        if n == 1 and s['hp'] < 50:
            page.evaluate('window.__lastOrder.hp(50)')
        reload_if_empty(page)
        wait_game(page, 60)
    over = page.query_selector('.menu.over')
    check('primer zarpazo: exactamente media vida (100 → 50)', hps[:1] == [50], hps)
    check('segundo zarpazo: muerte desde vida completa', over is not None and st(page)['hp'] <= 0 and st(page)['forest']['bearSwipesLanded'] - landed0 == 2, (hps, st(page)['hp']))
    page.screenshot(path=f'{SHOTS}/v11_oso_derrota_jugador.png')
    # Reintento: vuelve al oso con un solo oso, vida completa y sin cuervos sueltos.
    page.wait_for_timeout(1200)
    page.get_by_role('button', name='Reintentar').click()
    ok = wait_for(page, '!document.querySelector(".menu.over") && window.__lastOrder.stats().phase !== "over"', 10)
    end = time.time() + 15
    while time.time() < end and not bear(page):
        wait_game(page, 100)
    bears = [t for t in tg(page) if t['kind'] == 'bear']
    s = st(page)
    check('reintento: vuelve al oso (uno, vida completa) en la entrada del pueblo', ok and len(bears) == 1 and bears[0]['hp'] == bears[0]['bear']['maxHp'] and s['stage'] == 'village', (len(bears), bears and bears[0]['hp'], s['stage']))
    # Derrota del oso → T12 → resumen.
    page.evaluate('window.__lastOrder.bossHp(2)')
    end = time.time() + 40
    while time.time() < end and not st(page)['killsByKind'].get('bear'):
        page.evaluate('window.__lastOrder.hp(100)')
        if reload_if_empty(page):
            continue
        br = bear(page)
        if br and br['body']['w'] > 0:
            shoot_body(page, br)
        wait_game(page, 200)
    wait_game(page, 300)
    left = [t for t in tg(page) if t['kind'] != 'bear']
    s = st(page)
    check('el oso cae: sin más apariciones ni cuervos', s['killsByKind'].get('bear') == 1 and not left and s['pendingSpawns'] == 0, (s['killsByKind'], len(left), s['pendingSpawns']))
    page.screenshot(path=f'{SHOTS}/v11_oso_cae.png')
    seqs = set()
    end = time.time() + 30
    while time.time() < end and not page.query_selector('.menu.over.won'):
        if pass_bonus(page):
            continue
        c = st(page)['cinematic']
        if c:
            seqs.add(c['id'])
        wait_game(page, 150)
    page.screenshot(path=f'{SHOTS}/v11_pueblo.png')
    check('avance al pueblo: T12 y resumen de fase completada', 'T12' in seqs and page.query_selector('.menu.over.won') is not None, seqs)
    check('oso: sin errores', not page.errors, page.errors[:3])
    ctx.close()

    # ------------------------------------------------------------------ recorrido completo
    print('— Recorrido desde el almacén hasta el pueblo (bot, móvil)')
    ctx, page = fresh(b)
    page.evaluate('window.__lastOrder.stage("warehouse", 3)')
    wait_game(page, 400)
    page.evaluate('window.__lastOrder.bossHp(1)')
    stages, seqs, kinds_at = [], [], {}
    kills_prev, cur = dict(st(page)['killsByKind']), st(page)['stage']
    hp_cine = []
    end = time.time() + 1200
    last_seq = None
    while time.time() < end and not page.query_selector('.menu.over'):
        if pass_bonus(page):
            continue
        s = st(page)
        if s['stage'] not in stages:
            stages.append(s['stage'])
        # Bajas por punto (no se pierden entre muestras).
        for k, n in s['killsByKind'].items():
            if n > kills_prev.get(k, 0):
                kinds_at.setdefault(cur, set()).add(k)
        kills_prev, cur = dict(s['killsByKind']), s['stage']
        for t in tg(page):
            kinds_at.setdefault(s['stage'], set()).add(t['kind'])
        if s['cinematic']:
            if s['cinematic']['id'] != last_seq:
                last_seq = s['cinematic']['id']
                seqs.append(last_seq)
            h0 = s['hp']
            page.wait_for_timeout(300)
            hp_cine.append(h0 == st(page)['hp'] or not st(page)['cinematic'])
            continue
        if s['phase'] in ('spawning', 'break'):
            if (bear(page) or {}).get('hp', 0) > 8:
                page.evaluate('window.__lastOrder.bossHp(8)')
            H['kill_visible'](page, 6)
        else:
            page.wait_for_timeout(100)
    s = st(page)
    won = page.query_selector('.menu.over.won') is not None
    check('recorrido: almacén → seis escenas del bosque en orden', stages[stages.index('warehouse'):] == ['warehouse'] + FOREST if 'warehouse' in stages else False, stages)
    check('recorrido: secuencias T06–T12', [x for x in seqs if x >= 'T06'] == ['T06', 'T07', 'T08', 'T09', 'T10', 'T11', 'T12'], seqs)
    check('recorrido: el oso solo en la entrada del pueblo', [k for k, v in kinds_at.items() if 'bear' in v] == ['village'], {k: sorted(v) for k, v in kinds_at.items()})
    check('recorrido: lobos en el pinar, cazadores en el collado', 'wolf' in kinds_at.get('pines', set()) and 'hunter' in kinds_at.get('pass', set()), {k: sorted(v) for k, v in kinds_at.items()})
    check('recorrido: sin daño durante las secuencias', all(hp_cine))
    check('recorrido: resumen final en el pueblo (29/29 oleadas)', won and s['globalWave'] == 29, (won, s.get('globalWave')))
    check('recorrido: sin errores de consola', not page.errors, page.errors[:5])
    ctx.close()

    b.close()

print(f'\n{sum(results)}/{len(results)} comprobaciones superadas')
sys.exit(0 if all(results) else 1)
