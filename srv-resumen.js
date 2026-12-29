/**
 * Finanzas App — Pestaña "Resumen" de la hoja.
 *
 * Para mirar las finanzas sin abrir la app: saldos por cuenta con los totales
 * (disponible, ahorro, deudas, patrimonio), el neto de cada mes y los gastos
 * por categoría de este mes y el anterior.
 *
 * Todo son FÓRMULAS, no números copiados: así la pestaña está al día aunque se
 * registre escribiendo directo en la hoja. Pero los saldos que muestra la app
 * los sigue calculando srv-saldos.js; la pestaña es solo una vista. Para que
 * una diferencia entre los dos cálculos no pase desapercibida, cada vez que se
 * abre la app el código anota su suma de saldos en Config (ControlSaldos) y la
 * pestaña la compara con la suya. Si no coinciden, manda la app.
 *
 * La pestaña se crea sola en la hoja de cada persona la primera vez que abre
 * la app (la app corre con la cuenta de quien la abre: es la única forma de
 * llegar a la hoja de otro usuario), y se rehace cuando cambia RESUMEN_VERSION.
 * Nada de esto puede tumbar la app: si algo falla, la app sigue sin pestaña.
 */

// Súbelo cuando cambien las fórmulas o el diseño: cada hoja se rehace al abrir.
var RESUMEN_VERSION = '6';

// Marca que distingue NUESTRA pestaña de una "Resumen" que la persona ya tuviera.
var RESUMEN_META = 'finanzasApp.resumen';

// Fila donde empieza la lista de cuentas (la llena una fórmula que se desborda
// hacia abajo, por eso los totales van arriba y no al final).
var RESUMEN_FILA_CUENTAS = 14;

/**
 * Crea o rehace la pestaña si falta o es de otra versión. Barato cuando ya está
 * al día (una lectura de Config que ya se hizo y un getSheetByName).
 * Devuelve si pudo haber escrito en Config.
 *
 * Corre dentro del mantenimiento de calcularDatos_, que ya tiene el candado.
 */
function asegurarResumen_(ss, claves) {
  try {
    if (claves.ResumenVersion === RESUMEN_VERSION && claves.ResumenHoja &&
        ss.getSheetByName(claves.ResumenHoja)) return false;

    var nombre = construirResumen_(ss);
    var config = ss.getSheetByName('Config');
    escribirConfigClave_(config, 'ResumenHoja', nombre);
    escribirConfigClave_(config, 'ResumenVersion', RESUMEN_VERSION);
    SpreadsheetApp.flush();
  } catch (e) {
    console.error('No se pudo crear la pestaña Resumen: ' + e.message);
  }
  return true;
}

/**
 * Anota la suma de saldos que calculó la app (cada cuenta en su moneda, sin
 * tasas, para que el control no dependa de cómo se mueva el dólar). Solo
 * escribe si cambió, así abrir la app sin registrar nada no toca la hoja.
 */
function anotarControlResumen_(ss, config, cuentas, hoy) {
  try {
    var claves = clavesDe_(config);
    var suma = 0;
    cuentas.forEach(function (c) { suma += c.saldo; });
    suma = Math.round(suma * 100) / 100;
    if (numero_(claves.ControlSaldos) === suma && claves.ControlFecha === hoy &&
        String(claves.ControlSaldos) !== '') return;
    var hoja = ss.getSheetByName('Config');
    [['ControlSaldos', suma], ['ControlFecha', hoy]].forEach(function (par) {
      if (claves[par[0]] === String(par[1])) return;
      // Si la clave ya tiene su fila se escribe ahí, sin volver a buscarla en la hoja
      var fila = config.map(function (f) { return String(f[5] || '').trim(); }).indexOf(par[0]) + 1;
      if (!fila) return escribirConfigClave_(hoja, par[0], par[1]);
      if (typeof par[1] === 'string') escribirFechaTexto_(hoja.getRange(fila, 7), par[1]);
      else hoja.getRange(fila, 7).setValue(par[1]);
    });
  } catch (e) {
    console.error('No se pudo anotar el control del Resumen: ' + e.message);
  }
}

/** Enlace directo a la pestaña (o '' si todavía no existe). */
function urlResumen_(ss, claves) {
  try {
    var hoja = claves.ResumenHoja && ss.getSheetByName(claves.ResumenHoja);
    return hoja ? ss.getUrl().replace(/\/edit.*$/, '') + '/edit#gid=' + hoja.getSheetId() : '';
  } catch (e) {
    return '';
  }
}

/** La pestaña que creó la app (por su marca, aunque la hayan renombrado), o null. */
function buscarHojaResumen_(ss) {
  var encontradas = ss.createDeveloperMetadataFinder().withKey(RESUMEN_META).find();
  for (var i = 0; i < encontradas.length; i++) {
    var loc = encontradas[i].getLocation();
    if (loc.getLocationType() === SpreadsheetApp.DeveloperMetadataLocationType.SHEET) {
      return loc.getSheet();
    }
  }
  return null;
}

/** Arma la pestaña desde cero y devuelve su nombre. */
function construirResumen_(ss) {
  var hoja = buscarHojaResumen_(ss);
  if (hoja) {
    hoja.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach(function (p) { p.remove(); });
    hoja.clear();
    hoja.getRange(1, 1, hoja.getMaxRows(), hoja.getMaxColumns()).clearDataValidations();
  } else {
    // Si la persona ya tenía su propia "Resumen", no se toca: la nuestra va aparte.
    var nombre = 'Resumen', n = 2;
    if (ss.getSheetByName(nombre)) nombre = 'Resumen (app)';
    while (ss.getSheetByName(nombre)) nombre = 'Resumen (app ' + (n++) + ')';
    hoja = ss.insertSheet(nombre, 0);
    hoja.addDeveloperMetadata(RESUMEN_META, RESUMEN_VERSION);
  }

  var pos = columnasExtra_(ss.getSheetByName('Cuentas').getDataRange().getValues()[0]);
  enIngles_(ss, function () { escribirContenidoResumen_(hoja, letraDeColumna_(pos.Producto)); });
  return hoja.getName();
}

/** 0 -> 'A', 7 -> 'H', 26 -> 'AA'. */
function letraDeColumna_(i) {
  return (i >= 26 ? letraDeColumna_(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26);
}

/**
 * Textos, fórmulas y formato de la pestaña (la hoja ya está vacía).
 * `colProducto`: letra de la columna Producto de Cuentas.
 */
function escribirContenidoResumen_(hoja, colProducto) {
  var f = RESUMEN_FILA_CUENTAS;
  hoja.getRange('A1:B2').setValues([
    ['Resumen', ''],
    ['La crea la app y se actualiza sola. No escribas aquí: se rehace en cada versión.', '']
  ]);

  // Totales
  hoja.getRange('A4:B4').setValues([['Totales (en COP)', '']]);
  hoja.getRange('A5:A10').setValues([['Disponible'], ['Ahorro y otros'], ['Deudas'], ['Patrimonio'], ['Control'], ['Filas por revisar']]);
  var rango = function (col) { return col + f + ':' + col; };
  hoja.getRange('B5').setFormula('=IF(COUNTIF(' + rango('C') + ', "Disponible")=0, "Marca en la app qué cuentas son disponibles", ' +
    'SUMIF(' + rango('C') + ', "Disponible", ' + rango('F') + '))');
  hoja.getRange('B6').setFormula('=SUMIF(' + rango('C') + ', "Ahorro y otros", ' + rango('F') + ')');
  hoja.getRange('B7').setFormula('=SUMIF(' + rango('C') + ', "Deuda", ' + rango('F') + ')');
  hoja.getRange('B8').setFormula('=SUM(' + rango('F') + ')');
  hoja.getRange('B9').setFormula(formulaControlResumen_(rango('E')));
  hoja.getRange('B10').setFormula(formulaRevisarResumen_());

  // Saldos por cuenta
  hoja.getRange(f - 2, 1).setValue('Saldos por cuenta');
  hoja.getRange(f - 1, 1, 1, 6).setValues([['Cuenta', 'Tipo', 'Grupo', 'Moneda', 'Saldo', 'Saldo en COP']]);
  hoja.getRange(f, 1).setFormula(formulaSaldosResumen_(colProducto));

  // Neto de cada mes
  hoja.getRange('H3').setValue('Neto de cada mes (en COP)');
  hoja.getRange('H4:M4').setValues([['Mes', 'Ingresos', 'Gastos', 'Neto', 'Aparte', 'Acumulado']]);
  hoja.getRange('H5').setFormula(formulaMesesResumen_());

  // Gastos por categoría
  hoja.getRange('O3').setValue('Gastos por categoría (en COP)');
  hoja.getRange('O4:Q4').setValues([['Categoría', 'Este mes', 'Mes pasado']]);
  hoja.getRange('O5').setFormula(formulaCategoriasResumen_());

  // Formato
  hoja.getRange('A1').setFontSize(16).setFontWeight('bold');
  hoja.getRange('A2').setFontColor('#666666').setFontStyle('italic');
  [hoja.getRange('A4'), hoja.getRange(f - 2, 1), hoja.getRange('H3'), hoja.getRange('O3')]
    .forEach(function (r) { r.setFontWeight('bold').setFontSize(12); });
  [hoja.getRange(f - 1, 1, 1, 6), hoja.getRange('H4:M4'), hoja.getRange('O4:Q4')]
    .forEach(function (r) { r.setFontWeight('bold').setBackground('#EEF0FB'); });
  hoja.getRange('A5:B8').setFontWeight('bold');
  hoja.getRange('B5:B8').setNumberFormat('"$"#,##0');
  hoja.getRange(rango('E')).setNumberFormat('#,##0.00');
  hoja.getRange(rango('F')).setNumberFormat('"$"#,##0');
  hoja.getRange('I5:M').setNumberFormat('"$"#,##0');
  hoja.getRange('P5:Q').setNumberFormat('"$"#,##0');
  hoja.setColumnWidth(1, 170);
  hoja.setColumnWidth(2, 150);
  [3, 4].forEach(function (c) { hoja.setColumnWidth(c, 110); });
  [5, 6].forEach(function (c) { hoja.setColumnWidth(c, 130); });
  hoja.setColumnWidth(7, 24);
  hoja.setColumnWidth(8, 80);
  [9, 10, 11, 12, 13].forEach(function (c) { hoja.setColumnWidth(c, 115); });
  hoja.setColumnWidth(14, 24);
  hoja.setColumnWidth(15, 150);
  [16, 17].forEach(function (c) { hoja.setColumnWidth(c, 115); });

  // Aviso (no bloqueo) al editar: el dueño de la hoja siempre podría quitarlo,
  // y bloquear del todo solo serviría para confundir.
  hoja.protect().setDescription('La crea la app; se rehace sola').setWarningOnly(true);
}

// ------------------------------------------------ Fórmulas
//
// Repiten la regla de srv-saldos.js con los mismos casos raros: fechas que son
// texto (o fecha real si alguien la tecleó en la hoja), filas sin ID que la app
// ignora, la fecha de corte de cada cuenta, "Pago tarjeta" igual que una
// transferencia, ValorDestino entre monedas y la tasa de Config (la automática
// o, si falla, la última que se vio). Ningún nombre de cuenta va escrito a mano:
// todo sale de la pestaña Cuentas, así sirve igual en la hoja de cualquiera.

/** Pedazos que se repiten entre fórmulas. */
var RESUMEN_F = {
  // Fecha 'yyyy-mm-dd' como texto, venga como texto o como fecha real
  // (sin TEXT(...,"yyyy"), cuyos códigos cambian con el idioma de la hoja).
  fecha: 'LAMBDA(f, IF(ISNUMBER(f), YEAR(f)&"-"&TEXT(MONTH(f),"00")&"-"&TEXT(DAY(f),"00"), LEFT(TO_TEXT(f),10)))',
  // Tasa a COP de una moneda: la automática si es un número > 0; si no, la guardada.
  tasa: 'LAMBDA(m, IF(OR(m="", m="COP"), 1, LET(' +
    'a, IFERROR(XLOOKUP(m, Config!A2:A, Config!B2:B), ""), ' +
    'b, IFERROR(XLOOKUP(m, Config!A2:A, Config!C2:C), 0), ' +
    'IF(ISNUMBER(a), IF(a>0, a, N(b)), N(b)))))',
  disponibles: 'IFERROR(XLOOKUP("CuentasDisponibles", Config!F:F, Config!G:G), "")'
};

/** Columnas de Movimientos que usan las fórmulas, con la fecha ya normalizada. */
function letMovimientos_() {
  return 'id, Movimientos!A2:A, ' +
    'fe, MAP(Movimientos!B2:B, ' + RESUMEN_F.fecha + '), ' +
    'mc, Movimientos!C2:C, tp, Movimientos!D2:D, md, Movimientos!E2:E, ' +
    'cat, Movimientos!F2:F, v, Movimientos!H2:H, vd, Movimientos!I2:I, ' +
    'vale, (id<>""), ';
}

/** Tasa de cada movimiento según la moneda de su cuenta (como resumenMensual_). */
function letTasaMovimiento_() {
  return 'tasaDe, ' + RESUMEN_F.tasa + ', ' +
    'tm, MAP(mc, LAMBDA(c, IF(c="", 1, tasaDe(TRIM(IFERROR(XLOOKUP(c, Cuentas!A2:A, Cuentas!G2:G), "")))))), ' +
    'mes, MAP(fe, LAMBDA(f, LEFT(f, 7))), ';
}

/** Lista de cuentas: Cuenta | Tipo | Grupo | Moneda | Saldo | Saldo en COP. */
function formulaSaldosResumen_(colProducto) {
  return '=ARRAYFORMULA(LET(' +
    'ok, (Cuentas!A2:A<>"")*(Cuentas!B2:B<>""), ' +
    'IF(SUM(ok)=0, "Todavía no hay cuentas: créalas desde la app", LET(' +
    'cu, FILTER(Cuentas!A2:A, ok), ini, FILTER(Cuentas!B2:B, ok), ' +
    'co, MAP(FILTER(Cuentas!C2:C, ok), ' + RESUMEN_F.fecha + '), ' +
    'ti, MAP(FILTER(Cuentas!F2:F&"", ok), ini, LAMBDA(t, b, IF(t<>"", t, IF(b<0, "Deuda", "Activo")))), ' +
    'mo, MAP(FILTER(Cuentas!G2:G&"", ok), LAMBDA(m, IF(TRIM(m)="", "COP", TRIM(m)))), ' +
    letMovimientos_() +
    'esT, (tp="Transferencia")+(tp="Pago tarjeta"), ' +
    'signo, (tp="Ingreso")-(tp="Gasto")-esT, ' +
    'entra, IF(ISNUMBER(vd)*(vd>0), vd, v), ' +
    'sal, MAP(cu, ini, co, LAMBDA(c, i, k, i + SUMPRODUCT(vale*(fe>=k)*((mc=c)*signo*v + (md=c)*esT*entra)))), ' +
    // El grupo sale de la columna Producto. Quien no la haya llenado sigue con
    // su lista CuentasDisponibles de Config, como antes de v13.
    'pr, FILTER(Cuentas!' + colProducto + '2:' + colProducto + '&"", ok), ' +
    'lista, ' + RESUMEN_F.disponibles + ', ' +
    'gr, MAP(cu, ti, pr, LAMBDA(c, t, p, IF(t="Deuda", "Deuda", ' +
      'IF(p<>"", IF(p="Disponible", "Disponible", "Ahorro y otros"), ' +
      'IF(IFERROR(COUNTIF(SPLIT(lista, "|"), c), 0)>0, "Disponible", "Ahorro y otros"))))), ' +
    'tasaDe, ' + RESUMEN_F.tasa + ', ' +
    'cop, MAP(sal, mo, LAMBDA(s, m, s*tasaDe(m))), ' +
    'HSTACK(cu, ti, gr, mo, sal, cop)))))';
}

/** Fórmula: ¿la categoría va aparte? La misma regla de esAparte_. */
function aparteResumen_() { return '(((cat="' + CAT_AJUSTE + '")+(cat="' + CAT_EXTRAORDINARIO + '"))>0)'; }

/**
 * Mes | Ingresos | Gastos | Neto | Aparte | Acumulado, del más reciente al más
 * viejo. Las mismas cifras de Análisis: los ajustes y lo extraordinario van aparte.
 */
function formulaMesesResumen_() {
  return '=IFERROR(ARRAYFORMULA(LET(' +
    letMovimientos_() + letTasaMovimiento_() +
    'ap, 1*' + aparteResumen_() + ', ' +
    'meses, SORT(UNIQUE(FILTER(mes, vale)), 1, TRUE), ' +
    'ing, MAP(meses, LAMBDA(m, SUMPRODUCT(vale*(mes=m)*(tp="Ingreso")*(1-ap)*v*tm))), ' +
    'gas, MAP(meses, LAMBDA(m, SUMPRODUCT(vale*(mes=m)*(tp="Gasto")*(1-ap)*v*tm))), ' +
    'apa, MAP(meses, LAMBDA(m, SUMPRODUCT(vale*(mes=m)*ap*((tp="Ingreso")-(tp="Gasto"))*v*tm))), ' +
    'neto, MAP(ing, gas, LAMBDA(a, b, a-b)), ' +
    'acum, SCAN(0, MAP(neto, apa, LAMBDA(a, b, a+b)), LAMBDA(s, x, s+x)), ' +
    'SORT(HSTACK(meses, ing, gas, neto, apa, acum), 1, FALSE))), "Todavía no hay movimientos")';
}

/** Gastos por categoría de este mes y el anterior (sin lo que va aparte), de mayor a menor. */
function formulaCategoriasResumen_() {
  return '=IFERROR(ARRAYFORMULA(LET(' +
    letMovimientos_() + letTasaMovimiento_() +
    'hoy, TODAY(), ' +
    'esteMes, YEAR(hoy)&"-"&TEXT(MONTH(hoy),"00"), ' +
    'antes, EDATE(hoy, -1), mesPasado, YEAR(antes)&"-"&TEXT(MONTH(antes),"00"), ' +
    'gasto, vale*(tp="Gasto")*(1-' + aparteResumen_() + '), ' +
    'cats, UNIQUE(FILTER(cat&"", gasto*((mes=esteMes)+(mes=mesPasado)))), ' +
    'este, MAP(cats, LAMBDA(c, SUMPRODUCT(gasto*(cat&""=c)*(mes=esteMes)*v*tm))), ' +
    'pasado, MAP(cats, LAMBDA(c, SUMPRODUCT(gasto*(cat&""=c)*(mes=mesPasado)*v*tm))), ' +
    'nombres, MAP(cats, LAMBDA(c, IF(c="", "Sin categoría", c))), ' +
    'SORT(HSTACK(nombres, este, pasado), 2, FALSE))), "Sin gastos este mes ni el pasado")';
}

/**
 * Compara la suma de saldos de la pestaña con la que anotó la app. Avisa
 * también de montos guardados como texto: la app los entiende ("20.000") pero
 * una fórmula los suma mal o no los suma, y esa sería la diferencia.
 */
function formulaControlResumen_(rangoSaldos) {
  return '=LET(' +
    'suma, SUM(' + rangoSaldos + '), ' +
    'ctrl, IFERROR(XLOOKUP("ControlSaldos", Config!F:F, Config!G:G), ""), ' +
    'fecha, IFERROR(XLOOKUP("ControlFecha", Config!F:F, Config!G:G), ""), ' +
    'textos, SUMPRODUCT((Movimientos!A2:A<>"")*ISTEXT(Movimientos!H2:H)), ' +
    'IF(textos>0, "⚠ Hay "&textos&" montos guardados como texto en Movimientos: revísalos, la hoja puede sumarlos mal", ' +
    'IF(ctrl="", "Abre la app una vez para comprobar", ' +
    'IF(ABS(suma-N(ctrl))<0.01, "✓ Cuadra con la app (revisado "&fecha&")", ' +
    '"⚠ No cuadra con la app (diferencia "&ROUND(suma-N(ctrl), 2)&"). Si registraste fuera de la app, ábrela para volver a comprobar."))))';
}

/** Qué filas de Movimientos tienen algo mal: la misma regla de srv-revision.js. */
function formulaRevisarResumen_() {
  var tipos = TIPOS_VALIDOS.map(function (t) { return '(tp="' + t + '")'; }).join('+');
  return '=ARRAYFORMULA(LET(' +
    letMovimientos_() +
    'hay, (id<>"")+(mc<>"")+(tp<>"")+(v<>"")>0, ' +
    'doble, (tp="Transferencia")+(tp="Pago tarjeta"), ' +
    'esCuenta, LAMBDA(x, ISNUMBER(MATCH(x, Cuentas!A2:A, 0))), ' +
    'mala, hay*(((id="")+NOT(REGEXMATCH(fe, "^\\d{4}-\\d{2}-\\d{2}$"))+((' + tipos + ')=0)' +
      '+NOT(esCuenta(mc))+doble*NOT(esCuenta(md))+NOT(ISNUMBER(v))+(N(v)<=0))>0), ' +
    'IF(SUM(mala)=0, "✓ Ninguna", ' +
    '"⚠ "&TEXTJOIN(", ", TRUE, FILTER(ROW(Movimientos!A2:A), mala))&". Abre la app para ver qué les falta")))';
}
