# Dónde estoy

App web (PWA) de emergencias para iPhone: coordenadas, dirección, brújula y mapa sin conexión.
Se publica con GitHub Pages desde `main`. Archivos principales: `index.html` (toda la app) y `sw.js` (copia sin conexión).
`maplibre-gl-*` es el programa del mapa (librería externa, no se edita); si cambia de versión, cambiar el nombre en los dos archivos.

## Cómo trabajar

- **Responder siempre en español**, también los mensajes de commit y las peticiones de cambios (pull requests).
- **Revisar exhaustivamente.** No basta con leer el código y ver que el cálculo es correcto: hay que pensar y probar
  qué pasa en los casos límite y cómo se ve en pantalla. Por ejemplo:
  - Ángulos que pasan por el norte (359° → 0°), sobre todo si hay animaciones o transiciones CSS.
  - Cambiar de pestaña a mitad de algo (descarga, brújula, mapa) y volver.
  - Sin internet, sin GPS, GPS quieto (el iPhone casi no da lecturas nuevas), lecturas antiguas.
  - Salir de la app y volver, cerrar y abrir, primera vez y siguientes.
  - Permisos denegados (ubicación, brújula) y funciones no disponibles (compartir, portapapeles).
- `node pruebas/pruebas.js` abre la app en un navegador con el GPS, la brújula y las direcciones simulados, y dice qué falla.
  Tiene que pasar antes de publicar. Si cambias algo que no cubre, añade su prueba en `pruebas/pruebas.js`.
  Decir con claridad lo que no se puede probar aquí (GPS real, brújula real, iPhone).
- Si la app pasa a usar archivos nuevos (letras, fondos, imágenes), añádelos a la lista `APP` de `sw.js`: si no, faltan sin conexión.
- Es una app de emergencias: un dato antiguo o falso (posición, dirección) es peor que no mostrar nada.

## Versión

Cada vez que se publiquen cambios hay que subir **a la vez** `APP_VER` en `index.html` y `CACHE` en `sw.js`
(mismo número). La versión se ve abajo a la derecha en Ubicación y Brújula.

## Dónde se trabaja

GitHub es la única casa del proyecto, siempre en la rama `main`; lo que haya en los ordenadores son copias. Javi cambia
entre móvil, torre y Mac, y se pierde si algo queda sin subir o en otra rama.

- Al empezar: trae lo último de `main`. Si la copia tiene cambios sin subir, enséñaselos antes de tocar nada.
- Al terminar, con las pruebas pasadas: únelo a `main`, súbelo y comprueba que está en GitHub.
  Javi da permiso explícito y permanente para subir a `main` desde cualquier sesión, también en la nube, aunque la sesión
  venga con su propia rama `claude/…`. No hace falta pedírselo cada vez.
- Excepción: subir a `main` publica la app. Si cambia el aspecto, súbelo antes a otra rama, enséñale capturas en claro y
  en oscuro y espera su visto bueno.
- `.githooks/pre-push` pasa las pruebas al subir a `main` y para la subida si fallan. No lo saltes con `--no-verify`.
- Si queda a medias o espera su visto bueno: súbelo a una rama y dile cuál es y qué falta.
