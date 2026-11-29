"""Partida completa de la Misión 1 jugada por un bot con entrada real.

Uso:  python scripts/e2e_fullrun.py [URL]
El bot lee el estado con ?debug=1 (sin saltar escenas ni tocar vida o munición)
y actúa con el ratón (clic corto = disparo, arrastre = cambiar de cobertura) y
el teclado (Espacio = cubrirse, R = recargar, F = cuerpo a cuerpo). Registra la
duración de cada escena, los reintentos y las capturas de cada tramo.
"""
import sys, os, time, json
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8')
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000').rstrip('/')
SHOTS = os.environ.get('SHOTS', 'shots/v07/run')
os.makedirs(SHOTS, exist_ok=True)
LIMIT_S = float(os.environ.get('LIMIT', '900'))


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(channel=os.environ.get('PW_CHANNEL', 'chrome'), headless=True)
        page = b.new_page(viewport={'width': 900, 'height': 1000})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.goto(BASE + '/?debug=1')
        page.evaluate('localStorage.clear()')
        page.goto(BASE + '/?debug=1')
        page.wait_for_function('() => window.__lastOrder && !document.querySelector("button.btn.primary").disabled', timeout=90000)
        page.get_by_role('button', name='Empezar').click()
        page.wait_for_timeout(700)
        page.get_by_role('button', name='Saltar intro').click()

        ev = lambda js: page.evaluate(js)
        to_page = lambda x, y: page.evaluate('([x, y]) => window.__lastOrder.toPage(x, y)', [x, y])
        covering = False
        t_start = time.time()
        stage_times = {}
        cur_stage = None
        stage_t0 = time.time()
        retries = 0
        shots_taken = set()
        last_fire = 0
        log = []

        def cover(on):
            nonlocal covering
            if on and not covering:
                page.keyboard.down('Space')
                covering = True
            elif not on and covering:
                page.keyboard.up('Space')
                covering = False

        def swipe(dx):
            p0 = to_page(360, 520)
            page.mouse.move(p0['x'], p0['y'])
            page.mouse.down()
            for k in range(1, 7):
                page.mouse.move(p0['x'] + dx * k / 6, p0['y'] + 2)
                page.wait_for_timeout(12)
            page.mouse.up()

        while time.time() - t_start < LIMIT_S:
            s = ev('window.__lastOrder.stats()')
            if s is None:
                page.wait_for_timeout(100)
                continue
            if s['stage'] != cur_stage:
                if cur_stage:
                    stage_times[cur_stage] = round(time.time() - stage_t0, 1)
                cur_stage = s['stage']
                stage_t0 = time.time()
                log.append(f'{round(time.time() - t_start)}s → {cur_stage}')
            key = f"{s['stage']}-{s['wave']}"
            if key not in shots_taken and s['phase'] == 'spawning':
                shots_taken.add(key)
                page.wait_for_timeout(1500)
                page.screenshot(path=f'{SHOTS}/{key}.png')
            if s['phase'] == 'over':
                cover(False)
                page.wait_for_timeout(1500)
                if page.locator('.menu.over.won').count():
                    log.append('MISIÓN COMPLETADA')
                    break
                retries += 1
                log.append(f'muerte en {s["stage"]} oleada {s["wave"]} → reintento')
                page.screenshot(path=f'{SHOTS}/dead_{retries}.png')
                page.get_by_role('button', name='Reintentar').click()
                page.wait_for_timeout(1500)
                continue
            if s['phase'] in ('moving', 'idle'):
                cover(False)
                page.wait_for_timeout(150)
                continue
            if s['boss'] and 'boss_t0' not in globals():
                globals()['boss_t0'] = time.time()
                log.append(f'{round(time.time() - t_start)}s → jefe')
            if s['exitReady'] and s['alive'] == 0 and s['pendingSpawns'] == 0:
                log.append(f"{round(time.time() - t_start)}s tramo de prueba superado (abatidos con fusil: {s['killsByKind']})")
                cover(False)
                page.wait_for_timeout(800)
                page.get_by_role('button', name='Salir de la misión').click()
                page.wait_for_timeout(2000)
                continue
            if s['pickup']:
                cover(False)
                page.wait_for_timeout(300)
                pp = to_page(s['pickup']['x'], s['pickup']['y'])
                page.mouse.click(pp['x'], pp['y'])
                log.append(f'{round(time.time() - t_start)}s fusil recogido')
                page.wait_for_timeout(300)
                continue
            ts = ev('window.__lastOrder.targets()')
            pr = ev('window.__lastOrder.projectiles()')
            # 1) Bola en arco en mi posición: deslizar.
            if any(l['lane'] == s['lane'] for l in pr['lobs']) or any(p_['lane'] == s['lane'] for p_ in pr['puddles']):
                cover(False)
                dx = -160 if s['lane'] > 0 else 160
                swipe(dx)
                page.wait_for_timeout(320)
                continue
            # 2) Amenaza que pide cubrirse.
            threat = bool(pr['projectiles']) or any(
                (t['windingUp'] and t['windup'] in ('rock', 'spit')) or t['threatening'] or (t['kind'] == 'crow' and t['prep'] is not None)
                for t in ts)
            boss = next((t for t in ts if t['kind'] == 'boss'), None)
            if boss and boss['state'] == 'prep':
                threat = True
            if threat:
                # Esperar al último momento del salto/embestida no es necesario: cubrirse ya.
                cover(True)
                page.wait_for_timeout(60)
                continue
            cover(False)
            # 3) Cuerpo a cuerpo si algo está encima.
            close = [t for t in ts if t['inKnife'] and (t['prep'] is not None or t['state'] in ('stunned',))]
            if close and s['meleeReady']:
                page.keyboard.press('F')
                page.wait_for_timeout(80)
                continue
            # 4) Recargar si toca.
            if s['mag'] == 0 and s['reserve'] > 0:
                page.keyboard.press('R')
                page.wait_for_timeout(100)
                continue
            if s['mag'] == 0 and s['reserve'] == 0:
                page.keyboard.press('Q')
                page.wait_for_timeout(300)
                continue
            if s['aim']['visible'] < 1:
                page.wait_for_timeout(40)
                continue
            # 5) Globo.
            if s['balloon']:
                bp = to_page(s['balloon']['x'], s['balloon']['y'])
                page.mouse.click(bp['x'], bp['y'])
                page.wait_for_timeout(260)
                continue
            # 6) Disparar al más urgente (cabeza).
            vis = [t for t in ts if t['state'] not in ('sleeping',) and t['head']['y'] > 0]
            if vis:
                vis.sort(key=lambda t: (-(t['prep'] or 0), t['distance']))
                t = vis[0]
                h = t['head']
                x, y = h['x'] + h['w'] / 2, h['y'] + h['h'] / 2
                if t['distance'] > 16 or t['kind'] in ('boss',):
                    bdy = t['body']
                    x, y = bdy['x'] + bdy['w'] / 2, bdy['y'] + bdy['h'] * 0.35
                if time.time() - last_fire > 0.12:
                    pp = to_page(x, y)
                    page.mouse.click(pp['x'], pp['y'])
                    last_fire = time.time()
                page.wait_for_timeout(60)
                continue
            # Sin objetivo: recargar si el cargador no está lleno.
            if s['mag'] < s['magazine'] and s['reserve'] > 0 and not s['reloading']:
                page.keyboard.press('R')
            page.wait_for_timeout(120)

        cover(False)
        if cur_stage:
            stage_times[cur_stage] = round(time.time() - stage_t0, 1)
        s = ev('window.__lastOrder.stats()')
        sv = ev('window.__lastOrder.save()')
        page.screenshot(path=f'{SHOTS}/end.png')
        won = page.locator('.menu.over.won').count() == 1
        print('\n'.join(log))
        print('tiempos por escena (s):', stage_times)
        print('total:', round(time.time() - t_start), 's · reintentos:', retries)
        print('fusil guardado:', sv['unlocks']['rifle'], '· completadas:', sv['completions'])
        print('errores:', errors[:10])
        print('RESULTADO:', 'OK' if won and sv['unlocks']['rifle'] and not errors else 'FALLO')
        b.close()
        sys.exit(0 if won else 1)


main()
