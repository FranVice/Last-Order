"""Pruebas de juego de la 0.9 (Armamento, monedas, granada, munición especial, Coloso, tamaños).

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
        check(f'{name}: lo caro se ve bloqueado', locked == 8, locked)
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

    b.close()

print(f'\n{sum(results)}/{len(results)} comprobaciones superadas')
sys.exit(0 if all(results) else 1)
