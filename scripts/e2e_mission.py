"""Prueba de la misión 1: introducción, armas, cuchillo, ataque físico y reinicio.

Uso:  python scripts/e2e_mission.py [http://localhost:3000]
Cubre los 7 puntos de la entrega (intro con subtítulos y audio, ambas rutas de
entrada, pistola con reserva, cambio durante recarga, escopeta contra varios,
cuchillo, embestida con fotograma central, interrupción, muerte y reinicio
limpios, y entrada táctil en móvil emulado).
"""
import sys, time, os
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8')
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000').rstrip('/')
URL = BASE + '/?debug=1'
SHOTS = os.environ.get('SHOTS', 'shots/mission')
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
        page.wait_for_timeout(40)
    return False


def to_page(page, x, y):
    return page.evaluate('([x, y]) => window.__lastOrder.toPage(x, y)', [x, y])


def ready(page):
    page.goto(URL)
    page.get_by_role('button', name='Empezar').wait_for(timeout=60000)
    page.wait_for_function('() => !document.querySelector("button.btn.primary")?.disabled', timeout=60000)


def entry_checks(page, label, creates=None):
    """Mismo estado inicial por cualquier ruta."""
    if creates is not None:
        # Tras reiniciar, espera a la escena nueva (justo tras el clic aún se lee la anterior).
        wait_for(page, f'window.__lastOrder.stats().creates === {creates}', 3)
    ok = wait_for(page, 'window.__lastOrder.stats() && window.__lastOrder.stats().wave === 1 && window.__lastOrder.stats().spawnedTotal >= 1', 4)
    s = st(page)
    t = page.evaluate('window.__lastOrder.targets()')
    check(f'{label}: oleada 1 con un solo infectado', ok and s['spawnedTotal'] == 1 and s['pendingSpawns'] == 0 and len(t) == 1, (s, t))
    check(f'{label}: pistola equipada con 8/32', s['weapon'] == 'pistol' and s['mag'] == 8 and s['reserve'] == 32, s)
    check(f'{label}: el infectado sale de donde estaba la silueta (≈29 m)', len(t) == 1 and t[0]['distance'] > 26.5, t)
    check(f'{label}: el audio de la intro se ha detenido', page.evaluate('window.__lastOrder.intro()')['audio'] == 0 and s['introAudio'] == 0)
    check(f'{label}: el toque que cerró la intro no disparó', s['shots'] == 0, s)


def desktop(p):
    print('\n— Escritorio (ratón) —')
    browser = p.chromium.launch(channel=CHANNEL)
    page = browser.new_page(viewport={'width': 1280, 'height': 800})
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
    ready(page)

    # 1. Introducción completa: 4 fotogramas, subtítulos y sonido.
    page.get_by_role('button', name='Empezar').click()
    captions = []
    for i in range(4):
        ok = wait_for(page, f'window.__lastOrder.intro().frame === {i}', 8)
        cap = page.locator('.intro-caption').inner_text(timeout=3000)
        captions.append(cap)
        audio = page.evaluate('window.__lastOrder.intro()')['audio']
        page.wait_for_timeout(700)
        page.screenshot(path=f'{SHOTS}/intro-{i + 1}.png')
        check(f'intro: fotograma {i + 1} con subtítulo y sonido', ok and len(cap) > 10 and audio > 0, (i, cap, audio))
        if i < 3:
            page.mouse.click(640, 300)  # avanzar con clic
    check('intro: la radio dice la línea de Control', 'perdimos contacto con el puesto de la montaña' in captions[2], captions[2])
    page.mouse.click(640, 300)  # el último clic termina la intro
    check('intro completada → misión', wait_for(page, '!window.__lastOrder.intro().running', 3))
    page.wait_for_timeout(200)
    page.screenshot(path=f'{SHOTS}/entrada-tras-intro.png')
    entry_checks(page, 'ruta «intro completa»')

    # Volver a ver la intro desde el menú y saltarla desde el primer fotograma.
    c0 = st(page)['creates']
    page.keyboard.press('Escape')
    page.get_by_role('button', name='Menú principal').click()
    page.get_by_role('button', name='▶ Ver introducción').click()
    check('menú → «Ver introducción» la reproduce', wait_for(page, 'window.__lastOrder.intro().running && window.__lastOrder.intro().frame === 0', 3))
    page.get_by_role('button', name='Saltar intro').click()
    check('saltar desde el primer fotograma → misión', wait_for(page, '!window.__lastOrder.intro().running', 3))
    entry_checks(page, 'ruta «intro saltada»')
    check('la misión se cargó una sola vez', st(page)['creates'] == c0 + 1, (c0, st(page)['creates']))

    # 3. Pistola: acierto, fallo, cargador agotado, reserva limitada y cambio durante recarga.
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate("window.__lastOrder.spawn('brute', 9, 0)")
    page.wait_for_timeout(500)
    s0 = st(page)
    t = page.evaluate('window.__lastOrder.targets()[0]')
    b = t['body']
    pt = to_page(page, b['x'] + b['w'] / 2, b['y'] + b['h'] * 0.5)
    page.mouse.click(pt['x'], pt['y'])
    page.wait_for_timeout(260)
    s1 = st(page)
    check('pistola: acierto', s1['hits'] == s0['hits'] + 1 and s1['mag'] == 7, s1)
    sky = to_page(page, 90, 220)
    page.mouse.click(sky['x'], sky['y'])
    page.wait_for_timeout(260)
    s2 = st(page)
    check('pistola: fallo', s2['shots'] == s1['shots'] + 1 and s2['hits'] == s1['hits'], s2)
    page.evaluate('window.__lastOrder.ammo(1, 3)')
    page.mouse.click(sky['x'], sky['y'])
    page.wait_for_timeout(260)
    page.mouse.click(sky['x'], sky['y'])
    page.wait_for_timeout(260)
    s3 = st(page)
    check('cargador agotado: el disparo en vacío no cuenta', s3['mag'] == 0 and s3['shots'] == s2['shots'] + 1, s3)
    page.get_by_role('button', name='Recargar').click()
    check('recarga con reserva limitada (3 → cargador 3, reserva 0)', wait_for(page, 'window.__lastOrder.stats().mag === 3 && window.__lastOrder.stats().reserve === 0 && !window.__lastOrder.stats().reloading', 3), st(page))
    check('sin reserva, el botón de recarga queda desactivado', page.get_by_role('button', name='Recargar').is_disabled())
    page.evaluate('window.__lastOrder.ammo(0, 5)')
    page.get_by_role('button', name='Recargar').click()
    page.wait_for_timeout(300)
    check('recarga en curso', st(page)['reloading'])
    page.get_by_role('button', name='Arma: Pistola. Cambiar a Escopeta').click()
    page.wait_for_timeout(1500)
    s4 = st(page)
    check('cambiar de arma a mitad de recarga la cancela', s4['weapon'] == 'shotgun' and not s4['reloading'], s4)
    page.keyboard.press('q')
    page.wait_for_timeout(400)
    s5 = st(page)
    check('…y no transfiere balas (pistola sigue 0/5)', s5['weapon'] == 'pistol' and s5['mag'] == 0 and s5['reserve'] == 5, s5)

    # 4. Escopeta contra varios infectados.
    page.evaluate('window.__lastOrder.clearWave()')
    for lane in (-0.32, 0.0, 0.32):
        page.evaluate(f"window.__lastOrder.spawn('brute', 5.5, {lane})")
    page.keyboard.press('q')
    page.wait_for_timeout(500)
    before = page.evaluate('window.__lastOrder.targets().map(t => t.hp)')
    ts = page.evaluate('window.__lastOrder.targets()')
    xs = [t['body']['x'] + t['body']['w'] / 2 for t in ts]
    ys = [t['body']['y'] + t['body']['h'] * 0.45 for t in ts]
    pt = to_page(page, sum(xs) / 3, sum(ys) / 3)
    page.mouse.click(pt['x'], pt['y'])
    page.wait_for_timeout(120)
    page.screenshot(path=f'{SHOTS}/escopeta-dispersion.png')
    after = page.evaluate('window.__lastOrder.targets().map(t => t.hp)')
    hurt = sum(1 for a, b in zip(before, after) if b < a) + (len(before) - len(after))
    check('escopeta: un cartucho alcanza a varios infectados', hurt >= 2, (before, after))
    check('escopeta: gasta un cartucho', st(page)['shotgunMag'] == 4, st(page))
    page.mouse.click(pt['x'], pt['y'])
    page.wait_for_timeout(150)
    check('escopeta: menor cadencia (segundo disparo inmediato no sale)', st(page)['shotgunMag'] == 4, st(page))

    # Cuchillo: fallo (nadie cerca) y acierto (de cerca).
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate("window.__lastOrder.spawn('brute', 12, 0)")
    page.wait_for_timeout(300)
    k0 = st(page)
    page.get_by_role('button', name='Cuchillo', exact=True).click()
    page.wait_for_timeout(100)
    k1 = st(page)
    check('cuchillo: falla si no hay nadie al alcance y tiene recuperación', k1['knifeMisses'] == k0['knifeMisses'] + 1 and not k1['knifeReady'], k1)
    page.wait_for_timeout(900)
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate("window.__lastOrder.spawn('brute', 3.0, 0)")
    page.wait_for_timeout(150)
    check('aviso discreto: infectado a distancia de cuchillo', page.locator('.knife-btn.in-range, .knife-btn.danger').count() == 1)
    d0 = page.evaluate('window.__lastOrder.targets()[0].distance')
    page.keyboard.press('f')
    page.wait_for_timeout(120)
    k2 = st(page)
    d1 = page.evaluate('window.__lastOrder.targets()[0].distance')
    check('cuchillo: acierta y hace retroceder al infectado', k2['knifeHits'] == k1['knifeHits'] + 1 and d1 > d0 + 0.8, (k2, d0, d1))

    # 5. Embestida completada: el fotograma central aparece cuando baja la vida.
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate("window.__lastOrder.spawn('walker', 2.0, 0)")
    check('el infectado prepara la embestida (aviso visible)', wait_for(page, 'window.__lastOrder.targets().some(t => t.prep !== null && t.prep > 0.3)', 3))
    page.screenshot(path=f'{SHOTS}/embestida-preparacion.png')
    check('aviso rojo en el botón de cuchillo', page.locator('.knife-btn.danger').count() == 1)
    hp0 = st(page)['hp']
    found = page.evaluate(
        """() => new Promise(res => {
          const t0 = performance.now();
          const tick = () => {
            const s = window.__lastOrder.stats();
            if (s.strikes > 0) return res({ hp: s.hp, hit: s.overlay.hit, frames: s.hitFrames });
            if (performance.now() - t0 > 3000) return res(null);
            requestAnimationFrame(tick);
          };
          tick();
        })"""
    )
    check('golpe: baja la vida y aparece el fotograma central en el mismo instante', found and found['hp'] < hp0 and found['hit'] > 0.5 and found['frames'] == 1, (hp0, found))
    page.wait_for_timeout(60)
    page.screenshot(path=f'{SHOTS}/embestida-golpe.png')
    check('la vida bajó una sola vez por la embestida', st(page)['hp'] == hp0 - 14, st(page))
    check('el HUD sigue visible durante el golpe', page.locator('.controls').is_visible() and page.get_by_role('meter', name='Salud').is_visible())
    page.wait_for_timeout(260)
    page.screenshot(path=f'{SHOTS}/embestida-retirada.png')
    check('retirada y vuelta a la vista normal', wait_for(page, 'window.__lastOrder.stats().overlay.hit === 0 && window.__lastOrder.stats().overlay.recover === 0', 2), st(page)['overlay'])

    # Interrumpir otra embestida con el cuchillo.
    page.evaluate('window.__lastOrder.clearWave()')
    page.wait_for_timeout(1200)
    page.evaluate("window.__lastOrder.spawn('walker', 2.0, 0)")
    wait_for(page, 'window.__lastOrder.targets().some(t => t.prep !== null && t.prep > 0.4)', 3)
    s6 = st(page)
    page.get_by_role('button', name='Cuchillo: infectado a tu alcance').click()
    page.wait_for_timeout(1000)
    s7 = st(page)
    check('el cuchillo interrumpe la embestida y cancela el golpe', s7['interrupts'] == s6['interrupts'] + 1 and s7['strikes'] == s6['strikes'] and s7['hp'] == s6['hp'] and s7['hitFrames'] == s6['hitFrames'], (s6, s7))

    # 6. Ataques seguidos, muerte y reinicio inmediato sin restos.
    page.evaluate('window.__lastOrder.clearWave()')
    for lane in (-0.2, 0.0, 0.2):
        page.evaluate(f"window.__lastOrder.spawn('walker', 1.95, {lane})")
    wait_for(page, 'window.__lastOrder.stats().strikes >= 2 || window.__lastOrder.stats().phase === "over"', 4)
    s8 = st(page)
    check('golpes casi simultáneos no apilan imágenes', s8['hitFrames'] <= s8['strikes'] and s8['hitFrames'] <= 2, s8)
    page.evaluate('window.__lastOrder.damage(999)')
    page.get_by_role('button', name='Reintentar').wait_for(timeout=4000)
    page.wait_for_timeout(700)
    listeners = page.evaluate('window.__lastOrder.listeners()')
    c1 = st(page)['creates']
    so = st(page)
    check('al morir no quedan recargas ni imágenes de golpe', not so['reloading'] and so['overlay']['hit'] == 0 and so['overlay']['recover'] == 0 and so['overlay']['prep'] == 0, so)
    page.get_by_role('button', name='Reintentar').click()
    entry_checks(page, 'reinicio', creates=c1 + 1)
    s9 = st(page)
    check('reinicio: una escena nueva, mismos oyentes, sin restos', s9['creates'] == c1 + 1 and page.evaluate('window.__lastOrder.listeners()') == listeners and s9['strikes'] == 0 and s9['hitFrames'] == 0 and not s9['reloading'] and s9['shotgunMag'] == 5, s9)
    page.wait_for_timeout(1500)
    check('reinicio: no se duplican oleadas', st(page)['spawnedTotal'] == 1 and st(page)['wave'] == 1, st(page))
    check('una sola instancia de lienzo', page.evaluate('document.querySelectorAll("canvas").length') == 1)
    check('sin errores en consola', not errors, errors[:5])
    browser.close()


def mobile(p):
    print('\n— Móvil emulado (Pixel 7, táctil) —')
    browser = p.chromium.launch(channel=CHANNEL)
    ctx = browser.new_context(**p.devices['Pixel 7'])
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    ready(page)
    page.get_by_role('button', name='Empezar').tap()
    wait_for(page, 'window.__lastOrder.intro().running', 3)
    page.get_by_role('button', name='Saltar intro').tap()
    entry_checks(page, 'móvil')
    vw = page.viewport_size
    inside = True
    for sel in ['.knife-btn', '.weapon-btn', '.reload-btn', '.hud-top', '.icon-btn.small']:
        bb = page.locator(sel).first.bounding_box()
        inside &= bool(bb) and bb['x'] >= 0 and bb['y'] >= 0 and bb['x'] + bb['width'] <= vw['width'] + 1 and bb['y'] + bb['height'] <= vw['height'] + 1
    check('HUD y controles dentro de la pantalla', inside)
    kb = page.locator('.knife-btn').bounding_box()
    check('cuchillo en la zona inferior derecha (pulgar)', kb['x'] > vw['width'] * 0.6 and kb['y'] > vw['height'] * 0.75, kb)
    s0 = st(page)
    page.locator('.knife-btn').tap()
    page.locator('.weapon-btn').tap()
    page.wait_for_timeout(400)
    s1 = st(page)
    check('tocar cuchillo y arma no dispara', s1['shots'] == s0['shots'] and s1['weapon'] == 'shotgun', s1)
    page.locator('.weapon-btn').tap()
    page.wait_for_timeout(400)
    wait_for(page, 'window.__lastOrder.targets().length > 0', 4)
    t = page.evaluate('window.__lastOrder.targets()[0]')
    b = t['body']
    pt = to_page(page, b['x'] + b['w'] / 2, b['y'] + b['h'] * 0.5)
    page.touchscreen.tap(pt['x'], pt['y'])
    page.wait_for_timeout(260)
    s2 = st(page)
    check('un toque sobre el escenario dispara la pistola', s2['shots'] == s1['shots'] + 1 and s2['weapon'] == 'pistol', s2)
    page.screenshot(path=f'{SHOTS}/movil-hud.png')
    check('sin errores en consola (móvil)', not errors, errors[:5])
    browser.close()


with sync_playwright() as p:
    desktop(p)
    mobile(p)

print(f'\n{sum(results)}/{len(results)} comprobaciones correctas')
sys.exit(0 if all(results) else 1)
