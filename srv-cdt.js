/**
 * Finanzas App — Abrir y cerrar un CDT.
 *
 * Un CDT es una cuenta más (una fila de Cuentas con Producto = CDT), así que sus
 * saldos salen de los mismos movimientos que todo lo demás. Abrirlo es pasarle
 * plata desde otra cuenta; cerrarlo, devolverla con los intereses.
 *
 * Las dos operaciones escriben varias cosas. Cada movimiento lleva un UID que
 * sale del de la operación: si se corta a la mitad y se reintenta, sigue donde
 * iba en vez de duplicar.
 */

var CAT_RENDIMIENTOS = 'Rendimientos';
// Cuando devuelven MENOS de lo que decía el saldo (retención, retiro anticipado)
var CAT_COSTOS_BANCO = 'Impuestos y comisiones';

/** Escribe el movimiento salvo que uno con ese UID ya esté. */
function escribirUnaVez_(ss, mov, leido) {
  if (filaDeUid_(ss.getSheetByName('Movimientos'), mov.uid) > 0) return;
  escribirMovimiento_(ss, mov, leido);
}

function cuentaPorNombre_(cuentas, nombre) {
  return cuentas.filter(function (c) { return c.cuenta === nombre; })[0] || null;
}

/**
 * Crea la cuenta del CDT y le pasa el capital desde `d.origen`.
 * `d`: { uid, nombre, origen, monto, tasaEA, apertura, vence }
 */
function abrirCDT(d) {
  return conCandado_(function (ss) {
    var cuentas = leerCuentas_(ss);
    var origen = cuentaPorNombre_(cuentas, d.origen);
    if (!d.uid) throw new Error('Falta el identificador de la operación.');
    if (filaDeUid_(ss.getSheetByName('Movimientos'), d.uid) > 0) return getDatos(true); // ya se abrió
    if (!origen || origen.tipo === 'Deuda') throw new Error('Elige de qué cuenta sale la plata.');
    if (!(Number(d.monto) > 0)) throw new Error('Escribe cuánto vas a poner en el CDT.');
    if (!esFechaISO_(d.apertura) || !esFechaISO_(d.vence)) throw new Error('Escribe cuándo se abrió y cuándo vence.');
    if (d.apertura < origen.fechaCorte) {
      throw new Error('La app lleva "' + origen.cuenta + '" desde el ' + origen.fechaCorte + ': el CDT no puede ser anterior.');
    }
    var nombre = textoLimitado_(d.nombre, 60, 'El nombre del CDT');
    if (!nombre) throw new Error('Ponle un nombre al CDT.');
    // El CDT queda en el mismo banco. Si la cuenta no tenía, el banco toma su
    // nombre, para que las dos se vean juntas.
    var banco = origen.banco || origen.cuenta;

    // Un reintento que se cortó antes de pasar la plata encuentra el CDT ya
    // creado y sin movimientos: se sigue con ese en vez de quejarse.
    var existente = cuentaPorNombre_(cuentas, nombre);
    if (existente && !(existente.producto === 'CDT' && existente.apertura === d.apertura &&
        !leerMovimientos_(ss).some(function (m) { return m.cuenta === nombre || m.cuentaDestino === nombre; }))) {
      throw new Error('Ya existe una cuenta llamada "' + nombre + '".');
    }
    if (!existente) {
      crearFilaDeCuenta_(ss, {
        cuenta: nombre, saldoInicial: 0, fechaCorte: d.apertura, color: origen.color,
        tipo: 'Activo', moneda: origen.moneda, banco: banco, producto: 'CDT',
        tasaEA: d.tasaEA, apertura: d.apertura, vence: d.vence
      });
    }
    if (!origen.banco) {
      escribirExtras_(ss, filaDeCuenta_(ss, origen.cuenta), { Banco: banco, Producto: origen.producto || 'Disponible' });
    }
    var leido = { cuentas: leerCuentas_(ss), categorias: leerCategorias_(ss) }; // ya con el CDT
    escribirUnaVez_(ss, {
      uid: d.uid, fecha: d.apertura, tipo: 'Transferencia', cuenta: origen.cuenta,
      cuentaDestino: nombre, descripcion: 'Apertura de CDT', valor: Number(d.monto)
    }, leido);
    SpreadsheetApp.flush();
    return getDatos(true, leido);
  });
}

/**
 * Cierra un CDT: pasa a `d.destino` lo que entregó el banco y marca la cuenta
 * como cerrada. Solo la diferencia con el saldo se registra como rendimiento
 * (o como costo, si llegó menos): los intereses ya anotados no se repiten.
 * `d`: { uid, cuenta, destino, recibido, fecha }
 */
function cerrarCDT(d) {
  return conCandado_(function (ss) {
    var cuentas = leerCuentas_(ss);
    var cdt = cuentaPorNombre_(cuentas, d.cuenta);
    var destino = cuentaPorNombre_(cuentas, d.destino);
    var recibido = Math.round(Number(d.recibido) * 100) / 100;
    if (!d.uid) throw new Error('Falta el identificador de la operación.');
    if (!cdt || cdt.producto !== 'CDT') throw new Error('"' + d.cuenta + '" no es un CDT.');
    if (!destino || destino.tipo === 'Deuda' || destino.cuenta === cdt.cuenta) throw new Error('Elige a qué cuenta llegó la plata.');
    if (destino.moneda !== cdt.moneda) throw new Error('La cuenta debe estar en ' + cdt.moneda + ', igual que el CDT.');
    if (!(recibido > 0)) throw new Error('Escribe cuánto te devolvió el banco.');
    if (!esFechaISO_(d.fecha)) throw new Error('Escribe la fecha en que llegó la plata.');

    var leido = { cuentas: cuentas, categorias: leerCategorias_(ss) };
    if (filaDeUid_(ss.getSheetByName('Movimientos'), d.uid + '-cierre') < 0) {
      if (cdt.cerrada) throw new Error('Ese CDT ya está cerrado.');
      var saldo = calcularSaldos_(cuentas, leerMovimientos_(ss))[cdt.cuenta];
      var dif = Math.round((recibido - saldo) * 100) / 100;
      if (Math.abs(dif) >= 0.01) {
        var categoria = dif > 0 ? CAT_RENDIMIENTOS : CAT_COSTOS_BANCO;
        leido.categorias = asegurarCategoria_(ss, categoria, dif > 0 ? 'Ingreso' : 'Gasto', dif > 0 ? 'i:rendimientos' : 'i:impuestos');
        escribirUnaVez_(ss, {
          uid: d.uid + '-interes', fecha: d.fecha, tipo: dif > 0 ? 'Ingreso' : 'Gasto', cuenta: cdt.cuenta,
          categoria: categoria, descripcion: dif > 0 ? 'Intereses del CDT' : 'Descuento al cerrar el CDT', valor: Math.abs(dif)
        }, leido);
      }
      escribirUnaVez_(ss, {
        uid: d.uid + '-cierre', fecha: d.fecha, tipo: 'Transferencia', cuenta: cdt.cuenta,
        cuentaDestino: destino.cuenta, descripcion: 'Cierre de CDT', valor: recibido
      }, leido);
    }
    escribirExtras_(ss, filaDeCuenta_(ss, cdt.cuenta), { Estado: 'Cerrada' });
    cdt.cerrada = true;
    SpreadsheetApp.flush();
    return getDatos(true, leido);
  });
}
