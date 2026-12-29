# Lecciones

Errores que ya pasaron y pueden volver. Cada uno: qué pasó, por qué y la regla.
Al corregir uno nuevo que pueda repetirse, agrégalo aquí con su prueba.

## Código

| Qué pasó | Por qué | Regla | Prueba |
|---|---|---|---|
| Un recurrente se registraba en cada apertura | La marca se escribía por posición, y una fila vacía la corría | Escribir en la fila que se leyó, nunca en "la número n de la lista" | `test_hoja`: queda marcado en su fila |
| Un reintento duplicaba el movimiento o el CDT | La respuesta se perdió, pero sí se había guardado | Toda escritura que se pueda reintentar lleva `uid` | `red`, `cdt` y `test_hoja`: no duplica |
| Dos aperturas a la vez duplicaban IDs | Las dos completaban la hoja al tiempo | Escribir solo con el candado; si está ocupado, abrir sin escribir | `test_hoja`: con otra escritura en curso |
| Una lectura vieja borraba de la pantalla lo recién guardado | Salió antes de guardar y llegó después | Descartar la lectura si `escrituras` cambió mientras viajaba | `red`: una lectura vieja no pisa |
| Se perdía lo escrito al fallar un guardado | La ventana se cerraba antes de saber si salió bien | Cerrar solo al confirmar (`llamarDesde`) | `cdt`: si falla, sigue abierta |
| Renombrar o reordenar dejaba datos en otra cuenta | No se tocaban todos los sitios que usan el nombre, ni las columnas de más | Renombrar llega también a los recurrentes; reordenar mueve la fila completa | `test_hoja`: agrupar y reordenar |
| Con la hoja llena no se guardaba | Google no agrega filas solo | Pedir filas antes de escribir | `test_hoja`: una hoja llena crece |
| "Familia" no salía al registrar | Se confió en el tipo que dice la hoja | Lo que la persona usa manda sobre lo que la hoja sugiere | `actualizar`: se puede elegir |
| Inicio y Análisis daban gastos distintos | Cada uno sumaba a su manera | Una sola cuenta para la misma cifra (`normalDe`), y el Resumen igual | `analisis`: dicen el mismo gasto. Las fórmulas del Resumen solo se comprueban en Google |
| "Atrás" no hacía nada dentro de Google | Allí, volver a la primera pantalla avisa con `popstate` y no con `hashchange` | Escuchar `popstate` | `movimientos`: atrás solo con popstate |
| Guardar cerraba la cuenta que se acababa de abrir | Al terminar se cerraba "lo que hubiera" | Tras esperar al servidor, mirar en qué vista se está | `pc`: sigue en la cuenta |
| Una ventana quedaba encima de otra, y el aviso tapaba Guardar | Nadie cerraba lo anterior | Una sola ventana a la vez; abrir Registrar quita el aviso | `movimientos` |
| Guardar era lento | Cada lectura a la hoja cuesta un cuarto de segundo en Google | Leer una vez y pasar lo leído (`yaLeido`) | `test_hoja`: no leen de más |

## Pruebas

- **Una prueba que nunca falla no prueba nada.** Quita el arreglo en una copia y mira que falle.
  Así se vio que `visible()` decía siempre "no" con lo que está fijo en la pantalla.
- **La simulación no es Google.** "Atrás" pasaba en ella y fallaba allá. Antes de publicar, prueba
  en Google con una copia: abrir, guardar, atrás, una hoja nueva y una vieja.
- **La consola del navegador no muestra los errores del marco de Google** si se lee desde fuera.
  "Sin errores" ahí no significa nada: escríbelos en pantalla en una versión de prueba.
- **No hagas commit si una prueba falló**: une los comandos con `&&`.
- **Mide varias veces, alternando versiones,** y di el rango. Con una sola medida se anunció una
  mejora al leer que no existía.

## Forma de trabajar

- **Antes de decir "listo", repasa el encargo punto por punto** contra lo entregado. Los ajustes
  contados como gasto estaban en el encargo y se quedaron sin resolver en Inicio.
- **En una hoja real, busca las filas por ID** y confirma el valor viejo antes de cambiarlo.
  Respaldo primero, y comparar saldos después de cada paso.
- **Con fechas y montos del banco, pide el comprobante** en vez de deducirlos.
- **Antes de subir una rama, mira también el autor de los commits**: el repo es público y el
  correo personal queda en el historial. Usa el correo `noreply` de GitHub.
