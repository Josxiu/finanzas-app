/**
 * Datos FICTICIOS para el preview. Las fechas son relativas a hoy, para que las
 * gráficas y el CDT por vencer se vean siempre, sin importar cuándo se abra.
 *
 * preview.html?datos=...  nuevo | poco | muchos | viejo   (sin nada: el normal)
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.datosDeEjemplo = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  return function datosDeEjemplo(caso, hoyISO) {
    var T = function (t) { return { texto: t }; };
    var hoy = new Date(hoyISO + 'T12:00:00Z');
    var dia = function (atras) { return new Date(hoy.getTime() - atras * 86400000).toISOString().substring(0, 10); };
    var DIAS = 330;
    var corte = T(dia(DIAS));

    var categorias = [
      ['Categoria', 'TipoSugerido', 'Icono'],
      ['Comida', 'Gasto', 'i:comida'], ['Transporte', 'Gasto', 'i:bus'], ['Universidad', 'Gasto', 'i:educacion'],
      ['Servicios', 'Gasto', 'i:servicios'], ['Ocio', 'Gasto', 'i:ocio'], ['Familia', 'Gasto', 'i:familia'],
      ['Suscripciones', 'Gasto', 'i:suscripciones'], ['Impuestos y comisiones', 'Gasto', 'i:impuestos'],
      ['Trabajo', 'Ingreso', 'i:trabajo'], ['Rendimientos', 'Ingreso', 'i:rendimientos'], ['Extraordinario', 'Ingreso', 'i:regalo'],
      ['Ajuste', '', '⚖️'], ['Entre cuentas', 'Transferencia', '🔁']
    ];
    var ENC_MOV = ['ID', 'Fecha', 'Cuenta', 'Tipo', 'CuentaDestino', 'Categoria', 'Descripcion', 'Valor', 'ValorDestino', 'UID'];
    var ENC_CTA = ['Cuenta', 'SaldoInicial', 'FechaCorte', 'Color', 'Nota', 'Tipo', 'Moneda', 'Banco', 'Producto', 'TasaEA', 'Apertura', 'Vence', 'Estado'];

    if (caso === 'nuevo') {
      return { Cuentas: [ENC_CTA], Categorias: categorias, Movimientos: [ENC_MOV] };
    }
    if (caso === 'viejo') { // una hoja como las de antes de v13, sin bancos
      return {
        Cuentas: [ENC_CTA.slice(0, 7),
          ['Banco Andino', 900000, corte, '#FFD43B', '', 'Activo', 'COP'],
          ['Efectivo', 80000, corte, '#3F6212', '', 'Activo', 'COP'],
          ['Tarjeta Andino', -120000, corte, '#C2410C', '', 'Deuda', 'COP']],
        Categorias: categorias,
        Movimientos: [ENC_MOV, [1, T(dia(3)), 'Banco Andino', 'Gasto', '', 'Comida', 'Mercado', 60000]]
      };
    }

    var cuentas = [
      ENC_CTA,
      ['Banco Andino', 1500000, corte, '#FFD43B', 'Donde me pagan', 'Activo', 'COP', 'Banco Andino', 'Disponible'],
      ['CDT Andino', 0, T(dia(8)), '#FFD43B', '', 'Activo', 'COP', 'Banco Andino', 'CDT', 11, T(dia(8)), T(dia(-22))],
      ['Morada', 5200000, corte, '#5B21B6', '', 'Activo', 'COP', 'Morada', 'Disponible'],
      ['CDT Morada', 0, T(dia(87)), '#5B21B6', '', 'Activo', 'COP', 'Morada', 'CDT', 9.75, T(dia(87)), T(dia(-5))],
      ['Tarjeta Morada', -90000, corte, '#5B21B6', '', 'Deuda', 'COP', 'Morada', 'Tarjeta'],
      ['Cooperativa de Ahorro del Suroeste', 1250000, corte, '#0F766E', '', 'Activo', 'COP'],
      ['Dólares', 192, corte, '#1D4ED8', '', 'Activo', 'USD'],
      ['Efectivo', 150000, corte, '#3F6212', '', 'Activo', 'COP'],
      ['Billetera digital', 60000, corte, '#BE185D', '', 'Activo', 'COP'],
      ['Préstamo de estudio', -2000000, corte, '#64748B', '', 'Deuda', 'COP', '', 'Préstamo']
    ];

    var movs = [];
    var agregar = function (atras, cuenta, tipo, destino, cat, desc, valor, valorDestino) {
      if (atras <= DIAS) movs.push([0, T(dia(atras)), cuenta, tipo, destino, cat, desc, valor, valorDestino || '']);
    };
    if (caso === 'poco') {
      agregar(0, 'Efectivo', 'Gasto', '', 'Comida', 'Almuerzo', 16000);
    } else {
      // Un año normal: sueldo cada mes, gastos casi diarios. Sin azar, para que
      // dos capturas del mismo día salgan iguales.
      for (var d = DIAS; d >= 0; d--) {
        var delMes = Number(dia(d).substring(8, 10));
        if (delMes === 2) agregar(d, 'Banco Andino', 'Ingreso', '', 'Trabajo', 'Pago de clases', 1320000 + (d % 7) * 40000);
        if (delMes === 5) agregar(d, 'Banco Andino', 'Gasto', '', 'Universidad', 'Cuota', 240000);
        if (delMes === 8) agregar(d, 'Banco Andino', 'Gasto', '', 'Servicios', 'Internet', 79900);
        if (delMes === 9) agregar(d, 'Tarjeta Morada', 'Gasto', '', 'Suscripciones', 'Suscripción de video', 32900);
        if (delMes === 12) agregar(d, 'Banco Andino', 'Transferencia', 'Efectivo', '', 'Retiro', 300000);
        if (delMes === 15) agregar(d, 'Banco Andino', 'Pago tarjeta', 'Tarjeta Morada', '', '', 275000);
        if (delMes === 16) agregar(d, 'Banco Andino', 'Pago tarjeta', 'Préstamo de estudio', '', '', 80000);
        if (delMes === 20) agregar(d, 'Morada', 'Ingreso', '', 'Rendimientos', 'Rendimientos', 31000 + (d % 5) * 900);
        if (delMes === 24) agregar(d, 'Banco Andino', 'Transferencia', 'Billetera digital', '', '', 125000);
        if (d % 3 === 0) agregar(d, 'Efectivo', 'Gasto', '', 'Comida', 'Almuerzo', 14000 + (d % 5) * 1500);
        if (d % 4 === 1) agregar(d, 'Efectivo', 'Gasto', '', 'Transporte', 'Buses', 9600 + (d % 3) * 2400);
        if (d % 9 === 4) agregar(d, 'Tarjeta Morada', 'Gasto', '', 'Comida', 'Mercado', 48000 + (d % 11) * 5000);
        if (d % 13 === 6) agregar(d, 'Billetera digital', 'Gasto', '', 'Ocio', 'Salida con amigos', 26000 + (d % 4) * 9000);
        if (d % 41 === 10) agregar(d, 'Billetera digital', 'Gasto', '', 'Familia', 'Regalo', 45000);
      }
      agregar(130, 'Banco Andino', 'Ingreso', '', 'Extraordinario', 'Beca', 2400000);
      agregar(87, 'Morada', 'Transferencia', 'CDT Morada', '', 'Apertura de CDT', 5000000);
      agregar(60, 'Efectivo', 'Gasto', '', 'Ajuste', 'Ajuste de saldo', 35000);
      agregar(30, 'Banco Andino', 'Transferencia', 'Dólares', '', 'Compra de dólares', 200000, 48.5);
      agregar(20, 'Morada', 'Gasto', '', 'Impuestos y comisiones', '4x1000', 8700);
      agregar(8, 'Banco Andino', 'Transferencia', 'CDT Andino', '', 'Apertura de CDT', 1000000);
      if (caso === 'muchos') {
        for (var i = 0; i < 1200; i++) agregar(i % DIAS, 'Efectivo', 'Gasto', '', 'Transporte', 'Bus ' + (i + 1), 100 + i % 9);
      }
    }
    movs.sort(function (a, b) { return a[1].texto < b[1].texto ? -1 : 1; });
    movs.forEach(function (m, i) { m[0] = i + 1; });

    return {
      Cuentas: cuentas,
      Categorias: categorias,
      Movimientos: [ENC_MOV].concat(movs),
      Presupuestos: [['Categoria', 'TopeMensual'], ['Comida', 400000], ['Transporte', 90000], ['Ocio', 60000]]
    };
  };
});
