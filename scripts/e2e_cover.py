"""Prueba de la v0.2: cobertura, lanzador, objetos y recarga (Playwright + Chrome).

Uso:  python scripts/e2e_cover.py [http://localhost:3000]
"""
import sys, time, os
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8')
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000').rstrip('/')
URL = BASE + '/?debug=1'
SHOTS = os.environ.get('SHOTS', 'shots')
os.makedirs(SHOTS, exist_ok=True)
CHANNEL = os.environ.get('PW_CHANNEL', 'chrome')
results = []


def check(name, ok, detail=''):
    results.append(ok)
    print(('✔ ' if ok else '✖ ') + name + ('' if ok else f'  — {detail}'))


def st(page):
    return page.evaluate('window.__lastOrder.stats()')


def wait_for(page, expr, timeout=20):
    end = time.time() + timeout
    while time.time() < end:
        if page.evaluate(expr):
            return True
        page.wait_for_timeout(50)
    return False


def to_page(page, x, y):
    return page.evaluate('([x, y]) => window.__lastOrder.toPage(x, y)', [x, y])


def start(page):
    page.goto(URL)
    page.get_by_role('button', name='Empezar').wait_for(timeout=60000)
    page.wait_for_function('() => !document.querySelector("button.btn.primary")?.disabled', timeout=60000)
    page.get_by_role('button', name='Empezar').click()
    page.get_by_role('button', name='Saltar intro').click()
    wait_for(page, 'window.__lastOrder.stats().wave === 1', 5)
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate('window.__lastOrder.clearWave()')
    page.wait_for_timeout(500)


def desktop(p):
    print('\n— Escritorio —')
    browser = p.chromium.launch(channel=CHANNEL)
    page = browser.new_page(viewport={'width': 1280, 'height': 800})
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
    start(page)
    sky = to_page(page, 80, 160)
    barrier = to_page(page, 360, 1200)

    # Pulsar la barrera no dispara y mantiene la cobertura mientras dura la pulsación.
    s0 = st(page)
    page.mouse.move(barrier['x'], barrier['y'])
    page.mouse.down()
    ok = wait_for(page, 'window.__lastOrder.stats().cover === 1', 2)
    page.screenshot(path=f'{SHOTS}/20-a-cubierto.png')
    check('mantener pulsada la barrera = a cubierto', ok and st(page)['coverHeld'], st(page))
    page.mouse.up()
    check('al soltar se asoma', wait_for(page, 'window.__lastOrder.stats().cover === 0', 2), st(page))
    check('pulsar la barrera no gasta balas', st(page)['mag'] == 8 and st(page)['shots'] == s0['shots'])

    # Teclado: Espacio mantenido cubre; un clic mientras tanto no dispara.
    page.wait_for_timeout(300)
    page.keyboard.down(' ')
    ok = wait_for(page, 'window.__lastOrder.stats().cover === 1', 2)
    page.mouse.click(sky['x'], sky['y'])
    page.wait_for_timeout(150)
    check('a cubierto no se dispara', st(page)['shots'] == s0['shots'], st(page))
    page.keyboard.up(' ')
    check('Espacio mantenido cubre (escritorio)', ok and wait_for(page, 'window.__lastOrder.stats().cover === 0', 2))

    # Lanzador sin cubrirse: el objeto hace daño.
    page.evaluate("window.__lastOrder.spawn('thrower', 14, 0.3)")
    check('el lanzador prepara un lanzamiento con aviso', wait_for(page, 'window.__lastOrder.stats().windups >= 1', 6), st(page))
    hp0 = st(page)['hp']  # antes de que salga el objeto
    page.wait_for_timeout(500)
    page.screenshot(path=f'{SHOTS}/21-lanzador-aviso.png')
    check('aparece «¡Cúbrete!» en el HUD', page.get_by_role('alert').filter(has_text='Cúbrete').count() == 1)
    check('suelta el objeto', wait_for(page, 'window.__lastOrder.stats().throws >= 1', 3), st(page))
    page.wait_for_timeout(700)
    page.screenshot(path=f'{SHOTS}/22-objeto-en-vuelo.png')
    wait_for(page, 'window.__lastOrder.stats().projectiles === 0', 3)
    page.wait_for_timeout(100)
    check('sin cubrirse, el objeto hace daño', st(page)['hp'] == hp0 - 16, (hp0, st(page)))

    # Cubierto: el objeto rebota.
    wait_for(page, 'window.__lastOrder.stats().windups >= 2', 6)
    page.mouse.move(barrier['x'], barrier['y'])
    page.mouse.down()
    hp1 = st(page)['hp']
    b0 = st(page)['blocked']
    wait_for(page, 'window.__lastOrder.stats().throws >= 2', 3)
    wait_for(page, 'window.__lastOrder.stats().projectiles === 0', 3)
    page.wait_for_timeout(150)
    page.screenshot(path=f'{SHOTS}/23-bloqueado.png')
    s = st(page)
    check('a cubierto, el objeto rebota sin daño', s['hp'] == hp1 and s['blocked'] == b0 + 1, (hp1, s))
    page.mouse.up()
    wait_for(page, 'window.__lastOrder.stats().cover === 0', 2)

    # Derribar el objeto en el aire.
    wait_for(page, 'window.__lastOrder.stats().throws >= 3', 8)
    wait_for(page, 'window.__lastOrder.projectiles().some(p => p.progress > 0.25)', 2)
    pr = page.evaluate('window.__lastOrder.projectiles()[0]')
    b1, hp2 = st(page)['blocked'], st(page)['hp']
    if pr:
        pt = to_page(page, pr['x'], pr['y'])
        page.mouse.click(pt['x'], pt['y'])
    page.wait_for_timeout(150)
    s = st(page)
    check('se puede derribar el objeto de un disparo', s['blocked'] == b1 + 1 and s['projectiles'] == 0, (pr, s))
    page.wait_for_timeout(1300)
    check('el objeto derribado no hace daño', st(page)['hp'] == hp2)

    # Interrumpir la preparación disparándole.
    wait_for(page, 'window.__lastOrder.targets().some(t => t.windingUp)', 6)
    throws = st(page)['throws']
    t = page.evaluate("window.__lastOrder.targets().find(t => t.windingUp)")
    if t:
        b = t['body']
        pt = to_page(page, b['x'] + b['w'] / 2, b['y'] + b['h'] * 0.4)
        page.mouse.click(pt['x'], pt['y'])
    page.wait_for_timeout(1200)
    check('dispararle mientras prepara cancela el lanzamiento', st(page)['throws'] == throws, st(page))

    # Cargador y recarga a cubierto.
    page.evaluate('window.__lastOrder.targets()')
    for _ in range(12):
        page.mouse.click(sky['x'], sky['y'])
        page.wait_for_timeout(230)
    s = st(page)
    check('el cargador se vacía y sin balas no se dispara', s['mag'] == 0, s)
    shots = s['shots']
    reserve0 = s['reserve']
    page.mouse.click(sky['x'], sky['y'])
    page.wait_for_timeout(250)
    check('gatillo en vacío no cuenta disparo', st(page)['shots'] == shots)
    page.mouse.move(barrier['x'], barrier['y'])
    page.mouse.down()
    check('a cubierto se inicia la recarga', wait_for(page, 'window.__lastOrder.stats().reloading', 1.5), st(page))
    ok = wait_for(page, 'window.__lastOrder.stats().mag === 8', 2.5)
    page.screenshot(path=f'{SHOTS}/24-recargando.png')
    page.mouse.up()
    check('la recarga transfiere desde la reserva', ok and st(page)['reserve'] == reserve0 - 8, (reserve0, st(page)))
    check('sin errores en consola', not errors, errors[:5])
    browser.close()


def mobile(p):
    print('\n— Móvil emulado (pulsación sostenida táctil) —')
    browser = p.chromium.launch(channel=CHANNEL)
    ctx = browser.new_context(**p.devices['Pixel 7'])
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(URL)
    page.get_by_role('button', name='Empezar').wait_for(timeout=60000)
    page.wait_for_function('() => !document.querySelector("button.btn.primary")?.disabled', timeout=60000)
    page.get_by_role('button', name='Empezar').tap()
    page.get_by_role('button', name='Saltar intro').tap()
    wait_for(page, 'window.__lastOrder.stats().wave === 1', 5)
    page.wait_for_timeout(600)
    cdp = ctx.new_cdp_session(page)
    bar = to_page(page, 360, 1215)  # centro de la barrera: zona libre entre los botones
    s0 = st(page)
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': bar['x'], 'y': bar['y'], 'id': 1}]})
    ok = wait_for(page, 'window.__lastOrder.stats().cover === 1', 2)
    page.wait_for_timeout(300)
    page.screenshot(path=f'{SHOTS}/25-movil-a-cubierto.png')
    check('dedo sobre la barrera = a cubierto', ok, st(page))
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    check('levantar el dedo = asomarse', wait_for(page, 'window.__lastOrder.stats().cover === 0', 2), st(page))
    check('cubrirse con el dedo no dispara', st(page)['shots'] == s0['shots'])
    sky = to_page(page, 300, 300)
    page.touchscreen.tap(sky['x'], sky['y'])
    page.wait_for_timeout(250)
    check('asomado, un toque arriba dispara', st(page)['shots'] == s0['shots'] + 1)
    page.screenshot(path=f'{SHOTS}/26-movil-asomado.png')
    check('sin errores en consola (móvil)', not errors, errors[:5])
    browser.close()


with sync_playwright() as p:
    desktop(p)
    mobile(p)

print(f'\n{sum(results)}/{len(results)} comprobaciones correctas')
sys.exit(0 if all(results) else 1)
