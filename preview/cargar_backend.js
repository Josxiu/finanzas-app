/** Carga el backend real en un contexto de Node, con Google falso (hoja_falsa.js). */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crearGoogleFalso = require('./hoja_falsa.js');

const RAIZ = path.join(__dirname, '..');

/** Los .js del servidor, tal como los nombra la lista blanca que sube a Apps Script. */
function archivosBackend(raiz) {
  return fs.readFileSync(path.join(raiz || RAIZ, '.claspignore'), 'utf8')
    .split(/\r?\n/).filter((l) => /^!.*\.js$/.test(l)).map((l) => l.slice(1));
}

function cargarBackend(opciones) {
  const google = crearGoogleFalso(opciones);
  // `ahora` fija el día de las pruebas. hasInstance: las fechas de la hoja falsa
  // nacen fuera del contexto y ahí "instanceof Date" no las reconocería.
  const ahora = (opciones && opciones.ahora) || (() => Date.now());
  class Fecha extends Date {
    constructor(...a) { super(...(a.length ? a : [ahora()])); }
    static [Symbol.hasInstance](x) { return Object.prototype.toString.call(x) === '[object Date]'; }
  }
  const contexto = vm.createContext({ console, Date: Fecha, ...google.globales });
  archivosBackend().forEach((nombre) => {
    vm.runInContext(fs.readFileSync(path.join(RAIZ, nombre), 'utf8'), contexto, { filename: nombre });
  });
  /** Empieza otra "ejecución" (como volver a abrir la app) sobre este libro. */
  contexto.abrir = (libro) => {
    google.props.SPREADSHEET_ID = libro.id;
    vm.runInContext('libroAbierto_ = null', contexto);
  };
  return { app: contexto, google };
}

module.exports = { cargarBackend, archivosBackend };
