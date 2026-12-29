/**
 * Finanzas App — Filas escritas a mano en la hoja.
 *
 * Quien quiera puede agregar un movimiento directo en la pestaña Movimientos.
 * Al abrir la app se completa lo que falte (el ID) y se avisa qué fila está mal,
 * en vez de ignorarla en silencio como antes de v13.
 *
 * La regla de oro es no mover ningún saldo por sorpresa: a una fila que YA
 * contaba solo se le avisa, nunca se le corrige el dato.
 */

// En la columna UID: la fila ya estaba sin ID antes de v13. Nunca había contado,
// así que no se le pone ID sola (cambiaría el saldo); se avisa y decide la persona.
var MARCA_SIN_ID = 'antigua';

/**
 * Qué impide que un movimiento cuente bien en los saldos, en frases para la
 * persona. Lista vacía = está bien. La usan tanto lo que se registra en la app
 * como lo que se escribe en la hoja: una sola idea de "movimiento válido".
 */
function problemasDeMovimiento_(m, cuentas) {
  var existe = function (nombre) {
    return cuentas.some(function (c) { return c.cuenta === nombre; });
  };
  var p = [];
  if (!esFechaISO_(m.fecha)) {
    p.push(m.fecha ? 'la fecha "' + m.fecha + '" no es válida (va así: 2026-12-29)' : 'falta la fecha');
  }
  if (TIPOS_VALIDOS.indexOf(m.tipo) < 0) {
    p.push(m.tipo ? 'el tipo "' + m.tipo + '" no existe' : 'falta el tipo');
  }
  if (!existe(m.cuenta)) {
    p.push(m.cuenta ? 'la cuenta "' + m.cuenta + '" no existe' : 'falta la cuenta');
  }
  if (!(Number(m.valor) > 0)) p.push('el valor debe ser un número mayor que cero');
  if (m.tipo === 'Transferencia' || m.tipo === 'Pago tarjeta') {
    if (!m.cuentaDestino) p.push('falta la cuenta destino');
    else if (!existe(m.cuentaDestino)) p.push('la cuenta destino "' + m.cuentaDestino + '" no existe');
    else if (m.cuentaDestino === m.cuenta) p.push('origen y destino son la misma cuenta');
  }
  return p;
}

/** "29/12/2026" o "29-12-2026" escrito como texto -> '2026-12-29'. Lo demás queda igual. */
function fechaEscrita_(v) {
  var m = String(v).trim().match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : fechaISO_(v);
}

/** El nombre de la lista que coincide sin fijarse en mayúsculas ni espacios, o el mismo texto. */
function nombreParecido_(texto, nombres) {
  var limpio = String(texto || '').trim();
  var igual = nombres.filter(function (n) { return n.toLowerCase() === limpio.toLowerCase(); })[0];
  return igual || limpio;
}

/** ¿La persona escribió algo en la fila? (el UID no cuenta: lo pone la app) */
function filaConAlgo_(f) {
  return f.slice(0, 9).some(function (v) { return String(v).trim() !== ''; });
}

/**
 * Lee los movimientos y de paso completa las filas nuevas escritas a mano.
 * Devuelve { movimientos, avisos: [{ fila, texto }] }. Con `corregir` en false
 * solo mira (otra ejecución está escribiendo).
 *
 *  - Sin ID y completa: recibe el siguiente ID. De paso se normaliza lo que se
 *    entiende sin duda (una fecha 29/12/2026, "efectivo " -> "Efectivo").
 *  - Con un ID repetido (pasa al copiar y pegar una fila): la segunda recibe uno
 *    propio. Ya sumaba, así que ningún saldo cambia, pero editarla o borrarla
 *    desde la app tocaba la primera.
 *  - Con ID y algo mal: solo se avisa.
 */
function leerYRevisarMovimientos_(ss, cuentas, corregir) {
  var hoja = ss.getSheetByName('Movimientos');
  var filas = hoja.getDataRange().getValues();
  var nombres = cuentas.map(function (c) { return c.cuenta; });
  var movimientos = [], avisos = [], vistos = {}, uids = {}, maxId = 0;
  filas.slice(1).forEach(function (f) { if (Number(f[0]) > maxId) maxId = Number(f[0]); });

  for (var i = 1; i < filas.length; i++) {
    var f = filas[i], fila = i + 1;
    if (!filaConAlgo_(f)) continue;
    var sinId = f[0] === '' || f[0] === null;
    var uid = String(f[9] || '');
    var avisar = function (texto) { avisos.push({ fila: fila, texto: texto }); };

    if (sinId && uid === MARCA_SIN_ID) {
      avisar('no tiene ID y nunca se ha contado. Para contarla, borra "' + MARCA_SIN_ID + '" de la columna UID');
      continue;
    }

    var m = filaAMovimiento_(f);
    if (sinId) {
      m.fecha = fechaEscrita_(f[1]);
      m.tipo = nombreParecido_(m.tipo, TIPOS_VALIDOS);
      m.cuenta = nombreParecido_(m.cuenta, nombres);
      m.cuentaDestino = nombreParecido_(m.cuentaDestino, nombres);
    }
    var problemas = problemasDeMovimiento_(m, cuentas);
    if (problemas.length) avisar(problemas.join('; ') + (sinId ? '. Aún no se cuenta' : ''));

    // Un ID que no es número ("x") también se cambia: la app no podría encontrarla
    var repetido = !sinId && (isNaN(m.id) || vistos[m.id]);
    if (corregir && ((sinId && !problemas.length) || repetido)) {
      maxId++;
      if (sinId) escribirDatosDeFila_(hoja, fila, m);
      hoja.getRange(fila, 1).setValue(maxId);
      if (uid && uids[uid]) hoja.getRange(fila, 10).setValue(''); // copia de otra fila: su UID no es de esta
      m.id = maxId;
    }
    vistos[m.id] = true;
    if (uid) uids[uid] = true;
    // Sin ID todavía (incompleta o sin permiso de corregir): aún no cuenta
    if (!sinId || m.id) movimientos.push(m);
  }
  return { movimientos: movimientos, avisos: avisos };
}
