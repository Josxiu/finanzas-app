/**
 * Finanzas App — Hoja Cuentas.
 *
 * Alta, edición, borrado y orden. Regla del proyecto: renombrar una cuenta
 * PROPAGA el nombre nuevo a todo el historial, y una cuenta con movimientos no
 * se puede borrar.
 */

/** Crea una cuenta nueva: arranca HOY con el saldo que se indique. */
function agregarCuenta(c) {
  return conCandado_(function (ss) {
    var nombre = textoLimitado_(c && c.cuenta, 60, 'El nombre de la cuenta');
    if (!nombre) throw new Error('Escribe el nombre de la cuenta.');

    var repetida = leerCuentas_(ss).some(function (x) {
      return x.cuenta.toLowerCase() === nombre.toLowerCase();
    });
    if (repetida) throw new Error('Ya existe una cuenta llamada "' + nombre + '".');

    var saldo = Number(c.saldoInicial);
    if (isNaN(saldo)) throw new Error('El saldo inicial debe ser un número.');
    var tipo = c.tipo === 'Deuda' ? 'Deuda' : 'Activo';
    // Una deuda se guarda en negativo aunque el usuario escriba "cuánto debe"
    if (tipo === 'Deuda' && saldo > 0) saldo = -saldo;
    crearFilaDeCuenta_(ss, {
      cuenta: nombre,
      saldoInicial: saldo,
      fechaCorte: Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'),
      color: /^#[0-9A-Fa-f]{6}$/.test(String(c.color || '')) ? c.color : '#1A73E8',
      nota: textoLimitado_(c.nota, 120, 'La nota'),
      tipo: tipo,
      moneda: MONEDAS_VALIDAS.indexOf(String(c.moneda || '').trim()) >= 0 ? String(c.moneda).trim() : 'COP',
      banco: c.banco, producto: c.producto, tasaEA: c.tasaEA, apertura: c.apertura, vence: c.vence
    });
    SpreadsheetApp.flush();
    return getDatos(true);
  });
}

/**
 * Agrega la fila de una cuenta (ya validada) DESPUÉS de la última cuenta real:
 * al final de la hoja puede haber una nota explicativa que no debe quedar en medio.
 */
function crearFilaDeCuenta_(ss, c) {
  var extras = datosExtra_(c);
  var hoja = ss.getSheetByName('Cuentas');
  var ultima = 1;
  hoja.getDataRange().getValues().forEach(function (f, i) {
    if (i > 0 && esFilaDeCuenta_(f)) ultima = i + 1;
  });
  hoja.insertRowAfter(ultima);
  // Nombre y nota como texto plano: un "=" al inicio no debe volverse fórmula
  escribirTextoPlano_(hoja.getRange(ultima + 1, 1), [[c.cuenta]]);
  hoja.getRange(ultima + 1, 2).setValue(c.saldoInicial);
  escribirTextoPlano_(hoja.getRange(ultima + 1, 4, 1, 4), [[c.color, c.nota || '', c.tipo, c.moneda]]);
  escribirFechaTexto_(hoja.getRange(ultima + 1, 3), c.fechaCorte);
  escribirExtras_(ss, ultima + 1, extras);
}

/** Fila (1-based) de una cuenta por su nombre exacto. Lanza Error si no está. */
function filaDeCuenta_(ss, nombre) {
  var filas = ss.getSheetByName('Cuentas').getDataRange().getValues();
  for (var i = 1; i < filas.length; i++) {
    if (String(filas[i][0]) === String(nombre)) return i + 1;
  }
  throw new Error('La cuenta "' + nombre + '" no existe en la hoja Cuentas.');
}

/**
 * Valida los datos de banco y CDT que vengan en `c` (los que no vengan se dejan
 * como están) y los devuelve con el nombre de su columna: { Banco: 'Nu', ... }.
 */
function datosExtra_(c) {
  var e = {};
  if (c.banco !== undefined) e.Banco = textoLimitado_(c.banco, 40, 'El banco');
  if (c.producto !== undefined) {
    if (c.producto && PRODUCTOS_VALIDOS.indexOf(c.producto) < 0) throw new Error('Producto inválido: "' + c.producto + '".');
    e.Producto = c.producto || '';
  }
  if (c.tasaEA !== undefined) {
    var tasa = c.tasaEA === '' || c.tasaEA === null ? '' : Number(c.tasaEA);
    if (tasa !== '' && !(tasa >= 0 && tasa <= 100)) throw new Error('La tasa debe ser un porcentaje entre 0 y 100.');
    e.TasaEA = tasa;
  }
  [['apertura', 'Apertura'], ['vence', 'Vence']].forEach(function (par) {
    var v = c[par[0]];
    if (v === undefined) return;
    if (v && !esFechaISO_(v)) throw new Error('La fecha "' + v + '" no es válida.');
    e[par[1]] = v || '';
  });
  if (e.Apertura && e.Vence && e.Vence <= e.Apertura) throw new Error('El CDT debe vencer después de abrirse.');
  if (c.cerrada !== undefined) e.Estado = c.cerrada ? 'Cerrada' : '';
  return e;
}

/** Escribe esos datos en la fila de una cuenta. */
function escribirExtras_(ss, fila, extras) {
  var nombres = Object.keys(extras);
  if (!nombres.length) return;
  asegurarColumnasExtra_(ss);
  var hoja = ss.getSheetByName('Cuentas');
  var pos = columnasExtra_(hoja.getRange(1, 1, 1, hoja.getLastColumn()).getValues()[0]);
  nombres.forEach(function (n) {
    escribirTextoPlano_(hoja.getRange(fila, pos[n] + 1), [[extras[n]]]);
  });
}

/**
 * Lleva el nombre nuevo de una cuenta a los demás sitios que la nombran: los
 * recurrentes (si no, dejarían de crearse) y la lista de disponibles de Config.
 */
function propagarCuenta_(ss, viejo, nuevo) {
  var hoja = ss.getSheetByName('Recurrentes');
  if (hoja && hoja.getLastRow() > 1) {
    var rango = hoja.getRange(2, 5, hoja.getLastRow() - 1, 2); // Cuenta, CuentaDestino
    var vals = rango.getValues();
    var hubo = false;
    vals.forEach(function (f) {
      [0, 1].forEach(function (k) { if (String(f[k]) === viejo) { f[k] = nuevo; hubo = true; } });
    });
    if (hubo) escribirTextoPlano_(rango, vals);
  }
  var lista = String(leerConfigClaves_(ss).CuentasDisponibles || '').split('|');
  if (lista.indexOf(viejo) >= 0) {
    lista[lista.indexOf(viejo)] = nuevo;
    escribirConfigClave_(ss.getSheetByName('Config'), 'CuentasDisponibles', lista.join('|'));
  }
}

/** Elimina una cuenta SOLO si ningún movimiento la usa (si no, rompería el historial). */
function eliminarCuenta(nombre) {
  return conCandado_(function (ss) {
    var enUso = leerMovimientos_(ss).some(function (m) {
      return m.cuenta === nombre || m.cuentaDestino === nombre;
    });
    if (enUso) {
      throw new Error('"' + nombre + '" tiene movimientos en el historial y no se puede eliminar sin romper los registros.');
    }
    ss.getSheetByName('Cuentas').deleteRow(filaDeCuenta_(ss, nombre));
    SpreadsheetApp.flush();
    return getDatos(true);
  });
}


/**
 * Edita una cuenta: nombre, saldo inicial, color, nota y/o tipo.
 *
 * - Cambiar el SaldoInicial NO crea movimientos: reescribe el ancla de la
 *   FechaCorte y el saldo actual se recalcula solo (puede ser negativo).
 * - Renombrar PROPAGA el nombre nuevo a los movimientos (columnas Cuenta y
 *   CuentaDestino): el historial y los saldos quedan intactos.
 * Acepta también el formato viejo editarCuenta(nombre, numero) por si acaso.
 */
function editarCuenta(nombreActual, cambios) {
  return conCandado_(function (ss) {
    if (typeof cambios !== 'object' || cambios === null) cambios = { saldoInicial: cambios };

    var hoja = ss.getSheetByName('Cuentas');
    var fila = filaDeCuenta_(ss, nombreActual);
    var actual = hoja.getRange(fila, 1, 1, 7).getValues()[0];

    var nombreNuevo = String(cambios.nombre || '').trim() || String(nombreActual);
    if (nombreNuevo.toLowerCase() !== String(nombreActual).toLowerCase()) {
      var repetida = leerCuentas_(ss).some(function (x) {
        return x.cuenta.toLowerCase() === nombreNuevo.toLowerCase();
      });
      if (repetida) throw new Error('Ya existe una cuenta llamada "' + nombreNuevo + '".');
    }
    var saldo = actual[1];
    if (cambios.saldoInicial !== undefined) {
      saldo = Number(cambios.saldoInicial);
      if (isNaN(saldo)) throw new Error('El saldo inicial debe ser un número.');
    }
    var color = cambios.color !== undefined
      ? (/^#[0-9A-Fa-f]{6}$/.test(String(cambios.color)) ? cambios.color : String(actual[3] || '#1A73E8'))
      : actual[3];
    var nota = cambios.nota !== undefined ? textoLimitado_(cambios.nota, 120, 'La nota') : actual[4];
    var tipo = cambios.tipo !== undefined
      ? (cambios.tipo === 'Deuda' ? 'Deuda' : 'Activo')
      : (actual[5] || (numero_(actual[1]) < 0 ? 'Deuda' : 'Activo'));
    var moneda = cambios.moneda !== undefined
      ? (MONEDAS_VALIDAS.indexOf(String(cambios.moneda).trim()) >= 0 ? String(cambios.moneda).trim() : 'COP')
      : (String(actual[6] || '').trim() || 'COP');

    var extras = datosExtra_(cambios);
    escribirTextoPlano_(hoja.getRange(fila, 1), [[nombreNuevo]]);
    hoja.getRange(fila, 2).setValue(saldo);
    escribirTextoPlano_(hoja.getRange(fila, 4, 1, 4), [[color, nota, tipo, moneda]]);
    escribirExtras_(ss, fila, extras);

    // Propagar el rename a Movimientos (columnas C = Cuenta, E = CuentaDestino)
    if (nombreNuevo !== String(nombreActual)) {
      var hojaM = ss.getSheetByName('Movimientos');
      if (hojaM.getLastRow() > 1) {
        var rango = hojaM.getRange(2, 3, hojaM.getLastRow() - 1, 3); // C, D, E
        var vals = rango.getValues();
        var hubo = false;
        vals.forEach(function (f) {
          if (String(f[0]) === String(nombreActual)) { f[0] = nombreNuevo; hubo = true; }
          if (String(f[2]) === String(nombreActual)) { f[2] = nombreNuevo; hubo = true; }
        });
        if (hubo) escribirTextoPlano_(rango, vals);
      }
      propagarCuenta_(ss, String(nombreActual), nombreNuevo);
    }
    SpreadsheetApp.flush();
    return getDatos(true);
  });
}

/**
 * Reordena las cuentas de la hoja según la lista de nombres recibida.
 * Reescribe los datos en las MISMAS filas que ya ocupan las cuentas
 * (no toca la fila de nota del final ni nada más).
 */
function reordenarCuentas(nombresEnOrden) {
  return conCandado_(function (ss) {
    var hoja = ss.getSheetByName('Cuentas');
    var filas = hoja.getDataRange().getValues();

    var ancho = filas[0].length;
    var formulas = hoja.getDataRange().getFormulas();

    var posiciones = [], datosPorNombre = {};
    for (var i = 1; i < filas.length; i++) {
      if (!esFilaDeCuenta_(filas[i])) continue;
      posiciones.push(i + 1);
      // La fila ENTERA, también las columnas que la persona haya agregado: si se
      // movieran solo las de la app, quedarían en la cuenta equivocada.
      datosPorNombre[String(filas[i][0])] = filas[i].map(function (v, k) {
        return formulas[i][k] ? { formula: formulas[i][k] } : v;
      });
    }

    if (!nombresEnOrden || nombresEnOrden.length !== posiciones.length ||
        !nombresEnOrden.every(function (n) { return datosPorNombre[n]; })) {
      throw new Error('La lista de orden no coincide con las cuentas de la hoja; refresca e intenta de nuevo.');
    }

    nombresEnOrden.forEach(function (n, k) {
      if (String(filas[posiciones[k] - 1][0]) === String(n)) return; // ya está en su sitio
      var datos = datosPorNombre[n];
      // Los textos (nombre, nota...) se releyeron de la hoja sin apóstrofo: hay
      // que reescribirlos por el helper, o un nombre que empiece por '=' se ejecutaría
      escribirTextoPlano_(hoja.getRange(posiciones[k], 1, 1, ancho),
        [datos.map(function (v) { return v && v.formula ? '' : v; })]);
      datos.forEach(function (v, c) {
        if (v && v.formula) hoja.getRange(posiciones[k], c + 1).setNumberFormat('General').setFormula(v.formula);
      });
    });
    SpreadsheetApp.flush();
    return getDatos(true);
  });
}
