/**
 * Finanzas App — Hoja Config.
 *
 * Dos zonas en la misma hoja:
 *   A-D  tasas de cambio   Par | TasaAuto (GOOGLEFINANCE) | UltimaTasa | FechaTasa
 *   F-G  clave-valor       MonedaBase | CatsOcultas | CuentasDisponibles | ...
 * Todo lo de aquí es idempotente: agrega lo que falte sin pisar lo que ya haya.
 */

// Hasta qué fila se busca sitio para una clave nueva en F/G
var CONFIG_MAX_CLAVES = 30;

/**
 * Garantiza la hoja Config. Dos zonas:
 *   A-D: tasas de cambio  Par | TasaAuto (GOOGLEFINANCE) | UltimaTasa | FechaTasa
 *   F-G: clave-valor      MonedaBase | COP   ·   CatsOcultas | a|b|c   ·   ...
 * Es idempotente: agrega solo las filas de moneda que falten y crea las claves
 * ausentes, sin pisar nada de lo que ya haya (la base elegida, etc.).
 */
function asegurarHojaConfig_(ss) {
  var hoja = ss.getSheetByName('Config');
  if (!hoja) {
    hoja = ss.insertSheet('Config');
    hoja.getRange(1, 1, 1, 4).setValues([['Par', 'TasaAuto', 'UltimaTasa', 'FechaTasa']]);
  }
  migrarTasaManual_(hoja);
  // Filas de moneda que falten (no pisa las que ya están)
  var filas = hoja.getDataRange().getValues();
  var pares = {};
  for (var i = 1; i < filas.length; i++) {
    var p = String(filas[i][0] || '').trim();
    if (p) pares[p] = true;
  }
  var siguiente = 2 + Object.keys(pares).length; // tras el encabezado y lo que ya está
  var agrego = false;
  CONFIG_MONEDAS.forEach(function (par) {
    if (pares[par]) return;
    hoja.getRange(siguiente, 1).setValue(par);
    hoja.getRange(siguiente, 2).setFormula('=GOOGLEFINANCE("CURRENCY:' + par + 'COP")');
    siguiente++;
    agrego = true;
  });
  // Área clave-valor (F/G): crear las que falten sin tocar las presentes
  var claves = leerConfigClaves_(ss);
  if (!('MonedaBase' in claves)) { escribirConfigClave_(hoja, 'MonedaBase', 'COP'); agrego = true; }
  if (!('CatsOcultas' in claves)) { escribirConfigClave_(hoja, 'CatsOcultas', ''); agrego = true; }
  // Cuentas que cuentan como "lo que tengo a la mano" en la pestaña Resumen,
  // separadas por | (p. ej. Bancolombia|Nequi|Efectivo). Vacía = no se muestra.
  if (!('CuentasDisponibles' in claves)) { escribirConfigClave_(hoja, 'CuentasDisponibles', ''); agrego = true; }
  if (agrego) SpreadsheetApp.flush();
}

/**
 * Hojas de antes de v12.5: la columna C era una "TasaManual" que había que
 * mantener a mano (y nadie lo hacía: quedaba un valor viejo). Pasa a ser la
 * última tasa que vio la app, así que se limpia; recordarTasas_ la llena
 * enseguida con la automática. Las notas de la columna D se van con ella.
 */
function migrarTasaManual_(hoja) {
  if (String(hoja.getRange(1, 3).getValue()).trim() !== 'TasaManual') return;
  hoja.getRange(1, 3, 1, 2).setValues([['UltimaTasa', 'FechaTasa']]);
  var n = hoja.getLastRow() - 1;
  if (n > 0) hoja.getRange(2, 3, n, 2).clearContent();
}

/**
 * Guarda, una vez al día, la tasa que da GOOGLEFINANCE en UltimaTasa/FechaTasa.
 * Así, el día que la fórmula falle (#N/A, que pasa), se usa la del último día
 * en que funcionó en vez de dejar la cuenta en dólares valiendo cero.
 * Escribe solo si hay algo nuevo: abrir la app varias veces al día no toca la hoja.
 * Devuelve si escribió. `config` = lo que ya se leyó de la hoja Config.
 */
function recordarTasas_(ss, hoy, config) {
  var hoja = ss.getSheetByName('Config');
  var filas = config.slice(1);
  var n = filas.length;
  if (n < 1) return false;
  var cambio = false;
  var nuevas = filas.map(function (f) {
    var auto = numero_(f[1]);
    var fecha = fechaISO_(f[3]);
    if (MONEDAS_VALIDAS.indexOf(String(f[0]).trim()) >= 0 && auto > 0 && fecha !== hoy) {
      cambio = true;
      return [auto, hoy];
    }
    return [f[2], f[3] instanceof Date ? fecha : f[3]];
  });
  if (!cambio) return false;
  var rango = hoja.getRange(2, 3, n, 2);
  hoja.getRange(2, 4, n, 1).setNumberFormat('@'); // la fecha como texto, igual que en Movimientos
  rango.setValues(nuevas);
  return true;
}

/** Toda la hoja Config (tasas en A-D, claves en F-G). [] si no existe. */
function filasDeConfig_(ss) {
  var hoja = ss.getSheetByName('Config');
  return hoja ? hoja.getDataRange().getValues() : [];
}

/** El área clave-valor (columnas F/G): { MonedaBase, CatsOcultas, ... }. */
function leerConfigClaves_(ss) { return clavesDe_(filasDeConfig_(ss)); }

function clavesDe_(filas) {
  var claves = {};
  filas.forEach(function (f) {
    var k = String(f[5] || '').trim();
    if (k) claves[k] = String(f[6] === null || f[6] === undefined ? '' : f[6]);
  });
  return claves;
}

/**
 * Escribe/actualiza una clave en el área F/G (la crea al final si no existe).
 * Los textos van con formato '@': si no, Sheets convierte "2026-12-15" en una
 * fecha o "1" en número, y al leerla ya no es lo que se guardó.
 */
function escribirConfigClave_(hoja, clave, valor) {
  var n = Math.min(CONFIG_MAX_CLAVES, hoja.getMaxRows());
  var rango = hoja.getRange(1, 6, n, 2).getValues();
  var fila = -1;
  for (var i = 0; i < rango.length && fila < 0; i++) {
    if (String(rango[i][0]).trim() === clave) fila = i + 1;
  }
  for (var j = 0; j < rango.length && fila < 0; j++) {
    if (!String(rango[j][0]).trim()) fila = j + 1;
  }
  if (fila < 0) fila = n + 1;
  hoja.getRange(fila, 6).setValue(clave);
  var celda = hoja.getRange(fila, 7);
  if (typeof valor === 'string') celda.setNumberFormat('@');
  celda.setValue(valor);
}

/**
 * Tasas de cambio a COP: { USD: {tasa, guardada, fecha, sinTasa}, EUR: {...} }.
 *
 * Tres casos distintos, y hay que poder diferenciarlos: la automática sirve,
 * la automática falló y se usa la última guardada (con su fecha, para decir
 * "tasa del 14 dic"), o NO hay ninguna. El último caso es el peligroso: con
 * tasa 0 la cuenta valdría 0 y desaparecería del patrimonio en silencio, así
 * que se marca `sinTasa` para que la UI avise.
 */
function leerTasas_(ss) { return tasasDe_(filasDeConfig_(ss)); }

function tasasDe_(filas) {
  var tasas = {};
  for (var i = 1; i < filas.length; i++) {
    var par = String(filas[i][0] || '').trim();
    if (MONEDAS_VALIDAS.indexOf(par) < 0) continue;
    var auto = numero_(filas[i][1]);   // #N/A o error llega como texto -> 0
    var ultima = numero_(filas[i][2]);
    if (auto > 0) tasas[par] = { tasa: auto, guardada: false, fecha: '', sinTasa: false };
    else if (ultima > 0) tasas[par] = { tasa: ultima, guardada: true, fecha: fechaISO_(filas[i][3]), sinTasa: false };
    else tasas[par] = { tasa: 0, guardada: false, fecha: '', sinTasa: true };
  }
  return tasas;
}

/**
 * Fija la moneda base (en la que se VISUALIZA todo). Solo escribe Config!F/G.
 * Si no es COP, exige que exista una tasa para poder convertir.
 */
function guardarMonedaBase(codigo) {
  return conCandado_(function (ss) {
    asegurarHojaConfig_(ss);
    codigo = String(codigo || '').trim().toUpperCase();
    if (MONEDAS_VALIDAS.indexOf(codigo) < 0) throw new Error('Moneda no válida: ' + codigo);
    if (codigo !== 'COP') {
      var t = leerTasas_(ss)[codigo];
      if (!t || t.sinTasa || !(t.tasa > 0)) {
        throw new Error('Todavía no hay tasa para ' + codigo + ' (Google Finance no respondió). Intenta más tarde.');
      }
    }
    escribirConfigClave_(ss.getSheetByName('Config'), 'MonedaBase', codigo);
    SpreadsheetApp.flush();
    return getDatos(true);
  });
}

/** Guarda la lista de categorías ocultas (no se ofrecen al registrar). */
function guardarCatsOcultas(lista) {
  return conCandado_(function (ss) {
    asegurarHojaConfig_(ss);
    var arr = (lista && lista.length !== undefined && typeof lista !== 'string')
      ? lista : String(lista || '').split('|');
    // Solo se guardan categorías que existen: así la lista no acumula nombres
    // fantasma de categorías renombradas o eliminadas.
    var existentes = leerCategorias_(ss).map(function (c) { return c.categoria; });
    var limpio = [];
    for (var i = 0; i < arr.length; i++) {
      var s = String(arr[i]).trim();
      if (s && existentes.indexOf(s) >= 0 && limpio.indexOf(s) < 0) limpio.push(s);
    }
    escribirConfigClave_(ss.getSheetByName('Config'), 'CatsOcultas', limpio.join('|'));
    SpreadsheetApp.flush();
    return getDatos(true);
  });
}
