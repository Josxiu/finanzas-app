/**
 * Finanzas App — Poner al día la hoja de cada persona.
 *
 * Cada quien tiene su hoja en su Drive y no hay forma de llegar a ella desde
 * afuera: la app corre con la cuenta de quien la abre. Por eso los cambios de
 * estructura se aplican solos, una vez, la primera vez que se abre una versión
 * nueva. Dos condiciones que no se negocian:
 *   - solo AGREGA columnas, listas y formatos; no borra ni reescribe datos;
 *   - se puede repetir sin daño: si se corta a la mitad, la próxima apertura
 *     vuelve a pasar por todo.
 */

// Súbelo cuando la estructura o las ayudas de la hoja cambien.
var ESTRUCTURA_VERSION = '13';

var ANCHO_MINIMO = 115; // en píxeles: cabe "ValorDestino" con el botón del filtro

// Fondo de las celdas mal escritas.
var COLOR_CELDA_MAL = '#FBDCD2';

/** Aplica lo que falte si la hoja es de una versión anterior. Devuelve si tocó algo. */
function asegurarEstructura_(ss, claves) {
  if (claves.EstructuraVersion === ESTRUCTURA_VERSION) return false;
  asegurarHojaConfig_(ss);
  asegurarColumnaTipo_(ss);
  asegurarColumnaMoneda_(ss);
  asegurarEncabezado_(ss, 9, 'ValorDestino');
  asegurarEncabezado_(ss, 10, 'UID');
  asegurarColumnasExtra_(ss);
  // Solo al venir de v12: después, una fila sin ID es una recién escrita a mano
  if (!claves.EstructuraVersion) marcarFilasSinId_(ss);
  // Las listas y colores son una ayuda: si Google rechaza alguna, la app sigue
  try {
    ayudarAEscribirAMano_(ss);
  } catch (e) {
    console.error('No se pudieron poner las listas de la hoja: ' + e.message);
  }
  escribirConfigClave_(ss.getSheetByName('Config'), 'EstructuraVersion', ESTRUCTURA_VERSION);
  SpreadsheetApp.flush();
  return true;
}

/** Escribe un encabezado de Movimientos si esa columna aún no lo tiene. */
function asegurarEncabezado_(ss, columna, titulo) {
  var celda = ss.getSheetByName('Movimientos').getRange(1, columna);
  if (String(celda.getValue()) !== titulo) celda.setValue(titulo);
}

/** Agrega al final de Cuentas las columnas de banco y CDT que falten. Devuelve dónde está cada una. */
function asegurarColumnasExtra_(ss) {
  var hoja = ss.getSheetByName('Cuentas');
  var ancho = Math.max(hoja.getLastColumn(), 7);
  var pos = columnasExtra_(hoja.getRange(1, 1, 1, ancho).getValues()[0]);
  var faltan = COLUMNAS_EXTRA.filter(function (n) { return pos[n] === undefined; });
  if (!faltan.length) return pos;
  var sobran = ancho + faltan.length - hoja.getMaxColumns();
  if (sobran > 0) hoja.insertColumnsAfter(hoja.getMaxColumns(), sobran);
  hoja.getRange(1, ancho + 1, 1, faltan.length).setValues([faltan]);
  faltan.forEach(function (n, i) { pos[n] = ancho + i; });
  return pos;
}

/** Deja señaladas las filas sin ID que ya existían (ver MARCA_SIN_ID). */
function marcarFilasSinId_(ss) {
  var hoja = ss.getSheetByName('Movimientos');
  hoja.getDataRange().getValues().forEach(function (f, i) {
    if (i === 0 || f[0] !== '' || f[9] || !filaConAlgo_(f)) return;
    hoja.getRange(i + 1, 10).setValue(MARCA_SIN_ID);
  });
}

/**
 * Listas para elegir, encabezado fijo, filtro y color en lo mal escrito.
 *
 * Las listas AVISAN pero no bloquean (setAllowInvalid): una que bloqueara haría
 * fallar también lo que escribe la app o un script.
 */
function ayudarAEscribirAMano_(ss) {
  var movs = ss.getSheetByName('Movimientos');
  var cuentas = ss.getSheetByName('Cuentas');
  var cats = ss.getSheetByName('Categorias');
  var n = movs.getMaxRows() - 1;

  var deRango = function (rango) {
    return SpreadsheetApp.newDataValidation().requireValueInRange(rango, true).setAllowInvalid(true).build();
  };
  var deLista = function (lista) {
    return SpreadsheetApp.newDataValidation().requireValueInList(lista, true).setAllowInvalid(true).build();
  };
  var lasCuentas = deRango(cuentas.getRange('A2:A'));
  movs.getRange(2, 3, n, 1).setDataValidation(lasCuentas);
  movs.getRange(2, 4, n, 1).setDataValidation(deLista(TIPOS_VALIDOS));
  movs.getRange(2, 5, n, 1).setDataValidation(lasCuentas);
  movs.getRange(2, 6, n, 1).setDataValidation(deRango(cats.getRange('A2:A')));
  formatoDeFilas_(movs, movs.getLastRow() + 1, movs.getMaxRows());
  movs.getRange(2, 8, n, 2).setNumberFormat('#,##0.00');
  movs.setFrozenRows(1);
  if (!movs.getFilter()) movs.getRange(1, 1, movs.getMaxRows(), 10).createFilter();

  var pos = columnasExtra_(cuentas.getRange(1, 1, 1, cuentas.getLastColumn()).getValues()[0]);
  var alto = cuentas.getMaxRows() - 1;
  cuentas.getRange(2, 6, alto, 1).setDataValidation(deLista(['Activo', 'Deuda']));
  cuentas.getRange(2, 7, alto, 1).setDataValidation(deLista(MONEDAS_VALIDAS));
  cuentas.getRange(2, pos.Producto + 1, alto, 1).setDataValidation(deLista(PRODUCTOS_VALIDOS));
  cuentas.getRange(2, pos.Estado + 1, alto, 1).setDataValidation(deLista(['Cerrada']));
  [pos.Apertura, pos.Vence].forEach(function (c) { cuentas.getRange(2, c + 1, alto, 1).setNumberFormat('yyyy-mm-dd'); });
  cuentas.setFrozenRows(1);

  // Las columnas que agregó la app, con el mismo aspecto de las demás
  encabezadoComo_(movs, 8, [9, 10]);
  encabezadoComo_(cuentas, 5, [6, 7].concat(COLUMNAS_EXTRA.map(function (n) { return pos[n] + 1; })));

  enIngles_(ss, function () { colorearLoMalEscrito_(movs); });
}

/** Copia el formato del encabezado `modelo` a esas columnas y las ensancha si el título no cabe. */
function encabezadoComo_(hoja, modelo, columnas) {
  var origen = hoja.getRange(1, modelo);
  columnas.forEach(function (c) {
    origen.copyTo(hoja.getRange(1, c), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    if (hoja.getColumnWidth(c) < ANCHO_MINIMO) hoja.setColumnWidth(c, ANCHO_MINIMO);
  });
}

/**
 * Formato de las filas vacías de Movimientos. La fecha va como FECHA y no como
 * texto: así "29/12/2026" se entiende. Las que ya tienen datos no se tocan.
 */
function formatoDeFilas_(hoja, desde, hasta) {
  if (desde > hasta) return;
  hoja.getRange(desde, 2, hasta - desde + 1, 1).setNumberFormat('yyyy-mm-dd');
  hoja.getRange(desde, 8, hasta - desde + 1, 2).setNumberFormat('#,##0.00');
}

/** Pinta fecha, cuenta, tipo, destino o valor que la app no va a entender. */
function colorearLoMalEscrito_(hoja) {
  // INDIRECT: una regla de formato no puede nombrar otra pestaña directamente
  var noEsCuenta = function (col) { return 'ISNA(MATCH($' + col + '2, INDIRECT("Cuentas!A2:A"), 0))'; };
  var tipos = TIPOS_VALIDOS.map(function (t) { return '$D2<>"' + t + '"'; }).join(', ');
  var reglas = {
    B: '=AND($B2<>"", NOT(ISNUMBER($B2)), NOT(REGEXMATCH(TO_TEXT($B2), "^\\d{4}-\\d{2}-\\d{2}$")))',
    C: '=AND($C2<>"", ' + noEsCuenta('C') + ')',
    D: '=AND($D2<>"", ' + tipos + ')',
    E: '=AND($E2<>"", ' + noEsCuenta('E') + ')',
    H: '=AND($H2<>"", OR(NOT(ISNUMBER($H2)), N($H2)<=0))'
  };
  var deLaPersona = hoja.getConditionalFormatRules().filter(function (regla) {
    var cond = regla.getBooleanCondition();
    var formula = cond && String(cond.getCriteriaValues()[0] || '');
    return !formula || !Object.keys(reglas).some(function (c) { return mismaFormula_(formula, reglas[c]); });
  });
  hoja.setConditionalFormatRules(deLaPersona.concat(Object.keys(reglas).map(function (c) {
    return SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied(reglas[c])
      .setBackground(COLOR_CELDA_MAL)
      .setRanges([hoja.getRange(c + '2:' + c)])
      .build();
  })));
}

/** Google devuelve las fórmulas con otros espacios o separadores según el idioma. */
function mismaFormula_(a, b) {
  var limpia = function (f) { return String(f).replace(/[\s;,]/g, ''); };
  return limpia(a) === limpia(b);
}

/**
 * Ejecuta `tarea` con la hoja en inglés y le devuelve su idioma.
 *
 * setFormula entiende las fórmulas según el idioma de la hoja: en una en español
 * los argumentos van con ";" y las nuestras (con ",") salían #ERROR!. Al volver
 * a su idioma, Google traduce las ya guardadas y siguen funcionando.
 */
function enIngles_(ss, tarea) {
  var idioma = ss.getSpreadsheetLocale();
  if (idioma !== 'en_US') ss.setSpreadsheetLocale('en_US');
  try {
    tarea();
    SpreadsheetApp.flush();
  } finally {
    if (idioma !== 'en_US') ss.setSpreadsheetLocale(idioma);
  }
}
