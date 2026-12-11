"""Pruebas de juego de la 0.15: misión opcional «Señal de emergencia» (ambulancia).

Oferta de Vega con «Investigar» / «Continuar ruta», tres escenas (llegada, rescate en el interior,
evacuación con escolta), sanitarios que no reciben disparos, recompensa única, fracaso por caída de
los sanitarios, abandono desde la pausa, retorno a la ruta sin perder lo que se llevaba, Rex durante
la escolta y pantallas de móvil, tablet y PC.

Uso: python scripts/e2e_v15.py http://localhost:3000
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
LO = 'window.__lastOrder'


def check(name, ok, info=''):
    results.append(bool(ok))
    print(('✔ ' if ok else '✖ ') + name + ('' if ok else f'  — {str(info)[:400]}'), flush=True)


def fresh(b, mobile=True, vw=412, vh=915, query='&rex=1'):
    H['URL'] = BASE + '/?debug=1' + query
    ctx, page = H['new_page'](b, mobile=mobile, vw=vw, vh=vh)
    H['boot'](page)
    H['start_skip'](page)
    H['URL'] = BASE + '/?debug=1'
    return ctx, page


def ev(page, js):
    return page.evaluate(js)


def save(page):
    return ev(page, f'{LO}.save()')


def detour(page):
    return ev(page, f'{LO}.detour()')


def accept(page):
    """En la explanada (punto de la oferta), Vega ofrece la ambulancia y se pulsa «Investigar»."""
    ev(page, f'{LO}.holdWaves(true)')
    ev(page, f'{LO}.stage("van", 0)')
    wait_game(page, 200)
    ev(page, f'{LO}.clearWave()')
    ok = ev(page, f'{LO}.offer("ambulancia")')
    wait_for(page, '!!document.querySelector(".mission-offer")', 5)
    return ok


def clear_until(page, expr, timeout=40):
    """Deja correr las oleadas y las despeja al instante hasta que se cumple `expr`."""
    ev(page, f'{LO}.holdWaves(false)')
    return wait_for(page, f'({LO}.clearWave(), {LO}.hp(100), {expr})', timeout, 120)


with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True)

    # ------------------------------------------------------------------ éxito completo
    print('— Ambulancia · aceptar, rescatar, evacuar (móvil vertical)')
    ctx, page = fresh(b)
    ok = accept(page)
    card = page.locator('.mission-offer')
    txt = card.inner_text() if card.count() else ''
    check('Vega: «petición de auxilio… dos sanitarios atrapados»', ok and 'dos sanitarios atrapados' in txt, txt[:200])
    check('botones «Investigar» y «Continuar ruta»', page.get_by_role('button', name='Investigar').count() == 1 and page.get_by_role('button', name='Continuar ruta').count() == 1)
    check('momento seguro: sin enemigos mientras decide', st(page)['alive'] == 0)
    page.screenshot(path=f'{SHOTS}/v15_oferta.png')
    # Estado que no debe perderse.
    ev(page, f'{LO}.coins(37)')
    ev(page, f'{LO}.hp(73)')
    before = st(page)
    coins0 = save(page)['checkpoint']['wallet']['coins'] if save(page).get('checkpoint') else None
    page.get_by_role('button', name='Investigar').click()
    wait_for(page, f'{LO}.detour() && {LO}.detour().stage === "amb-llegada" && {LO}.stats().phase !== "moving"', 15)
    d = detour(page)
    check('escena 1 · llegada (fondo propio)', d and d['stage'] == 'amb-llegada' and d['returnTo'] == 'van', d)
    sv = save(page)
    check('punto de retorno guardado en la ruta (explanada)', sv['checkpoint'] and sv['checkpoint']['stage'] == 'van', sv['checkpoint'] and sv['checkpoint']['stage'])
    check('no se reinicia nada al entrar (salud y munición)', st(page)['hp'] == before['hp'] and st(page)['reserve'] == before['reserve'], (before['hp'], st(page)['hp']))
    page.screenshot(path=f'{SHOTS}/v15_llegada.png')
    ok = clear_until(page, f'{LO}.detour() && {LO}.detour().stage === "amb-rescate"')
    check('despejar la llegada lleva a las puertas traseras', ok, detour(page))
    page.screenshot(path=f'{SHOTS}/v15_puertas.png')
    ok = clear_until(page, f'{LO}.allies().length === 2')
    ev(page, f'{LO}.holdWaves(true)')
    wait_game(page, 300)
    allies = ev(page, f'{LO}.allies()')
    check('al despejar, la vista entra al interior con los dos sanitarios', ok and len(allies) == 2, allies)
    page.screenshot(path=f'{SHOTS}/v15_interior.png')
    shots0 = st(page)['shots']
    for a in allies:
        click_canvas(page, a['x'], a['y'])
        page.wait_for_timeout(250)
    check('tocar a cada sanitario lo rescata (sin disparar)', st(page)['shots'] == shots0, st(page)['shots'] - shots0)
    ok = wait_for(page, f'{LO}.detour() && {LO}.detour().stage === "amb-evacuacion"', 15)
    check('con los dos rescatados, pasa a la evacuación', ok, detour(page))
    ev(page, f'{LO}.holdWaves(false)')
    ok = wait_for(page, f'{LO}.allies().length === 2', 15)
    a0 = ev(page, f'{LO}.allies()')
    check('escolta: dos sanitarios caminando con vida', ok and all(a['hp'] > 0 and a['active'] for a in a0), a0)
    wait_game(page, 1500)
    a1 = ev(page, f'{LO}.allies()')
    check('caminan hacia el punto seguro', a1 and a1[0]['distance'] < a0[0]['distance'], (a0[0]['distance'], a1[0]['distance'] if a1 else None))
    # Tocar a un sanitario no dispara.
    ev(page, f'{LO}.clearWave()')
    shots0 = st(page)['shots']
    a = ev(page, f'{LO}.allies()')[0]
    click_canvas(page, a['x'], a['y'])
    wait_game(page, 200)
    check('tocar a un sanitario en la escolta no dispara', st(page)['shots'] == shots0, st(page)['shots'] - shots0)
    page.screenshot(path=f'{SHOTS}/v15_evacuacion.png')
    # Un infectado encima: se para y pierde vida.
    a = ev(page, f'{LO}.allies()')[0]
    lane = (a['lane'] - 0.05) / 0.6
    ev(page, f'{LO}.spawn("walker", {a["distance"] + 0.3}, {lane})')
    hit = wait_for(page, f'{LO}.allies()[0] && {LO}.allies()[0].hp < {a["hp"]}', 10)
    a2 = ev(page, f'{LO}.allies()')[0]
    check('un infectado que lo alcanza lo para y le quita vida', hit, a2)
    rx = ev(page, f'{LO}.rex()')
    check('Rex sigue sus reglas (sin ataques gratis por la escolta)', rx['interventions'] <= 1, rx)
    ev(page, f'{LO}.clearWave()')
    ev(page, f'{LO}.escort({{arrive: true}})')
    ok = wait_for(page, f'!{LO}.detour()', 20)
    wait_for(page, f'{LO}.stats().stage === "van"', 15)
    wait_game(page, 600)
    sv = save(page)
    m = sv['missions'].get('ambulancia', {})
    check('llegan: misión completada y recompensa cobrada', ok and m.get('status') == 'completed' and m.get('rewarded') is True, m)
    check('vuelve a la explanada (punto de continuación)', st(page)['stage'] == 'van', st(page)['stage'])
    coins_now = sv['checkpoint']['wallet']['coins']
    check('recompensa moderada sumada a las monedas que tenía', coins_now >= 37 + 60, coins_now)
    check('el diario guarda lo que contaron', 'ambulancia' in sv['lore'], sv['lore'])
    check('no se vuelve a ofrecer (identificador persistente)', ev(page, f'{LO}.offer("ambulancia")') is False)
    check('sin errores de consola', not page.errors, page.errors[:3])
    ctx.close()

    # ------------------------------------------------------------------ fracaso
    print('— Ambulancia · caen los sanitarios')
    ctx, page = fresh(b)
    accept(page)
    ev(page, f'{LO}.hp(81)')
    page.get_by_role('button', name='Investigar').click()
    wait_game(page, 400)
    clear_until(page, f'{LO}.detour() && {LO}.detour().stage === "amb-rescate"')
    clear_until(page, f'{LO}.allies().length === 2')
    ev(page, f'{LO}.holdWaves(true)')
    ev(page, f'{LO}.collectObjectives()')
    wait_for(page, f'{LO}.detour() && {LO}.detour().stage === "amb-evacuacion"', 15)
    ev(page, f'{LO}.holdWaves(false)')
    wait_for(page, f'{LO}.allies().length === 2', 15)
    ev(page, f'{LO}.hp(81)')
    ev(page, f'{LO}.escort({{hp: 1}})')
    a = ev(page, f'{LO}.allies()')[0]
    ev(page, f'{LO}.spawn("walker", {a["distance"] + 0.2}, {(a["lane"] - 0.05) / 0.6})')
    ok = wait_for(page, f'!{LO}.detour()', 15)
    notice = wait_for(page, '!!document.body.innerText.match(/Misión fallida/i)', 5)
    wait_for(page, f'{LO}.stats().stage === "van"', 15)
    wait_game(page, 500)
    sv = save(page)
    m = sv['missions'].get('ambulancia', {})
    check('misión fallida sin morir; vuelta a la ruta', ok and m.get('status') == 'failed' and st(page)['stage'] == 'van' and st(page)['phase'] != 'over', (m, st(page)['stage'], st(page)['phase']))
    check('sin recompensa y con la salud que llevaba', not m.get('rewarded') and st(page)['hp'] >= 60, (m, st(page)['hp']))
    check('aviso de misión fallida', notice)
    check('sin errores de consola', not page.errors, page.errors[:3])
    ctx.close()

    # ------------------------------------------------------------------ abandono
    print('— Ambulancia · abandonar desde la pausa')
    ctx, page = fresh(b)
    accept(page)
    page.get_by_role('button', name='Investigar').click()
    wait_game(page, 400)
    page.keyboard.press('Escape')
    wait_for(page, '!!document.querySelector(".options")', 5)
    btn = page.get_by_role('button', name='Abandonar misión')
    check('«Abandonar misión» en la pausa durante el desvío', btn.count() == 1)
    btn.click()
    ok = wait_for(page, f'!{LO}.detour() && {LO}.stats().stage === "van"', 15)
    m = save(page)['missions'].get('ambulancia', {})
    check('abandonar: fallida, sin recompensa, de vuelta en la ruta', ok and m.get('status') == 'failed' and not m.get('rewarded'), m)
    page.keyboard.press('Escape')
    wait_for(page, '!!document.querySelector(".options")', 5)
    check('fuera del desvío no aparece «Abandonar misión»', page.get_by_role('button', name='Abandonar misión').count() == 0)
    page.get_by_role('button', name='Reanudar').click()
    check('sin errores de consola', not page.errors, page.errors[:3])
    ctx.close()

    # ------------------------------------------------------------------ recarga a mitad
    print('— Ambulancia · recargar la página a mitad de la misión')
    ctx, page = fresh(b)
    accept(page)
    page.get_by_role('button', name='Investigar').click()
    wait_game(page, 400)
    page.reload()
    cont = page.get_by_role('button', name='Continuar')
    try:
        cont.first.wait_for(timeout=90000)
    except Exception:
        pass
    check('tras recargar se ofrece continuar', cont.count() >= 1)
    if cont.count():
        cont.first.click()
        wait_for(page, f'{LO}.stats() && {LO}.stats().phase !== "idle"', 20)
        wait_game(page, 600)
    m = save(page)['missions'].get('ambulancia', {})
    check('se reanuda en la ruta (la misión interrumpida cuenta como fallida)', st(page)['stage'] == 'van' and m.get('status') == 'failed', (st(page)['stage'], m))
    check('sin errores de consola', not page.errors, page.errors[:3])
    ctx.close()

    # ------------------------------------------------------------------ pantallas
    print('— Ambulancia · interior y escolta en tablet y PC')
    for name, mobile, vw, vh in (('tablet 820×1180', True, 820, 1180), ('PC 1920×1080', False, 1920, 1080)):
        ctx, page = fresh(b, mobile=mobile, vw=vw, vh=vh)
        accept(page)
        page.get_by_role('button', name='Investigar').click()
        wait_game(page, 400)
        clear_until(page, f'{LO}.detour() && {LO}.detour().stage === "amb-rescate"')
        clear_until(page, f'{LO}.allies().length === 2')
        ev(page, f'{LO}.holdWaves(true)')
        wait_game(page, 300)
        a = ev(page, f'{LO}.allies()')[0]
        shots0 = st(page)['shots']
        click_canvas(page, a['x'], a['y'])
        page.wait_for_timeout(300)
        n = len([x for x in ev(page, f'{LO}.allies()') if x['active']])
        check(f'{name}: el toque o clic rescata al sanitario correcto', n == 1 and st(page)['shots'] == shots0, n)
        page.screenshot(path=f'{SHOTS}/v15_interior_{vw}x{vh}.png')
        check(f'{name}: sin errores de consola', not page.errors, page.errors[:3])
        ctx.close()

    b.close()

print(f'\n{sum(results)}/{len(results)} comprobaciones superadas')
sys.exit(0 if all(results) else 1)
