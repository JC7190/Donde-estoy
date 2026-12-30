/* Pruebas de Dónde estoy.   node pruebas/pruebas.js             todas
                             node pruebas/pruebas.js brújula     solo esas
   La posición, la brújula y las direcciones son simuladas. El GPS y la brújula de verdad solo se prueban en el iPhone. */
'use strict';
const fs = require('fs'), path = require('path');
const { prueba, ejecutar, sinDesbordar, assert } = require('./base');
const RAIZ = path.join(__dirname, '..');
const MADRID = { lat: 40.41678, lon: -3.70379 };

// ---------- Móvil simulado ----------
/** Abre la app con un GPS que solo contesta cuando la prueba quiere. cc y osm: respuestas de los dos servicios de direcciones. */
async function abrir({ page, ctx, url }, { cc = () => null, osm = () => null, guardado = {}, antes } = {}) {
  const buscadas = [];
  for (const [re, f] of [[/cartociudad\.es/, () => cc], [/nominatim\.openstreetmap\.org/, () => osm]])
    await ctx.route(re, async r => {
      buscadas.push(r.request().url());
      const x = await f()(r.request().url());
      return x === null ? r.abort('internetdisconnected') : r.fulfill({ json: x, headers: { 'Access-Control-Allow-Origin': '*' } });
    });
  await page.addInitScript(g => {
    for (const k in g) if (localStorage.getItem(k) === null) localStorage.setItem(k, g[k]);
    const e = window.sim = { ok: null, ko: null, activos: 0, compartido: null, copiado: null };
    Object.defineProperty(navigator, 'geolocation', { value: {
      watchPosition(ok, ko) { e.ok = ok; e.ko = ko; e.activos++; return e.activos; }, clearWatch() { e.ok = e.ko = null; } } });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { e.copiado = t; } } });
    e.gps = (lat, lon, acc = 8, edad = 0, alt = 650) => e.ok({ timestamp: Date.now() - edad * 1000, coords: { latitude: lat, longitude: lon, accuracy: acc, altitude: alt } });
    e.fallo = code => e.ko({ code });
    e.rumbo = (h, margen = 10) => { const v = new Event('deviceorientation'); v.webkitCompassHeading = h; v.webkitCompassAccuracy = margen; dispatchEvent(v); };
    // Como el iPhone: hay que pedir permiso y no existe la orientación «absoluta» de Android
    for (const o of [window, Window.prototype]) delete o.ondeviceorientationabsolute;
    window.DeviceOrientationEvent = class extends Event { static async requestPermission() { return e.permiso; } };
    e.permiso = 'granted';
  }, guardado);
  if (antes) await page.addInitScript(antes);
  await page.clock.install({ time: new Date('2026-01-15T10:30:00+01:00') });
  await page.goto(url);
  return buscadas;
}
const gps = (page, ...a) => page.evaluate(a => sim.gps(...a), a);
/** Abre la pestaña de la brújula y la activa, como en el iPhone. */
async function brujula(page) { await page.locator('#tCmp').click(); await page.locator('#cOn').click(); await page.waitForFunction(() => cmpOn); }
const texto = (page, id) => page.locator('#' + id).innerText();
const espera = (page, id, re) => page.waitForFunction(([i, r]) => new RegExp(r).test(document.getElementById(i).textContent), [id, re.source]);
const CC = { address: 'CONCEPCION', tip_via: 'CALLE', portalNumber: '12', postalCode: '45001', poblacion: 'Toledo', muni: 'Toledo', province: 'Toledo' };
const OSM = { display_name: 'x', address: { road: 'Calle Concepción', city: 'Toledo', province: 'Toledo', postcode: '45001' } };

// ---------- Coordenadas ----------
// Valores calculados aparte con pyproj y mgrs, no con la app. La app redondea UTM al metro.
const PUNTOS = [
  ['Madrid', 40.41678, -3.70379, '30T 440 291 E', '4 474 255 N', '30T VK', '40291 74255'],
  ['Toledo', 39.85810, -4.02263, '30S 412 527 E', '4 412 508 N', '30S VK', '12527 12508'],
  ['Las Palmas', 28.12355, -15.43626, '28R 457 155 E', '3 110 966 N', '28R DS', '57154 10965'],
  ['Mahón', 39.88853, 4.26583, '31S 608 228 E', '4 416 152 N', '31S FE', '08227 16152'],
  ['al oeste del cambio de huso', 43, -6.00001, '29T 744 532 E', '4 765 183 N', '29T QH', '44532 65182'],
  ['al este del cambio de huso', 43, -5.99999, '30T 255 468 E', '4 765 183 N', '30T TN', '55467 65182'],
  ['hemisferio sur', -33.92487, 18.42406, '34H 261 878 E', '6 243 186 N', '34H BH', '61877 43185'],
  ['excepción de Noruega', 60.39299, 5.32415, '32V 297 477 E', '6 700 830 N', '32V KN', '97477 00830'],
];
prueba('UTM y MGRS coinciden con los valores de referencia', async p => {
  await abrir(p);
  for (const [n, la, lo, e, nn, sq, mg] of PUNTOS) {
    const r = await p.page.evaluate(([a, b]) => [FORMATS.utm.pair(a, b), FORMATS.mgrs.pair(a, b)], [la, lo]);
    const num = s => +s.replace(/^\d+[A-Z] /, '').replace(/\D/g, '');
    // 1 m de margen: es el redondeo
    assert.strictEqual(r[0][0].slice(0, 3), e.slice(0, 3), n);
    for (const [x, y] of [[r[0][0], e], [r[0][1], nn]]) assert.ok(Math.abs(num(x) - num(y)) <= 1, `${n}: UTM ${x}, debería ser ${y}`);
    assert.strictEqual(r[1][0], sq, n);
    r[1][1].split(' ').forEach((x, i) => assert.ok(Math.abs(x - mg.split(' ')[i]) <= 1, `${n}: MGRS ${r[1][1]}, debería ser ${mg}`));
  }
});
prueba('grados y minutos: norte, sur, este, oeste y sin «60 segundos»', async p => {
  await abrir(p);
  const f = (k, a, b) => p.page.evaluate(([k, a, b]) => FORMATS[k].pair(a, b), [k, a, b]);
  assert.deepStrictEqual(await f('dms', 40.41678, -3.70379), [`40°25'00,4" N`, `3°42'13,6" O`]);
  assert.deepStrictEqual(await f('dms', -33.92487, 18.42406), [`33°55'29,5" S`, `18°25'26,6" E`]);
  assert.deepStrictEqual(await f('dm', 39.85810, -4.02263), [`39° 51,486' N`, `4° 01,358' O`]);
  assert.deepStrictEqual(await f('dms', 39.9999999, -0.9999999), [`40°00'00,0" N`, `1°00'00,0" O`]);
  assert.deepStrictEqual(await f('dm', 39.9999999, -0.9999999), [`40° 00,000' N`, `1° 00,000' O`]);
});
prueba('cambiar de formato se recuerda al volver a abrir', async p => {
  await abrir(p); await gps(p.page, MADRID.lat, MADRID.lon);
  assert.match(await texto(p.page, 'dec'), /40\.41678\s+-3\.70379/);
  await p.page.locator('[data-f=dm]').click();
  assert.match(await texto(p.page, 'dec'), /40° 25,007' N/);
  await p.page.reload(); await gps(p.page, MADRID.lat, MADRID.lon);
  assert.match(await texto(p.page, 'dec'), /40° 25,007' N/);
});

// ---------- GPS ----------
prueba('sin lectura del GPS no enseña ninguna posición, y el 112 está siempre', async p => {
  await abrir(p);
  assert.match(await texto(p.page, 'fix'), /Buscando GPS/);
  assert.doesNotMatch(await texto(p.page, 'dec'), /\d/);
  assert.strictEqual(await p.page.locator('#call').getAttribute('href'), 'tel:112');
  assert.ok(await p.page.locator('#call').isVisible());
  await p.page.locator('#copy').click();
  assert.match(await texto(p.page, 'toast'), /Aún no hay ubicación/);
});
prueba('una lectura antigua se avisa y sale en gris', async p => {
  await abrir(p); await gps(p.page, MADRID.lat, MADRID.lon);
  assert.match(await texto(p.page, 'fix'), /GPS activo/);
  await p.page.clock.runFor(45e3);
  assert.match(await texto(p.page, 'fix'), /Lectura hace 4\d s/);
  assert.match(await p.page.locator('#dec').getAttribute('class'), /stale/);
  assert.match(await p.page.evaluate(() => messageText()), /\(hace 4\d s\)/);
  await gps(p.page, MADRID.lat, MADRID.lon);
  assert.match(await texto(p.page, 'fix'), /GPS activo/);
  assert.doesNotMatch(await p.page.locator('#dec').getAttribute('class'), /stale/);
});
prueba('una lectura que ya llega vieja no sale como «GPS activo»', async p => {
  await abrir(p); await gps(p.page, MADRID.lat, MADRID.lon, 8, 300);
  assert.match(await texto(p.page, 'fix'), /Lectura hace 5 min/);
});
prueba('precisión mala: no se anuncia como GPS activo', async p => {
  await abrir(p); await gps(p.page, MADRID.lat, MADRID.lon, 900);
  assert.match(await texto(p.page, 'fix'), /Precisión baja/);
  assert.strictEqual(await texto(p.page, 'acc'), '±900 m');
});
for (const [cod, re] of [[1, /No hay permiso/], [2, /No se pudo obtener/], [3, /está tardando/]])
  prueba(`GPS con error ${cod}: explica qué pasa y deja reintentar`, async p => {
    await abrir(p); await p.page.evaluate(c => sim.fallo(c), cod);
    assert.match(await texto(p.page, 'notice'), re);
    assert.match(await texto(p.page, 'fix'), /Sin ubicación/);
    await p.page.locator('#retry').click();
    await gps(p.page, MADRID.lat, MADRID.lon);
    assert.ok(await p.page.locator('#notice').isHidden());
  });
prueba('al salir de la app se apaga el GPS y al volver se enciende', async p => {
  await abrir(p); await gps(p.page, MADRID.lat, MADRID.lon);
  const ver = v => p.page.evaluate(v => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); return !!sim.ok; }, v);
  assert.strictEqual(await ver(true), false);
  assert.strictEqual(await ver(false), true);
});

// ---------- Dirección ----------
prueba('dirección: número oficial y nombre con tildes', async p => {
  await abrir(p, { cc: () => CC, osm: () => OSM }); await gps(p.page, 39.85810, -4.02263);
  await espera(p.page, 'addr', /Concepción/);
  assert.strictEqual(await texto(p.page, 'addr'), 'Calle Concepción, 12');
  assert.strictEqual(await texto(p.page, 'addrSub'), '45001 Toledo · Toledo');
});
prueba('dirección sin internet: lo dice, y las coordenadas siguen', async p => {
  await abrir(p); await gps(p.page, MADRID.lat, MADRID.lon);
  await espera(p.page, 'addr', /No se pudo obtener la dirección/);
  assert.match(await texto(p.page, 'dec'), /40\.41678/);
});
prueba('con poca precisión no da calle ni portal', async p => {
  await abrir(p, { cc: () => CC, osm: () => OSM }); await gps(p.page, 39.85810, -4.02263, 800);
  await espera(p.page, 'addr', /Cerca de/);
  assert.doesNotMatch(await texto(p.page, 'addr'), /Concepción|12/);
});
prueba('con precisión de kilómetros no busca dirección', async p => {
  const buscadas = await abrir(p, { cc: () => CC, osm: () => OSM }); await gps(p.page, 39.85810, -4.02263, 9000);
  await espera(p.page, 'addr', /poco precisa/);
  assert.strictEqual(buscadas.length, 0);
});
prueba('al alejarse, la dirección anterior desaparece al momento', async p => {
  await abrir(p, { cc: () => CC, osm: () => OSM }); await gps(p.page, 39.85810, -4.02263);
  await espera(p.page, 'addr', /Concepción/);
  await gps(p.page, 39.85910, -4.02263);     // unos 110 m
  assert.doesNotMatch(await texto(p.page, 'addr'), /Concepción/);
  assert.doesNotMatch(await p.page.evaluate(() => messageText()), /Concepción/);
});
prueba('si te alejas mientras se busca, no se queda la dirección del sitio de antes', async p => {
  let soltar; const espera1 = new Promise(ok => { soltar = ok; });
  await abrir(p, { cc: async () => { await espera1; return CC; }, osm: async () => { await espera1; return OSM; } });
  await gps(p.page, 39.85810, -4.02263);
  await gps(p.page, 39.86810, -4.02263);     // más de 1 km
  soltar();
  await p.page.waitForFunction(() => !geoBusy);
  assert.doesNotMatch(await texto(p.page, 'addr'), /Concepción/);
});

// ---------- Compartir ----------
prueba('el mensaje lleva coordenadas, precisión, enlace y hora', async p => {
  await abrir(p, { guardado: { de_fmt: 'utm' } }); await gps(p.page, MADRID.lat, MADRID.lon);
  await p.page.evaluate(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); });
  await p.page.locator('#share').click();
  await p.page.waitForFunction(() => sim.copiado);
  const t = await p.page.evaluate(() => sim.copiado);
  assert.match(t, /30T 440 291 E 4 474 25\d N \(UTM\) \(±8 m\)/);
  assert.match(t, /^40\.41678, -3\.70379$/m);
  assert.match(t, /https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=40\.41678,-3\.70379/);
  assert.match(t, /Hora de la lectura: 15\/1\/26, 10:30/);
});
prueba('cancelar al compartir no copia nada; si compartir falla, copia', async p => {
  await abrir(p); await gps(p.page, MADRID.lat, MADRID.lon);
  const con = n => p.page.evaluate(async n => { sim.copiado = null; Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { throw new DOMException('x', n); } }); await document.getElementById('share').onclick(); await new Promise(r => queueMicrotask(r)); return sim.copiado; }, n);
  assert.strictEqual(await con('AbortError'), null);
  assert.match(await con('NotAllowedError'), /Mi ubicación/);
});

// ---------- Brújula ----------
prueba('brújula: pasa por el norte por el camino corto', async p => {
  await abrir(p); const { page } = p;
  await brujula(page);
  await page.evaluate(() => sim.rumbo(359)); await page.clock.runFor(100);
  await espera(page, 'cDeg', /359°/);
  const giro = () => page.evaluate(() => shown);
  await page.evaluate(() => sim.rumbo(3));
  for (let i = 0; i < 40; i++) {
    await page.clock.runFor(16);
    const g = await giro();
    assert.ok(g > 358 || g < 4, `la esfera ha pasado por ${g.toFixed(0)}°: ha dado la vuelta entera`);
  }
  assert.strictEqual(await texto(page, 'cDeg'), '3°');
  assert.match(await texto(page, 'cDir'), /Norte/);
});
prueba('brújula: rumbos y nombres', async p => {
  await abrir(p); await brujula(p.page);
  for (const [h, re] of [[90, /E · Este/], [180, /S · Sur/], [270, /O · Oeste/], [225, /SO · Suroeste/], [359.7, /N · Norte/]]) {
    await p.page.evaluate(h => sim.rumbo(h), h); await p.page.clock.runFor(50);
    assert.match(await texto(p.page, 'cDir'), re);
    assert.strictEqual(await texto(p.page, 'cDeg'), `${Math.round(h) % 360}°`);
  }
});
prueba('brújula sin calibrar: no enseña un rumbo falso', async p => {
  await abrir(p); await brujula(p.page);
  await p.page.evaluate(() => sim.rumbo(90)); await p.page.clock.runFor(50);
  await p.page.evaluate(() => sim.rumbo(120, -1)); await p.page.clock.runFor(50);
  assert.doesNotMatch(await texto(p.page, 'cDeg'), /\d/);
  assert.match(await texto(p.page, 'cNote'), /sin calibrar/);
});
prueba('brújula sin permiso: explica cómo darlo y no enseña rumbo', async p => {
  await abrir(p); await p.page.evaluate(() => { sim.permiso = 'denied'; });
  await p.page.locator('#tCmp').click(); await p.page.locator('#cOn').click();
  await espera(p.page, 'cNote', /Sin permiso para la brújula/);
  assert.doesNotMatch(await texto(p.page, 'cDeg'), /\d/);
}, { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1' });
prueba('sin brújula en el aparato: lo dice', async p => {
  await abrir(p); await brujula(p.page); await p.page.clock.runFor(3100);
  assert.match(await texto(p.page, 'cNote'), /no tiene brújula/);
});

// ---------- Mapa sin conexión ----------
// La descarga real son miles de piezas: se cambia la lista por cuatro inventadas
const PIEZAS = () => addEventListener('DOMContentLoaded', () => { window.tileUrls = () => ['a', 'b', 'c', 'd'].map(x => `https://tiles.openfreemap.org/prueba/${x}.pbf`); });
const pieza = r => r.fulfill({ body: Buffer.alloc(2000), headers: { 'Access-Control-Allow-Origin': '*' } });
prueba('descarga del mapa: termina aunque se cambie de pestaña a la mitad', async p => {
  let soltar; const parada = new Promise(ok => { soltar = ok; });
  await p.ctx.route(/tiles\.openfreemap\.org\/prueba/, async r => { await parada; return pieza(r); });
  await abrir(p, { antes: PIEZAS });
  await p.page.locator('#tMap').click(); await p.page.locator('#dlBtn').click();
  await espera(p.page, 'dlState', /Descargando/);
  await p.page.locator('#tLoc').click(); await p.page.locator('#tMap').click();
  assert.match(await texto(p.page, 'dlState'), /Descargando/);
  soltar();
  await espera(p.page, 'dlState', /Guardado en el móvil/);
  await p.page.reload(); await p.page.locator('#tMap').click();
  assert.match(await texto(p.page, 'dlState'), /Guardado en el móvil/);
});
prueba('descarga del mapa con fallos: no se da por buena y se puede continuar', async p => {
  let falla = true;
  await p.ctx.route(/tiles\.openfreemap\.org\/prueba/, r => falla && r.request().url().includes('/c.') ? r.abort('internetdisconnected') : pieza(r));
  await abrir(p, { antes: PIEZAS });
  await p.page.locator('#tMap').click(); await p.page.locator('#dlBtn').click();
  await espera(p.page, 'dlMeta', /Faltan 1 piezas/);
  assert.match(await texto(p.page, 'dlState'), /a medias/);
  assert.strictEqual(await texto(p.page, 'dlBtn'), 'Continuar');
  falla = false;
  await p.page.locator('#dlBtn').click();
  await espera(p.page, 'dlState', /Guardado en el móvil/);
});

prueba('mapa guardado: la tarjeta sale plegada y se abre y se cierra con su botón', async p => {
  await abrir(p, { guardado: { de_tab: 'map', de_mapa: JSON.stringify({ got: true, done: true, bytes: 1e6, date: 1, v: 3, a: 2 }) } });
  const card = p.page.locator('#dlCard'), boton = p.page.locator('#mDl');
  assert.ok(await card.isHidden());
  await boton.click(); assert.ok(await card.isVisible()); assert.ok(await p.page.locator('#dlDel').isVisible());
  await p.page.locator('#tLoc').click(); await p.page.locator('#tMap').click(); assert.ok(await card.isVisible());
  await boton.click(); assert.ok(await card.isHidden());
  await p.page.setViewportSize({ width: 320, height: 568 });
  const [a, b] = await p.page.evaluate(() => [document.getElementById('mDl'), document.querySelector('.tabs')].map(e => e.getBoundingClientRect().toJSON()));
  assert.ok(a.bottom < b.top && a.right <= 320, 'el botón queda tapado');
});
prueba('mapa sin descargar o a medias: la tarjeta sale abierta', async p => {
  await abrir(p, { guardado: { de_tab: 'map', de_mapa: JSON.stringify({ got: true, done: false, bytes: 1e6, v: 3 }) } });
  assert.ok(await p.page.locator('#dlCard').isVisible());
  assert.strictEqual(await texto(p.page, 'dlBtn'), 'Continuar');
});
prueba('descarga que falla con la tarjeta plegada: se abre para decir por qué', async p => {
  let soltar; const parada = new Promise(ok => { soltar = ok; });
  await p.ctx.route(/tiles\.openfreemap\.org\/prueba/, async r => { await parada; return r.abort('internetdisconnected'); });
  await abrir(p, { antes: PIEZAS });
  await p.page.locator('#tMap').click(); await p.page.locator('#dlBtn').click(); await p.page.locator('#mDl').click();
  assert.ok(await p.page.locator('#dlCard').isHidden());
  soltar(); await espera(p.page, 'dlMeta', /Faltan/);
  assert.ok(await p.page.locator('#dlCard').isVisible());
});

// ---------- App ----------
prueba('la esfera no se calcula con 100vh, que en el iPhone instalado sale mal', async () => {
  assert.doesNotMatch(fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8').match(/\.dialbox \{ width[^}]*\}/)[0], /vh/);
});
prueba('Ubicación y Brújula caben sin deslizar en los iPhone, con la barra de hora y la franja de abajo', async p => {
  await abrir(p, { cc: () => CC, osm: () => OSM }); const { page } = p;
  const cdp = await p.ctx.newCDPSession(page);
  await gps(page, 36.60504, -6.22405); await espera(page, 'addr', /Concepción/);
  await page.evaluate(() => { window.lookupAddress = () => {}; showAddress('Calle Espíritu Santo, 34', '11500 El Puerto de Santa María · Cádiz'); });
  // Hueco entre lo último de la página y las pestañas
  const libre = () => page.evaluate(() => { const r = document.querySelector('.radio'); r.style.position = 'static'; scrollTo(0, 0);
    const n = document.querySelector('.tabs').getBoundingClientRect().top - r.getBoundingClientRect().bottom; r.style.position = ''; return Math.round(n); });
  const tamanos = [['SE', 375, 647, 0], ['13 mini', 375, 762, 34], ['14', 390, 797, 34], ['15 y 16', 393, 793, 34], ['16 Pro', 402, 812, 34], ['Plus', 430, 873, 34], ['Pro Max', 440, 894, 34]];
  for (const [n, width, height, bottom] of tamanos) {
    await page.setViewportSize({ width, height }); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom } });
    await page.locator('#tLoc').click();
    for (const f of ['dec', 'dms', 'dm', 'utm', 'mgrs']) { await page.locator(`[data-f=${f}]`).click(); const l = await libre(); if (process.env.VER) console.log(n, f, l); assert.ok(l >= 8, `${n}, ${f}: faltan ${8 - l} px`); }
    await page.locator('#tCmp').click(); await page.evaluate(() => { startCompass(); onHeading(332, 10); });
    // También con el aviso largo de sin calibrar, y al volver a la normalidad. La nota no entra en la franja que se desvanece (40 px)
    for (const margen of [10, -1, 10]) {
      await page.evaluate(m => onHeading(332, m), margen); await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const [nota, esfera, sobra] = await page.evaluate(() => { scrollTo(0, 0); return [document.querySelector('.tabs').getBoundingClientRect().top - document.getElementById('cNote').getBoundingClientRect().bottom, document.getElementById('dialbox').offsetWidth, document.documentElement.scrollHeight - innerHeight]; });
      if (process.env.VER) console.log(n, 'brújula', margen, Math.round(nota), esfera, sobra);
      assert.ok(nota >= 44, `${n}, brújula: la nota se pisa (${Math.round(nota)} px)`); assert.strictEqual(sobra, 0, `${n}, brújula: hay que deslizar`); assert.ok(esfera >= 190);
    }
  }
});
prueba('no se sale de la pantalla en ningún móvil', async p => {
  await abrir(p, { cc: () => CC, osm: () => OSM }); await gps(p.page, 39.85810, -4.02263);
  await espera(p.page, 'addr', /Concepción/);
  for (const f of ['dec', 'dms', 'dm', 'utm', 'mgrs']) { await p.page.locator(`[data-f=${f}]`).click(); await sinDesbordar(p.page, f); }
  for (const t of ['tCmp', 'tMap']) { await p.page.locator('#' + t).click(); await sinDesbordar(p.page, t); }
  await p.page.locator('#tLoc').click(); await p.page.evaluate(() => sim.fallo(1)); await sinDesbordar(p.page, 'Aviso de permiso');
});
prueba('se abre sin conexión con la copia guardada, con el programa del mapa', async ({ page, srv, url }) => {
  await page.goto(url);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; while (!navigator.serviceWorker.controller) await new Promise(r => setTimeout(r, 50)); });
  srv.caido = true;
  await page.reload();
  assert.match(await page.locator('h1').innerText(), /Dónde estoy/);
  assert.ok(await page.evaluate(async () => (await fetch(ML_JS)).ok && (await fetch(ML_CSS)).ok));
}, { serviceWorkers: 'allow', permissions: ['geolocation'] });
prueba('la versión es la misma en index.html y en sw.js, y los archivos que se guardan existen', async () => {
  const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8'), sw = fs.readFileSync(path.join(RAIZ, 'sw.js'), 'utf8');
  assert.strictEqual(html.match(/APP_VER = (\d+)/)[1], sw.match(/CACHE = "donde-estoy-v(\d+)"/)[1], 'APP_VER y CACHE no coinciden');
  for (const f of JSON.parse(sw.match(/const APP = (\[[^\]]*\])/)[1])) assert.ok(fs.existsSync(path.join(RAIZ, f)), `falta ${f}`);
  for (const [, f] of html.matchAll(/url\(([^)]+)\)/g)) assert.ok(sw.includes(`"${f}"`), `${f} no está en la copia sin conexión`);
  assert.ok(sw.includes(`maplibre-gl-${html.match(/ML_VER = "([\d.]+)"/)[1]}.js`), 'sw.js guarda otra versión del programa del mapa');
});

ejecutar({ raiz: RAIZ });
