/**
 * Tests de la LÓGICA PURA del backend (Code.js), sin Google.
 *
 * Ejercita las funciones que hacen las cuentas: calcularSaldos_, iniciosDeMes_, calcularHistoria_ y
 * resumenMensual_. Son las que, si se rompen, dan saldos equivocados — y las
 * que el test E2E del preview solo cubre de rebote.
 *
 * Uso:  node preview/test_logica.js      (sin dependencias; sale 1 si algo falla)
 */
const { cargarBackend } = require('./cargar_backend.js');
const contexto = cargarBackend().app;
const TZ_FIJA = 'America/Bogota';
const formatDateStub = contexto.Utilities.formatDate;

// ---------------------------------------------------------------- Mini runner
let fallos = 0;
function check(nombre, cond, extra) {
  console.log((cond ? 'OK ' : 'XX ') + nombre + (cond || extra === undefined ? '' : '  -> ' + extra));
  if (!cond) fallos++;
}
function igual(nombre, a, b) {
  const ok = Math.abs(a - b) < 0.005;
  check(nombre, ok, `esperado ${b}, obtenido ${a}`);
}

// ---------------------------------------------------------------- Datos de prueba
const cuentas = [
  { cuenta: 'Banco', saldoInicial: 1000, fechaCorte: '2026-01-01', moneda: 'COP', tipo: 'Activo' },
  { cuenta: 'Efectivo', saldoInicial: 200, fechaCorte: '2026-01-01', moneda: 'COP', tipo: 'Activo' },
  { cuenta: 'Dolares', saldoInicial: 50, fechaCorte: '2026-01-01', moneda: 'USD', tipo: 'Activo' },
  { cuenta: 'Tarjeta', saldoInicial: -300, fechaCorte: '2026-01-01', moneda: 'COP', tipo: 'Deuda' },
  // Cuenta que arranca DESPUÉS: los movimientos previos a su corte no la tocan
  { cuenta: 'Nueva', saldoInicial: 500, fechaCorte: '2026-03-01', moneda: 'COP', tipo: 'Activo' }
];
const movs = [
  { id: 1, fecha: '2026-01-10', cuenta: 'Banco', tipo: 'Ingreso', cuentaDestino: '', categoria: 'Sueldo', valor: 500 },
  { id: 2, fecha: '2026-01-20', cuenta: 'Banco', tipo: 'Gasto', cuentaDestino: '', categoria: 'Comida', valor: 100 },
  { id: 3, fecha: '2026-02-05', cuenta: 'Banco', tipo: 'Transferencia', cuentaDestino: 'Efectivo', categoria: '', valor: 300 },
  { id: 4, fecha: '2026-02-15', cuenta: 'Banco', tipo: 'Pago tarjeta', cuentaDestino: 'Tarjeta', categoria: '', valor: 200 },
  // Transferencia entre monedas: sale COP y entra USD (valorDestino)
  { id: 5, fecha: '2026-02-20', cuenta: 'Banco', tipo: 'Transferencia', cuentaDestino: 'Dolares', categoria: '', valor: 400, valorDestino: 0.1 },
  // Anterior al corte de "Nueva": no debe afectarla
  { id: 6, fecha: '2026-02-25', cuenta: 'Nueva', tipo: 'Gasto', cuentaDestino: '', categoria: 'Comida', valor: 999 },
  { id: 7, fecha: '2026-03-10', cuenta: 'Nueva', tipo: 'Gasto', cuentaDestino: '', categoria: 'Comida', valor: 50 }
];

console.log('--- calcularSaldos_ ---');
const saldos = contexto.calcularSaldos_(cuentas, movs);
igual('Banco: 1000 +500 -100 -300 -200 -400', saldos.Banco, 500);
igual('Efectivo: 200 + 300 recibidos', saldos.Efectivo, 500);
igual('Dolares: 50 + 0,1 (valorDestino, no los 400)', saldos.Dolares, 50.1);
igual('Tarjeta: -300 + 200 del pago (la deuda baja)', saldos.Tarjeta, -100);
igual('Nueva: 500 - 50 (el gasto previo a su corte se ignora)', saldos.Nueva, 450);

console.log('\n--- calcularSaldos_ con corte (hastaFechaExclusiva) ---');
const saldosFeb = contexto.calcularSaldos_(cuentas, movs, '2026-02-01');
igual('Banco al 1-feb: 1000 +500 -100', saldosFeb.Banco, 1400);
igual('Efectivo al 1-feb: sin cambios', saldosFeb.Efectivo, 200);

console.log('\n--- iniciosDeMes_ == calcularSaldos_ mes a mes ---');
// Es la garantía de que la pasada única no cambió ningún número.
const meses = ['2026-01', '2026-02', '2026-03', '2026-04'];
const inicios = contexto.iniciosDeMes_(cuentas, movs, meses);
meses.forEach((m) => {
  const esperado = contexto.calcularSaldos_(cuentas, movs, m + '-01');
  cuentas.forEach((c) => {
    igual(`inicio ${m} / ${c.cuenta}`, inicios[m][c.cuenta], esperado[c.cuenta]);
  });
});

console.log('\n--- iniciosDeMes_ no altera el array recibido ---');
const copia = movs.slice();
contexto.iniciosDeMes_(cuentas, movs, ['2026-02']);
check('el orden original se conserva (trabaja sobre una copia)',
  movs.every((m, i) => m === copia[i]));

console.log('\n--- resumenMensual_ (con tasas por cuenta) ---');
const tasas = { Banco: 1, Efectivo: 1, Dolares: 4000, Tarjeta: 1, Nueva: 1 };
// Movimientos dentro de los últimos 12 meses reales, para que caigan en el rango
const hoyMes = formatDateStub(new Date(), TZ_FIJA, 'yyyy-MM');
const movsHoy = [
  { fecha: hoyMes + '-05', cuenta: 'Banco', tipo: 'Ingreso', categoria: 'Sueldo', valor: 1000 },
  { fecha: hoyMes + '-06', cuenta: 'Banco', tipo: 'Gasto', categoria: 'Comida', valor: 300 },
  { fecha: hoyMes + '-07', cuenta: 'Dolares', tipo: 'Gasto', categoria: 'Comida', valor: 2 }, // x4000
  { fecha: hoyMes + '-08', cuenta: 'Banco', tipo: 'Transferencia', cuentaDestino: 'Efectivo', categoria: '', valor: 500 }
];
const resumen = contexto.resumenMensual_(movsHoy, tasas);
igual('ingresos del mes', resumen.meses[11].ingresos, 1000);
igual('gastos del mes (300 + 2 USD x 4000)', resumen.meses[11].gastos, 8300);
check('la transferencia NO cuenta como gasto ni ingreso',
  resumen.meses[11].ingresos === 1000 && resumen.meses[11].gastos === 8300);
check('devuelve 12 meses', resumen.meses.length === 12);
igual('gasto de Comida convertido a COP', resumen.meses[11].gastosPorCategoria['Comida'], 8300);

console.log('\n--- calcularHistoria_ ---');
const historia = contexto.calcularHistoria_(cuentas, movs, '2026-03-15');
check('hay una fecha por día desde el corte más viejo',
  historia.fechas[0] === '2026-01-01' && historia.fechas[historia.fechas.length - 1] === '2026-03-15');
check('serie por cuenta del mismo largo que las fechas',
  historia.porCuenta.Banco.length === historia.fechas.length);
const iNueva = historia.fechas.indexOf('2026-02-10');
check('antes de su corte, la cuenta nueva va en null (no en 0)',
  historia.porCuenta.Nueva[iNueva] === null);
igual('saldo final de Banco en la historia coincide con calcularSaldos_',
  historia.porCuenta.Banco[historia.fechas.length - 1], saldos.Banco);

console.log('\n--- utilidades de fecha (aritmética de texto, sin Date) ---');
check('siguienteDia_ cruza fin de mes', contexto.siguienteDia_('2026-01-31') === '2026-02-01');
check('siguienteDia_ en bisiesto', contexto.siguienteDia_('2024-02-28') === '2024-02-29');
check('siguienteDia_ en no bisiesto', contexto.siguienteDia_('2026-02-28') === '2026-03-01');
check('siguienteDia_ cruza fin de año', contexto.siguienteDia_('2026-12-31') === '2027-01-01');
check('ultimosMeses_ devuelve 12 y termina en el mes dado',
  contexto.ultimosMeses_('2026-07', 12).length === 12 &&
  contexto.ultimosMeses_('2026-07', 12)[11] === '2026-07');
check('ultimosMeses_ cruza el año hacia atrás',
  contexto.ultimosMeses_('2026-02', 3).join(',') === '2025-12,2026-01,2026-02');
check('ultimoDiaMesAnterior_ respeta bisiesto',
  contexto.ultimoDiaMesAnterior_('2024-03') === '2024-02-29');

console.log('\n--- numero_ (lectura tolerante de celdas) ---');
igual('numero_ con formato colombiano', contexto.numero_('1.234,56'), 1234.56);
igual('numero_ con símbolo y puntos de miles', contexto.numero_('$ 44.404'), 44404);
// Regresión: sin la regla de grupos de tres esto se leía como 1,906
igual('numero_ con miles largos ("1.906.560")', contexto.numero_('1.906.560'), 1906560);
igual('numero_ con decimal real ("44.4")', contexto.numero_('44.4'), 44.4);
igual('numero_ negativo con miles', contexto.numero_('-69.009,98'), -69009.98);
igual('numero_ con basura devuelve 0', contexto.numero_('N/A'), 0);
igual('numero_ pasa números tal cual', contexto.numero_(42), 42);

console.log('\n--- capitalInvertido_ (v13) ---');
const cdt = { cuenta: 'CDT', fechaCorte: '2026-11-03' };
igual('los intereses anotados no cuentan como capital', contexto.capitalInvertido_(cdt, 1080, [
  { fecha: '2026-11-03', cuenta: 'Banco', cuentaDestino: 'CDT', tipo: 'Transferencia', valor: 1000 },
  { fecha: '2026-11-30', cuenta: 'CDT', tipo: 'Ingreso', valor: 100 },
  { fecha: '2026-11-30', cuenta: 'CDT', tipo: 'Gasto', valor: 20 }
]), 1000);

console.log('\n--- textoLimitado_ (v10) ---');
check('recorta espacios', contexto.textoLimitado_('  hola  ', 10, 'x') === 'hola');
let lanzo = false;
try { contexto.textoLimitado_('a'.repeat(201), 200, 'La descripción'); } catch (e) { lanzo = true; }
check('rechaza textos más largos que el máximo', lanzo);

console.log('\n--- Contraste de los dos temas (mínimo 4,5:1 en los textos) ---');
{
  const css = require('fs').readFileSync(require('path').join(__dirname, '..', 'estilos-tokens.html'), 'utf8');
  const colores = (t) => Object.fromEntries([...t.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
  const corte = css.indexOf('html[data-tema="oscuro"]');
  const luz = (hex) => [1, 3, 5].map((i) => parseInt(hex.substr(i, 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contraste = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const pares = 'tinta/fondo tinta/suave tinta-2/fondo tinta-2/suave accion/fondo accion/suave sobre-accion/accion entra/fondo entra/suave '
    + 'error/fondo error/error-fondo fondo/error aviso/suave aviso/aviso-fondo sobre-lleno/lleno';
  for (const [tema, c] of [['claro', colores(css.slice(0, corte))], ['oscuro', colores(css.slice(corte))]]) {
    const malos = pares.split(' ').filter((p) => { const [a, b] = p.split('/'); return !(contraste(c[a], c[b]) >= 4.5); });
    check('tema ' + tema, malos.length === 0, malos);
  }
}

console.log('\n' + (fallos ? `FALLOS: ${fallos}` : 'TODO OK'));
process.exit(fallos ? 1 : 0);
