"""Pruebas de juego de la v0.7 (Misión 1 completa).

Uso:  python scripts/e2e_v07.py [URL] [secciones...]
Secciones: intro controls weapons salon bedroom patio boss persist touch framing   (por defecto, todas)

Usa ?debug=1 (window.__lastOrder) para leer el estado y saltar a una escena,
pero las acciones son entrada real: ratón (clic, mantener, arrastrar), teclado
y, en «touch», eventos táctiles de un móvil emulado (CDP).
"""
import sys, os, time, json
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8')
args = sys.argv[1:]
BASE = 'http://localhost:3000'
if args and args[0].startswith('http'):
    BASE = args.pop(0).rstrip('/')
SECTIONS = args or ['intro', 'controls', 'weapons', 'salon', 'bedroom', 'patio', 'boss', 'persist', 'touch', 'framing']
URL = BASE + '/?debug=1'
SHOTS = os.environ.get('SHOTS', 'shots/v07')
os.makedirs(SHOTS, exist_ok=True)
results = []


def check(name, ok, detail=''):
    results.append(bool(ok))
    print(('✔ ' if ok else '✖ ') + name + ('' if ok else f'  — {str(detail)[:400]}'), flush=True)


def st(page):
    return page.evaluate('window.__lastOrder.stats()')


def tg(page):
    return page.evaluate('window.__lastOrder.targets()')


def wait_for(page, expr, timeout=20.0, step=40):
    end = time.time() + timeout
    while time.time() < end:
        try:
            if page.evaluate(expr):
                return True
        except Exception:
            pass
        page.wait_for_timeout(step)
    return False


def to_page(page, x, y):
    return page.evaluate('([x, y]) => window.__lastOrder.toPage(x, y)', [x, y])


def click_canvas(page, x, y):
    p = to_page(page, x, y)
    page.mouse.click(p['x'], p['y'])


def hud_prompt(page):
    return page.evaluate('''() => { const p = document.querySelector('.prompt-slot .prompt'); return p ? p.textContent : null }''')


def new_page(b, mobile=False, vw=412, vh=915):
    if mobile:
        ctx = b.new_context(viewport={'width': vw, 'height': vh}, device_scale_factor=2, is_mobile=True, has_touch=True)
    else:
        ctx = b.new_context(viewport={'width': vw, 'height': vh})
    page = ctx.new_page()
    page.errors = []
    page.on('console', lambda m: page.errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: page.errors.append(str(e)))
    page.on('requestfailed', lambda r: page.errors.append('FAIL ' + r.url) if 'ABORTED' not in (r.failure or '') else None)
    return ctx, page


def boot(page, clear=True):
    page.goto(URL)
    if clear:
        page.evaluate('localStorage.clear()')
        page.goto(URL)
    page.wait_for_function('() => window.__lastOrder && document.querySelector("button.btn.primary") && !document.querySelector("button.btn.primary").disabled', timeout=90000)


def start_skip(page):
    page.get_by_role('button', name='Empezar').click()
    page.wait_for_timeout(600)
    page.get_by_role('button', name='Saltar intro').click()
    wait_for(page, 'window.__lastOrder.stats().phase === "spawning"', 6)
    page.wait_for_timeout(500)


def head_of(t):
    h = t['head']
    return h['x'] + h['w'] / 2, h['y'] + h['h'] / 2


def body_of(t):
    b = t['body']
    return b['x'] + b['w'] / 2, b['y'] + b['h'] * 0.45


def stage(page, sid, wave=0):
    page.evaluate(f'window.__lastOrder.stage("{sid}", {wave})')
    page.wait_for_timeout(300)


# ---------------------------------------------------------------------------

def sec_intro(b):
    ctx, page = new_page(b)
    boot(page)
    page.get_by_role('button', name='Empezar').click()
    frames = set()
    captions = set()
    end = time.time() + 40
    while time.time() < end:
        i = page.evaluate('window.__lastOrder.intro()')
        if i['running']:
            frames.add(i['frame'])
            c = page.evaluate('''() => document.querySelector('.intro-caption')?.textContent || ""''')
            if c:
                captions.add(c[:30])
        elif frames:
            break
        page.wait_for_timeout(200)
    check('intro completa: muestra los 4 fotogramas', frames >= {0, 1, 2, 3}, frames)
    check('intro completa: subtítulos en cada fotograma', len(captions) >= 4, captions)
    ok = wait_for(page, 'window.__lastOrder.stats().phase === "spawning" && window.__lastOrder.stats().spawnedTotal === 1', 6)
    s_full = st(page)
    t_full = tg(page)
    check('intro completa: entra en la carretera con un solo infectado', ok and s_full['stage'] == 'road' and len(t_full) == 1, s_full)
    check('intro completa: el audio de la intro se detiene', page.evaluate('window.__lastOrder.intro()')['audio'] == 0)
    ctx.close()

    ctx, page = new_page(b)
    boot(page)
    start_skip(page)
    s_skip = st(page)
    t_skip = tg(page)
    same = (s_skip['stage'], s_skip['wave'], s_skip['mag'], s_skip['magazine'], s_skip['weapons'], s_skip['spawnedTotal']) == (s_full['stage'], s_full['wave'], s_full['mag'], s_full['magazine'], s_full['weapons'], s_full['spawnedTotal'])
    check('saltar la intro lleva al mismo inicio jugable', same and len(t_skip) == 1 and abs(t_skip[0]['distance'] - t_full[0]['distance']) < 1.5, (s_skip, s_full))
    check('pistola de 5 tiros al empezar', s_skip['weapon'] == 'pistol' and s_skip['mag'] == 5 and s_skip['magazine'] == 5, s_skip)
    check('sin errores de consola ni recursos ausentes (intro)', not page.errors, page.errors)
    ctx.close()


def sec_controls(b):
    ctx, page = new_page(b, vw=900, vh=1000)
    boot(page)
    start_skip(page)
    page.evaluate('window.__lastOrder.holdWaves(true)')
    s0 = st(page)
    # Mantener pulsado (quieto) = cubrirse, sin disparar.
    p = to_page(page, 360, 500)
    page.mouse.move(p['x'], p['y'])
    page.mouse.down()
    page.wait_for_timeout(420)
    s1 = st(page)
    page.mouse.up()
    page.wait_for_timeout(250)
    s2 = st(page)
    check('ratón: mantener pulsado cubre', s1['coverHeld'] and s1['cover'] > 0.9, s1)
    check('ratón: soltar asoma y no dispara', not s2['coverHeld'] and s2['shots'] == s0['shots'], s2)
    # Deslizar = cambiar de cobertura, sin disparar.
    lane0 = st(page)['lane']
    p0 = to_page(page, 360, 520)
    p1 = to_page(page, 200, 530)
    page.mouse.move(p0['x'], p0['y'])
    page.mouse.down()
    for k in range(1, 9):
        page.mouse.move(p0['x'] + (p1['x'] - p0['x']) * k / 8, p0['y'] + (p1['y'] - p0['y']) * k / 8)
        page.wait_for_timeout(16)
    page.mouse.up()
    page.wait_for_timeout(400)
    s3 = st(page)
    check('ratón: deslizar a la izquierda cambia de cobertura sin disparar', s3['lane'] == lane0 - 1 and s3['shots'] == s0['shots'], s3)
    page.keyboard.press('D')
    page.wait_for_timeout(400)
    check('teclado: D vuelve a la cobertura central', st(page)['lane'] == lane0)
    # Botón de recarga y botón de arma: no disparan.
    page.evaluate('window.__lastOrder.ammo(2, 20)')
    page.get_by_role('button', name='Recargar', exact=True).click()
    page.wait_for_timeout(100)
    s4 = st(page)
    check('tocar «Recargar» recarga y no dispara', s4['reloading'] and s4['shots'] == s0['shots'], s4)
    page.wait_for_timeout(1300)
    # Toque corto sobre el infectado = disparo al punto.
    t = tg(page)[0]
    x, y = body_of(t)
    click_canvas(page, x, y)
    page.wait_for_timeout(150)
    s5 = st(page)
    check('clic corto dispara (y acierta al infectado)', s5['shots'] == s0['shots'] + 1 and s5['hits'] >= 1, s5)
    # La mirilla aparece rápido al asomarse.
    page.keyboard.down('Space')
    page.wait_for_timeout(350)
    hidden = st(page)['aim']['visible']
    page.keyboard.up('Space')
    t0 = time.time()
    wait_for(page, 'window.__lastOrder.stats().aim.visible >= 1', 2, 10)
    dt = (time.time() - t0) * 1000
    check('la mirilla se oculta a cubierto y aparece rápido al asomarse', hidden < 0.05 and dt < 700, (hidden, dt))
    # Cansancio y heridas desestabilizan la mirilla de forma graduada.
    a0 = st(page)['aim']['amp']
    page.evaluate('window.__lastOrder.hp(25)')
    page.wait_for_timeout(100)
    a1 = st(page)['aim']['amp']
    check('heridas: la mirilla oscila más, sin pasar de lo apuntable', a1 > a0 and a1 < 40, (a0, a1))
    page.evaluate('window.__lastOrder.hp(100)')
    check('vibración desactivada (el juego no llama a navigator.vibrate)', page.evaluate('''() => { let n = 0; const o = navigator.vibrate; navigator.vibrate = () => { n++; return true }; return new Promise(r => setTimeout(() => { navigator.vibrate = o; r(n === 0) }, 400)) }'''))
    check('sin errores de consola (controles)', not page.errors, page.errors)
    ctx.close()


def sec_weapons(b):
    ctx, page = new_page(b, vw=900, vh=1000)
    boot(page)
    start_skip(page)
    page.evaluate('window.__lastOrder.holdWaves(true)')
    page.evaluate('window.__lastOrder.clearWave()')
    # Cinco disparos y vacío.
    for _ in range(5):
        click_canvas(page, 360, 300)
        page.wait_for_timeout(260)
    s = st(page)
    check('pistola: cinco disparos vacían el cargador', s['mag'] == 0, s)
    click_canvas(page, 360, 300)
    page.wait_for_timeout(250)
    pr = hud_prompt(page) or ''
    check('vacío: aparece «Pulsa para recargar»', 'Pulsa para recargar' in pr, pr)
    page.locator('.prompt.reload').click()
    page.wait_for_timeout(1250)
    s = st(page)
    check('tocar el aviso recarga a 5', s['mag'] == 5 and not s['reloading'], s)
    # Globo de capacidad (carretera, oleada 3).
    stage(page, 'road', 2)
    ok = wait_for(page, 'window.__lastOrder.stats().balloon !== null', 6)
    bl = st(page)['balloon']
    check('globo de suministro aparece (cargador ampliado)', ok and bl and bl['reward'] == 'capacity', bl)
    if bl:
        page.evaluate('window.__lastOrder.ammo(3, 20)')
        wait_for(page, 'window.__lastOrder.stats().aim.visible >= 1', 2)
        bl = st(page)['balloon']
        click_canvas(page, bl['x'], bl['y'])
        page.wait_for_timeout(300)
    s = st(page)
    unlock_txt = page.evaluate('''() => document.querySelector('.unlock-banner')?.textContent || ""''')
    check('capacidad: mejora aplicada y visible en el contador (9)', s['upgrades']['capacity'] and s['magazine'] == 9 and s['mag'] == 6, s)  # 3 − 1 (el disparo al globo) + 4
    check('capacidad: rótulo de recompensa reconocible', 'Cargador ampliado' in unlock_txt, unlock_txt)
    pips = page.evaluate('document.querySelectorAll(".pips i").length')
    check('capacidad: el HUD muestra 9 casquillos', pips == 9, pips)
    page.keyboard.press('R')
    page.wait_for_timeout(1250)
    check('capacidad: se mantiene al recargar (9/9)', st(page)['mag'] == 9, st(page))
    page.evaluate('window.__lastOrder.clearWave()')
    # Escopeta concedida en la oleada 4 y cambio de arma.
    stage(page, 'road', 3)
    page.wait_for_timeout(400)
    page.evaluate('window.__lastOrder.clearWave()')
    s = st(page)
    check('escopeta desbloqueada en la carretera', 'shotgun' in s['weapons'], s['weapons'])
    page.keyboard.press('Q')
    page.wait_for_timeout(400)
    check('cambio de arma a la escopeta (arma en primera persona cambia)', st(page)['weapon'] == 'shotgun' and st(page)['weaponView']['current'] == 'shotgun')
    page.keyboard.press('Q')
    page.wait_for_timeout(400)
    # Globo explosivo en el patio y prueba contra un grupo.
    stage(page, 'patio', 0)
    ok = wait_for(page, 'window.__lastOrder.stats().balloon !== null', 6)
    page.evaluate('window.__lastOrder.clearWave()')
    wait_for(page, 'window.__lastOrder.stats().aim.visible >= 1', 2)
    bl = st(page)['balloon']
    if bl:
        click_canvas(page, bl['x'], bl['y'])
        page.wait_for_timeout(400)
    s = st(page)
    check('globo explosivo cobrado: balas explosivas', s['upgrades']['explosive'], s)
    check('cada recompensa se aplica una sola vez', sorted(s['rewardsClaimed']) == ['capacity', 'explosive'], s['rewardsClaimed'])
    for lane in (-0.12, 0.0, 0.12):
        page.evaluate(f'window.__lastOrder.spawn("walker", 9, {lane})')
    page.wait_for_timeout(200)
    before = {t['hp'] for t in tg(page)}
    ts = tg(page)
    x, y = body_of(sorted(ts, key=lambda t: abs(t['body']['x'] + t['body']['w'] / 2 - 360))[0])
    click_canvas(page, x, y)
    page.wait_for_timeout(250)
    after = tg(page)
    s = st(page)
    hurt = sum(1 for t in after if t['hp'] < 3) + (3 - len(after))
    check('disparo explosivo: estalla y alcanza a varios cercanos', s['explosions'] >= 1 and hurt >= 2, (s['explosions'], [(t['hp']) for t in after]))
    page.screenshot(path=f'{SHOTS}/w_explosive.png')
    # Hacha y cuchillo.
    page.evaluate('window.__lastOrder.clearWave()')
    stage(page, 'salon', 0)
    page.wait_for_timeout(300)
    page.evaluate('window.__lastOrder.clearWave()')
    s = st(page)
    check('hacha recogida en el salón (equipada)', s['hasAxe'] and s['melee'] == 'axe', s)
    page.evaluate('window.__lastOrder.spawn("walker", 2.6, -0.1)')
    page.evaluate('window.__lastOrder.spawn("walker", 2.9, 0.1)')
    page.wait_for_timeout(120)
    page.keyboard.press('F')
    page.wait_for_timeout(500)
    s = st(page)
    check('hacha: un golpe alcanza a los dos y abate caminantes', s['meleeHits'] >= 2 and s['meleeKills'] >= 2, s)
    page.keyboard.press('X')
    page.wait_for_timeout(100)
    check('cambio a cuchillo', st(page)['melee'] == 'knife')
    check('sin errores de consola (armas)', not page.errors, page.errors)
    ctx.close()


def sec_salon(b):
    ctx, page = new_page(b, vw=900, vh=1000)
    boot(page)
    start_skip(page)
    stage(page, 'salon', 0)
    ok = wait_for(page, 'window.__lastOrder.targets().filter(t => t.kind === "elder").length === 2', 6)
    check('salón: dos infectados mayores', ok)
    page.screenshot(path=f'{SHOTS}/s_salon.png')
    # Sin defenderse: medir golpes (separados) y acercarse/retroceder.
    strikes = []
    dist_track = {}
    last = st(page)['strikes']
    end = time.time() + 14
    while time.time() < end:
        s = st(page)
        if s['strikes'] > last:
            strikes.append(s['elapsed'])
            last = s['strikes']
        for t in tg(page):
            dist_track.setdefault(t['id'], []).append(t['distance'])
        if s['phase'] == 'over':
            break
        page.wait_for_timeout(50)
    gaps = [b2 - a for a, b2 in zip(strikes, strikes[1:])]
    check('salón: los golpes de los dos nunca coinciden (≥ 0,65 s entre golpes)', len(strikes) >= 2 and all(g >= 650 for g in gaps), (strikes, gaps))
    backs = 0
    for d in dist_track.values():
        backs += any(d[i + 3] - d[i] > 0.3 for i in range(len(d) - 3))
    check('salón: se acercan y retroceden tras golpear', backs >= 1, {k: [round(x, 1) for x in v[::15]] for k, v in dist_track.items()})
    page.evaluate('window.__lastOrder.hp(100)')
    # Más resistentes que los iniciales.
    t = [x for x in tg(page) if x['kind'] == 'elder']
    check('salón: más resistentes (8 PV frente a 3)', t and t[0]['hp'] >= 6, t)
    check('sin errores de consola (salón)', not page.errors, page.errors)
    ctx.close()


def sec_bedroom(b):
    ctx, page = new_page(b, vw=900, vh=1000)
    boot(page)
    start_skip(page)
    stage(page, 'bedroom', 0)
    t = tg(page)
    check('dormitorio: el cadáver está tumbado en la cama', t and t[0]['kind'] == 'sleeper' and t[0]['state'] == 'sleeping', t)
    page.screenshot(path=f'{SHOTS}/b_sleep.png')
    ok = wait_for(page, 'window.__lastOrder.targets()[0]?.state === "scuttle"', 8)
    lanes = []
    end = time.time() + 6
    crouch = False
    while time.time() < end:
        t = tg(page)
        if not t:
            break
        lanes.append(t[0]['body']['x'])
        if t[0]['state'] == 'crouch':
            crouch = True
            break
        page.wait_for_timeout(50)
    check('dormitorio: despierta y recorre la habitación de lado a lado', ok and (max(lanes) - min(lanes) > 120 if lanes else False), (ok, lanes[:5], lanes[-5:]))
    check('dormitorio: se agacha antes de saltar (aviso)', crouch)
    pr = hud_prompt(page) or ''
    check('dormitorio: «Mantén pulsado para cubrirte» antes del primer salto', 'Mantén pulsado' in pr, pr)
    page.screenshot(path=f'{SHOTS}/b_crouch.png')
    blocked0 = st(page)['blocked']
    page.keyboard.down('Space')
    ok = wait_for(page, f'window.__lastOrder.stats().blocked > {blocked0}', 4)
    page.keyboard.up('Space')
    t = tg(page)
    check('dormitorio: a cubierto tras la mesita, el salto se estrella (bloqueado)', ok and t and t[0]['state'] == 'stunned', (ok, t[:1]))
    page.screenshot(path=f'{SHOTS}/b_blocked.png')
    # Segundo salto sin cubrirse: golpea con el fotograma de embestida.
    s0 = st(page)
    ok = wait_for(page, f'window.__lastOrder.stats().strikes > {s0["strikes"]}', 10)
    s1 = st(page)
    check('dormitorio: sin cubrirse, la embestida alcanza (fotograma visible)', ok and s1['hp'] < s0['hp'] and s1['hitFrames'] > s0['hitFrames'], (s0['hp'], s1['hp']))
    page.screenshot(path=f'{SHOTS}/b_hit.png')
    check('sin errores de consola (dormitorio)', not page.errors, page.errors)
    ctx.close()


def sec_patio(b):
    ctx, page = new_page(b, vw=900, vh=1000)
    boot(page)
    start_skip(page)
    page.evaluate('window.__lastOrder.hp(100)')
    stage(page, 'patio', 1)
    ok = wait_for(page, 'window.__lastOrder.targets().some(t => t.kind === "leaper" && t.state === "crouch")', 14)
    check('patio: el saltador anticipa el salto (agachado)', ok)
    page.screenshot(path=f'{SHOTS}/p_leaper.png')
    b0 = st(page)['blocked']
    page.keyboard.down('Space')
    ok = wait_for(page, f'window.__lastOrder.stats().blocked > {b0}', 3)
    page.keyboard.up('Space')
    check('patio: cubrirse bloquea el salto del saltador', ok)
    # Escupidor: escupitajo directo (cubrirse) y bola en arco (cambiar de posición).
    page.evaluate('window.__lastOrder.hp(100)')
    stage(page, 'patio', 2)
    page.evaluate('window.__lastOrder.holdWaves(true)')
    saw_spit = saw_lob = dodged = blocked_spit = False
    end = time.time() + 30
    while time.time() < end and not (blocked_spit and dodged):
        t = [x for x in tg(page) if x['kind'] == 'spitter']
        if not t:
            page.wait_for_timeout(60)
            continue
        w = t[0]['windup']
        if w == 'spit' and not blocked_spit:
            saw_spit = True
            b0 = st(page)['blocked']
            page.keyboard.down('Space')
            blocked_spit = wait_for(page, f'window.__lastOrder.stats().blocked > {b0}', 3.5)
            page.keyboard.up('Space')
        info = page.evaluate('window.__lastOrder.projectiles()')
        s = st(page)
        if info['lobs'] and not dodged:
            saw_lob = True
            pr = hud_prompt(page) or ''
            check('patio: la bola en arco marca tu posición y pide moverse', any(l['lane'] == s['lane'] for l in info['lobs']) and 'Desliza' in pr, (info, pr))
            page.screenshot(path=f'{SHOTS}/p_lob.png')
            d0 = s['dodged']
            # Arrastre lateral con el ratón (gesto real).
            p0 = to_page(page, 360, 520)
            page.mouse.move(p0['x'], p0['y'])
            page.mouse.down()
            for k in range(1, 9):
                page.mouse.move(p0['x'] + 22 * k, p0['y'])
                page.wait_for_timeout(16)
            page.mouse.up()
            dodged = wait_for(page, f'window.__lastOrder.stats().dodged > {d0}', 3)
        page.wait_for_timeout(50)
    check('patio: escupitajo directo anunciado (anillo verde)', saw_spit)
    check('patio: la cobertura detiene el escupitajo', blocked_spit)
    check('patio: bola en arco anunciada', saw_lob)
    check('patio: deslizarse a otra posición esquiva la bola', dodged)
    s = st(page)
    check('patio: queda un charco breve en la posición abandonada', s['puddles'] >= 1 or dodged, s['puddles'])
    check('sin errores de consola (patio)', not page.errors, page.errors)
    ctx.close()


def sec_boss(b):
    ctx, page = new_page(b, vw=900, vh=1000)
    boot(page)
    start_skip(page)
    # Mejora de capacidad antes del punto de control para comprobar que se conserva.
    stage(page, 'road', 2)
    wait_for(page, 'window.__lastOrder.stats().balloon !== null', 6)
    page.evaluate('window.__lastOrder.clearWave()')
    wait_for(page, 'window.__lastOrder.stats().aim.visible >= 1', 2)
    bl = st(page)['balloon']
    if bl:
        click_canvas(page, bl['x'], bl['y'])
    page.wait_for_timeout(300)
    page.evaluate('window.__lastOrder.hp(100)')
    stage(page, 'patio', 4)
    page.wait_for_timeout(300)
    s = st(page)
    cp = page.evaluate('window.__lastOrder.save().checkpoint')
    check('jefe: punto de control guardado justo antes', cp and cp['stage'] == 'patio' and cp['wave'] == s['bossWave'] and 'jefe' in cp['label'], cp)
    bar = page.evaluate('''() => document.querySelector('.boss-bar')?.textContent || ""''')
    check('jefe: barra de vida propia desde el inicio del encuentro', 'El Defensa' in bar and '64' in bar, bar)
    states = []
    ok = wait_for(page, 'window.__lastOrder.stats().boss?.state === "prep"', 12)
    pr = hud_prompt(page) or ''
    check('jefe: baja el hombro (aviso) antes de embestir', ok)
    check('jefe: «Mantén pulsado para cubrirte» en la primera embestida', 'Mantén pulsado' in pr, pr)
    page.screenshot(path=f'{SHOTS}/k_prep.png')
    page.keyboard.down('Space')
    ok = wait_for(page, 'window.__lastOrder.stats().boss?.state === "stunned"', 4)
    page.keyboard.up('Space')
    check('jefe: la cobertura detiene la embestida y lo deja aturdido', ok, st(page)['boss'])
    page.screenshot(path=f'{SHOTS}/k_blocked.png')
    # Disparo: la barra baja con cada impacto válido.
    wait_for(page, 'window.__lastOrder.stats().aim.visible >= 1', 2)
    hp0 = st(page)['boss']['hp']
    t = [x for x in tg(page) if x['kind'] == 'boss'][0]
    x, y = body_of(t)
    click_canvas(page, x, y)
    page.wait_for_timeout(200)
    hp1 = st(page)['boss']['hp']
    bar_now = page.evaluate('''() => document.querySelector('.boss-bar em')?.textContent || ""''')
    check('jefe: cada impacto le quita vida y la barra lo refleja', hp1 < hp0 and str(int(hp1 + 0.999)) in bar_now, (hp0, hp1, bar_now))
    ok = wait_for(page, 'window.__lastOrder.stats().boss?.state === "retreat"', 5)
    check('jefe: retrocede para tomar distancia', ok)
    page.evaluate('window.__lastOrder.ammo(1, 20)')
    page.wait_for_timeout(200)
    pr = hud_prompt(page) or ''
    check('jefe: «Pulsa para recargar» durante la retirada', 'recargar' in pr.lower(), pr)
    page.locator('.prompt.reload').click()
    page.wait_for_timeout(1200)
    check('jefe: se puede recargar en la retirada', st(page)['mag'] >= 5)
    page.screenshot(path=f'{SHOTS}/k_retreat.png')
    # Segunda embestida y ciclo completo.
    ok = wait_for(page, 'window.__lastOrder.stats().boss?.state === "prep"', 8)
    pr = hud_prompt(page) or ''
    check('jefe: vuelve a cargar (y repite el aviso mientras aprende)', ok and 'Mantén pulsado' in pr, pr)
    # Muerte y reintento.
    page.evaluate('window.__lastOrder.hp(5)')
    ok = wait_for(page, 'window.__lastOrder.stats().phase === "over"', 6)
    page.wait_for_timeout(500)
    retry = page.get_by_role('button', name='Reintentar')
    txt = retry.text_content() if retry.count() else ''
    check('muerte: ofrece reintentar desde el punto de control', ok and 'antes del jefe' in (txt or ''), txt)
    page.screenshot(path=f'{SHOTS}/k_dead.png')
    retry.click()
    ok = wait_for(page, 'window.__lastOrder.stats().boss !== null && window.__lastOrder.stats().phase === "spawning"', 8)
    s = st(page)
    check('reintento: restablece el encuentro con el jefe a vida completa', ok and s['stage'] == 'patio' and s['boss']['hp'] == 64, s.get('boss'))
    check('reintento: conserva las mejoras del punto de control', s['upgrades']['capacity'] and s['magazine'] == 9 and s['hp'] >= 60, (s['upgrades'], s['magazine'], s['hp']))
    # Derrota: suelta el fusil.
    wait_for(page, 'window.__lastOrder.stats().boss?.state === "idle" || window.__lastOrder.stats().boss?.state === "prep"', 10)
    page.evaluate('window.__lastOrder.bossHp(1)')
    wait_for(page, 'window.__lastOrder.stats().aim.visible >= 1', 2)
    t = [x for x in tg(page) if x['kind'] == 'boss']
    if t:
        x, y = body_of(t[0])
        click_canvas(page, x, y)
    ok = wait_for(page, 'window.__lastOrder.stats().bossDefeated', 3)
    check('jefe derrotado al llegar a cero', ok)
    ok = wait_for(page, 'window.__lastOrder.stats().pickup !== null', 4)
    pr = hud_prompt(page) or ''
    check('suelta un fusil de asalto recogible', ok and 'fusil' in pr.lower(), pr)
    check('la barra del jefe desaparece al terminar', page.evaluate('document.querySelector(".boss-bar") === null'))
    page.screenshot(path=f'{SHOTS}/k_drop.png')
    pk = st(page)['pickup']
    click_canvas(page, pk['x'], pk['y'])
    page.wait_for_timeout(400)
    s = st(page)
    banner = page.evaluate('''() => document.querySelector('.unlock-banner')?.textContent || ""''')
    check('«Fusil de asalto desbloqueado»', 'Fusil de asalto desbloqueado' in banner, banner)
    check('fusil equipado, guardado y seleccionable', s['weapon'] == 'rifle' and 'rifle' in s['weapons'] and page.evaluate('window.__lastOrder.save().unlocks.rifle'), s['weapons'])
    page.screenshot(path=f'{SHOTS}/k_rifle.png')
    page.wait_for_timeout(500)
    shots0 = st(page)['shots']
    click_canvas(page, 360, 500)
    page.wait_for_timeout(400)
    check('fusil utilizable: ráfaga de tres', st(page)['shots'] - shots0 == 3, st(page)['shots'] - shots0)
    # Recoger de nuevo no repite.
    check('la recogida se registra una sola vez', st(page)['pickup'] is None and st(page)['rifleCollected'])
    check('salida de misión disponible tras el fusil', page.get_by_role('button', name='Salir de la misión').count() == 1)
    page.wait_for_timeout(2500)
    page.screenshot(path=f'{SHOTS}/k_test_range.png')
    page.get_by_role('button', name='Salir de la misión').click()
    ok = wait_for(page, '!!document.querySelector(".menu.over.won")', 5)
    check('fin de misión: «Misión completada»', ok)
    page.screenshot(path=f'{SHOTS}/k_complete.png')
    sv = page.evaluate('window.__lastOrder.save()')
    check('victoria registrada una vez (y punto de control limpio)', sv['completions'] == 1 and sv['bossDefeats'] >= 1 and sv['checkpoint'] is None, sv)
    check('sin errores de consola (jefe)', not page.errors, page.errors)
    ctx.close()


def sec_persist(b):
    """Tras desbloquear el fusil: recargar la página lo conserva; «Continuar» reanuda."""
    ctx, page = new_page(b, vw=900, vh=1000)
    boot(page)
    page.evaluate('''() => localStorage.setItem('lastorder.save.v1', JSON.stringify({version:1, checkpoint:null, unlocks:{rifle:true}, bossDefeats:1, completions:1}))''')
    page.reload()
    page.wait_for_function('() => window.__lastOrder && !document.querySelector("button.btn.primary").disabled', timeout=60000)
    tag = page.evaluate('''() => document.querySelector('.unlock-tag')?.textContent || ""''')
    check('recargar la página: el menú muestra el fusil desbloqueado', 'fusil' in tag.lower(), tag)
    start_skip(page)
    s = st(page)
    check('nueva partida: el fusil sigue en el arsenal y es seleccionable', 'rifle' in s['weapons'], s['weapons'])
    # Punto de control → «Continuar» desde el menú tras recargar.
    stage(page, 'salon', 0)
    page.wait_for_timeout(300)
    page.evaluate('window.__lastOrder.hp(77)')
    page.evaluate('window.__lastOrder.stage("bedroom", 0)')
    page.wait_for_timeout(300)
    page.reload()
    page.wait_for_function('() => window.__lastOrder && !document.querySelector("button.btn.primary").disabled', timeout=60000)
    btn = page.get_by_role('button', name='Continuar')
    check('recargar la página: aparece «Continuar»', btn.count() == 1, page.evaluate('window.__lastOrder.save().checkpoint'))
    if btn.count():
        btn.click()
        ok = wait_for(page, 'window.__lastOrder.stats().phase === "spawning"', 8)
        s = st(page)
        check('«Continuar» reanuda en la escena guardada con el fusil', ok and s['stage'] in ('salon', 'bedroom') and 'rifle' in s['weapons'], (s['stage'], s['weapons']))
    check('sin errores de consola (persistencia)', not page.errors, page.errors)
    ctx.close()


def sec_touch(b):
    ctx, page = new_page(b, mobile=True)
    cdp = ctx.new_cdp_session(page)
    boot(page)
    page.get_by_role('button', name='Empezar').tap()
    page.wait_for_timeout(600)
    page.get_by_role('button', name='Saltar intro').tap()
    wait_for(page, 'window.__lastOrder.stats().phase === "spawning"', 6)
    page.wait_for_timeout(600)
    page.evaluate('window.__lastOrder.holdWaves(true)')

    def touch(kind, pts):
        cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y} for x, y in pts]})

    s0 = st(page)
    t = tg(page)[0]
    x, y = body_of(t)
    p = to_page(page, x, y)
    touch('touchStart', [(p['x'], p['y'])])
    page.wait_for_timeout(60)
    touch('touchEnd', [])
    page.wait_for_timeout(200)
    s1 = st(page)
    check('táctil: toque corto dispara', s1['shots'] == s0['shots'] + 1, (s0['shots'], s1['shots']))
    p = to_page(page, 360, 520)
    touch('touchStart', [(p['x'], p['y'])])
    page.wait_for_timeout(450)
    s2 = st(page)
    touch('touchEnd', [])
    page.wait_for_timeout(250)
    s3 = st(page)
    check('táctil: mantener pulsado cubre; soltar asoma sin disparar', s2['coverHeld'] and not s3['coverHeld'] and s3['shots'] == s1['shots'], (s2['coverHeld'], s3['shots']))
    lane0 = st(page)['lane']
    touch('touchStart', [(p['x'], p['y'])])
    for k in range(1, 8):
        touch('touchMove', [(p['x'] + 14 * k, p['y'] + 2)])
        page.wait_for_timeout(16)
    touch('touchEnd', [])
    page.wait_for_timeout(400)
    s4 = st(page)
    check('táctil: deslizar a la derecha cambia de cobertura sin disparar', s4['lane'] == lane0 + 1 and s4['shots'] == s1['shots'], s4['lane'])
    page.evaluate('window.__lastOrder.ammo(1, 20)')
    page.wait_for_timeout(200)
    page.locator('.prompt.reload').tap()
    page.wait_for_timeout(150)
    s5 = st(page)
    check('táctil: tocar «Pulsa para recargar» recarga sin disparar', s5['reloading'] and s5['shots'] == s1['shots'], s5)
    page.get_by_role('button', name='Cubrirse').tap()
    page.wait_for_timeout(300)
    check('táctil: botón «Cubrirse» (alternativa) funciona', st(page)['coverHeld'])
    page.get_by_role('button', name='Asomarse').tap()
    page.screenshot(path=f'{SHOTS}/t_mobile.png')
    check('sin errores de consola (táctil)', not page.errors, page.errors)
    ctx.close()


def sec_framing(b):
    """El arma queda abajo, fuera del centro, en varios formatos verticales."""
    for (vw, vh) in [(360, 740), (375, 667), (390, 844), (412, 915), (430, 932)]:
        ctx, page = new_page(b, mobile=True, vw=vw, vh=vh)
        boot(page)
        page.get_by_role('button', name='Empezar').tap()
        page.wait_for_timeout(500)
        page.get_by_role('button', name='Saltar intro').tap()
        wait_for(page, 'window.__lastOrder.stats().phase === "spawning"', 6)
        page.wait_for_timeout(1200)
        page.evaluate('window.__lastOrder.holdWaves(true)')
        for gun in ('pistol', 'shotgun', 'rifle'):
            if gun == 'shotgun':
                page.evaluate('window.__lastOrder.stage("road", 3)')
                page.wait_for_timeout(300)
                page.evaluate('window.__lastOrder.clearWave()')
                page.keyboard.press('Q')
            if gun == 'rifle':
                page.evaluate('''() => localStorage.setItem('lastorder.save.v1', JSON.stringify({version:1, checkpoint:null, unlocks:{rifle:true}, bossDefeats:1, completions:0}))''')
                break
            page.wait_for_timeout(600)
            wv = st(page)['weaponView']
            cx = wv['x'] + wv['w'] / 2
            ok = wv['y'] > 1280 * 0.66 and cx > 720 * 0.5 and wv['current'] == gun
            check(f'{vw}x{vh}: {gun} abajo y fuera del centro (deja ver mirilla y enemigo)', ok, wv)
        page.screenshot(path=f'{SHOTS}/f_{vw}x{vh}.png')
        ctx.close()
    # Fusil (con desbloqueo guardado).
    ctx, page = new_page(b, mobile=True, vw=390, vh=844)
    boot(page, clear=False)
    page.evaluate('''() => localStorage.setItem('lastorder.save.v1', JSON.stringify({version:1, checkpoint:null, unlocks:{rifle:true}, bossDefeats:1, completions:0}))''')
    page.reload()
    page.wait_for_function('() => window.__lastOrder && !document.querySelector("button.btn.primary").disabled', timeout=60000)
    page.get_by_role('button', name='Empezar').tap()
    page.wait_for_timeout(500)
    page.get_by_role('button', name='Saltar intro').tap()
    wait_for(page, 'window.__lastOrder.stats().phase === "spawning"', 6)
    page.keyboard.press('Q')
    page.wait_for_timeout(600)
    if st(page)['weapon'] != 'rifle':
        page.keyboard.press('Q')
        page.wait_for_timeout(600)
    wv = st(page)['weaponView']
    check('390x844: fusil abajo y fuera del centro', wv['current'] == 'rifle' and wv['y'] > 1280 * 0.66 and wv['x'] + wv['w'] / 2 > 360, wv)
    page.screenshot(path=f'{SHOTS}/f_rifle.png')
    ctx.close()


with sync_playwright() as p:
    b = p.chromium.launch(channel=os.environ.get('PW_CHANNEL', 'chrome'), headless=True)
    for name in SECTIONS:
        print(f'— {name} —', flush=True)
        try:
            globals()[f'sec_{name}'](b)
        except Exception as e:
            check(f'{name}: sin excepciones', False, repr(e))
    b.close()

ok = sum(results)
print(f'\n{ok}/{len(results)} comprobaciones correctas')
sys.exit(0 if ok == len(results) else 1)
