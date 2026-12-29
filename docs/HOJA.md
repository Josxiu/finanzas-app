# Guía de la hoja de cálculo

La hoja de Google es la base de datos: la app lee y escribe ahí. Se puede editar a
mano (o con la API de Google Sheets) sin romper nada, siguiendo esto.

## Agregar un movimiento a mano

Escribe en la primera fila vacía de **Movimientos**. Deja vacíos `ID` y `UID`.

| Columna | Qué va | Ejemplo |
|---|---|---|
| Fecha | La fecha del movimiento | `2026-12-29` o `29/12/2026` |
| Cuenta | Nombre de la pestaña Cuentas (hay lista) | Efectivo |
| Tipo | Ingreso, Gasto, Transferencia o Pago tarjeta | Gasto |
| CuentaDestino | Solo en Transferencia y Pago tarjeta | |
| Categoria | Solo en Ingreso y Gasto | Comida |
| Descripcion | Libre, máximo 200 letras | Almuerzo |
| Valor | Siempre positivo, sin `$` | `16000` |
| ValorDestino | Solo si las dos cuentas tienen monedas distintas: lo que llegó | |

La próxima vez que se abra la app, la fila recibe su ID y empieza a contar en los
saldos. Si algo está mal, la celda se pinta, la fila sale en **Resumen → Filas por
revisar** y la app dice qué falta.

- Copiar y pegar una fila sirve: la app le cambia el ID repetido.
- Se puede filtrar y ordenar. Los huecos en los ID no importan.
- La palabra `antigua` en `UID` señala una fila que ya estaba sin ID antes de la
  versión 13. Nunca contó, y para que cuente hay que borrar esa palabra.

## Cuentas

Una fila por cuenta. El saldo no se escribe: sale de `SaldoInicial` más los
movimientos desde `FechaCorte` (esa fecha incluida).

| Columna | Qué va |
|---|---|
| Tipo | Activo o Deuda. Una deuda tiene el saldo en negativo |
| Banco | Las cuentas con el mismo banco se muestran juntas. Vacío: va sola |
| Producto | Disponible, Ahorro, CDT, Tarjeta o Préstamo |
| TasaEA | Porcentaje efectivo anual: `9,75` |
| Apertura, Vence | Fechas del CDT |
| Estado | `Cerrada` la esconde de la app sin borrar su historial |

- **Para cambiar el nombre de una cuenta o categoría, hazlo en la app**: ella lo
  cambia también en los movimientos. A mano, las filas viejas quedan sueltas.
- No borres una cuenta que tenga movimientos: ponle `Cerrada`.

## Las demás pestañas

- **Categorias**: nombre, tipo sugerido e icono. Las categorías `Ajuste` y
  `Extraordinario` cuentan en los saldos, pero Análisis las muestra aparte.
- **Presupuestos** y **Recurrentes**: se manejan desde la app.
- **Config**: tasas de cambio (A–D) y ajustes internos (F–G). No hace falta tocarla.
- **Resumen**: la crea la app con fórmulas. No se escribe ahí. `Control` debe decir
  "✓ Cuadra".

## Para quien edite con la API

- Escribe solo al final de Movimientos y nunca cambies el orden de las columnas.
- Fechas como texto `yyyy-MM-dd` y `Valor` como número, no como texto.
- Las columnas nuevas de Cuentas se buscan por su encabezado, no por su letra.
- Después, abre la app una vez y revisa que `Control` diga "✓ Cuadra".
- Prueba los cambios grandes en una copia de la hoja.
