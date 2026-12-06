"""Pruebas de juego de la 0.11.1: fondos nuevos de carretera, sin escena del Coloso tras la curva,
tandas de empleados de El Encargado, furia de los colosos y manadas de seis lobos.

Uso: python scripts/e2e_v111.py http://localhost:3000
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

ROAD = [('car', 'v111-road-01'), ('container', 'v111-road-02'), ('van', 'v111-road-03'), ('wall', 'v111-road-03-near')]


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


def retry(page):
    page.evaluate('window.__lastOrder.damage(999)')
    ok = wait_for(page, '!!document.querySelector(".menu.over")', 8)
    page.wait_for_timeout(1200)
    page.get_by_role('button', name='Reintentar').click()
    return ok and wait_for(page, '!document.querySelector(".menu.over") && window.__lastOrder.stats().phase !== "over"', 10)


with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True)

    # ------------------------------------------------------------------ carretera
    print('— Fondos nuevos de la carretera (móvil)')
    ctx, page = fresh(b)
    bad = []
    page.on('response', lambda r: bad.append((r.status, r.url)) if '/assets/v111/' in r.url and r.status >= 400 else None)
    for sid, bg in ROAD:
        at_stage(page, sid)
        for k, d, l in (('walker', 20, -0.3), ('runner', 12, 0.3)):
            page.evaluate(f'window.__lastOrder.spawn("{k}", {d}, {l})')
        wait_game(page, 300)
        s = st(page)
        page.screenshot(path=f'{SHOTS}/v111_{sid}.png')
        feet = [t['body']['y'] + t['body']['h'] for t in tg(page)]
        check(f'{sid}: fondo {bg}, sin mirilla; enemigos en la mitad inferior (sobre el asfalto)', s['bg'] == bg and not s['crosshair'] and all(640 * 0.9 < f < 1280 for f in feet), (s['bg'], feet))
    s = st(page)
    at_stage(page, 'car')
    check('coche rojo del fondo nuevo como capa de oclusión', st(page)['occluder'] and st(page)['occluder']['key'] == 'v111-road-01-car-occ', st(page)['occluder'])
    check('recursos de la carretera servidos', not bad, bad[:3])
    check('carretera: sin errores', not page.errors, page.errors[:3])
    ctx.close()

    # ------------------------------------------------------------------ Coloso: sin escena colada
    print('— Al terminar la curva no se cuela la escena del Coloso')
    ctx, page = fresh(b)
    page.evaluate('window.__lastOrder.holdWaves(false)')
    page.evaluate('window.__lastOrder.stage("container", 2)')
    wait_game(page, 400)
    seqs = []
    end = time.time() + 120
    while time.time() < end and st(page)['stage'] == 'container':
        s = st(page)
        if s['cinematic'] and s['cinematic']['id'] not in seqs:
            seqs.append(s['cinematic']['id'])
        if s['phase'] in ('spawning', 'break'):
            for t in tg(page):
                if t['kind'] == 'brute':
                    page.evaluate('window.__lastOrder.bossHp(1)')
            H['kill_visible'](page, 3)
        else:
            wait_game(page, 100)
    wait_for(page, '!window.__lastOrder.stats().cinematic', 15)
    log = st(page)['sequenceLog']
    check('tras el Coloso de la 7 solo la carrera T02 a la explanada (sin escena guionizada)', 'colossus' not in log and st(page)['stage'] == 'van' and 'T02' in ''.join(seqs + [str(x) for x in log]), (log[-8:], st(page)['stage']))
    wait_game(page, 2500)
    s = st(page)
    check('en la explanada no quedan sucesos de la escena anterior', not s['cinematic'] and s['stage'] == 'van' and 'colossus' not in s['sequenceLog'], s['sequenceLog'][-5:])
    ok = retry(page)
    wait_game(page, 2500)
    check('al reintentar tampoco aparece', ok and 'colossus' not in st(page)['sequenceLog'] and not st(page)['cinematic'], st(page)['sequenceLog'][-5:])
    check('Coloso: sin errores', not page.errors, page.errors[:3])
    ctx.close()

    # ------------------------------------------------------------------ furia de los colosos
    print('— Colosos: fase normal, rugido y fase rápida')
    ctx, page = fresh(b)
    at_stage(page, 'van')
    page.evaluate('window.__lastOrder.spawn("brute", 25, 0)')

    def brute():
        return next((t for t in tg(page) if t['kind'] == 'brute'), None)

    samples = []
    end = time.time() + 40
    while time.time() < end and (brute() or {}).get('state') == 'walking':
        page.evaluate('window.__lastOrder.hp(100)')
        t = brute()
        samples.append((st(page)['elapsed'], t['distance'], t['rage']))
        wait_game(page, 100)

    def speed(rows):
        if len(rows) < 3:
            return 0
        (t0, d0, _), (t1, d1, _) = rows[0], rows[-1]
        return (d0 - d1) / max(1, (t1 - t0)) * 1000

    calm = [r for r in samples if r[2] == 'calm']
    fast = [r for r in samples if r[2] == 'fast']
    tell = [r for r in samples if r[2] == 'tell']
    v0, v1 = speed(calm[2:]), speed(fast[1:])
    check('fase inicial a su ritmo y después ruge (aviso con pausa)', calm and tell and st(page)['colossusRages'] == 1 and abs(tell[0][1] - tell[-1][1]) < 0.05, (len(calm), len(tell), st(page)['colossusRages']))
    check(f'la aceleración se nota ({v0:.2f} → {v1:.2f} m/s)', v0 > 0 and v1 >= v0 * 1.8, (v0, v1))
    page.screenshot(path=f'{SHOTS}/v111_coloso_furia.png')
    # Golpe sincronizado: sigue golpeando con su ritmo de aviso.
    s0 = st(page)['strikes']
    end = time.time() + 15
    while time.time() < end and st(page)['strikes'] == s0:
        page.evaluate('window.__lastOrder.hp(100)')
        wait_game(page, 100)
    check('enfurecido llega y golpea con su aviso (impacto aplicado)', st(page)['strikes'] > s0)
    check('furia: sin errores', not page.errors, page.errors[:3])
    ctx.close()

    # ------------------------------------------------------------------ El Encargado: tandas
    print('— El Encargado: tandas de 1, 2 y 3 y reinicio')
    ctx, page = fresh(b)
    page.evaluate('window.__lastOrder.holdWaves(false)')
    page.evaluate('window.__lastOrder.stage("warehouse", 3)')
    ok = wait_for(page, '!!window.__lastOrder.targets().find(t => t.kind === "foreman")', 10)
    max_staff = 0
    end = time.time() + 200
    while time.time() < end and len(set(st(page)['staff']['batches'])) < 3:
        page.evaluate('window.__lastOrder.hp(100)')
        staff = [t for t in tg(page) if t['kind'] in ('worker', 'clerk')]
        max_staff = max(max_staff, len(staff))
        # Se abate a los empleados cuando se acercan (deja sitio para la tanda siguiente).
        for t in staff:
            if t['distance'] < 6:
                H['click_canvas'](page, *H['head_of'](t))
                wait_game(page, 120)
        if st(page)['mag'] == 0:
            page.evaluate('window.__lastOrder.ammo(0, 45)')
            page.keyboard.press('r')
            wait_game(page, 1200)
        wait_game(page, 150)
    s = st(page)
    bt = s['staff']['batches']
    page.screenshot(path=f'{SHOTS}/v111_encargado_tandas.png')
    check('aparece El Encargado', ok)
    check(f'tandas observadas: {bt}', {1, 2, 3} <= set(bt) and bt == sorted(bt), bt)
    check('acumulación limitada (≤ 4 empleados a la vez)', max_staff <= 4, max_staff)
    ok = retry(page)
    end = time.time() + 40
    while time.time() < end and not st(page)['staff']['batches']:
        page.evaluate('window.__lastOrder.hp(100)')
        wait_game(page, 150)
    s = st(page)
    foremen = [t for t in tg(page) if t['kind'] == 'foreman']
    check('reinicio: un Encargado y la primera tanda vuelve a ser de uno', ok and len(foremen) == 1 and s['staff']['batches'][:1] == [1], (len(foremen), s['staff']))
    check('tandas: sin errores', not page.errors, page.errors[:3])
    ctx.close()

    # ------------------------------------------------------------------ manadas de seis
    print('— Manadas de seis en el collado y el descenso')
    ctx, page = fresh(b)
    for sid, wave in (('pass', 1), ('descent', 0)):
        at_stage(page, sid, wave, clear=False)
        page.evaluate('window.__lastOrder.holdWaves(false)')
        seen, together = {}, 0
        end = time.time() + 30
        while time.time() < end:
            page.evaluate('window.__lastOrder.hp(100)')
            ws = [t for t in tg(page) if t['kind'] == 'wolf']
            for t in ws:
                seen.setdefault(t['pack'], set()).add(t['id'])
            together = max(together, len(ws))
            if seen and all(len(v) >= 6 for v in seen.values()) and together >= 6:
                break
            wait_game(page, 60)
        sizes = {k: len(v) for k, v in seen.items()}
        check(f'{sid}: manada de exactamente seis, todos a la vez en pantalla', sizes and all(v == 6 for v in sizes.values()) and together >= 6, (sizes, together))
        lanes = sorted({round(t['lane'], 2) for t in tg(page) if t['kind'] == 'wolf'})
        check(f'{sid}: repartidos por carriles', len(lanes) >= 4, lanes)
    page.screenshot(path=f'{SHOTS}/v111_manada_seis.png')
    # Reinicio sin duplicados: vuelve a la oleada y la manada vuelve a ser de seis.
    at_stage(page, 'descent', 0, clear=False)
    page.evaluate('window.__lastOrder.holdWaves(false)')
    ok = retry(page)
    peak = 0
    end = time.time() + 30
    while time.time() < end:
        page.evaluate('window.__lastOrder.hp(100)')
        peak = max(peak, len([t for t in tg(page) if t['kind'] == 'wolf']))
        if peak >= 6:
            wait_game(page, 1200)
            peak = max(peak, len([t for t in tg(page) if t['kind'] == 'wolf']))
            break
        wait_game(page, 80)
    check('reinicio: la manada vuelve sin duplicarse (seis)', ok and peak == 6, peak)
    check('manadas: sin errores', not page.errors, page.errors[:3])
    ctx.close()

    b.close()

print(f'\n{sum(results)}/{len(results)} comprobaciones superadas')
sys.exit(0 if all(results) else 1)
