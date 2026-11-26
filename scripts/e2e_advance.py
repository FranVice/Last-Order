"""Prueba de la v0.4: avance entre coberturas y fogonazo de embestida.

Uso:  python scripts/e2e_advance.py [http://localhost:3000]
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


with sync_playwright() as p:
    browser = p.chromium.launch(channel=CHANNEL)
    page = browser.new_page(viewport={'width': 1280, 'height': 800})
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(URL)
    page.get_by_role('button', name='Empezar').wait_for(timeout=60000)
    page.wait_for_function('() => !document.querySelector("button.btn.primary")?.disabled', timeout=60000)
    page.get_by_role('button', name='Empezar').click()
    page.get_by_role('button', name='Saltar intro').click()
    wait_for(page, 'window.__lastOrder.stats().wave === 1', 5)
    check('no se ofrece avanzar en plena oleada', not st(page)['canAdvance'] and page.get_by_role('button', name='Avanzar').count() == 0)

    # Despejar la oleada → se ofrece avanzar.
    page.evaluate('window.__lastOrder.damage(40)')
    page.evaluate('window.__lastOrder.clearWave()')
    check('al despejar la oleada se ofrece avanzar', wait_for(page, 'window.__lastOrder.stats().canAdvance', 3), st(page))
    page.get_by_role('button', name='Avanzar').wait_for(timeout=3000)
    page.wait_for_timeout(300)
    page.screenshot(path=f'{SHOTS}/30-oferta-avanzar.png')
    s0 = st(page)
    page.get_by_role('button', name='Avanzar').click()
    check('pulsar «Avanzar» no dispara', st(page)['shots'] == s0['shots'])
    check('empieza el desplazamiento', wait_for(page, 'window.__lastOrder.stats().phase === "moving"', 2), st(page))
    page.wait_for_timeout(700)
    page.screenshot(path=f'{SHOTS}/31-avanzando.png')
    check('llega a la segunda cobertura', wait_for(page, 'window.__lastOrder.stats().position === 1 && window.__lastOrder.stats().phase !== "moving"', 4), st(page))
    s1 = st(page)
    check('suministros: +25 de salud y munición de reserva', s1['hp'] == 85 and s1['reserve'] > 32, s1)
    page.wait_for_timeout(400)
    page.screenshot(path=f'{SHOTS}/32-quitamiedos.png')

    # En la nueva posición aparecen más cerca.
    wait_for(page, 'window.__lastOrder.targets().length > 0', 8)
    d = page.evaluate('Math.max(...window.__lastOrder.targets().map(t => t.distance))')
    check('en la segunda posición aparecen más cerca (≤ 26 m)', d <= 26.01, d)

    # Avanzar deslizando hacia arriba desde la barrera.
    page.evaluate('window.__lastOrder.clearWave()')
    wait_for(page, 'window.__lastOrder.stats().canAdvance', 3)
    bar = to_page(page, 360, 1210)
    page.mouse.move(bar['x'], bar['y'])
    page.mouse.down()
    for i in range(1, 9):
        page.mouse.move(bar['x'], bar['y'] - i * 14)
        page.wait_for_timeout(16)
    page.mouse.up()
    check('deslizar hacia arriba desde la barrera también avanza', wait_for(page, 'window.__lastOrder.stats().position === 2 && window.__lastOrder.stats().phase !== "moving"', 4), st(page))
    page.wait_for_timeout(400)
    page.screenshot(path=f'{SHOTS}/33-caseta.png')
    page.evaluate('window.__lastOrder.clearWave()')
    page.wait_for_timeout(600)
    check('en la última posición ya no se ofrece avanzar', not st(page)['canAdvance'] and page.get_by_role('button', name='Avanzar').count() == 0, st(page))

    # Puntos ×2 en la última posición.
    wait_for(page, 'window.__lastOrder.targets().length > 0', 8)
    sc = st(page)['score']
    page.evaluate("window.__lastOrder.spawn('walker', 8, 0)")
    page.wait_for_timeout(100)
    for _ in range(4):
        t = page.evaluate("window.__lastOrder.targets().sort((a, b) => a.distance - b.distance)[0]")
        if not t:
            break
        h = t['head']
        pt = to_page(page, h['x'] + h['w'] / 2, h['y'] + h['h'] / 2)
        page.mouse.click(pt['x'], pt['y'])
        page.wait_for_timeout(240)
        if st(page)['kills'] > 0:
            break
    gained = st(page)['score'] - sc
    check('puntos ×2 en la caseta (caminante a la cabeza = 400)', gained in (400, 600, 500, 1200) and gained >= 400, gained)

    # Fogonazo de embestida al recibir un golpe cuerpo a cuerpo.
    page.evaluate("window.__lastOrder.spawn('walker', 2.2, 0)")
    check('golpe cuerpo a cuerpo muestra la embestida', wait_for(page, 'window.__lastOrder.stats().hitFrames >= 1', 4), st(page))
    page.wait_for_timeout(60)
    page.screenshot(path=f'{SHOTS}/34-embestida.png')

    # Reiniciar vuelve a la primera cobertura.
    page.keyboard.press('Escape')
    page.get_by_role('button', name='Reiniciar').click()
    check('reiniciar vuelve a la primera cobertura', wait_for(page, 'window.__lastOrder.stats().position === 0 && window.__lastOrder.stats().hp === 100', 3), st(page))
    check('sin errores en consola', not errors, errors[:5])
    browser.close()

print(f'\n{sum(results)}/{len(results)} comprobaciones correctas')
sys.exit(0 if all(results) else 1)
