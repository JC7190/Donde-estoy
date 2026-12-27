/* Motor de las pruebas: abre la app en un navegador de verdad, sin internet y con datos simulados.
   Es el mismo archivo en todos los proyectos. Las pruebas de esta app están en pruebas.js. */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { execSync } = require('child_process');

function navegador() {
  const sitios = ['playwright'];
  try { sitios.push(path.join(execSync('npm root -g', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(), 'playwright')); } catch { /* sin npm */ }
  for (const s of sitios) try { return require(s).chromium; } catch { /* se prueba el siguiente */ }
  console.error('Falta Playwright. Se instala una vez: npm install -g playwright && npx playwright install chromium');
  process.exit(2);
}

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

// Servidor de los archivos de la app, solo para este ordenador. srv.caido = true hace de «sin conexión»
function servir(raiz) {
  const srv = http.createServer((q, r) => {
    if (srv.caido) return q.socket.destroy();
    const p = path.normalize(decodeURIComponent(q.url.split('?')[0])), f = path.join(raiz, p.endsWith('/') ? p + 'index.html' : p);
    fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' }); r.end(e ? '' : b); });
  });
  return new Promise(ok => srv.listen(0, '127.0.0.1', () => { srv.url = `http://localhost:${srv.address().port}/`; ok(srv); }));
}

const casos = [];
/** Apunta una prueba. op: opciones del navegador (pantalla, permisos…). f recibe { page, ctx, srv, url }. */
function prueba(nombre, f, op = {}) { casos.push({ nombre, f, op }); }

/** Ejecuta las pruebas. En pantalla salen solo los fallos y el total. Con un texto detrás, solo las que lo contengan. */
async function ejecutar({ raiz, servidor = servir }) {
  const filtro = (process.argv[2] || '').toLowerCase(), lista = casos.filter(c => c.nombre.toLowerCase().includes(filtro));
  if (!lista.length) { console.error('Ninguna prueba se llama así.'); process.exit(2); }
  const chromium = navegador(), srv = await servidor(raiz), nav = await chromium.launch();
  let mal = 0;
  for (const { nombre, f, op } of lista) {
    const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block', ...op });
    ctx.setDefaultTimeout(5000);
    // Nada sale a internet: lo que la prueba no simule falla, como sin cobertura
    await ctx.route(u => !['localhost', '127.0.0.1'].includes(u.hostname), r => r.abort('internetdisconnected'));
    const page = await ctx.newPage(), errores = [];
    page.on('pageerror', e => errores.push(e.message));
    srv.caido = false;
    let t;
    try {
      await Promise.race([f({ page, ctx, srv, url: srv.url }), new Promise((_, ko) => { t = setTimeout(() => ko(new Error('ha tardado más de 20 s')), 20e3); })]);
      assert.deepStrictEqual(errores, [], 'La página ha dado errores de JavaScript');
    } catch (e) {
      mal++;
      console.log(`FALLA  ${nombre}\n       ${String(e.message).split('\n').slice(0, 12).join('\n       ')}`);
    }
    clearTimeout(t);
    await ctx.close();
  }
  await nav.close();
  console.log(mal ? `\n${mal} de ${lista.length} pruebas fallan.` : `Bien: ${lista.length} pruebas.`);
  process.exit(mal ? 1 : 0);   // sin esto, una prueba que se quede esperando no dejaría terminar
}

/** Nada se sale por los lados en móviles de 320 a 430 px, en claro y en oscuro. menos: lo que se desliza a lo ancho a propósito. */
async function sinDesbordar(page, estado = '', menos = '.no-hay') {
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    for (const width of [320, 375, 390, 430]) {
      await page.setViewportSize({ width, height: 700 });
      const fuera = await page.evaluate(menos => {
        const l = [...document.body.querySelectorAll('*')].filter(e => !e.parentElement.closest('svg') && !e.closest(menos) && e.getBoundingClientRect().right > innerWidth + 1 && e.checkVisibility({ visibilityProperty: true }));
        if (document.documentElement.scrollWidth > innerWidth) l.push(document.documentElement);
        return l.slice(0, 3).map(e => `<${e.tagName.toLowerCase()} id="${e.id}" class="${e.getAttribute('class') || ''}">`);
      }, menos);
      assert.deepStrictEqual(fuera, [], `${estado} a ${width} px (${colorScheme}): se sale por la derecha`);
    }
  }
}

module.exports = { prueba, ejecutar, sinDesbordar, servir, assert };
