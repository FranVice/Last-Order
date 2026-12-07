"""Pruebas de juego de la 0.13: Bonus Track «Dead Man's Carnival» (ruleta y cabezas), oso con dos
zarpazos y barra en la franja del HUD, Coloso que rompe la barrera, y Armería · Vender.

Uso: python scripts/e2e_v13.py http://localhost:3000
Reutiliza las utilidades de e2e_v08.py (no ejecuta sus pruebas).
"""
import math
import os
import sys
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
W, HH = 720, 1280


def check(name, ok, info=''):
    results.append(bool(ok))
    print(('✔ ' if ok else '✖ ') + name + ('' if ok else f'  — {str(info)[:400]}'), flush=True)


def fresh(b, mobile=True, query=''):
    ctx, page = H['new_page'](b, mobile=mobile)
    if query:
        H['URL'] = BASE + '/?debug=1' + query
    H['boot'](page)
    H['start_skip'](page)
    H['URL'] = BASE + '/?debug=1'
    return ctx, page


def car(page):
    return page.evaluate('window.__lastOrder.carnival()')


def save(page):
    return page.evaluate('window.__lastOrder.save()')


def wait_carnival(page, timeout=12):
    return wait_for(page, '!!window.__lastOrder.carnival() && window.__lastOrder.carnival().armed', timeout)


def tap(page, x, y):
    """Toque real sobre el lienzo (como el dedo): pasa por la entrada de la escena del puesto."""
    p = H['to_page'](page, x, y)
    page.touchscreen.tap(p['x'], p['y'])


def bonus_from_t06(page):
    """Flujo real: tras El Encargado, la carrera T06 lleva al bosque y antes aparece el puesto."""
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate('window.__lastOrder.stage("warehouse", 0)')
    wait_game(page, 200)
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate('window.__lastOrder.sequence("T06")')
    wait_game(page, 300)
    page.evaluate('window.__lastOrder.skip()')
    return wait_carnival(page)


with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True)

    # ------------------------------------------------------------------ ruleta
    print('— Bonus Track I · ruleta (móvil vertical)')
    ctx, page = fresh(b)
    bad = []
    page.on('response', lambda r: bad.append((r.status, r.url)) if '/assets/' in r.url and r.status >= 400 else None)
    run = save(page)['bonus']['run']
    check('partida nueva: identificador de partida para los puestos', bool(run), save(page)['bonus'])
    coins0 = st(page)['bonus']['coins']
    ok = bonus_from_t06(page)
    c = car(page)
    check('tras El Encargado (T06) aparece el puesto antes del bosque: ruleta nivel 1', ok and c and c['mode'] == 'wheel' and c['level'] == 1 and c['slot'] == 'feria1', c)
    check('combate en pausa durante el puesto (fase bonus, sin enemigos)', st(page)['phase'] == 'bonus' and st(page)['alive'] == 0, st(page)['phase'])
    hud_hidden = page.evaluate('!!document.querySelector(".hud-top.bonus-only") && !document.querySelector(".controls") && !document.querySelector(".shop-toggle")')
    check('HUD de combate oculto (solo pausa), sin Armamento', hud_hidden)
    check('sin mirilla ni arma visible', not st(page)['crosshair'], st(page).get('crosshair'))
    page.screenshot(path=f'{SHOTS}/v13_ruleta.png')
    # Giro con cambios de sentido.
    omegas = []
    for _ in range(14):
        page.wait_for_timeout(450)
        omegas.append(car(page)['wheel']['omega'])
    check('el disco gira (velocidad variable)', len({round(o, 2) for o in omegas}) > 3 and max(abs(o) for o in omegas) > 0.3, omegas)
    # Blancos y cajas de impacto con el disco congelado (coincidencia visual: se apunta al centro del plato).
    page.evaluate('window.__lastOrder.carnivalFreeze(true)')
    page.wait_for_timeout(1200)
    c = car(page)
    t = {x['id']: x for x in c['wheel']['targets']}
    check('valores dinámicos: centro 5, 10, 20, 40 y un 60 pequeño en el extremo', sorted({x['value'] for x in t.values()}) == [5, 10, 20, 40, 60] and t['a60']['size'] < t['c5']['size'], [(k, v['value'], round(v['size'], 1)) for k, v in t.items()])
    tap(page, t['c5']['x'], t['c5']['y'])
    page.wait_for_timeout(400)
    c = car(page)
    check('toque en el centro: 5 monedas', c['attempt']['coins'] == 5 and c['attempt']['shots'] == 1, c['attempt'])
    c = car(page)
    t = {x['id']: x for x in c['wheel']['targets']}
    tap(page, t['a60']['x'], t['a60']['y'])
    page.wait_for_timeout(400)
    c = car(page)
    check('blanco del extremo: 60', c['attempt']['coins'] == 65 and 'a60' in c['attempt']['hits'], c['attempt'])
    t = {x['id']: x for x in c['wheel']['targets']}
    check('el blanco acertado queda desactivado', not t['a60']['active'] and not t['c5']['active'])
    tap(page, t['a60']['x'], t['a60']['y'])
    page.wait_for_timeout(400)
    c = car(page)
    check('otro disparo al mismo blanco: 0', c['attempt']['coins'] == 65 and c['attempt']['shots'] == 3, c['attempt'])
    sv = save(page)['bonus']['attempts'].get('feria1')
    check('el intento se guarda tiro a tiro', sv and sv['shots'] == 3 and sv['coins'] == 65 and not sv['done'], sv)
    # Girando de nuevo: el toque se transforma al espacio del disco en el instante del impacto.
    page.evaluate('window.__lastOrder.carnivalFreeze(false)')
    page.wait_for_timeout(1500)
    tap(page, 60, 1000)  # fuera del disco
    page.wait_for_timeout(400)
    c = car(page)
    check('fuera del disco: fallo (0)', c['attempt']['shots'] == 4 and c['attempt']['coins'] == 65, c['attempt'])
    c = car(page)
    t = {x['id']: x for x in c['wheel']['targets']}
    a40 = t['a40']
    page.evaluate(f"window.__lastOrder.carnivalShoot({a40['x']}, {a40['y']})")  # mismo instante (sin latencia del toque)
    page.wait_for_timeout(300)
    c = car(page)
    check('quinto disparo sobre el disco girando: 40 en ese instante; intento cerrado', c['attempt']['shots'] == 5 and c['attempt']['done'] and c['attempt']['coins'] == 105, c['attempt'])
    tap(page, W / 2, 700)
    page.wait_for_timeout(300)
    check('cinco disparos exactos (no hay sexto)', car(page)['attempt']['shots'] == 5)
    page.wait_for_timeout(1500)
    page.screenshot(path=f'{SHOTS}/v13_ruleta_fin.png')
    tap(page, W / 2, HH - 120)  # «Seguir el camino»
    ok = wait_for(page, '!window.__lastOrder.carnival() && window.__lastOrder.stats().stage === "trail"', 15)
    s = st(page)
    check('al seguir: se entra en el bosque con el premio cobrado', ok and s['bonus']['coins'] == coins0 + 105, (s['stage'], s['bonus']))
    sv = save(page)
    check('premio cobrado una sola vez y punto de control con el saldo', sv['bonus']['attempts']['feria1']['settled'] and sv['checkpoint']['stage'] == 'trail' and sv['checkpoint']['wallet']['coins'] == coins0 + 105, (sv['bonus'], sv['checkpoint']))
    check('HUD de combate de vuelta', wait_for(page, '!!document.querySelector(".controls")', 6))
    # Recargar y continuar: el puesto no se repite.
    page.reload()
    wait_for(page, '!!window.__lastOrder && !!document.querySelector("button")', 15)
    page.get_by_role('button', name='Continuar').click()
    wait_for(page, 'window.__lastOrder.stats().phase === "break" || window.__lastOrder.stats().phase === "spawning"', 12)
    check('tras recargar: continúa en el bosque con el mismo saldo', st(page)['stage'] == 'trail' and st(page)['bonus']['coins'] == coins0 + 105, st(page)['bonus'])
    bonus_from_t06(page)
    page.wait_for_timeout(1500)
    check('rehacer la transición tras recargar: sin puesto (una participación por transición)', car(page) is None and st(page)['stage'] == 'trail' and st(page)['bonus']['coins'] == coins0 + 105, (car(page), st(page)['stage']))
    check('recursos del puesto servidos', not bad, bad[:3])
    check('ruleta: sin errores', not page.errors, page.errors[:3])
    ctx.close()

    # ------------------------------------------------------------------ recarga a mitad y omitir
    print('— Recarga a mitad del intento y «Omitir»')
    ctx, page = fresh(b)
    bonus_from_t06(page)
    for _ in range(2):
        tap(page, 40, 1150)
        page.wait_for_timeout(350)
    check('dos disparos fallados guardados', save(page)['bonus']['attempts']['feria1']['shots'] == 2)
    page.reload()
    wait_for(page, '!!window.__lastOrder && !!document.querySelector("button")', 15)
    page.get_by_role('button', name='Continuar').click()
    wait_for(page, 'window.__lastOrder.stats().phase === "break" || window.__lastOrder.stats().phase === "spawning"', 12)
    bonus_from_t06(page)
    c = car(page)
    check('al volver a la transición se retoma el mismo intento (3 disparos), no se repite', c and c['attempt']['shots'] == 2 and not c['attempt']['done'], c and c['attempt'])
    page.wait_for_timeout(600)
    tap(page, W / 2, HH - 120)  # «Omitir»
    page.wait_for_timeout(600)
    c = car(page)
    check('omitir: intento cerrado sin premio', c and c['attempt']['done'] and c['attempt']['skipped'] and c['attempt']['coins'] == 0, c and c['attempt'])
    page.wait_for_timeout(600)
    tap(page, W / 2, HH - 120)
    check('omitido: se sigue al bosque', wait_for(page, '!window.__lastOrder.carnival() && window.__lastOrder.stats().stage === "trail"', 12))
    check('omitir: sin errores', not page.errors, page.errors[:3])
    ctx.close()

    # ------------------------------------------------------------------ cabezas
    print('— Bonus Track II · galería de cabezas')
    ctx, page = fresh(b)
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate('window.__lastOrder.bonus("feria2")')
    wait_carnival(page)
    c = car(page)
    check('puesto II: cabezas, cinco blancos independientes', c and c['mode'] == 'heads' and len(c['heads']) == 5 and {h['id'] for h in c['heads']} == {'policia', 'oficinista', 'banquero', 'sanitario', 'payaso'}, c and c['mode'])

    def up_head(pred=lambda h: True, timeout=15):
        found = [None]
        def probe():
            cc = car(page)
            for h in cc['heads']:
                if h['phase'] == 'up' and not h['hit'] and h['exposure'] >= 1 and pred(h):
                    found[0] = h
                    return True
            return False
        end = __import__('time').time() + timeout
        while __import__('time').time() < end:
            if probe():
                return found[0]
            page.wait_for_timeout(60)
        return None

    seen_x = set()
    for _ in range(60):
        cc = car(page)
        for h in cc['heads']:
            if h['phase'] != 'hidden':
                seen_x.add((h['id'], round(h['x'])))
        page.wait_for_timeout(200)
    check('las cabezas aparecen, se ocultan y cambian de carril', len({i for i, _ in seen_x}) >= 3 and len(seen_x) > len({i for i, _ in seen_x}), sorted(seen_x)[:12])
    page.screenshot(path=f'{SHOTS}/v13_cabezas.png')
    h = up_head()
    page.evaluate(f"window.__lastOrder.carnivalShoot({h['forehead']['x']}, {h['forehead']['y']})")
    page.wait_for_timeout(250)
    c = car(page)
    check(f"diana de la frente ({h['id']}): 60", c['attempt']['coins'] == 60 and h['id'] in c['attempt']['hits'], c['attempt'])
    hh = next(x for x in c['heads'] if x['id'] == h['id'])
    page.evaluate(f"window.__lastOrder.carnivalShoot({hh['forehead']['x']}, {hh['forehead']['y']})")
    page.wait_for_timeout(250)
    c = car(page)
    check('la misma cabeza ya no puntúa (un impacto por blanco)', c['attempt']['coins'] == 60 and c['attempt']['shots'] == 2, c['attempt'])
    acc = up_head(lambda x: x['accessory'] is not None)
    if acc:
        page.evaluate(f"window.__lastOrder.carnivalShoot({acc['accessory']['x']}, {acc['accessory']['y']})")
        page.wait_for_timeout(250)
        c = car(page)
        check(f"accesorio ({acc['id']}): 5", c['attempt']['coins'] == 65, c['attempt'])
    else:
        check('accesorio: una cabeza con gorra o sombrero arriba', False, 'no apareció')
    ch = up_head()
    page.evaluate(f"window.__lastOrder.carnivalShoot({ch['cheek']['x']}, {ch['cheek']['y']})")
    page.wait_for_timeout(250)
    c = car(page)
    check(f"resto de la cabeza ({ch['id']}): 15", c['attempt']['coins'] == 80, c['attempt'])
    # Cabeza escondida: sin colisión.
    hidden = next((x for x in car(page)['heads'] if x['phase'] == 'hidden' and not x['hit']), None)
    if hidden:
        page.evaluate(f"window.__lastOrder.carnivalShoot({hidden['x']}, 700)")
        page.wait_for_timeout(250)
        c = car(page)
        check('donde está escondida una cabeza: fallo (0), sin colisión', c['attempt']['coins'] == 80 and c['attempt']['shots'] == 5 and c['attempt']['done'], c['attempt'])
    else:
        check('cabeza escondida disponible', False)
    # Pausa durante el puesto.
    page.evaluate('window.__lastOrder.bonusSeed(1)')
    check('cabezas: sin errores', not page.errors, page.errors[:3])
    page.wait_for_timeout(1500)
    tap(page, W / 2, HH - 120)
    check('al cerrar el puesto se vuelve al combate', wait_for(page, '!window.__lastOrder.carnival() && window.__lastOrder.stats().phase !== "bonus"', 10))
    ctx.close()

    # ------------------------------------------------------------------ pausa en el puesto
    print('— Pausa durante el puesto')
    ctx, page = fresh(b)
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate('window.__lastOrder.bonus("feria1")')
    wait_carnival(page)
    page.get_by_role('button', name='Pausa').click()
    page.wait_for_timeout(400)
    a1 = car(page)['wheel']['angle']
    page.wait_for_timeout(900)
    a2 = car(page)['wheel']['angle']
    check('en pausa el disco no gira y el puesto está pausado', car(page)['paused'] and abs(a1 - a2) < 1e-6, (a1, a2))
    page.get_by_role('button', name='Reanudar').click()
    page.wait_for_timeout(900)
    check('al reanudar vuelve a girar', not car(page)['paused'] and abs(car(page)['wheel']['angle'] - a2) > 1e-4)
    ctx.close()

    # ------------------------------------------------------------------ oso
    print('— El Oso: dos zarpazos independientes y barra en la franja del HUD')
    ctx, page = fresh(b)
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate('window.__lastOrder.stage("village", 0)')
    wait_game(page, 200)
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate('window.__lastOrder.spawn("bear", 5)')
    page.evaluate('window.__lastOrder.hp(100)')
    ok = wait_for(page, '(window.__lastOrder.stats().forest.bear || {}).swipes >= 1', 30)
    s = st(page)
    check('primer zarpazo conectado: exactamente media vida', ok and s['forest']['bearSwipesLanded'] == 1 and abs(s['hp'] - 50) < 0.01, (s['hp'], s['forest']['bearSwipesLanded']))
    ok = wait_for(page, '(window.__lastOrder.stats().forest.bear || {}).swipes >= 2 || window.__lastOrder.stats().phase === "over"', 12)
    s = st(page)
    check('segundo zarpazo independiente (nuevo aviso) en el mismo acercamiento: dos impactos matan', ok and s['forest']['bearSwipesLanded'] == 2 and s['hp'] <= 0, (s['hp'], s['forest'].get('bear'), s['forest']['bearSwipesLanded']))
    ctx.close()
    ctx, page = fresh(b)
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate('window.__lastOrder.stage("village", 0)')
    wait_game(page, 200)
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate('window.__lastOrder.spawn("bear", 5)')
    page.evaluate('window.__lastOrder.cover(true)')
    ok = wait_for(page, '(window.__lastOrder.stats().forest.bear || {}).retreats >= 1', 40)
    s = st(page)
    check('cubierto: los dos zarpazos se esquivan por separado y después se retira', ok and s['forest']['bearSwipesBlocked'] == 2 and s['forest']['bearSwipesLanded'] == 0 and s['hp'] == 100, (s['forest']['bearSwipesBlocked'], s['forest']['bearSwipesLanded'], s['hp']))
    page.evaluate('window.__lastOrder.cover(false)')
    for i in range(3):
        page.evaluate(f'window.__lastOrder.spawn("crow", 12, {1 if i % 2 else -1})')
    wait_game(page, 2500)
    page.screenshot(path=f'{SHOTS}/v13_oso_hud.png')
    crows = [t for t in tg(page) if t['kind'] == 'crow']
    top = min((t['body']['y'] for t in crows), default=9999)
    check('cuervos siempre por debajo de la franja del HUD (visibles y pulsables)', crows and top >= 280 - 40, (len(crows), top))
    bar = page.evaluate('''() => { const e = document.querySelector('.boss-bar'); const c = document.querySelector('canvas'); if (!e || !c) return null;
        const r = e.getBoundingClientRect(), k = c.getBoundingClientRect(); return { bottom: (r.bottom - k.top) / k.height * 1280 }; }''')
    check('barra del oso dentro de la franja reservada', bar and bar['bottom'] <= 285, bar)
    check('oso: sin errores', not page.errors, page.errors[:3])
    ctx.close()

    # ------------------------------------------------------------------ coloso
    print('— Coloso: rompe la barrera de hormigón y pega más fuerte')
    ctx, page = fresh(b)
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate('window.__lastOrder.stage("container", 0)')
    wait_game(page, 200)
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate('window.__lastOrder.spawn("brute", 4, 0, true)')
    page.evaluate('window.__lastOrder.cover(true)')
    blocks = []
    for n in (1, 2):
        wait_for(page, f'window.__lastOrder.stats().barrierHits >= {n}', 30)
        blocks.append(st(page)['barrierHits'])
        if n == 1:
            page.screenshot(path=f'{SHOTS}/v13_barrera_agrietada.png')
    s = st(page)
    check('golpes bloqueados agrietan la barrera (aún protege)', blocks == [1, 2] and not s['coverBroken'] and s['hp'] == 100, (blocks, s['coverBroken'], s['hp']))
    ok = wait_for(page, 'window.__lastOrder.stats().coverBroken', 30)
    wait_game(page, 400)
    s = st(page)
    page.screenshot(path=f'{SHOTS}/v13_barrera_rota.png')
    check('tercer golpe: barrera destruida, ya no protege aunque estés a cubierto', ok and s['barrierHits'] == 3 and not s['shielded'], (s['barrierHits'], s['shielded']))
    ok = wait_for(page, 'window.__lastOrder.stats().hp < 100', 20)
    s = st(page)
    check('sin barrera el golpe entra: 48 de daño (antes 30)', ok and abs((100 - s['hp']) - 48) < 0.01, s['hp'])
    page.evaluate('window.__lastOrder.cover(false)')
    ctx.close()

    print('— Coloso: el encuentro se activa tras cambiar de escena y no se cuela en la siguiente')
    ctx, page = fresh(b)
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate('window.__lastOrder.stage("car", 0)')
    wait_game(page, 200)
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate('window.__lastOrder.sequence("T01")')
    wait_game(page, 300)
    page.evaluate('window.__lastOrder.skip()')
    wait_for(page, 'window.__lastOrder.stats().stage === "container" && window.__lastOrder.stats().phase === "break"', 15)
    last = page.evaluate('window.__lastOrder.stats().totalWaves') - 1
    page.evaluate(f'window.__lastOrder.stage("container", {last})')
    page.evaluate('window.__lastOrder.holdWaves(false)')
    check('oleada final de la curva: el Coloso jefe está en la cola', st(page)['queueElite'])
    ok = False
    for _ in range(120):
        page.evaluate('window.__lastOrder.killOthers(); window.__lastOrder.spawnNow()')
        page.wait_for_timeout(250)
        if st(page)['elite']:
            ok = True
            break
    hud_boss = page.evaluate('document.querySelector(".boss-bar .boss-name span")?.textContent || ""')
    check('el Coloso aparece con su barra de jefe', ok and 'Coloso' in hud_boss, (st(page)['elite'], hud_boss))
    page.evaluate('window.__lastOrder.bossHp(0.5)')
    page.evaluate('window.__lastOrder.killOthers()')
    els = st(page)['elite']
    if els:
        click_canvas(page, els['headX'], 600)
    ok = wait_for(page, '!window.__lastOrder.stats().elite', 15)
    ok2 = wait_for(page, 'window.__lastOrder.stats().cinematic || window.__lastOrder.stats().stage === "van"', 25)
    page.evaluate('window.__lastOrder.skip()')
    wait_for(page, 'window.__lastOrder.stats().stage === "van"', 15)
    wait_game(page, 600)
    check('tras abatirlo, T02 lleva al muelle sin Coloso colado ni barra de jefe', ok and ok2 and st(page)['stage'] == 'van' and not st(page)['elite'] and not page.evaluate('!!document.querySelector(".boss-bar")'), (ok, ok2, st(page)['stage']))
    check('coloso: sin errores', not page.errors, page.errors[:3])
    ctx.close()

    # ------------------------------------------------------------------ armería: vender y punta hueca
    print('— Armería · Vender y punta hueca')
    ctx, page = fresh(b, query='&tienda=prueba')
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate('window.__lastOrder.clearWave()')
    # El fusil se recoge en el umbral del almacén (T04 → fusil junto a la puerta).
    page.evaluate('window.__lastOrder.sequence("T04")')
    wait_game(page, 300)
    page.evaluate('window.__lastOrder.skip()')
    wait_for(page, '!!window.__lastOrder.stats().pickup', 15)
    pk = st(page)['pickup']
    click_canvas(page, pk['x'], pk['y'])
    wait_for(page, 'window.__lastOrder.stats().weapons.includes("rifle")', 15)
    wait_game(page, 1500)
    page.locator('.shop-toggle').click()
    page.wait_for_timeout(400)
    coins_before = st(page)['bonus']['coins']
    page.get_by_role('button', name='Comprar Kit de punta hueca por 75 monedas').click()
    page.get_by_role('button', name='Confirmar').click()
    page.wait_for_timeout(500)
    s = st(page)
    check('punta hueca comprada: 9 balas, seleccionada', s['special']['hollow'] == 9 and s['ammoType'] == 'hollow' and s['bonus']['coins'] == coins_before - 75, (s.get('special'), s.get('ammoType')))
    page.get_by_role('tab', name='Vender').click()
    page.wait_for_timeout(200)
    check('lote de 10 desactivado con 9 balas (no se vende lo que no hay)', page.get_by_role('button', name='Lote de 10: no disponible').count() == 1)
    page.get_by_role('button', name='Vender 1 por 2 monedas').click()
    page.get_by_role('button', name='Confirmar venta').click()
    page.wait_for_timeout(500)
    s = st(page)
    check('venta de una bala suelta: −1 bala, +2 monedas (30 % de 8,33, hacia abajo)', s['special']['hollow'] == 8 and s['bonus']['coins'] == coins_before - 75 + 2, (s['special'], s['bonus']['coins']))
    result = page.locator('.shop-result').text_content()
    check('aviso de la venta', 'Vendidas 1 bala' in (result or ''), result)
    page.screenshot(path=f'{SHOTS}/v13_vender.png')
    # 0.13.1 · Comprar munición normal por lotes.
    page.get_by_role('tab', name='Comprar').click()
    page.wait_for_timeout(200)
    s = st(page)
    c0 = s['bonus']['coins']
    btn = page.get_by_role('button', name='Comprar 10 balas de fusil por 3 monedas')
    check('munición: lote de 10 balas de fusil por 3 monedas', btn.count() == 1)
    if btn.count():
        btn.click()
        page.get_by_role('button', name='Confirmar compra').click()
        page.wait_for_timeout(500)
    res = page.locator('.shop-result').text_content() or ''
    check('munición comprada: +10 balas, −3 monedas', '+10 balas de fusil' in res and st(page)['bonus']['coins'] == c0 - 3, (res, c0, st(page)['bonus']['coins']))
    page.screenshot(path=f'{SHOTS}/v13_municion.png')
    page.locator('.shop-close').click()
    page.wait_for_timeout(300)
    # Disparar con el fusil: se descuenta la punta hueca.
    page.evaluate('window.__lastOrder.spawn("walker", 9, 0)')
    wait_game(page, 400)
    t = next(x for x in tg(page) if x['kind'] == 'walker')
    click_canvas(page, t['body']['x'] + t['body']['w'] / 2, t['body']['y'] + t['body']['h'] * 0.5)
    wait_game(page, 400)
    s = st(page)
    check('disparo con punta hueca: se descuentan las balas especiales de la ráfaga', s['special']['hollow'] < 8, s['special'])
    check('armería: sin errores', not page.errors, page.errors[:3])
    ctx.close()

    b.close()

ok = sum(results)
print(f'\n{ok}/{len(results)} comprobaciones correctas')
sys.exit(0 if ok == len(results) else 1)
