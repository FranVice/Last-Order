"""Prueba de juego automatizada (Playwright + Chromium).

Uso:  python scripts/e2e_play.py [http://localhost:3000]
Requiere el servidor en marcha. Usa el gancho ?debug=1 para leer el estado.
Comprueba: inicio con una acción, acierto y fallo, daño, fin de partida,
reinicio sin duplicar oleadas ni oyentes, HUD sin disparos accidentales,
entrada táctil en un móvil emulado y ausencia de errores en consola.
"""
import sys, time, os
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8')
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000').rstrip('/')
URL = BASE + '/?debug=1'
SHOTS = os.environ.get('SHOTS', 'shots')
os.makedirs(SHOTS, exist_ok=True)
results = []


def check(name, ok, detail=''):
    results.append(ok)
    print(('✔ ' if ok else '✖ ') + name + ('' if ok else f'  — {detail}'))


def stats(page):
    return page.evaluate('window.__lastOrder && window.__lastOrder.stats()')


def wait_for(page, expr, timeout=30):
    end = time.time() + timeout
    while time.time() < end:
        if page.evaluate(expr):
            return True
        page.wait_for_timeout(100)
    return False


def target_point(page, part='body', nearest=True):
    """Centro de la caja (cuerpo o cabeza) del infectado más cercano, en coordenadas de página."""
    return page.evaluate(
        """([part, nearest]) => {
          const t = window.__lastOrder.targets().filter(t => t.alive);
          if (!t.length) return null;
          t.sort((a, b) => nearest ? a.distance - b.distance : b.distance - a.distance);
          const b = t[0][part];
          return window.__lastOrder.toPage(b.x + b.w / 2, b.y + b.h * (part === 'body' ? 0.45 : 0.5));
        }""",
        [part, nearest],
    )


def run_desktop(p):
    print('\n— Escritorio (ratón) —')
    browser = p.chromium.launch(channel=os.environ.get('PW_CHANNEL', 'chrome'))
    page = browser.new_page(viewport={'width': 1280, 'height': 800})
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(URL)
    start = page.get_by_role('button', name='Empezar')
    start.wait_for(timeout=60000)
    page.wait_for_function('() => !document.querySelector("button.btn.primary")?.disabled', timeout=60000)
    check('una sola instancia de lienzo', page.evaluate('window.__lastOrder.instances()') == 1)
    page.screenshot(path=f'{SHOTS}/01-titulo-escritorio.png')
    start.click()
    page.get_by_role('button', name='Saltar intro').click()
    page.wait_for_timeout(600)  # el toque que cierra la intro no dispara: la entrada se arma a los 450 ms
    check('la partida empieza con un clic', wait_for(page, 'window.__lastOrder.stats().phase !== "idle"', 5))
    check('aparece la oleada 1', wait_for(page, 'window.__lastOrder.stats().wave === 1', 5))
    check('aparece un infectado', wait_for(page, 'window.__lastOrder.targets().length > 0', 10))

    # Fallo: cielo, lejos de cualquier infectado.
    s0 = stats(page)
    cb = page.locator('canvas').bounding_box()
    page.mouse.click(cb['x'] + cb['width'] * 0.08, cb['y'] + cb['height'] * 0.12)
    page.wait_for_timeout(300)
    s1 = stats(page)
    check('disparo fallido cuenta disparo sin impacto', s1['shots'] == s0['shots'] + 1 and s1['hits'] == s0['hits'], (s0, s1))

    # El botón de pausa no dispara.
    page.get_by_role('button', name='Pausa').click()
    page.wait_for_timeout(200)
    s2 = stats(page)
    check('pulsar Pausa no dispara', s2['shots'] == s1['shots'], (s1, s2))
    t_paused = s2['elapsed']
    page.wait_for_timeout(600)
    check('en pausa el tiempo de juego se detiene', abs(stats(page)['elapsed'] - t_paused) < 1)
    page.screenshot(path=f'{SHOTS}/02-pausa.png')
    page.get_by_role('button', name='Reanudar').click()

    # Esperar a que se acerque un poco para apuntar con comodidad y acertar.
    wait_for(page, 'window.__lastOrder.targets().some(t => t.distance < 30)', 25)
    pt = target_point(page, 'body')
    page.mouse.click(pt['x'], pt['y'])
    page.wait_for_timeout(250)
    s3 = stats(page)
    check('disparo al cuerpo acierta', s3['hits'] == s2['hits'] + 1, (s2, s3))
    page.screenshot(path=f'{SHOTS}/03-impacto.png')

    # Abatir algunos (cabeza y cuerpo).
    kills_before = s3['kills']
    for _ in range(14):
        pt = target_point(page, 'head')
        if not pt:
            page.wait_for_timeout(400)
            continue
        page.mouse.click(pt['x'], pt['y'])
        page.wait_for_timeout(260)
    s4 = stats(page)
    check('abate infectados y suma puntos', s4['kills'] > kills_before and s4['score'] > 0, s4)

    # Dejar de disparar: deben llegar, hacer daño y acabar la partida.
    check('recibe daño cuando le alcanzan', wait_for(page, 'window.__lastOrder.stats().hp < 100', 90), stats(page))
    page.screenshot(path=f'{SHOTS}/04-dano.png')
    check('llega el fin de partida', wait_for(page, 'window.__lastOrder.stats().phase === "over"', 120), stats(page))
    page.get_by_role('button', name='Reintentar').wait_for(timeout=5000)
    page.wait_for_timeout(500)
    page.screenshot(path=f'{SHOTS}/05-fin.png')
    before = {
        'listeners': page.evaluate('window.__lastOrder.listeners()'),
        'game': page.evaluate('window.__lastOrder.gameEventListeners()'),
    }

    # Reinicio inmediato y sin duplicados (desde fin de partida y desde la pausa).
    def clean_wave_one(label, creates_before):
        # Espera a la escena nueva: justo tras el clic aún se lee la partida anterior.
        check(f'{label}: se crea una sola escena nueva', wait_for(page, f'window.__lastOrder.stats().creates === {creates_before + 1}', 3), stats(page))
        wait_for(page, 'window.__lastOrder.stats().wave === 1 && window.__lastOrder.stats().spawnedThisWave >= 1', 12)
        st = stats(page)
        if st['wave'] != 1:
            f1 = page.evaluate('window.__lastOrder.sceneStatus()'); page.wait_for_timeout(500)
            st['diag'] = [f1, page.evaluate('window.__lastOrder.sceneStatus()'), page.evaluate('window.__lastOrder.stats()'), page.evaluate('document.visibilityState'), page.evaluate('document.querySelector("section")?.getAttribute("aria-label")')]
        check(f'{label}: oleada 1 sin duplicar apariciones', st['wave'] == 1 and st['spawnedThisWave'] + st['pendingSpawns'] == 1 and st['alive'] <= 1 and st['kills'] == 0 and st['creates'] == creates_before + 1, st)
        check(f'{label}: mismos oyentes', page.evaluate('window.__lastOrder.listeners()') == before['listeners'] and page.evaluate('window.__lastOrder.gameEventListeners()') == before['game'])
        check(f'{label}: un solo lienzo', page.evaluate('window.__lastOrder.instances()') == 1)

    for i in range(2):
        c0 = stats(page)['creates']
        page.get_by_role('button', name='Reintentar').click()
        ok = wait_for(page, f'window.__lastOrder.stats().creates === {c0 + 1} && window.__lastOrder.stats().phase !== "over" && window.__lastOrder.stats().hp === 100', 2)
        check(f'reintentar #{i + 1} es inmediato y con vida completa', ok, stats(page))
        clean_wave_one(f'reintentar #{i + 1}', c0)
        page.keyboard.press('Escape')
        c1 = stats(page)['creates']
        page.get_by_role('button', name='Reiniciar').click()
        clean_wave_one(f'reiniciar desde pausa #{i + 1}', c1)
        check(f'vuelve a perder #{i + 1}', wait_for(page, 'window.__lastOrder.stats().phase === "over"', 150), stats(page))
        page.get_by_role('button', name='Reintentar').wait_for(timeout=5000)
    blocking = [e for e in errors if 'favicon' not in e]
    check('sin errores en consola', not blocking, blocking[:5])
    browser.close()


def run_mobile(p):
    print('\n— Móvil emulado (táctil, Pixel 7) —')
    browser = p.chromium.launch(channel=os.environ.get('PW_CHANNEL', 'chrome'))
    ctx = browser.new_context(**p.devices['Pixel 7'])
    page = ctx.new_page()
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(URL)
    start = page.get_by_role('button', name='Empezar')
    start.wait_for(timeout=60000)
    page.wait_for_function('() => !document.querySelector("button.btn.primary")?.disabled', timeout=60000)
    page.screenshot(path=f'{SHOTS}/10-titulo-movil.png')
    vw = page.viewport_size
    cb = page.locator('canvas').bounding_box()
    check('el lienzo ocupa el ancho del móvil', abs(cb['width'] - vw['width']) < 2, (cb, vw))
    check('sin desplazamiento de página', page.evaluate('document.scrollingElement.scrollHeight <= innerHeight + 1'))
    start.tap()
    page.get_by_role('button', name='Saltar intro').tap()
    page.wait_for_timeout(600)
    check('la partida empieza con un toque', wait_for(page, 'window.__lastOrder.stats().phase !== "idle"', 5))
    wait_for(page, 'window.__lastOrder.targets().some(t => t.distance < 30)', 30)
    s0 = stats(page)
    pt = target_point(page, 'body')
    page.touchscreen.tap(pt['x'], pt['y'])
    page.wait_for_timeout(250)
    s1 = stats(page)
    check('un toque sobre el infectado acierta', s1['hits'] == s0['hits'] + 1 and s1['shots'] == s0['shots'] + 1, (s0, s1))
    page.touchscreen.tap(cb['x'] + 30, cb['y'] + cb['height'] * 0.15)
    page.wait_for_timeout(250)
    s2 = stats(page)
    check('un toque en vacío falla', s2['shots'] == s1['shots'] + 1 and s2['hits'] == s1['hits'], (s1, s2))
    page.get_by_role('button', name='Pausa').tap()
    page.wait_for_timeout(200)
    check('tocar Pausa no dispara', stats(page)['shots'] == s2['shots'])
    page.get_by_role('button', name='Reanudar').tap()
    for _ in range(8):
        pt = target_point(page, 'head')
        if pt:
            page.touchscreen.tap(pt['x'], pt['y'])
        page.wait_for_timeout(300)
    page.screenshot(path=f'{SHOTS}/11-juego-movil.png')
    check('abate con toques', stats(page)['kills'] > 0, stats(page))
    check('sin errores en consola (móvil)', not errors, errors[:5])
    browser.close()


with sync_playwright() as p:
    run_desktop(p)
    run_mobile(p)

print(f'\n{sum(results)}/{len(results)} comprobaciones correctas')
sys.exit(0 if all(results) else 1)
