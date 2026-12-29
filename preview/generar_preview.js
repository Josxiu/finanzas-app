/**
 * Genera preview/preview.html: la app completa corriendo SIN Google.
 *
 * Une index.html con todos sus include() igual que lo hace Apps Script, y pone
 * detrás de google.script.run el backend REAL (srv-*.js) trabajando sobre una
 * hoja de mentira en memoria (hoja_falsa.js) con datos ficticios
 * (datos_ejemplo.js). No toca ninguna hoja de verdad.
 *
 * Uso:  node preview/generar_preview.js
 * Luego abre preview/preview.html en el navegador (doble clic basta).
 * Con ?datos=nuevo|poco|muchos|viejo se prueban otros casos.
 */
const fs = require('fs');
const path = require('path');
const { archivosBackend } = require('./cargar_backend.js');
const RAIZ = path.join(__dirname, '..');
const leer = (...ruta) => fs.readFileSync(path.join(...ruta), 'utf8');

const backend = archivosBackend().map((n) => '// ===== ' + n + '\n' + leer(RAIZ, n)).join('\n');
// Las funciones que el cliente puede llamar: en Apps Script, las que no acaban en _
const publicas = [...backend.matchAll(/^function (\w*[A-Za-z0-9])\(/gm)].map((m) => m[1]);

const simulador = `<script>
${leer(__dirname, 'hoja_falsa.js')}
${leer(__dirname, 'datos_ejemplo.js')}
(function () {
  var google = crearGoogleFalso({ tasas: { USD: 3450, EUR: 3900, GBP: 4600, BRL: 640, MXN: 190, CLP: 3.7, PEN: 970, CAD: 2500, CHF: 4300, JPY: 22 } });
  var g = google.globales;
  // En su propia función: en Apps Script el servidor tampoco comparte nombres con el cliente
  var servidor = (function (SpreadsheetApp, Utilities, LockService, PropertiesService, CacheService, Session) {
${backend}
    return {
      reiniciar: function () { libroAbierto_ = null; },
      api: { ${publicas.join(', ')} }
    };
  })(g.SpreadsheetApp, g.Utilities, g.LockService, g.PropertiesService, g.CacheService, g.Session);

  var caso = new URLSearchParams(location.search).get('datos') || '';
  var libro = google.libroDe(datosDeEjemplo(caso, g.Utilities.formatDate(new Date(), '', 'yyyy-MM-dd')));
  google.props.SPREADSHEET_ID = libro.id;

  // Para las pruebas: la hoja, los viajes a ella y cómo simular fallos
  window.simulador = { libro: libro, cuenta: google.cuenta, api: servidor.api, latencia: 250, sinRed: false, pierdeRespuesta: false };

  function ejecutar(nombre, args, bien, mal) {
    setTimeout(function () {
      if (window.simulador.sinRed) return mal && mal(new Error('NetworkError: sin conexión'));
      var r;
      try {
        servidor.reiniciar();
        r = servidor.api[nombre].apply(null, JSON.parse(JSON.stringify(args)));
      } catch (e) { return mal && mal(e); }
      if (window.simulador.pierdeRespuesta) { // escribió, pero la respuesta no llegó
        window.simulador.pierdeRespuesta = false;
        return mal && mal(new Error('NetworkError: se perdió la respuesta'));
      }
      if (bien) bien(JSON.parse(JSON.stringify(r)));
    }, window.simulador.latencia);
  }
  function corredor(bien, mal) {
    var o = {
      withSuccessHandler: function (f) { return corredor(f, mal); },
      withFailureHandler: function (f) { return corredor(bien, f); }
    };
    Object.keys(servidor.api).forEach(function (n) {
      o[n] = function () { ejecutar(n, [].slice.call(arguments), bien, mal); };
    });
    return o;
  }
  window.google = { script: { run: corredor() } };
})();
</` + `script>`;

let html = leer(RAIZ, 'index.html');
// Resuelve CUALQUIER <?!= include('X'); ?> leyendo X.html, igual que Apps Script.
//
// OJO: reemplazo con FUNCIÓN, no con string. String.replace interpreta las
// secuencias $$, $&, $\` y $' del texto de reemplazo como patrones especiales, y
// el código de la app tiene muchos '$'.
const MARCA = '<!-- simulador -->';
let primerScript = true;
html = html.replace(/<\?!=\s*include\('([\w-]+)'\);?\s*\?>/g, function (_, nombre) {
  const contenido = leer(RAIZ, nombre + '.html');
  if (nombre.startsWith('estilos') || !primerScript) return contenido;
  primerScript = false; // el simulador va antes del primer módulo que lo usa
  return MARCA + '\n' + contenido;
});
if (html.includes('<?!=')) throw new Error('Quedó un include sin reemplazar');
html = html.replace(MARCA, () => simulador);
// En la app la pone doGet (Code.js)
html = html.replace('<head>', () => '<head>\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">');
fs.writeFileSync(path.join(__dirname, 'preview.html'), html);
console.log('Listo: abre en el navegador -> ' + path.join(__dirname, 'preview.html'));
