# CLAUDE.md — Finanzas App

App de finanzas personales: web app de **Google Apps Script** con los datos en una
**hoja de Google Sheets**. El usuario habla español (Colombia/Chile): responde en
español, sencillo y sin jerga técnica.

## Arquitectura

- **Servidor (Apps Script, `.js`)**: `Code.js` (doGet, `include()`, constantes como
  `SPREADSHEET_ID` y `TZ`), `srv-*.js` (datos, saldos, movimientos, cuentas, CDT,
  categorías, config, libro), `util-hoja.js`. `srv-estructura.js` agrega a la hoja las
  columnas que falten, sin tocar lo que ya hay, y `srv-revision.js` completa las filas
  escritas a mano y avisa de las que no se entienden.
- **La hoja**: columnas, reglas y cómo editarla a mano o con la API, en `docs/HOJA.md`.
  Léelo antes de tocar una hoja.
- **Cliente (`.html`)**: `index.html` hace `include()` de `estilos-*.html` (CSS) y
  `app-*.html` (JS). No hay bundler ni npm. Las llamadas al servidor van por
  `google.script.run`.
  - `estilos-tokens.html`: el diseño se llama "Libreta": gris azulado suave, tinta y un índigo que
    solo se usa en lo que se toca. El verde es solo para plata que entra. El oscuro va
    en `html[data-tema="oscuro"]`. La fuente es Hanken Grotesk.
  - `app-core.html`: helpers (`nodo`, `icono`, `pintarEn`, dinero, modales), llamadas al
    servidor, cola sin conexión, `leerPref`/`guardarPref`, `ICONOS_CAT`, `evaluarMonto`.
  - `app-graficas.html`: `graficaLinea` y `graficaBarras`, en SVG propio. No hay
    librería de gráficas; todas comparten ejes, tooltip y teclado.
  - `app-arranque.html`: navegación (`irA`, `seguirHash`: `#banco/X`, `#cuenta/X`,
    `#registrar`, `#ajustes/grupo`) y el registro lateral en PC (desde 1200px).
  - `app-registrar.html`, `app-panel.html` (Inicio), `app-historial.html`
    (Movimientos), `app-evolucion.html` (Análisis), `app-cuentas.html` (detalle,
    cuadrar, CDT), `app-ajustes.html`. Ahí están `VERSION` y `NOVEDADES`: súbelos en
    cada cambio visible.
- **Multiusuario**: `appsscript.json` tiene `executeAs: USER_ACCESSING` y
  `access: ANYONE`. Cada persona entra con su cuenta de Google. `srv-libro.js`
  guarda el ID de su hoja en UserProperties:
  - el dueño usa la hoja vinculada al script;
  - cualquier otra persona recibe una hoja nueva en su Drive (`crearLibroNuevo_`).
  - Usa `getUserLock` y `getUserCache`. El ScriptLock solo se usa al asignar la hoja.
- **Iconos de categoría**: en la hoja se guarda `i:<clave>`, que se pinta con el
  símbolo SVG `c-<clave>` del sprite de `index.html`. Los emojis viejos se
  traducen con `EMOJI_A_ICONO` y `PALABRA_A_ICONO`. Un emoji desconocido se
  muestra como 'otros'.

## Reglas importantes

- **Antes de cambiar algo, lee `docs/LECCIONES.md`**: errores que ya pasaron y la regla para no
  repetirlos. Si corriges uno nuevo que pueda volver, agrégalo ahí con su prueba.
- **El repo es PÚBLICO.** Nunca subas:
  - el ID real de la hoja (en el repo `SPREADSHEET_ID` queda como `'TU_ID_DE_HOJA_AQUI'`);
  - datos personales;
  - IDs de despliegue o del script;
  - credenciales (`~/.clasprc.json`);
  - el archivo `tmp-clases.js`. Ese archivo solo existe en el proyecto de Apps
    Script, NO en el repo, y debe conservarse al hacer push.
- `.claspignore` es una **lista blanca**: si agregas un archivo que deba subir a
  Apps Script, agrégalo ahí, o la app quedará incompleta sin avisar.
- `localStorage` puede estar lleno. Usa siempre `leerPref`/`guardarPref`, que
  liberan la caché `ultimosDatos` si falla. Aplica primero lo visual y guarda después.
- Los nombres de la hoja van con `textContent`, nunca con `innerHTML`.
- En SVG, `stroke="var(--x)"` no funciona como atributo: usa `el.style.stroke`.

## Probar

- `node preview/test_logica.js` y `node preview/test_hoja.js`: el servidor, con una hoja
  simulada (`preview/hoja_falsa.js`).
- `node preview/generar_preview.js` genera `preview/preview.html`, que no se sube al
  repo: la app con el servidor de verdad y datos ficticios (`?datos=nuevo`, `poco`,
  `muchos` o `viejo`). `python preview/verificar_preview.py` la prueba de punta a punta
  en Chrome (celular, 1100 y 1300 px, claro y oscuro) en medio minuto.
- Guarda las capturas y los scripts de prueba en el scratchpad, nunca en el repo.

## Desplegar (clasp, sin el PC del usuario)

1. Inicia sesión con `clasp login --no-localhost`. Pásale la entrada por un
   `mkfifo` que mantengas abierto con un `sleep`. Dale al usuario la URL de
   Google; él pega de vuelta la URL de `localhost:8888/...`.
2. Haz `clasp pull` en una carpeta nueva del scratchpad. Así obtienes el
   `.clasp.json` (scriptId), el `tmp-clases.js` y el ID real de la hoja, que está
   en el `Code.js` remoto. Compara con lo último que subiste: si alguien cambió
   algo en el editor, respáldalo antes.
3. Arma una carpeta de despliegue:
   - copia los archivos de la lista blanca;
   - agrega `tmp-clases.js` y `.clasp.json`;
   - reemplaza `TU_ID_DE_HOJA_AQUI` por el ID real, SOLO en esa copia.
4. Ejecuta `clasp push -f` y verifica con otro `clasp pull` que todo quedó igual.
   Esto actualiza el link de **prueba (/dev)**. El usuario lo revisa en el celular.
5. Solo cuando el usuario confirme, ejecuta
   `clasp create-version "<desc>"` y luego
   `clasp update-deployment <id prod> --versionNumber N --description "<desc>"`.
   El despliegue de prod es el que tiene versión en `clasp list-deployments`; el
   que dice `@HEAD` es /dev. **Siempre el mismo despliegue**: así el link del
   usuario no cambia.
6. Crea un PR a `main`, fusiónalo y haz `git pull origin main` en la rama.
7. Termina con `clasp logout` y `rm -f ~/.clasprc.json`.

Ojo: `pkill -f "sleep 3600"` dentro del mismo comando mata al propio shell
(exit 144). No lo uses así.

## Historial de decisiones (lo que pidió el usuario)

- v12: rediseño con el estilo "Índigo claro" y un tema oscuro.
  - La navegación es Inicio / Movimientos / **+** / Análisis / Ajustes.
  - En PC hay un "Registro rápido" lateral.
  - Las cuentas y deudas se deslizan en el celular.
  - Las categorías usan iconos de línea, no emojis.
- v12.1–12.2: el **monto funciona como calculadora**. Se escribe
  `12000+8500+3000` con el teclado del celular y se guarda UN movimiento por el
  total. El usuario **no quiere** una barra de botones + − × ÷ (estorba; su
  teclado ya los trae) ni el botón "Guardar y agregar otro".
- v12.3: en el Inicio **no** debe haber botones rápidos (Gasto/Ingreso/Transferir/
  Pagar deuda): basta el + del centro. "Este mes" se muestra en 2x2: Empezó con
  · Ingresos / Gastos · Neto. El formato de barras "Entró/Salió" no le gustó.
- v13: rediseño "Libreta", elegido entre dos direcciones. Las cuentas van en filas y
  agrupadas por banco (reemplaza las que se deslizaban de v12.4), con los CDT dentro.
  Análisis es una sola página que sigue al mes elegido.
  - En un banco, la tarjeta se ve al lado pero no se resta del total.
  - "% pagado" solo en préstamos: una tarjeta se vuelve a usar.
  - `Ajuste` y `Extraordinario` cuentan en los saldos, pero Análisis los pone aparte.
  - Nunca una ventana encima de otra: `confirmar()` reemplaza a la que esté abierta.

## Volver a una versión anterior

`clasp update-deployment <id prod> --versionNumber <la anterior>`. Las hojas siguen
sirviendo: las columnas de v13 van al final y v12.5 no las lee. Eso sí, **no reordenes
cuentas en v12.5**: no mueve esas columnas y el banco quedaría en la cuenta equivocada.
