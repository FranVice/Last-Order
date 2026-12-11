"""Pruebas de juego de la 0.14: Rex (orden manual, automático, recuperación), radio de la Comandante
Vega, misiones opcionales (aceptar / rechazar / completar / recompensa única) y pantalla adaptable
(móvil, tablet vertical y horizontal, PC, cambio de tamaño y entrada tras el cambio).

Uso: python scripts/e2e_v14.py http://localhost:3000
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
st, wait_game, wait_for, click_canvas = H['st'], H['wait_game'], H['wait_for'], H['click_canvas']
SHOTS = 'shots'
os.makedirs(SHOTS, exist_ok=True)
results = []


def check(name, ok, info=''):
    results.append(bool(ok))
    print(('✔ ' if ok else '✖ ') + name + ('' if ok else f'  — {str(info)[:400]}'), flush=True)


def fresh(b, mobile=True, vw=412, vh=915, query='&rex=1'):
    # &rex=1: Rex automático como en el juego real (en ?debug=1 empieza apagado).
    H['URL'] = BASE + '/?debug=1' + query
    ctx, page = H['new_page'](b, mobile=mobile, vw=vw, vh=vh)
    H['boot'](page)
    H['start_skip'](page)
    H['URL'] = BASE + '/?debug=1'
    return ctx, page


def rex(page):
    return page.evaluate('window.__lastOrder.rex()')


def save(page):
    return page.evaluate('window.__lastOrder.save()')


def canvas_box(page):
    return page.evaluate('''() => {
      const c = document.querySelector('canvas'); const r = c.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight, sx: document.documentElement.scrollWidth, sy: document.documentElement.scrollHeight };
    }''')


with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True)

    # ------------------------------------------------------------------ Rex manual
    print('— Rex · orden manual (móvil vertical)')
    ctx, page = fresh(b)
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate('window.__lastOrder.clearWave()')
    wait_game(page, 200)
    btn = page.locator('.rex-btn')
    check('botón de huella visible en el HUD', btn.count() == 1 and btn.is_visible())
    r0 = rex(page)
    check('Rex empieza listo y en reposo', r0 and r0['ready'] and r0['state'] == 'idle', r0)
    check('sin objetivo: el botón lo indica', 'sin objetivo' in (btn.get_attribute('aria-label') or ''), btn.get_attribute('aria-label'))
    page.evaluate('window.__lastOrder.spawn("walker", 9, 0)')
    wait_game(page, 300)
    kills0 = st(page)['kills']
    btn.click()
    seen = set()
    for _ in range(80):
        s = rex(page)['state']
        seen.add(s)
        if s == 'recovery' or (s == 'idle' and len(seen) > 2):
            break
        page.wait_for_timeout(60)
    wait_game(page, 2600)
    check('la orden pasa por correr/saltar/morder', {'run', 'attack'} <= seen or {'jump', 'attack'} <= seen, seen)
    check('neutraliza al infectado normal', st(page)['kills'] == kills0 + 1 and st(page)['alive'] == 0, st(page))
    r1 = rex(page)
    check('recuperación de unos 30 s tras la orden', not r1['ready'] and 20000 < r1['cooldownLeft'] <= 30000, r1)
    check('una intervención contada', r1['interventions'] == 1, r1)
    check('botón en recuperación con segundos', page.locator('.rex-btn.cooling .rex-secs').count() == 1)
    page.evaluate('window.__lastOrder.spawn("walker", 8, 0)')
    page.keyboard.press('h')
    wait_game(page, 400)
    check('en recuperación no vuelve a salir (H tampoco)', rex(page)['interventions'] == 1, rex(page))
    page.screenshot(path=f'{SHOTS}/v14_rex.png')

    # ------------------------------------------------------------------ Rex automático
    print('— Rex · automático con 4 amenazas')
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate('window.__lastOrder.rexReady()')
    for lane, d in ((-1, 7), (0, 8), (1, 9), (0, 10)):
        page.evaluate(f'window.__lastOrder.spawn("walker", {d}, {lane})')
    ok = wait_for(page, 'window.__lastOrder.rex().interventions >= 2', 15)
    check('con cuatro cerca, Rex ataca solo', ok, rex(page))
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate('window.__lastOrder.rexReady()')
    # Opciones: desactivar el automático.
    page.keyboard.press('Escape')
    wait_for(page, '!!document.querySelector(".options")', 5)
    opt = page.get_by_label('Rex ataca solo', exact=False)
    check('Opciones en la pausa (Rex, radio, texto, contraste)', page.locator('.options input').count() == 4)
    opt.uncheck()
    stored = page.evaluate('JSON.parse(localStorage.getItem("lastorder.settings") || "{}")')
    check('las opciones se guardan', stored.get('rexAuto') is False, stored)
    page.get_by_role('button', name='Reanudar').click()
    wait_game(page, 300)
    for lane, d in ((-1, 7), (0, 8), (1, 9), (0, 10)):
        page.evaluate(f'window.__lastOrder.spawn("walker", {d}, {lane})')
    wait_game(page, 1500)
    check('automático desactivado: no sale solo', rex(page)['interventions'] == 2 and rex(page)['auto'] is False, rex(page))
    check('sin errores de consola', not page.errors, page.errors[:3])
    ctx.close()

    # ------------------------------------------------------------------ misiones
    print('— Misiones opcionales · aceptar y completar')
    ctx, page = fresh(b)
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate('window.__lastOrder.clearWave()')
    coins0 = save(page)['wallet']['coins'] if save(page).get('wallet') else 0
    # 0.15: la ambulancia tiene su propia prueba (e2e_v15); aquí, el flujo genérico con la farmacia.
    ok = page.evaluate('window.__lastOrder.offer("farmacia")')
    wait_for(page, '!!document.querySelector(".mission-offer")', 5)
    card = page.locator('.mission-offer')
    check('oferta de misión con miniatura y dos opciones', ok and card.count() == 1 and page.get_by_role('button', name='Aceptar misión').count() == 1 and page.get_by_role('button', name='Continuar ruta').count() == 1)
    check('combate parado mientras decide (sin enemigos)', st(page)['alive'] == 0 and st(page)['phase'] in ('moving', 'reward', 'break'), st(page)['phase'])
    page.screenshot(path=f'{SHOTS}/v14_oferta.png')
    page.get_by_role('button', name='Aceptar misión').click()
    wait_game(page, 400)
    d = page.evaluate('window.__lastOrder.detour()')
    check('aceptar lleva al desvío (escenario propio)', d and d['id'] == 'farmacia' and d['stage'] != 'village', d)
    sv = save(page)
    check('punto de control en la ruta (nunca en el desvío)', sv['checkpoint'] and sv['checkpoint']['stage'] == d['returnTo'], sv['checkpoint'] and sv['checkpoint']['stage'])
    check('estado activo guardado', sv['missions'].get('farmacia', {}).get('status') == 'active', sv['missions'])
    check('insignia del desvío en pantalla', page.locator('.detour-badge').count() == 1)
    steps = 0
    for _ in range(6):
        d = page.evaluate('window.__lastOrder.detour()')
        if not d:
            break
        # Las oleadas del desvío corren de verdad; se despejan al instante (y la salud se repone).
        page.evaluate('window.__lastOrder.holdWaves(false)')
        okobj = wait_for(page, '(window.__lastOrder.clearWave(), window.__lastOrder.hp(100), window.__lastOrder.objectives().length > 0)', 40, 120)
        if steps == 0:
            page.screenshot(path=f'{SHOTS}/v14_objetivo.png')
        if not okobj:
            break
        # Primer objetivo tocado de verdad (toque sobre el lienzo); el resto, directo.
        o = page.evaluate('window.__lastOrder.objectives()')[0]
        click_canvas(page, o['x'], o['y'])
        page.wait_for_timeout(150)
        page.evaluate('window.__lastOrder.collectObjectives()')
        page.evaluate('window.__lastOrder.holdWaves(true)')
        steps += 1
        wait_for(page, '!window.__lastOrder.detour() || window.__lastOrder.detour().step >= %d' % steps, 15)
    wait_game(page, 600)
    sv = save(page)
    check('desvío completado tras sus puntos', page.evaluate('window.__lastOrder.detour()') is None and steps >= 2, steps)
    check('misión completada, recompensa cobrada una vez', sv['missions'].get('farmacia', {}).get('status') == 'completed' and sv['missions']['farmacia'].get('rewarded') is True, sv['missions'])
    check('vuelta al punto de la ruta', st(page)['stage'] == 'village', st(page)['stage'])
    check('el diario guarda el dato', 'farmacia' in sv['lore'], sv['lore'])
    check('no se vuelve a ofrecer una completada', page.evaluate('window.__lastOrder.offer("farmacia")') is False)

    print('— Misiones opcionales · rechazar')
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate('window.__lastOrder.offer("patrulla")')
    wait_for(page, '!!document.querySelector(".mission-offer")', 5)
    page.get_by_role('button', name='Continuar ruta').click()
    wait_game(page, 300)
    sv = save(page)
    check('rechazar sigue la ruta y queda guardado', page.evaluate('window.__lastOrder.detour()') is None and sv['missions'].get('patrulla', {}).get('status') == 'declined', sv['missions'])
    check('no insiste en la misma partida', page.evaluate('window.__lastOrder.offer("patrulla")') is False)
    rd = page.evaluate('window.__lastOrder.radio()')
    check('la radio de Vega habla (subtítulo en pantalla)', rd['current'] is not None or len(rd['queue']) > 0 or page.locator('.radio-panel').count() == 1, rd)
    check('sin errores de consola', not page.errors, page.errors[:3])
    ctx.close()

    print('— Misiones opcionales · oferta natural en la ruta (T02 → furgón)')
    ctx, page = fresh(b, query='&rex=1&misiones=1')
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate('window.__lastOrder.stage("container", 0)')
    wait_game(page, 200)
    page.evaluate('window.__lastOrder.clearWave()')
    page.evaluate('window.__lastOrder.sequence("T02")')
    wait_game(page, 300)
    page.evaluate('window.__lastOrder.skip()')
    ok = wait_for(page, '!!document.querySelector(".mission-offer")', 20)
    check('al llegar a la curva Vega ofrece la ambulancia', ok and 'emergencia' in (page.locator('.mission-offer').inner_text() or '').lower())
    page.get_by_role('button', name='Continuar ruta').click()
    ok = wait_for(page, 'window.__lastOrder.stats().stage === "van"', 15)
    check('«Continuar ruta» sigue al furgón como siempre', ok, st(page)['stage'])
    check('sin errores de consola', not page.errors, page.errors[:3])
    ctx.close()

    # ------------------------------------------------------------------ pantallas
    print('— Pantalla adaptable')
    sizes = [
        ('móvil vertical 412×915', True, 412, 915),
        ('móvil pequeño 360×640', True, 360, 640),
        ('tablet vertical 820×1180', True, 820, 1180),
        ('tablet horizontal 1180×820', True, 1180, 820),
        ('PC 1920×1080', False, 1920, 1080),
        ('PC 1366×768', False, 1366, 768),
    ]
    for name, mobile, vw, vh in sizes:
        ctx, page = fresh(b, mobile=mobile, vw=vw, vh=vh)
        page.evaluate('window.__lastOrder.holdWaves(true)')
        c = canvas_box(page)
        ratio = c['w'] / c['h']
        inside = c['x'] >= -1 and c['y'] >= -1 and c['x'] + c['w'] <= vw + 1 and c['y'] + c['h'] <= vh + 1
        check(f'{name}: lienzo 9:16 sin deformar, dentro de la pantalla, sin desbordes', abs(ratio - 720 / 1280) < 0.01 and inside and c['sx'] <= vw + 1 and c['sy'] <= vh + 1, c)
        if vw > vh:
            check(f'{name}: aprovecha el alto disponible (≥ 90 %)', c['h'] >= vh * 0.9 - 2 or c['w'] >= vw * 0.9, c)
        rb = page.locator('.rex-btn').bounding_box()
        check(f'{name}: botón de Rex visible y tocable (≥ 44 px)', rb and rb['width'] >= 44 and rb['y'] + rb['height'] <= vh + 1, rb)
        page.screenshot(path=f'{SHOTS}/v14_{vw}x{vh}.png')
        ctx.close()

    print('— Cambio de tamaño y rotación con la partida en marcha')
    ctx, page = fresh(b, mobile=True, vw=412, vh=915)
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate('window.__lastOrder.clearWave()')
    page.set_viewport_size({'width': 915, 'height': 412})
    page.wait_for_timeout(700)
    c = canvas_box(page)
    check('girar a horizontal recalcula el lienzo', abs(c['h'] - 412) < 3 and abs(c['w'] / c['h'] - 0.5625) < 0.01, c)
    page.evaluate('window.__lastOrder.spawn("walker", 6, 0)')
    wait_game(page, 300)
    shots0 = st(page)['shots']
    t = page.evaluate('window.__lastOrder.targets()')
    if t:
        h = t[0]['body']
        click_canvas(page, h['x'] + h['w'] / 2, h['y'] + h['h'] / 2)
    else:
        click_canvas(page, 360, 700)
    wait_game(page, 300)
    check('tras el giro, el toque dispara donde se toca', st(page)['shots'] > shots0, st(page)['shots'])
    page.set_viewport_size({'width': 412, 'height': 915})
    page.wait_for_timeout(700)
    c = canvas_box(page)
    check('volver a vertical: ocupa el ancho', abs(c['w'] - 412) < 3, c)
    check('sin errores de consola', not page.errors, page.errors[:3])
    ctx.close()

    b.close()

print(f'\n{sum(results)}/{len(results)} comprobaciones superadas')
sys.exit(0 if all(results) else 1)
