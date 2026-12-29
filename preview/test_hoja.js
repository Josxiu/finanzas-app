/**
 * El backend real contra una hoja de mentira: actualización de hojas viejas,
 * filas escritas a mano, CDT, grupos, recurrentes y reintentos.
 *
 * Uso:  node preview/test_hoja.js      (sale 1 si algo falla)
 */
const { cargarBackend } = require('./cargar_backend.js');

let fallos = 0;
function check(nombre, cond, detalle) {
  console.log((cond ? 'OK ' : 'XX ') + nombre + (cond || detalle === undefined ? '' : '  -> ' + JSON.stringify(detalle)));
  if (!cond) fallos++;
}
const igual = (n, a, b) => check(n, JSON.stringify(a) === JSON.stringify(b), { obtenido: a, esperado: b });
const titulo = (t) => console.log('\n--- ' + t + ' ---');
function error(fn) { try { fn(); return ''; } catch (e) { return e.message; } }

const T = (texto) => ({ texto }); // celda en formato texto, como las que escribe la app
const HOY = new Date('2026-12-29T15:00:00Z');
const nuevo = () => cargarBackend({ tasas: { USD: 4000, EUR: 4700 }, ahora: () => HOY });

const CATEGORIAS = [['Categoria', 'TipoSugerido', 'Icono'], ['Comida', 'Gasto', 'i:comida'], ['Sueldo', 'Ingreso', 'i:salario']];
const MOVS = [
  ['ID', 'Fecha', 'Cuenta', 'Tipo', 'CuentaDestino', 'Categoria', 'Descripcion', 'Valor', 'ValorDestino', 'UID'],
  [1, T('2026-11-02'), 'Azul', 'Ingreso', '', 'Sueldo', '', 500000],
  [2, T('2026-12-03'), 'Azul', 'Gasto', '', 'Comida', 'Almuerzo', 20000.5],
  [4, T('2026-12-04'), 'Azul', 'Transferencia', 'Verde', '', '', 100000],
  [5, T('2026-12-05'), 'Azul', 'Pago tarjeta', 'Tarjeta', '', '', 30000],
  [6, T('2026-12-06'), 'Azul', 'Transferencia', 'Dólares', '', '', 40000, 10]
];
const CUENTAS = [
  ['Cuenta', 'SaldoInicial', 'FechaCorte', 'Color', 'Nota', 'Tipo', 'Moneda'],
  ['Azul', 1000000, T('2026-11-01'), '#112233', 'nota', 'Activo', 'COP'],
  ['Verde', 0, T('2026-11-01'), '#00AA00', '', 'Activo', 'COP'],
  ['Dólares', 5, T('2026-11-01'), '#0000AA', '', 'Activo', 'USD'],
  ['Tarjeta', -80000, T('2026-11-01'), '#AA0000', '', 'Deuda', 'COP'],
  ['Esto es una nota al final de la hoja']
];
const actual = (extraMovs) => ({ Cuentas: CUENTAS, Categorias: CATEGORIAS, Movimientos: MOVS.concat(extraMovs || []) });
const SALDOS = { Azul: 1309999.5, Verde: 100000, 'Dólares': 15, Tarjeta: -50000 };
const saldosDe = (d) => Object.fromEntries(d.cuentas.map((c) => [c.cuenta, c.saldo]));
const filasMov = (l) => l.getSheetByName('Movimientos').getDataRange().getValues();
const foto = (l) => JSON.stringify(l.hojas.filter((h) => h.nombre !== 'Resumen')
  .map((h) => [h.nombre, h.getDataRange().getValues()]));

titulo('Hoja actual (v12.5): se actualiza sola y los saldos no cambian');
{
  const { app, google } = nuevo();
  const l = google.libroDe(actual());
  const antes = filasMov(l);
  app.abrir(l);
  const d = app.getDatos();
  igual('saldos idénticos, cuenta por cuenta', saldosDe(d), SALDOS);
  igual('patrimonio', d.patrimonio, 1309999.5 + 100000 + 15 * 4000 - 50000);
  igual('los movimientos quedan igual', filasMov(l), antes);
  const cab = l.getSheetByName('Cuentas').getDataRange().getValues()[0];
  igual('columnas nuevas al final', cab.slice(7), ['Banco', 'Producto', 'TasaEA', 'Apertura', 'Vence', 'Estado']);
  check('las cuentas sin banco quedan sueltas', d.cuentas.every((c) => c.banco === '' && c.producto === '' && !c.cerrada));
  check('sin avisos', d.avisosHoja.length === 0, d.avisosHoja);
  const f1 = foto(l), reglas = l.getSheetByName('Movimientos').reglas.length;
  app.abrir(l); app.getDatos();
  check('abrir otra vez no escribe nada', foto(l) === f1);
  // Actualización cortada a la mitad: la versión no quedó anotada
  app.escribirConfigClave_(l.getSheetByName('Config'), 'EstructuraVersion', '');
  app.abrir(l); app.getDatos();
  check('repetir la actualización deja la hoja igual', foto(l) === f1);
  igual('sin reglas de color duplicadas', l.getSheetByName('Movimientos').reglas.length, reglas);
  // Una versión futura no debe tomar por antigua una fila recién escrita a mano
  l.getSheetByName('Movimientos').appendRow(['', '2026-12-28', 'Azul', 'Gasto', '', 'Comida', 'a mano', 500]);
  app.escribirConfigClave_(l.getSheetByName('Config'), 'EstructuraVersion', '12');
  app.abrir(l);
  igual('al subir de versión, la fila a mano sí cuenta', saldosDe(app.getDatos()).Azul, SALDOS.Azul - 500);
}

titulo('Hoja vieja (sin Tipo, Moneda, ValorDestino ni UID) y con columna propia');
{
  const { app, google } = nuevo();
  const l = google.libroDe({
    Cuentas: [['Cuenta', 'SaldoInicial', 'FechaCorte', 'Color', 'Nota'],
      ['Azul', 1000, T('2026-11-01'), '#112233', ''], ['Tarjeta', -500, T('2026-11-01'), '#112233', '']],
    Categorias: CATEGORIAS,
    Movimientos: [MOVS[0].slice(0, 8), [1, '14/11/2026', 'Azul', 'Gasto', '', 'Comida', '', 100]]
  });
  app.abrir(l);
  const d = app.getDatos();
  igual('saldos', saldosDe(d), { Azul: 900, Tarjeta: -500 });
  igual('la negativa es deuda', d.cuentas[1].tipo, 'Deuda');

  const l2 = google.libroDe(Object.assign(actual(), {
    Cuentas: CUENTAS.map((f, i) => i === 0 ? f.concat('Mi columna') : i === 1 ? f.concat('dato mío') : f)
  }));
  app.abrir(l2); app.getDatos();
  const c = l2.getSheetByName('Cuentas').getDataRange().getValues();
  check('no pisa la columna de la persona', c[0][7] === 'Mi columna' && c[1][7] === 'dato mío' && c[0][8] === 'Banco', c[0]);
  app.abrir(l2); app.reordenarCuentas(['Verde', 'Azul', 'Dólares', 'Tarjeta']);
  const c2 = l2.getSheetByName('Cuentas').getDataRange().getValues();
  check('al reordenar, su columna va con la cuenta', c2[2][0] === 'Azul' && c2[2][7] === 'dato mío' && c2[1][7] === '', c2.slice(0, 3));
}

titulo('Hoja nueva (persona que entra por primera vez)');
{
  const { app, google } = nuevo();
  const d = app.getDatos();
  igual('sin cuentas ni movimientos', [d.cuentas.length, d.movimientos.length], [0, 0]);
  const l = google.libros[google.props.SPREADSHEET_ID];
  app.abrir(l);
  const d2 = app.agregarCuenta({ cuenta: 'Mi banco', saldoInicial: 5000, color: '#123456', banco: 'Mío', producto: 'Disponible' });
  igual('primera cuenta', [d2.cuentas[0].saldo, d2.cuentas[0].banco, d2.cuentas[0].producto], [5000, 'Mío', 'Disponible']);
}

titulo('Filas escritas a mano');
{
  const { app, google } = nuevo();
  const l = google.libroDe(actual());
  app.abrir(l); app.getDatos();
  const h = l.getSheetByName('Movimientos');
  h.appendRow(['', '28/12/2026', 'azul ', 'gasto', '', 'Comida', 'A mano', 15000]);
  app.abrir(l);
  let d = app.getDatos();
  igual('completa: cuenta en el saldo', d.cuentas[0].saldo, SALDOS.Azul - 15000);
  igual('recibe el siguiente ID y se normaliza', filasMov(l)[6].slice(0, 4), [7, '2026-12-28', 'Azul', 'Gasto']);
  igual('sale en la app', [d.movimientos[0].id, d.movimientos[0].fecha], [7, '2026-12-28']);
  h.appendRow(['', '2026-12-28', 'Morda', 'Gasto', '', 'Comida', '', 1000]);
  h.appendRow(['', '', 'Azul', 'Gasto', '', 'Comida', '', '']);
  app.abrir(l); d = app.getDatos();
  igual('las malas no cuentan', d.cuentas[0].saldo, SALDOS.Azul - 15000);
  igual('y se avisa la fila', d.avisosHoja.map((a) => a.fila), [8, 9]);
  check('diciendo qué falta', /Morda.*no existe/.test(d.avisosHoja[0].texto) && /falta la fecha/.test(d.avisosHoja[1].texto), d.avisosHoja);
  check('sin ponerles ID', filasMov(l)[7][0] === '');
  h.getRange(8, 3).setValue('Verde');
  app.abrir(l); d = app.getDatos();
  igual('al corregirla, cuenta', [d.cuentas[1].saldo, d.avisosHoja.length], [99000, 1]);
  google.candado.ocupado = true;
  h.appendRow(['', '2026-12-28', 'Azul', 'Gasto', '', 'Comida', '', 1]);
  app.abrir(l); d = app.getDatos();
  check('con otra escritura en curso, abre igual y no toca la hoja', filasMov(l)[9][0] === '' && d.cuentas[0].saldo === SALDOS.Azul - 15000);
}

titulo('Copiar y pegar una fila (ID y UID repetidos)');
{
  const { app, google } = nuevo();
  const copia = [2, T('2026-12-03'), 'Azul', 'Gasto', '', 'Comida', 'Almuerzo', 20000.5, '', 'u2'];
  const l = google.libroDe(actual([copia, copia]));
  app.abrir(l);
  const d = app.getDatos();
  igual('el saldo es el que ya era (las tres suman)', d.cuentas[0].saldo, SALDOS.Azul - 20000.5 * 2);
  const ids = filasMov(l).slice(1).map((f) => f[0]);
  igual('cada fila con su ID', ids, [1, 2, 4, 5, 6, 7, 8]);
  igual('un solo UID', filasMov(l).filter((f) => f[9] === 'u2').length, 1);
  app.abrir(l); app.borrarMovimiento(8);
  igual('borrar toca la correcta', filasMov(l).length, 7);
}

titulo('Lo que ya estaba mal antes de v13 no se corrige solo');
{
  const { app, google } = nuevo();
  const l = google.libroDe(actual([
    ['', T('2026-12-10'), 'Azul', 'Gasto', '', 'Comida', 'sin ID', 7000],
    [9, T('14/12/2026'), 'Azul', 'Gasto', '', 'Comida', 'fecha rara', 8000],
    [10, T('2026-12-10'), 'Azull', 'Gasto', '', 'Comida', 'cuenta mal', 9000]
  ]));
  app.abrir(l);
  let d = app.getDatos();
  igual('saldos iguales a los de antes', d.cuentas[0].saldo, SALDOS.Azul);
  igual('las tres avisan', d.avisosHoja.map((a) => a.fila), [7, 8, 9]);
  l.getSheetByName('Movimientos').getRange(7, 10).setValue('');
  app.abrir(l); d = app.getDatos();
  igual('la persona decide contarla', d.cuentas[0].saldo, SALDOS.Azul - 7000);
}

titulo('CDT: abrir, reintentar y cerrar');
{
  const { app, google } = nuevo();
  const l = google.libroDe(actual());
  app.abrir(l);
  const base = app.getDatos();
  const op = { uid: 'cdt1', nombre: 'CDT Azul', origen: 'Azul', monto: 800000, tasaEA: 9.75, apertura: '2026-12-02', vence: '2027-01-03' };
  let d = app.abrirCDT(op);
  const cdt = () => d.cuentas.find((c) => c.cuenta === 'CDT Azul');
  igual('el patrimonio no cambia', d.patrimonio, base.patrimonio);
  igual('capital en el CDT', [cdt().saldo, cdt().producto, cdt().tasaEA, cdt().vence], [800000, 'CDT', 9.75, '2027-01-03']);
  igual('los dos quedan en el mismo banco', d.cuentas.filter((c) => c.banco === 'Azul').map((c) => c.producto), ['Disponible', 'CDT']);
  app.abrir(l); d = app.abrirCDT(op);
  igual('reintentar no duplica', [cdt().saldo, d.cuentas.length], [800000, 5]);
  check('nombre repetido se rechaza', /Ya existe/.test(error(() => app.abrirCDT({ ...op, uid: 'otro' }))));

  const cierre = { uid: 'fin1', cuenta: 'CDT Azul', destino: 'Azul', recibido: 806000, fecha: '2026-12-29' };
  app.abrir(l); d = app.cerrarCDT(cierre);
  igual('capital e intereses al disponible', d.cuentas[0].saldo, SALDOS.Azul + 6000);
  igual('CDT en cero y cerrado', [cdt().saldo, cdt().cerrada], [0, true]);
  igual('solo los intereses suman', d.patrimonio, base.patrimonio + 6000);
  const n = filasMov(l).length;
  app.abrir(l); d = app.cerrarCDT(cierre);
  igual('reintentar el cierre no duplica', filasMov(l).length, n);
  check('cerrar otra vez se rechaza', /ya está cerrado/.test(error(() => app.cerrarCDT({ ...cierre, uid: 'fin2' }))));

  app.abrir(l); app.abrirCDT({ ...op, uid: 'cdt2', nombre: 'Otro' });
  app.abrir(l); d = app.cerrarCDT({ ...cierre, uid: 'fin3', cuenta: 'Otro', recibido: 799000 });
  igual('si devuelven menos, es un gasto', d.patrimonio, base.patrimonio + 5000);

  // Cierre cortado entre los intereses y la transferencia
  app.abrir(l); app.abrirCDT({ ...op, uid: 'cdt3', nombre: 'Tercero' });
  app.abrir(l); app.agregarMovimiento({ uid: 'fin4-interes', fecha: '2026-12-29', tipo: 'Ingreso', cuenta: 'Tercero', categoria: 'Rendimientos', valor: 6000 });
  app.abrir(l); d = app.cerrarCDT({ ...cierre, uid: 'fin4', cuenta: 'Tercero' });
  igual('un cierre cortado se termina sin repetir intereses', d.patrimonio, base.patrimonio + 11000);
}

titulo('Cuentas: columnas nuevas y nombres que se propagan');
{
  const { app, google } = nuevo();
  const l = google.libroDe({ ...actual(), Recurrentes: [
    ['Id', 'Activo', 'Dia', 'Tipo', 'Cuenta', 'CuentaDestino', 'Categoria', 'Descripcion', 'Valor', 'UltimoMesGenerado'],
    [1, 'Si', 28, 'Gasto', 'Azul', '', 'Comida', 'Plan', 10000, T('2026-12')]] });
  app.abrir(l); app.getDatos();
  app.abrir(l); let d = app.editarCuenta('Azul', { banco: 'Banco Azul', producto: 'Disponible' });
  igual('se agrupa', [d.cuentas[0].banco, d.cuentas[0].producto], ['Banco Azul', 'Disponible']);
  igual('sin tocar el saldo', d.cuentas[0].saldo, SALDOS.Azul);
  app.abrir(l); d = app.reordenarCuentas(['Tarjeta', 'Azul', 'Verde', 'Dólares']);
  igual('el banco viaja con la cuenta', d.cuentas.map((c) => c.banco), ['', 'Banco Azul', '', '']);
  igual('y los saldos', saldosDe(d), { Tarjeta: -50000, Azul: SALDOS.Azul, Verde: 100000, 'Dólares': 15 });
  app.abrir(l); d = app.editarCuenta('Azul', { nombre: 'Celeste' });
  igual('renombrar llega a los recurrentes', d.recurrentes[0].cuenta, 'Celeste');
  igual('y conserva el banco y el saldo', [d.cuentas[1].banco, d.cuentas[1].saldo], ['Banco Azul', SALDOS.Azul]);
}

titulo('Recurrentes: una vez al mes aunque se abra mil veces');
{
  const { app, google } = nuevo();
  const l = google.libroDe({ ...actual(), Recurrentes: [
    ['Id', 'Activo', 'Dia', 'Tipo', 'Cuenta', 'CuentaDestino', 'Categoria', 'Descripcion', 'Valor', 'UltimoMesGenerado'],
    [], [1, 'Si', 5, 'Gasto', 'Azul', '', 'Comida', 'Plan', 10000, '']] });
  for (let i = 0; i < 4; i++) { app.abrir(l); app.getDatos(); }
  igual('un solo movimiento', filasMov(l).filter((f) => f[6] === 'Plan').length, 1);
  igual('queda marcado en su fila', l.getSheetByName('Recurrentes').getRange(3, 10).getValue(), '2026-12');
}

titulo('Movimientos desde la app');
{
  const { app, google } = nuevo();
  const l = google.libroDe(actual());
  const m = { fecha: '2026-12-29', cuenta: 'Azul', tipo: 'Gasto', categoria: 'Comida', descripcion: '=1+1', valor: 1000, uid: 'a1' };
  app.abrir(l); app.agregarMovimiento({ ...m });
  app.abrir(l); let d = app.agregarMovimiento({ ...m });
  igual('la cola sin conexión no duplica', d.cuentas[0].saldo, SALDOS.Azul - 1000);
  igual('una descripción no se vuelve fórmula', d.movimientos[0].descripcion, '=1+1');
  check('cuenta inexistente', /no existe/.test(error(() => app.agregarMovimiento({ ...m, uid: 'a2', cuenta: 'X' }))));
  check('fecha imposible', /no es válida/.test(error(() => app.agregarMovimiento({ ...m, uid: 'a3', fecha: '2026-02-31' }))));
  check('valor cero', /mayor que cero/.test(error(() => app.agregarMovimiento({ ...m, uid: 'a4', valor: 0 }))));
  const h = l.getSheetByName('Movimientos');
  h.maxF = h.getLastRow(); // hoja llena
  app.abrir(l); d = app.agregarMovimiento({ ...m, uid: 'a5' });
  igual('una hoja llena crece sola', d.cuentas[0].saldo, SALDOS.Azul - 2000);
}

titulo('Lo que va aparte en Análisis');
{
  const { app, google } = nuevo();
  const l = google.libroDe(actual([
    [7, T('2026-12-08'), 'Azul', 'Ingreso', '', 'Extraordinario', '', 9000000],
    [8, T('2026-12-08'), 'Azul', 'Gasto', '', 'Ajuste', '', 500]]));
  app.abrir(l);
  const mes = app.getDatos().resumen.meses[11];
  igual('se cuenta aparte', mes.aparte, { ingresos: 9000000, gastos: 500 });
  igual('el total del mes sigue completo', [mes.ingresos, mes.gastos], [9000000, 20500.5]);
  igual('gasto por día sin ajustes', [mes.gastoPorDia[2], mes.gastoPorDia[7]], [20000.5, 0]);
}

titulo('Viajes a la hoja: en Google cada lectura cuesta un cuarto de segundo');
{
  const { app, google } = nuevo();
  const l = google.libroDe(actual());
  app.abrir(l); app.getDatos();
  const leer = (fn) => { app.abrir(l); const antes = google.cuenta.lecturas; fn(); return google.cuenta.lecturas - antes; };
  const abrir = leer(() => app.getDatos(true));
  const guardar = leer(() => app.agregarMovimiento({ uid: 'v1', fecha: '2026-12-10', cuenta: 'Azul', tipo: 'Gasto', cuentaDestino: '', categoria: 'Comida', descripcion: '', valor: 1, valorDestino: '' }));
  console.log('   lecturas al abrir: ' + abrir + ', al guardar: ' + guardar);
  check('abrir y guardar no leen de más', abrir <= 5 && guardar <= 7, { abrir, guardar });
}

titulo('Lecturas de celdas');
{
  const { app } = nuevo();
  igual('tasa 9,75 · "9,75 %" · 9,75%', [app.tasaEA_(9.75), app.tasaEA_('9,75 %'), app.tasaEA_(0.0975), app.tasaEA_('')], [9.75, 9.75, 9.75, 0]);
  igual('letras de columna', [0, 7, 26].map(app.letraDeColumna_), ['A', 'H', 'AA']);
}

console.log('\n' + (fallos ? 'FALLOS: ' + fallos : 'TODO OK'));
process.exit(fallos ? 1 : 0);
