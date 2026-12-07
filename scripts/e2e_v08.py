"""Pruebas de juego de la 0.8 (Fase 1: coche → contenedor → furgón → murete → almacén).

Uso:  python scripts/e2e_v08.py [URL] [secciones...]
Secciones: start shoot cover damage skip death touch run pwa   (por defecto, todas)

Usa ?debug=1 (window.__lastOrder) para leer el estado, mantener la vida en las
pruebas largas y lanzar secuencias, pero disparar, cubrirse, deslizar, recargar,
saltar y recoger son entrada real: ratón, teclado y toques de un móvil emulado.
Las capturas se guardan en $SHOTS (por defecto shots/v08).
"""
import re
import sys, os, time, json
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8')
args = sys.argv[1:]
BASE = 'http://localhost:3000'
if args and args[0].startswith('http'):
    BASE = args.pop(0).rstrip('/')
SECTIONS = args or ['start', 'shoot', 'cover', 'damage', 'skip', 'death', 'touch', 'run', 'pwa']
URL = BASE + '/?debug=1'
SHOTS = os.environ.get('SHOTS', 'shots/v08')
os.makedirs(SHOTS, exist_ok=True)
results = []
LEGACY = {'road', 'salon', 'bedroom', 'patio'}


def check(name, ok, detail=''):
    results.append(bool(ok))
    print(('✔ ' if ok else '✖ ') + name + ('' if ok else f'  — {str(detail)[:500]}'), flush=True)


def st(page):
    return page.evaluate('window.__lastOrder.stats()')


def tg(page):
    return page.evaluate('window.__lastOrder.targets()')


def wait_for(page, expr, timeout=20.0, step=50):
    end = time.time() + timeout
    while time.time() < end:
        try:
            if page.evaluate(expr):
                return True
        except Exception:
            pass
        page.wait_for_timeout(step)
    return False


def wait_game(page, ms, timeout=30.0):
    """Espera `ms` de tiempo de juego (en este entorno sin GPU el navegador va a ~12 FPS)."""
    t0 = st(page)['elapsed']
    return wait_for(page, 'window.__lastOrder.stats().elapsed >= %f' % (t0 + ms), timeout)


def to_page(page, x, y):
    return page.evaluate('([x, y]) => window.__lastOrder.toPage(x, y)', [x, y])


def click_canvas(page, x, y):
    p = to_page(page, x, y)
    page.mouse.click(p['x'], p['y'])


def new_page(b, mobile=False, vw=412, vh=915):
    if mobile:
        ctx = b.new_context(viewport={'width': vw, 'height': vh}, device_scale_factor=2, is_mobile=True, has_touch=True)
    else:
        ctx = b.new_context(viewport={'width': vw, 'height': vh})
    page = ctx.new_page()
    page.errors = []
    # Vercel Analytics solo existe desplegado: en local se responde vacío (sin 404 en consola).
    page.route('**/_vercel/**', lambda r: r.fulfill(status=200, body='', content_type='application/javascript'))
    page.on('console', lambda m: page.errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: page.errors.append(str(e)))
    return ctx, page


def boot(page, clear=True):
    page.goto(URL)
    if clear:
        page.evaluate('localStorage.clear()')
        page.goto(URL)
    page.wait_for_function('() => window.__lastOrder && document.querySelector("button.btn.primary") && !document.querySelector("button.btn.primary").disabled', timeout=120000)


def start_skip(page):
    page.get_by_role('button', name='Empezar').click()
    page.wait_for_timeout(600)
    page.get_by_role('button', name='Saltar intro').click()
    wait_for(page, 'window.__lastOrder.stats().phase === "spawning"', 8)
    # El toque que cerró la intro no dispara: la entrada se arma a los 450 ms de juego.
    wait_game(page, 600)


def head_of(t):
    h = t['head']
    return h['x'] + h['w'] / 2, h['y'] + h['h'] / 2


def body_of(t):
    b = t['body']
    return b['x'] + b['w'] / 2, b['y'] + b['h'] * 0.5


def visible(t):
    x, y = head_of(t)
    return 20 < x < 700 and 120 < y < 1060


# ---------------------------------------------------------------------------

def sec_start(b):
    ctx, page = new_page(b)
    boot(page)
    start_skip(page)
    s = st(page)
    check('inicio: entra en el coche abandonado, oleada 1/29, un infectado al fondo', s['stage'] == 'car' and s['globalWave'] == 1 and s['totalGlobalWaves'] == 29 and s['alive'] == 1, s)
    check('inicio: sin arma en pantalla ni mirilla', s['weaponView'] is None and s['crosshair'] is False)
    check('inicio: el coche abandonado del fondo es un obstáculo con su recorte (0.9.2)', s['occluder'] and s['occluder']['key'] == 'v111-road-01-car-occ', s['occluder'])
    hud = page.evaluate('() => document.querySelector(".hud-stage")?.textContent || ""')
    check('inicio: el HUD muestra la oleada de la fase', 'oleada 1/29' in hud, hud)
    page.screenshot(path=f'{SHOTS}/01_coche.png')
    check('inicio: sin errores de consola', not page.errors, page.errors[:5])
    ctx.close()


def sec_shoot(b):
    ctx, page = new_page(b)
    boot(page)
    start_skip(page)
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate('window.__lastOrder.spawn("walker", 9, 0)')
    page.wait_for_timeout(500)
    page.screenshot(path=f'{SHOTS}/02_antes_disparo.png')
    s0 = st(page)
    # Posición leída justo antes del toque: el caminante no se para.
    t = tg(page)[0]
    hx, hy = head_of(t)
    click_canvas(page, hx, hy)
    page.wait_for_timeout(40)
    page.screenshot(path=f'{SHOTS}/02_disparo_impacto.png')
    page.wait_for_timeout(260)
    s1 = st(page)
    check('disparo: el toque en la cabeza acierta exactamente ahí (cabeza)', s1['headshots'] == s0['headshots'] + 1 and s1['hits'] == s0['hits'] + 1, (s0['headshots'], s1['headshots']))
    check('disparo: gasta una bala', s1['mag'] == s0['mag'] - 1, (s0['mag'], s1['mag']))
    check('disparo: sigue sin arma ni mirilla al disparar', s1['weaponView'] is None and s1['crosshair'] is False)
    # Al cuerpo (punto del cuerpo, lejos de la cabeza): impacto sin cabeza.
    page.evaluate('window.__lastOrder.spawn("brute", 9, 0)')
    page.wait_for_timeout(300)
    s1 = st(page)
    t = tg(page)
    if t:
        bx, by = body_of(t[0])
        click_canvas(page, bx, by)
        page.wait_for_timeout(320)
        s2 = st(page)
        check('disparo: el toque en el cuerpo acierta al cuerpo (no a la cabeza)', s2['hits'] == s1['hits'] + 1 and s2['headshots'] == s1['headshots'], (s1, s2))
    # Fallo al asfalto sin nadie delante: no acierta a nadie (y no se desvía hacia un objetivo).
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate('window.__lastOrder.spawn("walker", 20, -1)')
    page.wait_for_timeout(200)
    s2 = st(page)
    click_canvas(page, 640, 780)
    page.wait_for_timeout(320)
    s3 = st(page)
    check('disparo: un toque en el asfalto no acierta a nadie (sin autoapuntado)', s3['shots'] == s2['shots'] + 1 and s3['hits'] == s2['hits'], (s2['shots'], s3['shots'], s2['hits'], s3['hits'], s2['mag'], s3['mag'], s3['reloading']))
    # Recarga manual.
    page.evaluate('window.__lastOrder.ammo(1, 20)')
    page.keyboard.press('r')
    ok = wait_for(page, 'window.__lastOrder.stats().mag === window.__lastOrder.stats().magazine', 15)
    check('recarga manual: R llena el cargador desde la reserva', ok, st(page)['mag'])
    check('disparo: sin errores', not page.errors, page.errors[:5])
    ctx.close()


def sec_cover(b):
    ctx, page = new_page(b)
    boot(page)
    start_skip(page)
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate('window.__lastOrder.clearWave()')
    s0 = st(page)
    p = to_page(page, 360, 700)
    page.mouse.move(p['x'], p['y'])
    page.mouse.down()
    wait_game(page, 450)
    s1 = st(page)
    page.screenshot(path=f'{SHOTS}/03_cubierto.png')
    page.mouse.up()
    wait_game(page, 300)
    s2 = st(page)
    check('cobertura: mantener pulsado cubre y soltar asoma', s1['coverHeld'] and not s2['coverHeld'], (s1['coverHeld'], s2['coverHeld']))
    check('cobertura: el gesto de cubrirse no dispara', s2['shots'] == s0['shots'], (s0['shots'], s2['shots']))
    # Botón «Cubrirse»: a cubierto mientras se mantiene, al soltar asoma.
    btn = page.locator('button.cover-hold')
    bb = btn.bounding_box()
    page.mouse.move(bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2)
    page.mouse.down()
    wait_game(page, 400)
    held_btn = st(page)['coverHeld']
    page.mouse.up()
    wait_game(page, 300)
    check('cobertura: el botón cubre mientras se mantiene y al soltar asoma', held_btn and not st(page)['coverHeld'] and st(page)['shots'] == s0['shots'], (held_btn, st(page)['coverHeld']))
    lane0 = s2['lane']
    a = to_page(page, 360, 700)
    c = to_page(page, 120, 705)
    page.mouse.move(a['x'], a['y'])
    page.mouse.down()
    page.mouse.move(c['x'], c['y'], steps=6)
    page.mouse.up()
    wait_game(page, 450)
    s3 = st(page)
    check('cobertura: deslizar cambia de posición lateral sin disparar', s3['lane'] == lane0 - 1 and s3['shots'] == s0['shots'], (lane0, s3['lane'], s3['shots']))
    # Lanzador: a cubierto el ladrillo rebota; asomado hace daño.
    page.evaluate('window.__lastOrder.stage("van", 0)')
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate('window.__lastOrder.hp(100)')
    page.evaluate('window.__lastOrder.spawn("thrower", 12, 0.3)')
    ok = wait_for(page, 'window.__lastOrder.targets().some(t => t.windingUp)', 12)
    shot = False
    if ok:
        page.wait_for_timeout(350)
        page.screenshot(path=f'{SHOTS}/04_lanzador_prepara.png')
        page.keyboard.down('Space')
        before = st(page)
        wait_for(page, 'window.__lastOrder.stats().blocked > %d' % before['blocked'], 5)
        after = st(page)
        page.keyboard.up('Space')
        check('lanzador: anuncia, lanza y la cobertura lo detiene (sin daño)', after['blocked'] > before['blocked'] and after['hp'] == before['hp'], (before['blocked'], after['blocked'], before['hp'], after['hp']))
        shot = True
    check('lanzador: prepara el lanzamiento (anticipación visible)', ok)
    if shot:
        ok2 = wait_for(page, 'window.__lastOrder.targets().some(t => t.windingUp)', 10)
        h0 = st(page)['hp']
        hurt = wait_for(page, 'window.__lastOrder.stats().hp < %f' % h0, 5) if ok2 else False
        check('lanzador: asomado, el objeto hace daño', hurt, (h0, st(page)['hp']))
    check('cobertura: sin errores', not page.errors, page.errors[:5])
    ctx.close()


def sec_damage(b):
    ctx, page = new_page(b)
    boot(page)
    start_skip(page)
    page.evaluate('window.__lastOrder.holdWaves(true)')
    seen = {}
    for kind, sid in [('walker', 'car'), ('runner', 'car'), ('brute', 'wall'), ('thrower', 'van')]:
        page.evaluate(f'window.__lastOrder.stage("{sid}", 0)')
        page.evaluate('window.__lastOrder.holdWaves(true)')
        page.evaluate('window.__lastOrder.clearWave()')
        page.evaluate('window.__lastOrder.hp(100)')
        page.evaluate(f'window.__lastOrder.spawn("{kind}", {4 if kind != "thrower" else 12}, 0)')
        page.wait_for_timeout(300)
        if kind == 'brute':
            page.screenshot(path=f'{SHOTS}/05_coloso_murete.png')
        ok = wait_for(page, 'window.__lastOrder.stats().hp < 100', 14)
        seen[kind] = 100 - st(page)['hp']
        check(f'daño: {kind} hace daño al jugador', ok, seen[kind])
    check('daño: el coloso pega más que el corredor', seen.get('brute', 0) > seen.get('runner', 0), seen)
    # Muerte animada: caída visible antes de retirarlo.
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate('window.__lastOrder.spawn("walker", 7, 0)')
    page.wait_for_timeout(300)
    t = tg(page)[0]
    page.evaluate('window.__lastOrder.ammo(9, 20)')
    for _ in range(4):
        tt = tg(page)
        if not tt:
            break
        click_canvas(page, *head_of(tt[0]))
        page.wait_for_timeout(260)
    page.wait_for_timeout(250)
    page.screenshot(path=f'{SHOTS}/06_caida.png')
    check('daño: al morir se retira de los objetivos (la caída queda visible un momento)', len(tg(page)) == 0)
    check('daño: sin errores', not page.errors, page.errors[:5])
    ctx.close()


def sec_skip(b):
    ctx, page = new_page(b)
    boot(page)
    start_skip(page)
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate('window.__lastOrder.hp(73)')
    page.evaluate('window.__lastOrder.ammo(2, 17)')
    before = st(page)
    page.evaluate('window.__lastOrder.sequence("T01")')
    s = st(page)
    check('salto: la secuencia T01 está en curso (fase moving, sin enemigos)', s['cinematic'] and s['phase'] == 'moving' and s['alive'] == 0, s['cinematic'])
    p0 = to_page(page, 360, 600)
    age = page.evaluate('([x, y]) => { const a = window.__lastOrder.stats().cinematic.age; document.querySelector("canvas").dispatchEvent(new PointerEvent("pointerdown", {clientX: x, clientY: y, bubbles: true, pointerId: 1, isPrimary: true, pointerType: "mouse"})); return a }', [p0['x'], p0['y']])
    page.mouse.up()
    s = st(page)
    check('salto: un toque inmediato (el último disparo) no la salta', age < 500 and s['cinematic'] is not None, (age, s['cinematic']))
    wait_for(page, 'window.__lastOrder.stats().cinematic && window.__lastOrder.stats().cinematic.age > 900', 10)
    page.screenshot(path=f'{SHOTS}/07_carrera_T01.png')
    click_canvas(page, 360, 600)
    ok = wait_for(page, 'window.__lastOrder.stats().cinematic === null && window.__lastOrder.stats().stage === "container"', 6)
    s = st(page)
    check('salto: un toque la salta y llega al contenedor', ok, (s['stage'], s['cinematic']))
    check('salto: conserva vida y munición, y no dispara', s['hp'] == 73 and s['mag'] == 2 and s['reserve'] == 17 and s['shots'] == before['shots'], (s['hp'], s['mag'], s['reserve'], s['shots']))
    check('salto: punto de control en el contenedor', s['checkpoint'] and s['checkpoint']['stage'] == 'container' and s['checkpoint']['wave'] == 0, s['checkpoint'])
    check('salto: el registro de la secuencia acaba una sola vez', s['sequenceLog'].count('end') == 1, s['sequenceLog'])
    # Botón «Saltar» de la interfaz.
    page.evaluate('window.__lastOrder.sequence("T03")')
    page.wait_for_timeout(900)
    btn = page.get_by_role('button', name='Saltar la secuencia')
    check('salto: el botón «Saltar» aparece y los controles se ocultan', btn.is_visible() and not page.locator('.controls').is_visible())
    btn.click()
    ok = wait_for(page, 'window.__lastOrder.stats().stage === "wall" && !window.__lastOrder.stats().cinematic', 6)
    check('salto: el botón la salta hasta el murete', ok, st(page)['stage'])
    check('salto: sin errores', not page.errors, page.errors[:5])
    ctx.close()


def sec_death(b):
    ctx, page = new_page(b)
    boot(page)
    start_skip(page)
    page.evaluate('window.__lastOrder.stage("van", 0)')
    page.wait_for_timeout(400)
    page.evaluate('window.__lastOrder.hp(5)')
    page.evaluate('window.__lastOrder.damage(50)')
    ok = wait_for(page, '!!document.querySelector(".menu.over")', 6)
    check('muerte: aparece la pantalla de fin con el punto de control', ok and page.get_by_role('button', name='Reintentar').is_visible())
    page.get_by_role('button', name='Reintentar').click()
    ok = wait_for(page, 'window.__lastOrder.stats().stage === "van" && ["break","spawning"].includes(window.__lastOrder.stats().phase)', 8)
    s = st(page)
    check('muerte: reintentar vuelve al furgón con vida restablecida', ok and s['hp'] >= 60, (s['stage'], s['phase'], s['hp']))
    # Continuar tras recargar la página.
    page.goto(URL)
    page.wait_for_function('() => window.__lastOrder && document.querySelector("button.btn.primary") && !document.querySelector("button.btn.primary").disabled', timeout=120000)
    cont = page.get_by_role('button', name='Continuar')
    check('muerte: tras recargar, el menú ofrece «Continuar»', cont.is_visible())
    cont.click()
    ok = wait_for(page, 'window.__lastOrder.stats().stage === "van"', 8)
    check('muerte: «Continuar» reanuda en el furgón', ok, st(page)['stage'])
    # Guardado de la 0.7: se migra sin romper.
    page.evaluate('''localStorage.clear(); localStorage.setItem('lastorder.save.v1', JSON.stringify({version:1, checkpoint:{stage:'patio', wave:4, hp:80, score:1, kills:1, arsenal:{}, rewards:[], label:'Patio'}, unlocks:{rifle:true}, bossDefeats:1, completions:0}))''')
    page.goto(URL)
    page.wait_for_function('() => window.__lastOrder && document.querySelector("button.btn.primary") && !document.querySelector("button.btn.primary").disabled', timeout=120000)
    check('migración: un punto de control del patio (0.7) no se ofrece; el fusil sigue desbloqueado', not page.get_by_role('button', name='Continuar').is_visible() and 'fusil' in page.content())
    check('muerte: sin errores', not page.errors, page.errors[:5])
    ctx.close()


def sec_touch(b):
    ctx, page = new_page(b, mobile=True)
    boot(page)
    page.get_by_role('button', name='Empezar').tap()
    page.wait_for_timeout(600)
    page.get_by_role('button', name='Saltar intro').tap()
    wait_for(page, 'window.__lastOrder.stats().phase === "spawning"', 8)
    wait_game(page, 600)
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate('window.__lastOrder.spawn("walker", 8, 0)')
    page.wait_for_timeout(400)
    cdp = ctx.new_cdp_session(page)

    def touch(kind, pts):
        cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y} for x, y in pts]})

    t = tg(page)[0]
    p = to_page(page, *head_of(t))
    s0 = st(page)
    touch('touchStart', [(p['x'], p['y'])])
    touch('touchEnd', [])
    wait_game(page, 300)
    s1 = st(page)
    check('táctil: un toque corto dispara al punto tocado (acierto)', s1['shots'] == s0['shots'] + 1 and s1['hits'] == s0['hits'] + 1, (s0['hits'], s1['hits']))
    q = to_page(page, 360, 760)
    touch('touchStart', [(q['x'], q['y'])])
    wait_game(page, 450)
    held = st(page)['coverHeld']
    touch('touchEnd', [])
    wait_game(page, 300)
    s2 = st(page)
    check('táctil: mantener pulsado cubre y no dispara', held and s2['shots'] == s1['shots'], (held, s2['shots']))
    lane0 = s2['lane']
    r = to_page(page, 560, 760)
    touch('touchStart', [(q['x'], q['y'])])
    for k in range(1, 7):
        touch('touchMove', [(q['x'] + (r['x'] - q['x']) * k / 6, q['y'])])
    touch('touchEnd', [])
    wait_game(page, 450)
    s3 = st(page)
    check('táctil: deslizar cambia de cobertura sin disparar', s3['lane'] == lane0 + 1 and s3['shots'] == s1['shots'], (lane0, s3['lane']))
    page.screenshot(path=f'{SHOTS}/08_movil.png')
    check('táctil: sin errores', not page.errors, page.errors[:5])
    ctx.close()


def kill_visible(page, budget_s=60):
    """Bot: dispara con clics reales a la cabeza del infectado más cercano; recarga con R."""
    end = time.time() + budget_s
    while time.time() < end:
        s = st(page)
        if s['phase'] not in ('spawning', 'break'):
            return s
        if s['hp'] < 60:
            page.evaluate('window.__lastOrder.hp(100)')
        if s['mag'] == 0:
            if s['reserve'] == 0:
                page.evaluate('window.__lastOrder.ammo(0, 30)')
            page.keyboard.press('r')
            wait_game(page, 1150)
            continue
        ts = [t for t in tg(page) if visible(t)]
        if not ts:
            page.wait_for_timeout(120)
            continue
        t = min(ts, key=lambda t: t['distance'])
        click_canvas(page, *head_of(t))
        page.wait_for_timeout(250)
    return st(page)


def sec_run(b):
    ctx, page = new_page(b)
    boot(page)
    start_skip(page)
    waves = set()
    stages = []
    sequences = []
    hp_cine = []
    shots = {}
    colossus_targetable = False
    end = time.time() + 2400
    last_seq = None
    while time.time() < end:
        s = st(page)
        if s['stage'] not in stages:
            stages.append(s['stage'])
        if s['phase'] == 'spawning':
            waves.add(s['globalWave'])
            if s['globalWave'] not in shots and s['alive'] >= 2:
                page.screenshot(path=f'{SHOTS}/run_oleada_{s["globalWave"]:02d}.png')
                shots[s['globalWave']] = True
        if s['cinematic']:
            cid = s['cinematic']['id']
            if cid != last_seq:
                sequences.append(cid)
                last_seq = cid
                h0 = s['hp']
                # Capturas a mitad de la secuencia; el Coloso nunca es un objetivo.
                for k in range(8):
                    page.wait_for_timeout(450)
                    if not st(page)['cinematic']:
                        break
                    page.screenshot(path=f'{SHOTS}/seq_{cid}_{k}.png')
                    if any(t['kind'] == 'brute' for t in tg(page)):
                        colossus_targetable = True
                wait_for(page, '!window.__lastOrder.stats().cinematic', 12)
                hp_cine.append((cid, h0, st(page)['hp']))
            continue
        if s['finale']:
            break
        if s['phase'] in ('spawning', 'break'):
            kill_visible(page, 8)
        else:
            page.wait_for_timeout(100)
    s = st(page)
    check('recorrido: 13 oleadas de carretera jugadas', waves == set(range(1, 14)), sorted(waves))
    check('recorrido: puntos en orden coche → barrera → furgón → murete', stages == ['car', 'container', 'van', 'wall'], stages)
    check('recorrido: ninguna escena antigua en el flujo activo', not (set(stages) & LEGACY))
    check('recorrido: secuencias T01, T02, T03 y T04', sequences == ['T01', 'T02', 'T03', 'T04'], sequences)
    check('recorrido: durante las secuencias no hay daño (vida intacta)', all(a == b for _, a, b in hp_cine), hp_cine)
    check('recorrido: el Coloso de la oleada 7 no es un objetivo (no se le puede abatir)', not colossus_targetable)
    kinds = set(s['killsByKind'])
    check('recorrido: abatidos A/B/C/D y ningún saltador/escupidor/cuervo/jefe', {'walker', 'runner', 'brute', 'thrower'} <= kinds and not (kinds & {'leaper', 'spitter', 'crow', 'boss', 'sleeper', 'elder'}), s['killsByKind'])
    check('recorrido: fin de fase en el umbral del almacén con punto de control', s['finale'] and s['checkpoint'] and s['checkpoint']['label'] == 'Umbral del almacén', s['checkpoint'])
    ok = wait_for(page, '!!window.__lastOrder.stats().pickup', 5)
    page.screenshot(path=f'{SHOTS}/09_almacen.png')
    if ok:
        pk = st(page)['pickup']
        click_canvas(page, pk['x'], pk['y'])
    ok2 = wait_for(page, 'window.__lastOrder.stats().exitReady', 4)
    check('final: se recoge el fusil con un toque', ok and ok2 and 'rifle' in st(page)['weapons'])
    # 0.9.1: «Entrar en el almacén» → T05 → almacén (oleadas 14–16, cuervos; 17, El Encargado) → T06 → resumen.
    page.get_by_role('button', name='Entrar en el almacén').click()
    crows_seen = 0
    end = time.time() + 900
    while time.time() < end:
        if page.query_selector('.menu.over'):
            break
        if pass_bonus(page):
            continue
        s = st(page)
        # 0.11: tras T06 se entra al camino forestal (su recorrido lo prueba e2e_v11).
        if s['stage'] == 'trail' and not s['cinematic']:
            break
        if s['stage'] not in stages:
            stages.append(s['stage'])
        if s['phase'] == 'spawning':
            waves.add(s['globalWave'])
        crows_seen = max(crows_seen, len([t for t in tg(page) if t['kind'] == 'crow']))
        if s['cinematic']:
            cid = s['cinematic']['id']
            if cid != last_seq:
                sequences.append(cid)
                last_seq = cid
                page.screenshot(path=f'{SHOTS}/seq_{cid}_0.png')
            page.wait_for_timeout(300)
            continue
        if s['phase'] in ('spawning', 'break'):
            kill_visible(page, 8)
        else:
            page.wait_for_timeout(100)
    s = st(page) or {}
    check('almacén: oleadas 14–17 jugadas (la 17, El Encargado)', {14, 15, 16, 17} <= waves, sorted(waves))
    check('almacén: entra por T05 y sale por T06 al bosque', sequences[-2:] == ['T05', 'T06'] and s.get('stage') == 'trail', (sequences, s.get('stage')))
    crow_kills = (s.get('killsByKind') or {}).get('crow', 0)
    check('almacén: aparecen cuervos (vistos o abatidos)', crows_seen >= 1 or crow_kills >= 1, (crows_seen, s.get('killsByKind')))
    page.screenshot(path=f'{SHOTS}/10_camino_forestal.png')
    check('final: tras el almacén, Fase 2 · camino forestal (sin resumen todavía)', not page.query_selector('.menu.over') and s.get('globalWave') == 18, s.get('globalWave'))
    check('recorrido: sin errores de consola', not page.errors, page.errors[:5])
    ctx.close()


def sec_throwers(b):
    """Los lanzadores nunca se plantan tapados por el objeto de cobertura."""
    ctx, page = new_page(b)
    boot(page)
    start_skip(page)
    for stage in ['car', 'container', 'van', 'wall']:
        page.evaluate(f'window.__lastOrder.stage("{stage}", 0)')
        page.evaluate('window.__lastOrder.holdWaves(true)')
        page.evaluate('window.__lastOrder.clearWave()')
        bad, held = [], 0
        for lane in [-0.65, -0.55, -0.4, -0.15, 0.1, 0.35, 0.6]:
            page.evaluate('window.__lastOrder.hp(100)')
            page.evaluate(f'window.__lastOrder.spawn("thrower", 22, {lane})')
            if wait_for(page, 'window.__lastOrder.targets().some(t => t.kind === "thrower" && t.state === "holding")', 15):
                held += 1
            # Nunca lanza tapado, y si queda tapado plantado (borde, empujón) vuelve a avanzar enseguida.
            prev = set()
            for _ in range(12):
                page.evaluate('window.__lastOrder.hp(100)')
                now_hidden = set()
                for t in tg(page):
                    if t['kind'] != 'thrower' or not t['hidden']:
                        continue
                    if t['windingUp']:
                        bad.append(('lanza tapado', lane, round(t['distance'], 1)))
                    elif t['state'] == 'holding':
                        now_hidden.add(t['id'])
                        if t['id'] in prev:
                            bad.append(('plantado tapado', lane, round(t['distance'], 1)))
                prev = now_hidden
                page.wait_for_timeout(200)
            page.evaluate('window.__lastOrder.clearWave()')
        check(f'lanzador ({stage}): se planta siempre a la vista', held >= 5 and not bad, (held, bad))
    check('lanzadores: sin errores', not page.errors, page.errors[:5])
    ctx.close()


def sec_pwa(b):
    ctx, page = new_page(b)
    boot(page)
    reg = wait_for(page, 'navigator.serviceWorker && navigator.serviceWorker.controller !== null || (navigator.serviceWorker && navigator.serviceWorker.getRegistration && true)', 5)
    page.wait_for_timeout(2500)
    info = page.evaluate('''async () => {
      const r = await navigator.serviceWorker.getRegistration();
      const keys = await caches.keys();
      let n = 0; for (const k of keys) n += (await (await caches.open(k)).keys()).length;
      return { reg: !!r, keys, n };
    }''')
    sw_version = re.search(r"VERSION = '([^']+)'", open(os.path.join(os.path.dirname(__file__), '..', 'public', 'sw.js'), encoding='utf-8').read()).group(1)
    check(f'PWA: service worker registrado con la caché {sw_version}', info['reg'] and any(k.startswith(sw_version) for k in info['keys']), info)
    check('PWA: precarga los recursos del juego', info['n'] >= 40, info['n'])
    man = page.evaluate('fetch("/manifest.webmanifest").then(r => r.ok)')
    check('PWA: manifiesto disponible', man)
    ctx.close()



def pass_bonus(page):
    """0.13: si aparece el puesto de feria (Bonus Track) en una transición, se omite y se sigue."""
    c = page.evaluate('window.__lastOrder.carnival ? window.__lastOrder.carnival() : null')
    if not c or not c['armed']:
        return False
    if not c['attempt']['done']:
        click_canvas(page, 360, 1160)  # «Omitir»
        page.wait_for_timeout(500)
    click_canvas(page, 360, 1160)  # «Seguir el camino»
    page.wait_for_timeout(700)
    return True

with sync_playwright() as p:
    b = p.chromium.launch(channel=os.environ.get('PW_CHANNEL', 'chrome'), headless=True, args=['--autoplay-policy=no-user-gesture-required'])
    for name in SECTIONS:
        print(f'— {name}', flush=True)
        try:
            globals()[f'sec_{name}'](b)
        except Exception as e:  # una sección rota no tapa las demás
            check(f'{name}: la sección se ejecuta', False, repr(e))
    b.close()

passed = sum(results)
print(f'\n{passed}/{len(results)} comprobaciones superadas')
sys.exit(0 if passed == len(results) else 1)
