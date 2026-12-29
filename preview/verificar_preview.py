# -*- coding: utf-8 -*-
"""
Prueba la app de punta a punta en un navegador, contra el preview (el servidor de
verdad con una hoja simulada y datos ficticios). NUNCA toca la hoja real.

    node preview/generar_preview.js
    python preview/verificar_preview.py            todo, en paralelo
    python preview/verificar_preview.py cdt red    solo esos bloques

Cada bloque abre su propio Chrome y es independiente de los demás. Los toques son
clics reales de Selenium: si algo tapa un botón, la prueba falla.
"""
import json
import pathlib
import sys
import time
import traceback
from concurrent.futures import ThreadPoolExecutor

from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys

sys.stdout.reconfigure(encoding="utf-8")
PREVIEW = pathlib.Path(__file__).with_name("preview.html").as_uri()
CELULAR, PC, PC_ANCHO = (390, 844), (1100, 800), (1300, 800)


class App:
    """Un Chrome con la app abierta, y lo que se hace en ella."""

    def __init__(self, nombre, tam=CELULAR):
        self.nombre, self.fallos, self.hechas = nombre, [], 0
        op = webdriver.ChromeOptions()
        for a in ("--headless=new", "--hide-scrollbars", "--allow-file-access-from-files"):
            op.add_argument(a)
        op.set_capability("goog:loggingPrefs", {"browser": "ALL"})
        self.d = webdriver.Chrome(options=op)
        self.tam(tam)

    def tam(self, t):
        self.d.execute_cdp_cmd("Emulation.setDeviceMetricsOverride",
                               {"width": t[0], "height": t[1], "deviceScaleFactor": 1, "mobile": False})

    def abrir(self, caso="", hash="", guardado=None):
        """Carga la app de cero; `guardado` es lo que ya tenía el navegador."""
        self.d.get(PREVIEW)
        self.js("localStorage.clear(); var g = arguments[0]; for (var k in g) localStorage.setItem(k, g[k]);", guardado or {})
        self.d.get("about:blank")
        self.d.get(PREVIEW + "?datos=" + caso + hash)
        self.hasta("return !!datos")
        self.quieta()

    def js(self, codigo, *args):
        return self.d.execute_script(codigo, *args)

    def hasta(self, codigo, seg=8):
        fin = time.time() + seg
        while time.time() < fin:
            if self.js(codigo):
                return True
            time.sleep(0.05)
        raise TimeoutError(codigo)

    def quieta(self):
        """Espera a que no haya ninguna llamada al servidor en camino."""
        self.hasta("return $('cargando').hidden && !$('btn-refrescar').classList.contains('girando') && !subiendoCola")

    def tocar(self, css):
        el = css if not isinstance(css, str) else self.d.find_element(By.CSS_SELECTOR, css)
        self.js("arguments[0].scrollIntoView({block:'center'})", el)
        el.click()

    def tocar_texto(self, css, texto):
        for el in self.d.find_elements(By.CSS_SELECTOR, css):
            if el.is_displayed() and texto in el.text:
                return self.tocar(el)
        raise LookupError("%s con '%s'" % (css, texto))

    def escribir(self, id, texto):
        el = self.d.find_element(By.ID, id)
        self.js("arguments[0].scrollIntoView({block:'center'})", el)
        el.send_keys(Keys.CONTROL, "a")
        el.send_keys(Keys.DELETE)
        el.send_keys(texto)

    def fecha(self, id, iso):
        self.js("$(arguments[0]).value = arguments[1]; $(arguments[0]).dispatchEvent(new Event('input', {bubbles: true}))", id, iso)

    def elegir(self, id, valor):
        self.js("$(arguments[0]).value = arguments[1]; $(arguments[0]).dispatchEvent(new Event('change', {bubbles: true}))", id, valor)

    def texto(self, id):
        return self.js("return $(arguments[0]).textContent", id)

    def visible(self, id):
        return self.js("return $(arguments[0]).getClientRects().length > 0", id)

    def saldo(self, cuenta):
        return self.js("return cuentaPorNombre(arguments[0]).saldo", cuenta)

    def hoy(self, mas=0):
        return self.js("var d = new Date(datos.hoy + 'T12:00:00'); d.setDate(d.getDate() + arguments[0]); return isoDe(d)", mas)

    def cuenta(self, id, nombre):
        self.tocar("#%s-btn" % id)
        self.tocar_texto("#%s .elegir-op" % id, nombre)

    def registrar(self, tipo, monto, cuenta, destino=None, categoria=None, desc="", llega=None):
        if not self.visible("form-registrar"):
            self.tocar("#btn-registrar")
            self.hasta("return vistaActual === 'registrar'")
        self.tocar("[data-tipo='%s']" % tipo)
        self.escribir("inp-monto", monto)
        self.cuenta("elegir-cuenta", cuenta)
        if destino:
            self.cuenta("elegir-destino", destino)
        if llega:
            self.escribir("inp-valor-destino", llega)
        if categoria:
            self.tocar_texto("#lista-categorias .cat", categoria)
        self.escribir("inp-desc", desc)
        self.tocar("#btn-guardar")
        self.quieta()
        self.hasta("return vistaActual !== 'registrar'")

    def cuadra(self, nombre):
        """Cada saldo de la app, contra la misma cuenta hecha aquí con las filas crudas de la hoja."""
        filas = lambda h: self.js("return simulador.libro.getSheetByName(arguments[0]).getDataRange().getValues()"
                                  ".map(function (f) { return f.map(function (v) { return v && v.getTime ? isoDe(v) : v }) })", h)
        saldos, corte = {}, {}
        for f in filas("Cuentas")[1:]:
            saldos[f[0]], corte[f[0]] = f[1] or 0, str(f[2])[:10]
        for f in filas("Movimientos")[1:]:
            fecha, cuenta, tipo, destino, valor, llega = str(f[1])[:10], f[2], f[3], f[4], f[7], f[8]
            if fecha >= corte[cuenta]:
                saldos[cuenta] += valor if tipo == "Ingreso" else -valor
            if destino and fecha >= corte[destino]:
                saldos[destino] += llega or valor
        for c in self.js("return datos.cuentas"):
            self.igual("%s (%s)" % (nombre, c["cuenta"]), c["saldo"], saldos[c["cuenta"]])
        self.igual(nombre + " (patrimonio)", self.js("return datos.patrimonio"),
                   self.js("return datos.cuentas.reduce(function (s, c) { return s + c.saldo * c.tasa }, 0)"))

    def ok(self, nombre, cond, detalle=""):
        self.hechas += 1
        if not cond:
            self.fallos.append("%s: %s %s" % (self.nombre, nombre, detalle))

    def igual(self, nombre, hay, espero):
        num = isinstance(espero, (int, float)) and isinstance(hay, (int, float))
        self.ok(nombre, abs(hay - espero) < 0.01 if num else hay == espero, "(hay %r, esperaba %r)" % (hay, espero))

    def cerrar(self):
        errores = [x["message"] for x in self.d.get_log("browser") if x["level"] == "SEVERE" and "fonts.g" not in x["message"]]
        self.ok("sin errores en la consola", not errores, str(errores[:3]))
        self.d.quit()


# ============================================================ Los bloques
def movimientos(a):
    """Los cuatro que mueven plata, más editar y borrar."""
    a.abrir()
    s = lambda: {c: a.saldo(c) for c in ("Efectivo", "Banco Andino", "Tarjeta Morada", "Dólares")}
    antes, patrimonio = s(), a.js("return datos.patrimonio")
    a.registrar("Gasto", "12000+8500", "Efectivo", categoria="Comida", desc="Prueba suma")
    a.igual("un gasto resta, y el monto suma", a.saldo("Efectivo"), antes["Efectivo"] - 20500)
    a.igual("el patrimonio baja lo mismo", a.js("return datos.patrimonio"), patrimonio - 20500)
    a.igual("al guardar vuelve al Inicio", a.js("return vistaActual"), "resumen")
    a.ok("sale entre los últimos", "Prueba suma" in a.texto("ultimos-movs"))
    a.registrar("Ingreso", "50.000", "Banco Andino", categoria="Trabajo")
    a.igual("un ingreso suma", a.saldo("Banco Andino"), antes["Banco Andino"] + 50000)
    a.registrar("Transferencia", "34500", "Banco Andino", "Dólares", llega="10,5")
    a.igual("transferir resta del origen", a.saldo("Banco Andino"), antes["Banco Andino"] + 15500)
    a.igual("y llega en la otra moneda", a.saldo("Dólares"), antes["Dólares"] + 10.5)
    a.registrar("Pago tarjeta", "40000", "Banco Andino", "Tarjeta Morada")
    a.igual("pagar baja la deuda", a.saldo("Tarjeta Morada"), antes["Tarjeta Morada"] + 40000)
    a.registrar("Gasto", "1000", "Tarjeta Morada", categoria="Comida")
    a.igual("gastar con la tarjeta la sube", a.saldo("Tarjeta Morada"), antes["Tarjeta Morada"] + 39000)
    a.cuadra("todo suma después de registrar")

    a.tocar(".nav-btn[data-vista=historial]")
    a.tocar_texto("#lista-movs .mov", "Prueba suma")
    a.escribir("ed-valor", "30000")
    a.tocar("#ed-guardar")
    a.quieta()
    a.igual("editar el valor mueve el saldo", a.saldo("Efectivo"), antes["Efectivo"] - 30000)
    a.tocar_texto("#lista-movs .mov", "Prueba suma")
    a.tocar("#ed-borrar")
    a.igual("la pregunta no queda encima de otra ventana", a.js("return document.querySelectorAll('.modal-fondo:not([hidden])').length"), 1)
    a.tocar("#pregunta-cancelar")
    a.ok("cancelar devuelve a la ventana", a.visible("modal-mov") or a.js("return !$('modal-mov').hidden"))
    a.igual("cancelar no borra", a.saldo("Efectivo"), antes["Efectivo"] - 30000)
    a.tocar("#ed-borrar")
    a.tocar("#pregunta-ok")
    a.quieta()
    a.igual("borrar devuelve el saldo", a.saldo("Efectivo"), antes["Efectivo"])
    a.ok("y cierra la ventana", not a.js("return !!modalAbierto()"))

    # La lista de cuentas se cierra al tocar otra cosa
    a.tocar("#btn-registrar")
    a.hasta("return vistaActual === 'registrar'")
    a.tocar("#elegir-cuenta-btn")
    a.ok("la lista se abre", a.js("return !document.querySelector('#elegir-cuenta .elegir-lista').hidden"))
    a.tocar("#inp-monto")
    a.ok("tocar fuera la cierra", a.js("return document.querySelector('#elegir-cuenta .elegir-lista').hidden"))
    a.tocar("#reg-volver")
    a.hasta("return vistaActual !== 'registrar'")

    # El "guardado" del anterior no puede tapar el botón Guardar
    a.js("toast('Movimiento guardado')")
    a.tocar("#btn-registrar")
    a.hasta("return vistaActual === 'registrar'")
    a.ok("el aviso no tapa Guardar", not a.visible("toast"))
    # En el marco de Apps Script, volver a la primera pantalla avisa con popstate y SIN hashchange
    a.js("history.replaceState(null, '', location.pathname + location.search); dispatchEvent(new PopStateEvent('popstate'))")
    a.igual("atrás funciona solo con popstate", a.js("return vistaActual"), a.js("return vistaBase"))

    # Lo que falta se dice, y no se guarda nada
    n = a.js("return datos.totalMovimientos")
    a.tocar("#btn-registrar")
    a.hasta("return vistaActual === 'registrar'")
    a.tocar("[data-tipo='Gasto']")
    a.tocar("#btn-guardar")
    a.ok("sin monto avisa", a.js("return $('bloque-monto').classList.contains('falta')"))
    a.escribir("inp-monto", "100/")
    a.tocar("#btn-guardar")
    a.igual("una operación a medias no se guarda", a.js("return datos.totalMovimientos"), n)
    a.escribir("inp-monto", "500")
    a.tocar("#btn-guardar")
    a.ok("sin categoría avisa", a.js("return $('bloque-categoria').classList.contains('falta')"))
    a.igual("nada se guardó", a.js("return datos.totalMovimientos"), n)


def bancos(a):
    """Grupos, detalle, deudas y cuadrar."""
    a.abrir()
    a.igual("una fila por banco", a.js("return $('lista-cuentas').children.length"), 6)
    a.ok("dice qué tiene el banco", "Disponible, CDT y tarjeta" in a.texto("lista-cuentas"))
    a.igual("el total de Cuentas es la suma", a.texto("total-cuentas"),
            a.js("return fmtBase(datos.cuentas.filter(function (c) { return !esDeuda(c) }).reduce(function (s, c) { return s + c.saldoCOP }, 0))"))
    a.ok("el préstamo dice cuánto va pagado", "% pagado" in a.texto("lista-deudas"))
    a.ok("la tarjeta no", a.texto("lista-deudas").count("pagado") == 1)
    a.tocar_texto("#lista-cuentas .fila", "Morada")
    a.hasta("return vistaActual === 'cuenta'")
    a.igual("abre el banco", a.js("return decodeURIComponent(location.hash)"), "#banco/Morada")
    a.igual("el total no resta la tarjeta", a.texto("cd-saldo"),
            a.js("return fmtNativo(cuentaPorNombre('Morada').saldo + cuentaPorNombre('CDT Morada').saldo, 'COP')"))
    a.tocar_texto("#cd-productos .fila", "Tarjeta Morada")
    a.hasta("return $('cd-nombre').textContent === 'Tarjeta Morada'")
    a.ok("la deuda va en positivo", "−" not in a.texto("cd-saldo"))
    a.tocar("#cd-registrar")
    a.hasta("return vistaActual === 'registrar'")
    a.igual("Pagar abre un pago a esa deuda", a.js("return tipoSel + '>' + destinoSel"), "Pago tarjeta>Tarjeta Morada")
    a.tocar("#reg-volver")
    a.hasta("return vistaActual === 'cuenta'")
    a.igual("volver regresa a la deuda", a.texto("cd-nombre"), "Tarjeta Morada")

    a.tocar("#cd-cuadrar")
    a.escribir("cu-real", "150.000")
    a.ok("explica el ajuste", "Ajuste" in a.texto("cu-explica"))
    a.tocar("#cu-guardar")
    a.quieta()
    a.igual("cuadrar una deuda en positivo", a.saldo("Tarjeta Morada"), -150000)
    a.tocar("#cd-volver")
    a.hasta("return $('cd-nombre').textContent === 'Morada'")
    a.tocar("#cd-cuadrar")
    a.tocar_texto("#ml-lista .fila", "Disponible" if "Disponible" in a.texto("ml-lista") else "Morada")
    a.escribir("cu-real", "600000")
    a.tocar("#cu-guardar")
    a.quieta()
    a.igual("en un banco se elige cuál cuadrar", a.saldo("Morada"), 600000)
    a.tocar("#cd-volver")
    a.hasta("return vistaActual === 'resumen'")
    a.cuadra("todo suma después de cuadrar")

    # Crear, agrupar, renombrar, ocultar
    a.tocar("#btn-agregar-cuenta")
    a.tocar_texto("#ml-lista .fila", "Una deuda")
    a.escribir("cta-nombre", "Crédito <b>moto</b>")
    a.escribir("cta-saldo", "900000")
    a.escribir("cta-banco", "Efectivo")
    a.tocar("#cta-guardar")
    a.quieta()
    a.igual("la deuda nueva queda negativa", a.saldo("Crédito <b>moto</b>"), -900000)
    a.igual("un nombre con HTML es solo texto", a.js("return document.querySelectorAll('#lista-deudas b b').length"), 0)
    a.ok("se agrupa por el nombre de la cuenta", a.js("return gruposDeBanco().filter(function (g) { return g.nombre === 'Efectivo' })[0].deudas.length") == 1)
    a.js("abrirCuentaEditar(cuentaPorNombre('Efectivo'))")
    a.escribir("cta-nombre", "Billetera")
    a.tocar("#cta-guardar")
    a.tocar("#pregunta-ok")
    a.quieta()
    a.ok("renombrar llega al historial", a.js("return datos.movimientos.some(function (m) { return m.cuenta === 'Billetera' }) && !datos.movimientos.some(function (m) { return m.cuenta === 'Efectivo' })"))
    a.js("abrirCuentaEditar(cuentaPorNombre('Billetera'))")
    a.ok("con saldo no se puede ocultar", not a.visible("cta-ocultar"))
    a.js("cerrarModal('modal-cuenta'); abrirCuadrar(cuentaPorNombre('Billetera digital'))")
    a.escribir("cu-real", "0")
    a.tocar("#cu-guardar")
    a.quieta()
    a.js("abrirCuentaEditar(cuentaPorNombre('Billetera digital'))")
    a.tocar("#cta-ocultar")
    a.quieta()
    a.ok("en ceros sí, y sale del Inicio", "Billetera digital" not in a.texto("lista-cuentas"))


def cdt(a):
    """Abrir y cerrar un CDT, y el aviso de que vence."""
    a.abrir()
    a.ok("avisa del que está por vencer", "vence en 5 días" in a.texto("avisos"))
    ganancia = "return document.querySelector('#cd-productos .cdt').textContent.match(/Ganancia estimada(.*?)Cerrar/)[1]"
    a.js("abrirCuenta(cuentaPorNombre('CDT Morada'))")
    antes = a.js(ganancia)
    patrimonio, morada = a.js("return datos.patrimonio"), a.saldo("Morada")
    a.js("irA('resumen'); cuentaPorNombre('CDT Morada').saldo += 40000")
    a.js("abrirCuenta(cuentaPorNombre('CDT Morada'))")
    a.igual("con intereses anotados, la estimación no cambia", a.js(ganancia), antes)
    a.ok("y dice cuánto se invirtió", "Invertido" in a.texto("cd-productos"))
    a.js("cuentaPorNombre('CDT Morada').saldo -= 40000; irA('resumen')")
    a.tocar("#btn-agregar-cuenta")
    a.tocar_texto("#ml-lista .fila", "Un CDT")
    a.elegir("cdt-origen", "Morada")
    a.igual("propone un nombre libre", a.js("return $('cdt-nombre').value"), "CDT Morada 2")
    a.escribir("cdt-monto", "300000")
    a.escribir("cdt-tasa", "10,5")
    a.fecha("cdt-vence", a.hoy(90))
    a.ok("estima la ganancia", "En 90 días" in a.texto("cdt-ganancia"))
    a.js("simulador.pierdeRespuesta = true")
    a.tocar("#cdt-guardar")
    a.quieta()
    a.ok("si falla, la ventana sigue abierta", a.js("return !!modalAbierto()"))
    a.tocar("#cdt-guardar")
    a.quieta()
    a.igual("reintentar no lo duplica", a.saldo("Morada"), morada - 300000)
    a.igual("abrirlo no cambia el patrimonio", a.js("return datos.patrimonio"), patrimonio)
    a.igual("queda en su banco", a.js("return cuentaPorNombre('CDT Morada 2').banco"), "Morada")
    a.ok("el banco dice 2 CDT", "2 CDT" in a.texto("lista-cuentas"))

    a.tocar("#avisos .aviso")
    a.hasta("return vistaActual === 'cuenta'")
    a.tocar_texto("#cd-productos .btn", "Cerrar CDT")
    a.igual("propone devolverlo al mismo banco", a.js("return $('cc-destino').value"), "Morada")
    a.escribir("cc-recibido", "5110000")
    a.ok("muestra los intereses", "110.000" in a.texto("cc-dif"))
    a.tocar("#cc-guardar")
    a.quieta()
    a.igual("el CDT queda en cero", a.saldo("CDT Morada"), 0)
    a.igual("llega completo", a.saldo("Morada"), morada - 300000 + 5110000)
    a.igual("solo suman los intereses", a.js("return datos.patrimonio"), patrimonio + 110000)
    a.igual("vuelve al Inicio", a.js("return vistaActual"), "resumen")
    a.ok("ya no avisa", not a.texto("avisos"))
    a.cuadra("todo suma")


def red(a):
    """Sin conexión: guardar aquí, subir después, y no perder ni duplicar."""
    a.abrir()
    efectivo, n = a.saldo("Efectivo"), a.js("return datos.totalMovimientos")
    a.js("simulador.sinRed = true")
    a.registrar("Gasto", "7000", "Efectivo", categoria="Comida", desc="Sin señal")
    a.igual("queda en la cola aunque el navegador diga que hay red", a.js("return leerCola().length"), 1)
    a.ok("se ve entre los últimos", "Sin señal" in a.texto("ultimos-movs"))
    a.ok("y arriba hay un aviso", a.visible("chip-red"))
    a.js("simulador.sinRed = false; procesarCola()")
    a.quieta()
    a.igual("al volver se sube", a.saldo("Efectivo"), efectivo - 7000)
    a.igual("la cola queda vacía", a.js("return leerCola().length"), 0)

    a.js("simulador.pierdeRespuesta = true")
    a.registrar("Gasto", "3000", "Efectivo", categoria="Comida")
    a.js("procesarCola()")
    a.quieta()
    a.igual("si se perdió la respuesta, no se duplica", a.js("return datos.totalMovimientos"), n + 2)

    # Una lectura que salió antes de guardar llega después, con datos de antes
    n = a.js("return datos.totalMovimientos")
    a.js("""var leer = simulador.api.getDatos, vieja = leer(true);
        simulador.api.getDatos = function () { return vieja };
        simulador.latencia = 900; cargarDatos(true);
        simulador.latencia = 50;
        llamar('agregarMovimiento', [{ uid: 'carrera', fecha: datos.hoy, cuenta: 'Efectivo', tipo: 'Gasto', cuentaDestino: '', categoria: 'Comida', descripcion: '', valor: 1, valorDestino: '' }]);
        setTimeout(function () { simulador.api.getDatos = leer; simulador.latencia = 250; window.carreraLista = true }, 1300)""")
    a.hasta("return window.carreraLista")
    a.igual("una lectura vieja no pisa lo recién guardado", a.js("return datos.totalMovimientos"), n + 1)
    a.js("simulador.api.borrarMovimiento(datos.movimientos.filter(function (m) { return m.valor === 1 })[0].id); cargarDatos(true)")
    a.quieta()

    # Lo que ya estaba en la cola de la versión anterior, una cuenta borrada y una buena
    mov = lambda uid, cuenta: {"uid": uid, "fecha": a.hoy(), "cuenta": cuenta, "tipo": "Gasto", "cuentaDestino": "",
                               "categoria": "Comida", "descripcion": "De " + uid, "valor": 1000, "valorDestino": ""}
    a.abrir(guardado={"colaPendientes": json.dumps([mov("vieja", "Cuenta borrada"), mov("buena", "Efectivo")])})
    a.hasta("return leerCola().length === 1")
    a.quieta()
    a.igual("la buena sube", a.saldo("Efectivo"), efectivo - 1000)
    a.igual("la rechazada no se pierde", a.js("return leerCola()[0].uid + ' ' + !!leerCola()[0].motivo"), "vieja true")
    a.tocar("#chip-red")
    a.ok("dice por qué", "De vieja" in a.texto("ml-lista"))
    a.tocar_texto("#ml-lista .fila", "De vieja")
    a.ok("tocarla ofrece qué hacer", a.js("return !!modalAbierto()"))


def actualizar(a):
    """Quien ya usaba la app: hojas de antes, y lo que su navegador recordaba."""
    a.abrir("viejo")
    a.igual("la hoja vieja da los mismos saldos", a.js("return datos.cuentas.map(function (c) { return c.saldo })"), [840000, 80000, -120000])
    a.igual("y el mismo patrimonio", a.js("return datos.patrimonio"), 800000)
    a.igual("sin bancos, una fila por cuenta", a.js("return $('lista-cuentas').children.length"), 2)
    a.registrar("Gasto", "5000", "Efectivo", categoria="Comida")
    a.igual("y se puede registrar", a.saldo("Efectivo"), 75000)
    # En hojas de antes, una categoría de todos los días puede decir "Transferencia"
    a.js("""var h = simulador.libro.getSheetByName('Categorias');
        h.getRange(1, 1, h.getLastRow(), 2).getValues().forEach(function (f, i) { if (f[0] === 'Familia') h.getRange(i + 1, 2).setValue('Transferencia') })""")
    a.tocar("#btn-refrescar")
    a.quieta()
    a.igual("la hoja la tiene así", a.js("return categoriaPorNombre('Familia').tipoSugerido"), "Transferencia")
    a.tocar("#btn-registrar")
    a.hasta("return vistaActual === 'registrar'")
    a.tocar_texto("#lista-categorias .cat", "Más")
    a.tocar_texto("#lista-categorias .cat", "Familia")
    a.igual("se puede elegir", a.js("return catSel"), "Familia")
    a.tocar("#reg-volver")
    a.hasta("return vistaActual === 'resumen'")
    a.js("catSel = ''")
    a.registrar("Gasto", "1000", "Efectivo", categoria="Comida")
    a.js("datos.movimientos[0].categoria = 'Familia'; renderRegistrar()")
    a.ok("y si se usa, sale entre las primeras", "Familia" in a.texto("lista-categorias"))

    # La copia que guardaba v12.5 no tiene bancos, avisos ni gasto por día
    vieja = a.js("""var v = JSON.parse(JSON.stringify(datos));
        delete v.avisosHoja; delete v.csvUrl;
        v.cuentas.forEach(function (c) { ['banco','producto','tasaEA','apertura','vence','cerrada'].forEach(function (k) { delete c[k] }) });
        v.resumen.meses.forEach(function (m) { delete m.aparte; delete m.gastoPorDia });
        return JSON.stringify({ guardado: Date.now(), datos: v })""")
    prefs = {"ultimosDatos": vieja, "tema": "oscuro", "ultimaCuenta": "Efectivo", "rangoGraficas": "6", "vista-lista-cuentas": "todas"}
    a.d.get(PREVIEW)
    a.js("localStorage.clear(); var g = arguments[0]; for (var k in g) localStorage.setItem(k, g[k]);", prefs)
    a.d.get("about:blank")
    a.d.get(PREVIEW + "?datos=viejo#ajustes/apariencia")
    a.ok("con la copia vieja pinta de una vez", a.js("return !!datos && !!$('txt-patrimonio').textContent"))
    a.js("irA('meses')")
    a.quieta()
    a.igual("conserva el tema", a.js("return document.documentElement.dataset.tema"), "oscuro")
    a.igual("y la última cuenta", a.js("renderRegistrar(); return cuentaSel"), "Efectivo")
    a.igual("y el rango", a.js("return rangoPatrimonio"), 6)
    a.igual("los saldos frescos llegan", a.js("return datos.patrimonio"), 800000)

    a.abrir("nuevo")
    a.ok("una hoja nueva invita a empezar", "Empieza por" in a.texto("lista-cuentas"))
    for v in ("historial", "meses", "ajustes"):
        a.js("irA(arguments[0])", v)
    a.js("irA('resumen')")
    a.tocar("#btn-registrar")
    a.hasta("return vistaActual === 'registrar'")
    a.tocar_texto("#elegir-cuenta .btn", "Crear una cuenta")
    a.escribir("cta-nombre", "Mi banco")
    a.escribir("cta-saldo", "100000")
    a.tocar("#cta-guardar")
    a.quieta()
    a.igual("la primera cuenta queda elegida", a.js("return cuentaSel"), "Mi banco")
    a.igual("y suma", a.js("return datos.patrimonio"), 100000)


def hoja_a_mano(a):
    """Filas escritas directamente en la hoja."""
    a.abrir()
    efectivo = a.saldo("Efectivo")
    a.js("""var h = simulador.libro.getSheetByName('Movimientos'), n = h.getLastRow();
        h.getRange(n + 1, 2, 1, 7).setValues([[datos.hoy, 'Efectivo', 'Gasto', '', 'Comida', 'A mano', 4000]]);
        h.getRange(n + 2, 2, 1, 7).setValues([[datos.hoy, 'No existe', 'Gasto', '', 'Comida', 'Mala', 9000]]);""")
    a.tocar("#btn-refrescar")
    a.quieta()
    a.igual("la fila a mano cuenta", a.saldo("Efectivo"), efectivo - 4000)
    a.ok("y se ve", "A mano" in a.texto("ultimos-movs"))
    a.ok("la mala se avisa", "no se pudo leer" in a.texto("avisos"))
    a.tocar_texto("#avisos .aviso", "no se pudo leer")
    a.ok("dice qué fila es", "Fila " in a.texto("ml-lista"))
    a.js("cerrarModal('modal-lista')")
    a.tocar_texto("#ultimos-movs .mov", "A mano")
    a.escribir("ed-valor", "4500")
    a.tocar("#ed-guardar")
    a.quieta()
    a.igual("se puede editar desde la app", a.saldo("Efectivo"), efectivo - 4500)


def historial(a):
    """Filtros sobre todo el historial, no solo lo cargado."""
    a.abrir("muchos")
    a.tocar(".nav-btn[data-vista=historial]")
    a.ok("trae una parte", a.js("return datos.movimientos.length") == 300)
    a.js("location.hash = '#cuenta/' + encodeURIComponent('Préstamo de estudio')")
    a.hasta("return vistaActual === 'cuenta' && $('cd-movs').querySelectorAll('.mov').length === 11", 20)
    a.ok("una cuenta poco usada muestra también lo viejo", True)
    a.abrir("muchos")
    a.tocar(".nav-btn[data-vista=historial]")
    a.escribir("fil-buscar", "bus 7")
    a.hasta("return quedanPorTraer() <= 0", 20)
    a.igual("buscar trae los más antiguos", a.js("return $('hist-resumen').textContent.split(' ')[0]"),
            str(a.js("return datos.movimientos.filter(function (m) { return normalizarTexto(m.descripcion).indexOf('bus 7') >= 0 }).length")))
    a.escribir("fil-buscar", "zzz")
    a.ok("dice si nada coincide", "Nada coincide" in a.texto("lista-movs"))
    a.escribir("fil-buscar", "")
    a.js("$('fil-buscar').value = ''; renderHistorial()")
    a.tocar("#fil-toggle")
    a.elegir("fil-cuenta", "Morada")
    a.elegir("fil-tipo", "Ingreso")
    a.igual("los filtros se ven", a.js("return $('fil-activos').children.length"), 2)
    a.tocar("#fil-activos .chip")
    a.igual("y se quitan con un toque", a.js("return $('fil-activos').children.length"), 1)
    a.js("verMovimientosDe({ cuenta: 'Dólares' })")
    a.igual("llegar con un filtro quita los demás", a.js("return $('fil-activos').children.length"), 1)


def analisis(a):
    """Los números de las gráficas, contra la cuenta hecha aparte."""
    a.tam(PC_ANCHO)
    a.abrir()
    # Un ajuste y algo extraordinario, para que haya qué poner aparte
    a.js("""var h = simulador.libro.getSheetByName('Movimientos');
        h.appendRow(['', datos.hoy, 'Efectivo', 'Gasto', '', 'Ajuste', '', 7000]);
        h.appendRow(['', datos.hoy, 'Efectivo', 'Ingreso', '', 'Extraordinario', '', 90000]);""")
    a.tocar("#btn-refrescar")
    a.quieta()
    numeros = "return arguments[0].map(function (id) { return parsearMonto($(id).textContent.replace(/[^0-9,−-]/g, '').replace('−', '-')) })"
    ing, gas, neto = a.js(numeros, ["txt-ingresos", "txt-gastos", "txt-neto"])
    a.igual("neto = ingresos − gastos", neto, ing + gas)
    a.ok("lo aparte se dice debajo", "en ajustes o extraordinarios" in a.texto("txt-aparte"), a.texto("txt-aparte"))
    a.ok("empezó con + neto + aparte = patrimonio", a.js("var m = datos.resumen.meses[11], n = normalDe(m); return Math.abs(datos.patrimonioInicioMes + n.entro - n.salio + netoAparte(m) - datos.patrimonio) < 1"))
    inicio = a.texto("txt-gastos")
    a.tocar(".nav-btn[data-vista=meses]")
    a.igual("Inicio y Análisis dicen el mismo gasto", a.texto("an-gasto"), inicio.lstrip("−-"))
    suma = """var mes = arguments[0], g = 0; datos.movimientos.forEach(function (m) {
        if (m.fecha.substring(0, 7) === mes && m.tipo === 'Gasto' && CATS_APARTE.indexOf(m.categoria) < 0) g += m.valor * tasaDe(m.cuenta) });
        return fmtBase(g)"""
    a.js("while (quedanPorTraer() > 0) { var r = simulador.api.getMasMovimientos(datos.movimientos.length, 500); datos.movimientos = datos.movimientos.concat(r.movimientos) }")
    meses = a.js("return mesesConDatos().map(function (m) { return m.mes })")
    for mes in meses[::-1]:
        a.igual("gasto de " + mes, a.texto("an-gasto"), a.js(suma, mes))
        if mes != meses[0]:
            a.tocar("#an-mes-ant")
    a.ok("en el primer mes no hay anterior", a.js("return $('an-mes-ant').disabled"))
    a.js("elegirMes(mesesConDatos()[1].mes)")
    a.igual("un mes viejo sale entre sus vecinos", a.js("return [].slice.call($('graf-cat').querySelectorAll('text')).map(function (t) { return t.textContent }).filter(function (t) { return MESES.indexOf(t) >= 0 })"),
            a.js("return mesesConDatos().slice(0, 8).map(function (m) { return MESES[Number(m.mes.substring(5)) - 1] })"))
    a.js("elegirMes(null)")
    a.igual("doce meses en PC", a.js("return $('graf-flujo').querySelectorAll('.g-grupo, .g-zona').length > 0 || $('graf-flujo').querySelectorAll('rect,path').length > 12"), True)
    a.ok("abre la categoría mayor", a.js("return catAnalisis === $('an-lista').querySelector('[data-cat]').dataset.cat"))
    a.tocar("#an-lista .an-cat:nth-child(3)")
    a.ok("cambiar de categoría", a.js("return $('an-cat-nombre').textContent.indexOf($('an-lista').children[2].dataset.cat) === 0"))
    a.tocar("#an-cat-ver")
    a.ok("lleva a sus movimientos", a.js("return vistaActual === 'historial' && $('fil-categoria').value === catAnalisis"))
    a.js("irA('meses')")
    a.tocar("#tabla-meses tr:nth-child(3) button")
    antes = a.js("return datos.patrimonio")
    a.tocar("#mes-cuentas .enlace")
    base = a.js("return parsearMonto($('mes-ajuste-valor').value)")
    a.escribir("mes-ajuste-valor", str(int(base + 1000)))
    a.tocar("#mes-ajuste-guardar")
    a.quieta()
    a.igual("corregir el inicio de un mes mueve el saldo de hoy", a.js("return datos.patrimonio"), antes + 1000)
    a.tam(CELULAR)
    time.sleep(0.5) # al cruzar a celular la app se vuelve a pintar
    a.js("irA('meses')")
    a.tocar("#an-lista .an-cat")
    a.igual("en el celular se abre debajo de su fila", a.js("return $('an-lista').children[1].id"), "an-cat")
    a.abrir("poco")
    a.js("irA('meses')")
    a.ok("con un solo gasto no se rompe", a.texto("an-gasto").replace("\xa0", " ") == "$ 16.000")


def ajustes(a):
    """Categorías, topes, recurrentes, monedas, orden y tema."""
    a.abrir(hash="#ajustes/cuentas")
    a.igual("el enlace abre su grupo", a.js("return grupoAjustes"), "cuentas")
    a.tocar("#aj-ordenar")
    a.tocar("#aj-cuentas-lista .fila:nth-child(1) .btn-icono:nth-child(2)")
    a.tocar("#aj-ordenar")
    a.quieta()
    a.igual("ordenar con flechas", a.js("return nombresDe(datos.cuentas).slice(0, 2)"), ["CDT Andino", "Banco Andino"])
    a.igual("cada una conserva lo suyo", a.js("return cuentaPorNombre('CDT Andino').tasaEA"), 11)
    a.cuadra("ordenar no cambia saldos")
    a.tocar("#aj-volver")

    a.tocar_texto("#aj-indice .fila", "Categorías")
    a.tocar_texto("#aj-cats-lista .cat", "Ocio")
    a.escribir("cat-nombre", "Salidas")
    a.escribir("cat-tope", "75000")
    a.tocar("#cat-guardar")
    a.tocar("#pregunta-ok")
    a.quieta()
    a.hasta("return !modalAbierto()")
    a.igual("nombre y tope de una vez", a.js("return topeDe('Salidas') + ' ' + topeDe('Ocio')"), "75000 0")
    a.tocar_texto("#aj-cats-lista .cat", "Familia")
    a.tocar("#cat-oculta")
    a.tocar("#cat-guardar")
    a.quieta()
    a.ok("ocultarla la saca de Registrar", "Familia" not in a.js("catsAbiertas = true; renderRegistrar(); var t = $('lista-categorias').textContent; catsAbiertas = false; return t"))
    a.tocar("#aj-volver")

    a.tocar_texto("#aj-indice .fila", "Cada mes")
    n = a.js("return datos.totalMovimientos")
    a.tocar("#aj-add-recur")
    a.escribir("recur-desc", "Arriendo")
    a.escribir("recur-valor", "400000")
    a.elegir("recur-cuenta", "Banco Andino")
    a.elegir("recur-cat", "Servicios")
    a.tocar("#recur-guardar")
    a.quieta()
    a.ok("queda en la lista", "Arriendo" in a.texto("aj-recur-lista"))
    for _ in range(3):
        a.js("cargarDatos(true)")
        a.quieta()
    a.ok("se registra a lo sumo una vez", a.js("return datos.totalMovimientos") - n <= 1)
    a.tocar("#aj-recur-lista .fila")
    a.tocar("#recur-eliminar")
    a.tocar("#pregunta-ok")
    a.quieta()
    a.ok("y se elimina", "Arriendo" not in a.texto("aj-recur-lista"))
    a.tocar("#aj-volver")

    a.tocar_texto("#aj-indice .fila", "Moneda")
    cop = a.js("return datos.patrimonio")
    a.elegir("aj-base", "USD")
    a.quieta()
    a.igual("todo se lee en la otra moneda", a.js("return $('txt-patrimonio').textContent"), a.js("return fmtNativo(redondoBase(arguments[0]), 'USD')", cop))
    a.elegir("aj-base", "COP")
    a.quieta()
    a.tocar("#aj-volver")
    a.tocar_texto("#aj-indice .fila", "Apariencia")
    a.tocar("#aj-tema [data-tema=oscuro]")
    a.igual("el tema se aplica y se recuerda", a.js("return document.documentElement.dataset.tema + leerPref('tema')"), "oscurooscuro")


VISTAS = {
    "inicio": "irA('resumen')", "banco": "location.hash = '#banco/Morada'", "deuda": "location.hash = '#cuenta/Tarjeta%20Morada'",
    "movimientos": "irA('historial')", "filtros": "irA('historial'); $('fil-panel').hidden = false", "analisis": "irA('meses')",
    "ajustes": "location.hash = '#ajustes'", "cuentas": "location.hash = '#ajustes/cuentas'", "categorias": "location.hash = '#ajustes/categorias'",
    "monedas": "location.hash = '#ajustes/monedas'", "novedades": "location.hash = '#ajustes/acerca'", "registrar": "abrirRegistrar({ tipo: 'Gasto' })",
    "elegir cuenta": "abrirRegistrar({ tipo: 'Gasto' }); $('elegir-cuenta-btn').click()", "analisis viejo": "irA('meses'); elegirMes(mesesConDatos()[2].mes)",
    "transferir": "abrirRegistrar({ tipo: 'Transferencia' })", "editar": "abrirMovimiento(datos.movimientos[0])",
    "cuadrar": "abrirCuadrar(datos.cuentas[0])", "cuenta nueva": "abrirCuentaNueva()", "cdt": "abrirNuevoCDT(datos.cuentas[0])",
    "cerrar cdt": "abrirCierreCDT(datos.cuentas[3])", "mes": "abrirMes(datos.resumen.meses[10])", "categoria": "abrirCategoria(datos.categorias[0])",
    "recurrente": "abrirRecurrente(null)", "agregar": "elegirQueAgregar()"
}
DESBORDES = """var W = innerWidth, malos = [];
  if (document.documentElement.scrollWidth > W) malos.push('la página se desplaza de lado');
  document.querySelectorAll('body *').forEach(function (e) {
    if (!e.offsetParent || e.closest('svg, .otra-fecha')) return;
    var b = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (s.clipPath === 'inset(50%)') return; // oculto a la vista: es para lectores de pantalla
    if (b.width && (b.right > W + 1 || b.left < -1)) malos.push('se sale: ' + e.className + ' ' + e.textContent.trim().slice(0, 30));
    if (!e.children.length && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && s.display !== 'inline' && !/INPUT|SELECT/.test(e.tagName))
      malos.push('cortado: ' + e.textContent.trim().slice(0, 40));
  }); return malos.slice(0, 5)"""


def _tamanos(a, tamanos):
    for t in tamanos:
        a.tam(t)
        a.abrir()
        for tema in ("claro", "oscuro"):
            a.js("aplicarTema(arguments[0])", tema)
            for nombre, codigo in VISTAS.items():
                a.js("document.querySelectorAll('.modal-fondo:not([hidden])').forEach(function (m) { cerrarModal(m.id) }); irA('resumen')")
                a.js(codigo)
                time.sleep(0.12)
                malos = a.js(DESBORDES)
                a.ok("%s a %d en %s" % (nombre, t[0], tema), not malos, str(malos))


def celular(a):
    _tamanos(a, [CELULAR, (360, 740)])


def pc(a):
    _tamanos(a, [PC, PC_ANCHO])
    for t in ((1536, 703), (1536, 663), (1366, 625)): # portátiles, con las barras de Chrome
        a.tam(t)
        a.abrir()
        a.igual("el registro lateral cabe sin desplazarse a %dx%d" % t,
                a.js("var v = $('vista-registrar'); return v.scrollHeight - v.clientHeight"), 0)
    # Abrir una cuenta mientras el registro lateral guarda: al terminar no la cierra
    a.js("catSel = 'Comida'; cuentaSel = 'Efectivo'; $('inp-monto').value = '1000'; $('btn-guardar').click(); abrirCuenta(cuentaPorNombre('Efectivo'))")
    a.quieta()
    time.sleep(0.4)
    a.igual("sigue en la cuenta que abrió", a.js("return vistaActual"), "cuenta")
    a.js("history.back()")
    a.hasta("return vistaActual === 'resumen'")
    a.igual("y atrás vuelve al Inicio", a.js("return vistaActual"), "resumen")


BLOQUES = [movimientos, bancos, cdt, red, actualizar, hoja_a_mano, historial, analisis, ajustes, celular, pc]


def correr(bloque):
    a, t = App(bloque.__name__), time.time()
    try:
        bloque(a)
    except Exception as e:
        # Sin la pila de chromedriver: en qué línea de la prueba fue y qué dijo
        lineas = [str(x.lineno) for x in traceback.extract_tb(e.__traceback__) if x.filename == __file__]
        a.ok("llega hasta el final", False, "líneas %s: %s" % (" > ".join(lineas), str(e).split("Stacktrace")[0][:400]))
    a.cerrar()
    return a, time.time() - t


if __name__ == "__main__":
    pedidos = [b for b in BLOQUES if len(sys.argv) < 2 or b.__name__ in sys.argv[1:]]
    malas = []
    with ThreadPoolExecutor(4) as grupo: # más de cuatro Chrome a la vez ahogan el PC
        for a, seg in grupo.map(correr, pedidos):
            print("%s %-12s %3d comprobaciones, %.0f s" % ("XX" if a.fallos else "OK", a.nombre, a.hechas, seg))
            malas += a.fallos
    print("\n".join(["", "%d FALLAS" % len(malas)] + malas) if malas else "TODO OK")
    sys.exit(1 if malas else 0)
