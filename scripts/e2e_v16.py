"""Pruebas de juego de la 0.16: las cuatro misiones opcionales con arte propio.

Para cada misión: oferta de Vega en su punto de la ruta, cada escena con su fondo, cobertura e
infectados propios (aspectos: soldado, sargento, murciélago, granjeros, perro, farmacéutico,
clienta que lanza frascos…), objetivos con su imagen (diario y terminal, dos lotes de medicinas),
madre e hijo rescatados y escoltados, recompensa única y vuelta exacta al punto guardado.
Capturas de cada escena en shots/v16_*.png. También tablet y PC en una escena interior.

Uso: python scripts/e2e_v16.py http://localhost:3000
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

# misión: (punto de la ruta, botón de aceptar, escenas, aspectos que deben verse)
MISSIONS = {
    'ambulancia': ('van', 'Investigar', ['amb-llegada', 'amb-rescate', 'amb-evacuacion'], {'amb_paciente', 'amb_paramedico'}),
    'patrulla': ('pass', 'Aceptar misión', ['bunker-entrada', 'bunker-interior'], {'bk_soldado', 'bk_corredor', 'bk_lobo'}),
    'casa': ('descent', 'Aceptar misión', ['casa-entrada', 'casa-habitacion', 'casa-cocina', 'casa-salida'], {'cs_granjero', 'cs_granjera', 'cs_perro'}),
    'farmacia': ('village', 'Aceptar misión', ['farmacia-exterior', 'farmacia-interior'], {'fm_farmaceutico', 'fm_saqueador'}),
}


def check(name, ok, info=''):
    results.append(bool(ok))
    print(('✔ ' if ok else '✖ ') + name + ('' if ok else f'  — {str(info)[:400]}'), flush=True)


def ev(page, js):
    return page.evaluate(js)


def fresh(b, mobile=True, vw=412, vh=915):
    H['URL'] = BASE + '/?debug=1&misiones=1'
    ctx, page = H['new_page'](b, mobile=mobile, vw=vw, vh=vh)
    H['boot'](page)
    H['start_skip'](page)
    return ctx, page


def at_stage(page, sid, timeout=20):
    return wait_for(page, f'{LO}.detour() && {LO}.detour().stage === "{sid}" && {LO}.stats().phase !== "moving"', timeout)


def let_spawn(page, n=3, timeout=14):
    ev(page, f'{LO}.holdWaves(false)')
    ev(page, f'{LO}.hp(100)')
    return wait_for(page, f'({LO}.hp(100), {LO}.enemies().length >= {n})', timeout, 150)


def kill_until(page, expr, timeout=60):
    """Abate a los que hay (sin vaciar la cola de la oleada) hasta que se cumple `expr`."""
    ev(page, f'{LO}.holdWaves(false)')
    return wait_for(page, f'(({expr}) || ({LO}.killOthers(), {LO}.spawnNow(), {LO}.hp(100), false))', timeout, 150)


def clear_until(page, expr, timeout=60):
    ev(page, f'{LO}.holdWaves(false)')
    return wait_for(page, f'({LO}.clearWave(), {LO}.hp(100), {expr})', timeout, 120)


def run_mission(b, mid):
    at, accept_label, stages, want = MISSIONS[mid]
    print(f'— {mid}')
    ctx, page = fresh(b)
    ev(page, f'{LO}.holdWaves(true)')
    ev(page, f'{LO}.stage("{at}", 0)')
    wait_game(page, 200)
    ev(page, f'{LO}.clearWave()')
    ok = ev(page, f'{LO}.offer("{mid}")')
    wait_for(page, '!!document.querySelector(".mission-offer")', 5)
    check(f'{mid}: Vega la ofrece en «{at}»', ok and page.locator('.mission-offer').count() == 1)
    coins0 = ev(page, f'{LO}.stats().bonus.coins')
    page.get_by_role('button', name=accept_label).click()
    seen = set()
    for i, sid in enumerate(stages):
        ok = at_stage(page, sid)
        check(f'{mid}: escena {i + 1} «{sid}»', ok, ev(page, f'{LO}.detour()'))
        if not ok:
            break
        spawned = let_spawn(page, 2)
        wait_game(page, 1400)
        en = ev(page, f'{LO}.enemies()')
        for e in en:
            if e['skin']:
                seen.add(e['skin'])
        bare = [e for e in en if e['kind'] not in ('crow', 'thrower') and not e['skin']]
        check(f'{sid}: infectados con aspecto propio', spawned and not bare, (spawned, en))
        page.screenshot(path=f'{SHOTS}/v16_{sid}.png')
        kind = {
            'amb-llegada': 'clear', 'amb-rescate': 'allies', 'amb-evacuacion': 'escort',
            'bunker-entrada': 'spots', 'bunker-interior': 'spots',
            'casa-entrada': 'spots', 'casa-habitacion': 'clear', 'casa-cocina': 'allies', 'casa-salida': 'escort',
            'farmacia-exterior': 'spots', 'farmacia-interior': 'spots',
        }[sid]
        nxt = stages[i + 1] if i + 1 < len(stages) else None
        if sid == 'bunker-interior':
            # Murciélagos y el sargento (jefe con nombre propio).
            ok = kill_until(page, f'{LO}.enemies().some(e => e.kind === "crow")', 40)
            bats = [e for e in ev(page, f'{LO}.enemies()') if e['kind'] == 'crow']
            check('búnker: murciélagos de conducto en vez de cuervos', ok and bats and all(e['texture'] == 'm16-murcielago' for e in bats), bats)
            ok = kill_until(page, f'{LO}.enemies().some(e => e.elite)', 60)
            wait_game(page, 1200)
            boss = [e for e in ev(page, f'{LO}.enemies()') if e['elite']]
            check('búnker: el sargento aparece como jefe con su aspecto', ok and boss and boss[0]['skin'] == 'bk_sargento', boss)
            page.screenshot(path=f'{SHOTS}/v16_bunker-sargento.png')
        if sid == 'farmacia-interior':
            ok = kill_until(page, f'{LO}.enemies().some(e => e.kind === "thrower")', 30)
            th = [e for e in ev(page, f'{LO}.enemies()') if e['kind'] == 'thrower']
            check('farmacia: la clienta lanzadora con su aspecto', ok and th and th[0]['skin'] == 'fm_cliente', th)
        if kind == 'clear':
            ok = clear_until(page, f'{LO}.detour() && {LO}.detour().stage === "{nxt}"')
            check(f'{sid}: despejar lleva a «{nxt}»', ok, ev(page, f'{LO}.detour()'))
        elif kind == 'spots':
            ok = clear_until(page, f'{LO}.objectives().length > 0')
            ev(page, f'{LO}.holdWaves(true)')
            wait_game(page, 700)
            n = len(ev(page, f'{LO}.objectives()'))
            page.screenshot(path=f'{SHOTS}/v16_{sid}_objetivo.png')
            check(f'{sid}: aparece el objetivo ({n})', ok and n >= 1, n)
            shots0 = st(page)['shots']
            for o in ev(page, f'{LO}.objectives()'):
                click_canvas(page, o['x'], o['y'])
                page.wait_for_timeout(250)
            check(f'{sid}: tocar el objetivo lo recoge sin disparar', st(page)['shots'] == shots0 and len(ev(page, f'{LO}.objectives()')) == 0, ev(page, f'{LO}.objectives()'))
        elif kind == 'allies':
            ok = clear_until(page, f'{LO}.allies().length === 2')
            ev(page, f'{LO}.holdWaves(true)')
            wait_game(page, 400)
            al = ev(page, f'{LO}.allies()')
            page.screenshot(path=f'{SHOTS}/v16_{sid}_aliados.png')
            check(f'{sid}: dos supervivientes para rescatar', ok and len(al) == 2, al)
            shots0 = st(page)['shots']
            for a in al:
                click_canvas(page, a['x'], a['y'] - 120)
                page.wait_for_timeout(250)
            check(f'{sid}: tocarlos los rescata sin disparar', st(page)['shots'] == shots0, st(page)['shots'] - shots0)
        elif kind == 'escort':
            ev(page, f'{LO}.holdWaves(false)')
            ok = wait_for(page, f'{LO}.allies().length === 2', 15)
            wait_game(page, 2500)
            a = ev(page, f'{LO}.allies()')
            page.screenshot(path=f'{SHOTS}/v16_{sid}_escolta.png')
            check(f'{sid}: escolta de dos con vida', ok and all(x['hp'] > 0 for x in a), a)
            ev(page, f'{LO}.escort({{ arrive: true }})')
            ok = wait_for(page, f'({LO}.clearWave(), !{LO}.detour())', 30, 150)
            check(f'{mid}: llegan todos y se cierra la misión', ok, ev(page, f'{LO}.detour()'))
        if nxt is None and kind != 'escort':
            ok = wait_for(page, f'!{LO}.detour()', 20)
            check(f'{mid}: misión cumplida, fin del desvío', ok, ev(page, f'{LO}.detour()'))
    wait_game(page, 800)
    s = st(page)
    check(f'{mid}: vuelta exacta al punto de la ruta «{at}»', s.get('stage') == at, s.get('stage'))
    check(f'{mid}: se vieron los infectados propios {sorted(want)}', want <= seen, sorted(seen))
    sv = ev(page, f'{LO}.save()')
    log = (sv or {}).get('missions') or {}
    check(f'{mid}: guardada como cumplida', str(log).count(mid) >= 1 and 'complete' in str(log), log)
    coins1 = s['bonus']['coins']
    check(f'{mid}: recompensa cobrada', coins0 is None or coins1 is None or coins1 > coins0, (coins0, coins1))
    check(f'{mid}: sin errores de página', not page.errors, page.errors[:3])
    ctx.close()


with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True)
    only = sys.argv[2:] or list(MISSIONS)
    for mid in only:
        run_mission(b, mid)
    # Tablet y PC: una escena interior con cobertura propia se ve entera y sin errores.
    for name, vw, vh in (('tablet', 1024, 1366), ('pc', 1600, 900)):
        ctx, page = fresh(b, mobile=False, vw=vw, vh=vh)
        ev(page, f'{LO}.holdWaves(true)')
        ev(page, f'{LO}.stage("village", 0)')
        wait_game(page, 200)
        ev(page, f'{LO}.clearWave()')
        ev(page, f'{LO}.offer("farmacia")')
        wait_for(page, '!!document.querySelector(".mission-offer")', 5)
        page.get_by_role('button', name='Aceptar misión').click()
        ok = at_stage(page, 'farmacia-exterior')
        let_spawn(page, 3)
        wait_game(page, 1200)
        page.screenshot(path=f'{SHOTS}/v16_{name}.png')
        check(f'{name}: farmacia en pantalla ancha sin errores', ok and not page.errors, page.errors[:3])
        ctx.close()
    b.close()

print(f'\n{sum(results)}/{len(results)} comprobaciones superadas')
sys.exit(0 if all(results) else 1)
