"""Pruebas de juego de la 0.9 / 0.9.1 / 0.10 (El Encargado del almacén, Armamento, monedas, granada, munición especial, Coloso,
tamaños, coberturas en primer plano, aparición de infectados y saldo entre partidas).

Uso: python scripts/e2e_v09.py http://localhost:3000
Reutiliza las utilidades de e2e_v08.py (no ejecuta sus pruebas).
"""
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
st, tg = H['st'], H['tg']
results = []


def check(name, ok, info=''):
    results.append(ok)
    print(('✔ ' if ok else '✖ ') + name + ('' if ok else f'  — {info}'))


def open_shop(page):
    page.get_by_role('button', name='Armamento').first.click()
    page.wait_for_timeout(300)


def close_shop(page):
    page.get_by_role('button', name='Cerrar Armamento y volver al juego').click()
    page.wait_for_timeout(300)


def buy(page, name, double=False):
    page.get_by_role('button', name=f'Comprar {name}').click()
    c = page.get_by_role('button', name='Confirmar')
    c.dblclick() if double else c.click()
    page.wait_for_timeout(250)


with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True)

    print('— Armamento y tamaños')
    for name, (w, h, mob) in {'móvil': (412, 915, True), 'PC': (1920, 1080, False), 'tablet horizontal': (1180, 820, True)}.items():
        ctx, page = H['new_page'](b, mobile=mob, vw=w, vh=h)
        H['boot'](page)
        H['start_skip'](page)
        H['wait_game'](page, 1500)
        H['kill_visible'](page, 4)
        coins = st(page)['coins']
        check(f'{name}: las bajas dan monedas', coins > 0, coins)
        shots = st(page)['shots']
        open_shop(page)
        s = st(page)
        check(f'{name}: Armamento abre y pausa', s['shopOpen'] and s['paused'], s)
        locked = page.locator('.shop-item.locked').count()
        # 0.14: 8 artículos de nivel 2 + 4 mejoras de Rex (también de nivel 2).
        check(f'{name}: lo caro se ve bloqueado', locked == 12, locked)
        close_shop(page)
        s = st(page)
        check(f'{name}: al cerrar sigue el juego sin disparar', not s['shopOpen'] and not s['paused'] and s['shots'] == shots, s)
        box = page.locator('.controls').bounding_box()
        vp = page.viewport_size
        check(f'{name}: los controles caben en la pantalla', box and box['x'] >= 0 and box['x'] + box['width'] <= vp['width'] + 1, box)
        check(f'{name}: sin errores', not page.errors, page.errors[:2])
        ctx.close()

    print('— Compras, granada y munición (modo de prueba)')
    test = BASE + '/?debug=1&tienda=prueba'
    ctx, page = H['new_page'](b, mobile=True)
    page.goto(test)
    page.evaluate("localStorage.clear(); localStorage.setItem('lastorder.save.v2', JSON.stringify({version:2,checkpoint:null,unlocks:{rifle:true},bossDefeats:0,completions:1}))")
    page.goto(test)
    page.wait_for_function('() => window.__lastOrder && document.querySelector("button.btn.primary") && !document.querySelector("button.btn.primary").disabled', timeout=120000)
    H['start_skip'](page)
    open_shop(page)
    buy(page, 'Granada', double=True)
    s = st(page)
    check('doble toque: una sola compra', s['grenades'] == 1 and s['wallet']['coins'] == 5000 - 180, s['wallet'])
    buy(page, 'Granada')
    buy(page, 'Kit de punta hueca')
    buy(page, 'Kit perforante')
    close_shop(page)
    page.evaluate('window.__lastOrder.clearWave(); window.__lastOrder.holdWaves(true)')
    for lane in (-0.3, 0, 0.3):
        page.evaluate(f"window.__lastOrder.spawn('walker', 7, {lane})")
    page.evaluate("window.__lastOrder.spawn('brute', 7.3, 0.1)")
    H['wait_game'](page, 300)
    page.get_by_role('button', name='Granada').first.click()
    page.wait_for_timeout(150)
    feet = [(t['body']['x'] + t['body']['w'] / 2, t['body']['y'] + t['body']['h']) for t in tg(page)]
    shots = st(page)['shots']
    H['click_canvas'](page, sum(f[0] for f in feet) / len(feet), sum(f[1] for f in feet) / len(feet) - 5)
    H['wait_game'](page, 1200)
    s = st(page)
    check('granada: abate al grupo, el coloso aguanta, no dispara', s['grenadeKills'] == 3 and len(tg(page)) == 1 and s['shots'] == shots, (s['grenadeKills'], len(tg(page))))
    for _ in range(4):
        if st(page)['weapon'] == 'rifle':
            break
        page.keyboard.press('q')
        H['wait_game'](page, 400)
    page.evaluate("window.__lastOrder.clearWave(); window.__lastOrder.spawn('walker', 6, 0); window.__lastOrder.spawn('walker', 9, 0)")
    H['wait_game'](page, 300)
    t0 = sorted(tg(page), key=lambda t: t['distance'])[0]
    H['click_canvas'](page, *H['body_of'](t0))
    H['wait_game'](page, 500)
    s = st(page)
    check('munición perforante: se gasta por bala y atraviesa', s['special']['piercing'] == 3 and s['pierces'] >= 1, (s['special'], s['pierces']))
    page.keyboard.press('c')
    H['wait_game'](page, 100)
    check('tecla C cambia de munición', st(page)['ammoType'] != 'piercing', st(page)['ammoType'])
    check('sin errores (compras)', not page.errors, page.errors[:2])
    ctx.close()

    print('— Coloso (oleadas 7 y 13)')
    for stage, covered in (('container', True), ('wall', True), ('wall', False)):
        ctx, page = H['new_page'](b, mobile=True)
        H['boot'](page)
        H['start_skip'](page)
        H['wait_game'](page, 500)
        page.evaluate(f"window.__lastOrder.stage('{stage}', 0)")
        H['wait_game'](page, 2500)
        page.evaluate("window.__lastOrder.clearWave(); window.__lastOrder.holdWaves(true); window.__lastOrder.hp(100)")
        page.evaluate("window.__lastOrder.spawn('brute', 9, 0.2, true)")
        H['wait_game'](page, 400)
        if covered:
            page.get_by_role('button', name='Cubrirse').hover()
            page.mouse.down()
        heads, blocked, hurt = [], False, False
        for _ in range(80):
            H['wait_game'](page, 250)
            e = st(page)['elite']
            if not e:
                break
            heads.append(e['headX'])
            if e['blocks'] > 0:
                blocked = e['stunned']
                break
            if st(page)['hp'] < 100:
                hurt = True
                break
        if covered:
            page.mouse.up()
        check(f'{stage}: la cabeza del Coloso siempre en pantalla', heads and min(heads) >= 60 and max(heads) <= 660, (min(heads, default=0), max(heads, default=0)))
        if covered:
            check(f'{stage}: cubierto, el golpe se bloquea y queda aturdido sin daño', blocked and st(page)['hp'] == 100, st(page)['elite'])
        else:
            check(f'{stage}: sin cubrirse, el golpe hace daño', hurt, st(page)['hp'])
        ctx.close()

    print('— 0.9.1 · Munición especial (punta hueca) de principio a fin')
    ctx, page = H['new_page'](b, mobile=True)
    U = BASE + '/?debug=1'
    page.goto(U)
    page.evaluate("localStorage.clear(); localStorage.setItem('lastorder.save.v2', JSON.stringify({version:2,checkpoint:null,unlocks:{rifle:true},bossDefeats:0,completions:1}))")
    page.goto(U)
    page.wait_for_function('() => window.__lastOrder && document.querySelector("button.btn.primary") && !document.querySelector("button.btn.primary").disabled', timeout=120000)
    H['start_skip'](page)
    H['wait_game'](page, 600)
    page.evaluate('window.__lastOrder.coins(80); window.__lastOrder.holdWaves(true); window.__lastOrder.clearWave()')
    open_shop(page)
    buy(page, 'Kit de punta hueca')
    res = page.locator('.shop-result').inner_text()
    check('compra: el aviso dice que va cargada en el fusil', 'cargado en el fusil' in res, res)
    close_shop(page)
    s = st(page)
    check('inventario: 9 balas de punta hueca, seleccionadas', s['special']['hollow'] == 9 and s['ammoType'] == 'hollow', (s['special'], s['ammoType']))
    chip = page.locator('.ammo-chip.stowed')
    check('con la pistola se ve que espera en el fusil', chip.count() == 1 and 'en el fusil' in chip.inner_text(), chip.count())
    for _ in range(4):
        if st(page)['weapon'] == 'rifle':
            break
        page.locator('.weapon-btn').first.click()
        H['wait_game'](page, 450)
    check('cambio de arma al fusil: el contador marca la munición especial', page.locator('.pips-bar .hot').count() == 1 and 'p. hueca' in page.locator('.weapon-name').inner_text().lower(), page.locator('.weapon-name').inner_text())

    def burst():
        page.evaluate("window.__lastOrder.spawn('walker', 8, 0)")
        H['wait_game'](page, 250)
        t = sorted(tg(page), key=lambda t: t['distance'])[0]
        H['click_canvas'](page, *H['body_of'](t))
        H['wait_game'](page, 650)

    m0 = st(page)['mag']
    burst()
    s = st(page)
    check('disparo: gasta 3 especiales y 3 del cargador', s['special']['hollow'] == 6 and s['mag'] == m0 - 3, (s['special'], s['mag']))
    page.keyboard.press('c')
    H['wait_game'](page, 100)
    burst()
    s = st(page)
    check('normal ↔ especial: con munición normal no se gastan especiales', s['ammoType'] == 'normal' and s['special']['hollow'] == 6, (s['ammoType'], s['special']))
    page.keyboard.press('c')
    H['wait_game'](page, 100)
    page.keyboard.press('r')
    H['wait_game'](page, 2600)
    s = st(page)
    check('recarga: cargador lleno y las especiales se conservan', s['mag'] == s['magazine'] and s['special']['hollow'] == 6 and s['ammoType'] == 'hollow', (s['mag'], s['special']))
    page.evaluate("window.__lastOrder.stage('van', 0)")
    H['wait_game'](page, 2600)
    page.evaluate('window.__lastOrder.holdWaves(true); window.__lastOrder.clearWave()')
    check('cambio de escenario: las especiales siguen', st(page)['special']['hollow'] == 6, st(page)['special'])
    burst()
    burst()
    s = st(page)
    check('agotada: vuelve a normal y lo avisa', s['special']['hollow'] == 0 and s['ammoType'] == 'normal' and page.locator('.ammo-chip').count() == 0, (s['special'], s['ammoType']))
    check('sin errores (munición)', not page.errors, page.errors[:2])
    ctx.close()

    print('— 0.9.1 · Saldo y compras entre partidas')
    ctx, page = H['new_page'](b, mobile=True)
    carry = {'wallet': {'coins': 50, 'bought': {'hollow': 1}}, 'arsenal': {'active': 'rifle', 'unlocked': {'pistol': True, 'shotgun': True, 'rifle': True, 'mg': False}, 'upgrades': {'capacity': False, 'explosive': False, 'mgMag': False}, 'guns': {'pistol': {'mag': 5, 'reserve': 30}, 'shotgun': {'mag': 5, 'reserve': 10}, 'rifle': {'mag': 30, 'reserve': 60}}, 'melee': 'axe', 'hasAxe': True, 'special': {'hollow': 5, 'explosive': 0, 'piercing': 0}, 'ammoType': 'hollow', 'grenades': 1, 'mods': {}, 'equipped': []}, 'difficulty': 'normal'}
    page.goto(U)
    page.evaluate("c => { localStorage.clear(); localStorage.setItem('lastorder.save.v2', JSON.stringify({version:2,checkpoint:null,unlocks:{rifle:true},bossDefeats:0,completions:1,carry:c})) }", carry)
    page.goto(U)
    page.wait_for_function('() => window.__lastOrder && document.querySelector("button.btn.primary") && !document.querySelector("button.btn.primary").disabled', timeout=120000)
    H['start_skip'](page)
    H['wait_game'](page, 600)
    s = st(page)
    check('partida nueva: vuelven saldo, especiales y granada', s['coins'] == 50 and s['special']['hollow'] == 5 and s['grenades'] == 1, (s['coins'], s['special'], s['grenades']))
    check('partida nueva: las armas del camino empiezan como siempre', s['weapon'] == 'pistol' and 'shotgun' not in s['weapons'], (s['weapon'], s['weapons']))
    check('partida nueva: el límite del kit es por partida', s['wallet']['bought'] == {}, s['wallet'])
    ctx.close()

    print('— 0.9.1 · Coberturas en primer plano y aparición')
    for stage, frac in (('car', (0.12, 0.25)), ('container', (0.12, 0.25)), ('warehouse', (0.12, 0.25))):
        ctx, page = H['new_page'](b, mobile=True)
        H['boot'](page)
        H['start_skip'](page)
        H['wait_game'](page, 600)
        page.evaluate(f"window.__lastOrder.stage('{stage}', 0)")
        H['wait_game'](page, 2600)
        page.evaluate("window.__lastOrder.holdWaves(true); window.__lastOrder.clearWave(); window.__lastOrder.spawn('walker', 18, 0)")
        H['wait_game'](page, 60)
        a0 = tg(page)[0]['alpha']
        H['wait_game'](page, 700)
        a1 = tg(page)[0]['alpha']
        check(f'{stage}: aparece casi opaco (nunca por debajo del 74 %) y queda opaco', a0 >= 0.74 and a1 >= 0.9, (round(a0, 2), round(a1, 2)))
        page.get_by_role('button', name='Cubrirse').hover()
        page.mouse.down()
        H['wait_game'](page, 500)
        covered = st(page)['coverHeld']
        page.mouse.up()
        H['wait_game'](page, 400)
        page.evaluate("window.__lastOrder.clearWave(); window.__lastOrder.spawn('walker', 7, 0)")
        H['wait_game'](page, 300)
        t = tg(page)[0]
        H['click_canvas'](page, *H['head_of'](t))
        H['wait_game'](page, 300)
        hit = st(page)['hits'] >= 1
        check(f'{stage}: cubrirse protege y al asomarse se dispara', covered and hit, (covered, st(page)['hits']))
        check(f'{stage}: sin errores', not page.errors, page.errors[:2])
        ctx.close()

    print('— 0.10 · El Encargado (almacén, oleada 17)')
    import time as _t
    ctx, page = H['new_page'](b, mobile=True)
    H['boot'](page)
    H['start_skip'](page)
    H['wait_game'](page, 600)
    page.evaluate("window.__lastOrder.stage('warehouse', 3)")

    def fm():
        return next((t for t in tg(page) if t['kind'] == 'foreman'), None)

    end = _t.time() + 20
    while _t.time() < end and not fm():
        H['wait_game'](page, 100)
    f = fm()
    s = st(page)
    check('aparece El Encargado tras su cajón, oleada 17/29', f is not None and s['globalWave'] == 17 and s['totalGlobalWaves'] == 29, (f and f['phase'], s['globalWave']))
    hud = page.locator('body').inner_text()
    check('barra de jefe con su nombre', 'EL ENCARGADO' in hud.upper(), hud[:200])
    page.screenshot(path='shots/v10_encargado.png')

    # Recorre dos ciclos midiendo: lanzamientos por suelta, empleados a la vez, daño oculto/expuesto.
    releases, proj_ids, max_staff, kinds = 0, set(), 0, set()
    last_phase, hidden_try, exposed_hit = None, None, None
    last_body = None
    end = _t.time() + 26
    while _t.time() < end:
        page.evaluate('window.__lastOrder.hp(100)')
        f = fm()
        if not f:
            break
        ph = f['phase']
        if ph != last_phase and ph == 'release':
            releases += 1
        last_phase = ph
        if f['exposed'] and f['body']['w'] > 0:
            last_body = f['body']
        for pinfo in page.evaluate('window.__lastOrder.projectiles()')['projectiles']:
            proj_ids.add(pinfo['id'])
        staff = [t for t in tg(page) if t['kind'] in ('worker', 'clerk')]
        kinds |= {t['kind'] for t in staff}
        max_staff = max(max_staff, len(staff))
        if ph == 'hidden' and hidden_try is None and last_body:
            hp0 = f['hp']
            H['click_canvas'](page, last_body['x'] + last_body['w'] / 2, last_body['y'] + last_body['h'] / 2)
            H['wait_game'](page, 120)
            hidden_try = (hp0, fm()['hp'])
        if ph in ('rise', 'follow') and exposed_hit is None and f['body']['w'] > 0:
            hp0 = f['hp']
            H['click_canvas'](page, *H['body_of'](f))
            H['wait_game'](page, 120)
            exposed_hit = (hp0, fm()['hp'])
        if st(page)['mag'] == 0:
            page.evaluate('window.__lastOrder.ammo(0, 30)')
            page.keyboard.press('r')
        H['wait_game'](page, 50)
    check('oculto tras el cajón no recibe daño', hidden_try is not None and hidden_try[0] == hidden_try[1], hidden_try)
    check('a la vista sí recibe daño', exposed_hit is not None and exposed_hit[1] < exposed_hit[0], exposed_hit)
    check('una sola herramienta por lanzamiento', releases >= 2 and len(proj_ids) == releases, (releases, len(proj_ids)))
    check('salen empleados de ambos tipos, como mucho 4 a la vez (tandas 0.11.1)', kinds == {'worker', 'clerk'} and 1 <= max_staff <= 4, (kinds, max_staff))

    # Cubrirse durante el aviso: la herramienta se estrella contra la cobertura.
    page.evaluate('window.__lastOrder.hp(100)')
    end = _t.time() + 12
    while _t.time() < end and (fm() or {}).get('phase') != 'prep':
        page.evaluate('window.__lastOrder.hp(100)')
        H['wait_game'](page, 40)
    b0 = st(page)['blocked']
    btn = page.get_by_role('button', name='Cubrirse')
    btn.hover()
    page.mouse.down()
    # 0.11.1: con las tandas de empleados hay más presión; la vida se mantiene para medir solo el bloqueo.
    for _ in range(11):
        page.evaluate('window.__lastOrder.hp(100)')
        H['wait_game'](page, 200)
    page.mouse.up()
    check('cubierto, la herramienta se bloquea', st(page)['blocked'] > b0, (b0, st(page)['blocked']))

    # Reintento desde el punto de control antes del jefe: sin jefes ni proyectiles duplicados.
    page.evaluate('window.__lastOrder.damage(999)')
    ok = H['wait_for'](page, '!!document.querySelector(".menu.over")', 8)
    page.wait_for_timeout(1200)
    page.get_by_role('button', name='Reintentar').click()
    ok = ok and H['wait_for'](page, '!document.querySelector(".menu.over") && window.__lastOrder.stats().phase !== "over"', 10)
    H['wait_game'](page, 1500)
    end = _t.time() + 15
    while _t.time() < end and not fm():
        H['wait_game'](page, 100)
    foremen = [t for t in tg(page) if t['kind'] == 'foreman']
    check('reintento: vuelve a la oleada del jefe con un solo Encargado y sin herramientas en el aire', ok and len(foremen) == 1 and st(page)['globalWave'] == 17 and len(page.evaluate('window.__lastOrder.projectiles()')['projectiles']) == 0, (ok, len(foremen), st(page)['globalWave']))

    # Derrota: sin más lanzamientos ni empleados; T06 y resumen de fase.
    page.evaluate('window.__lastOrder.bossHp(1)')
    end = _t.time() + 25
    while _t.time() < end and not st(page)['killsByKind'].get('foreman'):
        page.evaluate('window.__lastOrder.hp(100)')
        if st(page)['mag'] == 0:
            if st(page)['reserve'] == 0:
                page.evaluate('window.__lastOrder.ammo(0, 30)')
            page.keyboard.press('r')
            H['wait_game'](page, 1200)
            continue
        f = fm()
        if f and f['exposed'] and f['body']['w'] > 0:
            H['click_canvas'](page, *H['body_of'](f))
        H['wait_game'](page, 90)
    H['wait_game'](page, 400)
    s = st(page)
    page.screenshot(path='shots/v10_encargado_derrota.png')
    left = [t for t in tg(page) if t['kind'] in ('foreman', 'worker', 'clerk')]
    check('derrotado: cae de rodillas, sin empleados ni herramientas', s['killsByKind'].get('foreman') == 1 and not left and len(page.evaluate('window.__lastOrder.projectiles()')['projectiles']) == 0, (s['killsByKind'], len(left)))
    seqs = set()
    end = _t.time() + 25
    while _t.time() < end and not (st(page)['stage'] == 'trail' and not st(page)['cinematic']):
        if H['pass_bonus'](page):
            continue
        c = st(page)['cinematic']
        if c:
            seqs.add(c['id'])
        H['wait_game'](page, 150)
    check('tras la derrota, la secuencia de salida (T06) lleva al camino forestal', 'T06' in seqs and st(page)['stage'] == 'trail' and not page.query_selector('.menu.over'), (seqs, st(page)['stage']))
    check('sin errores (El Encargado)', not page.errors, page.errors[:3])
    ctx.close()

    b.close()

print(f'\n{sum(results)}/{len(results)} comprobaciones superadas')
sys.exit(0 if all(results) else 1)
