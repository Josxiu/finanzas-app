/**
 * Una hoja de Google Sheets de mentira, en memoria.
 *
 * Sirve para ejecutar el backend REAL (srv-*.js) sin Google, tanto en Node (las
 * pruebas) como en el navegador (preview.html). Antes el preview traía una copia
 * a mano del backend, y las pruebas terminaban comprobando la copia.
 *
 * Imita solo lo que la app usa y lo que ya nos ha mordido de verdad:
 *   - una celda en formato '@' guarda el texto tal cual; en cualquier otra,
 *     "2026-12-29" se vuelve fecha, "20.000" número y "=..." fórmula;
 *   - un apóstrofo al inicio fuerza texto y no se ve al leer;
 *   - pedir un rango por fuera de la hoja es un error.
 * No calcula fórmulas (salvo GOOGLEFINANCE, con las tasas que se le den): la
 * pestaña Resumen solo se puede comprobar en Google.
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.crearGoogleFalso = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {

  return function crearGoogleFalso(opciones) {
    opciones = opciones || {};
    var tasas = opciones.tasas || {};
    var ahora = opciones.ahora || function () { return new Date(); };
    var cuenta = { lecturas: 0, escrituras: 0 }; // viajes a la hoja
    var libros = {};
    var creados = 0;

    // ------------------------------------------------ Celdas
    // Medianoche en Bogotá (UTC-5, sin horario de verano)
    function fechaBogota(y, m, d) { return new Date(Date.UTC(y, m - 1, d, 5)); }

    function interpretar(v, formato) {
      if (typeof v !== 'string') return { v: v === undefined || v === null ? '' : v };
      if (v.charAt(0) === "'") return { v: v.slice(1) };
      if (v.charAt(0) === '=') return { v: '', f: v };
      if (formato === '@') return { v: v };
      var m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
      if (m) return { v: fechaBogota(+m[1], +m[2], +m[3]) };
      m = v.match(/^(\d{4})-(\d{2})$/); // "2026-12" también lo toma como fecha
      if (m) return { v: fechaBogota(+m[1], +m[2], 1) };
      m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (m && +m[2] <= 12) return { v: fechaBogota(+m[3], +m[2], +m[1]) };
      if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(v) || /^-?\d+(,\d+)?$/.test(v)) {
        return { v: Number(v.replace(/\./g, '').replace(',', '.')) };
      }
      return { v: v };
    }

    function Hoja(libro, nombre, id) {
      this.libro = libro; this.nombre = nombre; this.id = id;
      this.filas = []; this.maxF = 1000; this.maxC = 26;
      this.fijas = 0; this.reglas = []; this.filtro = null;
      this.validaciones = {}; this.meta = []; this.protecciones = [];
    }
    Hoja.prototype = {
      celda: function (f, c, crear) {
        var fila = this.filas[f - 1];
        if (!fila) { if (!crear) return null; fila = this.filas[f - 1] = []; }
        if (!fila[c - 1] && crear) fila[c - 1] = { v: '', nf: '' };
        return fila[c - 1] || null;
      },
      valor: function (f, c) {
        var x = this.celda(f, c);
        if (!x) return '';
        if (x.f) {
          var g = x.f.match(/GOOGLEFINANCE\("CURRENCY:(\w{3})COP"/);
          return g ? (tasas[g[1]] || '#N/A') : '';
        }
        return x.v;
      },
      getName: function () { return this.nombre; },
      setName: function (n) { this.nombre = n; return this; },
      getSheetId: function () { return this.id; },
      getMaxRows: function () { return this.maxF; },
      getMaxColumns: function () { return this.maxC; },
      extremo: function (columna) {
        var mayor = 0;
        for (var f = 0; f < this.filas.length; f++) {
          (this.filas[f] || []).forEach(function (x, c) {
            if (x && (x.v !== '' || x.f)) mayor = Math.max(mayor, columna ? c + 1 : f + 1);
          });
        }
        return mayor;
      },
      getLastRow: function () { return this.extremo(false); },
      getLastColumn: function () { return this.extremo(true); },
      getDataRange: function () {
        return new Rango(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn()));
      },
      getRange: function (f, c, nf, nc) {
        if (typeof f === 'string') return Rango.deA1(this, f);
        return new Rango(this, f, c, nf === undefined ? 1 : nf, nc === undefined ? 1 : nc);
      },
      insertRowAfter: function (f) { return this.insertRowsAfter(f, 1); },
      insertRowsAfter: function (f, n) {
        cuenta.escrituras++;
        while (this.filas.length < f) this.filas.push([]);
        var modelo = this.filas[f - 1] || [];
        for (var i = 0; i < n; i++) {
          this.filas.splice(f, 0, modelo.map(function (x) { return x ? { v: '', nf: x.nf } : x; }));
        }
        this.maxF += n;
        return this;
      },
      insertColumnsAfter: function (c, n) { this.maxC += n; return this; },
      deleteRow: function (f) { cuenta.escrituras++; this.filas.splice(f - 1, 1); this.maxF--; return this; },
      appendRow: function (v) { this.getRange(this.getLastRow() + 1, 1, 1, v.length).setValues([v]); return this; },
      clear: function () { cuenta.escrituras++; this.filas = []; return this; },
      setFrozenRows: function (n) { this.fijas = n; return this; },
      getFrozenRows: function () { return this.fijas; },
      getFilter: function () { return this.filtro; },
      getConditionalFormatRules: function () { return this.reglas.slice(); },
      setConditionalFormatRules: function (r) { cuenta.escrituras++; this.reglas = r.slice(); },
      getColumnWidth: function () { return 100; },
      setColumnWidth: function () { return this; },
      protect: function () {
        var p = {
          setDescription: function () { return p; }, setWarningOnly: function () { return p; }, remove: function () {}
        };
        return p;
      },
      getProtections: function () { return []; },
      addDeveloperMetadata: function (k, v) { this.meta.push([k, v]); return this; }
    };

    function Rango(h, f, c, nf, nc) {
      if (!(f >= 1 && c >= 1 && nf >= 1 && nc >= 1)) throw new Error('El número de filas o columnas del rango debe ser al menos 1.');
      if (f + nf - 1 > h.maxF || c + nc - 1 > h.maxC) {
        throw new Error('Las coordenadas del rango están fuera de las dimensiones de la hoja (' + h.nombre + ').');
      }
      this.h = h; this.f = f; this.c = c; this.nf = nf; this.nc = nc;
    }
    function letra(s) {
      return s.split('').reduce(function (n, x) { return n * 26 + x.charCodeAt(0) - 64; }, 0);
    }
    Rango.deA1 = function (h, a1) {
      var m = a1.match(/^([A-Z]+)(\d*)(?::([A-Z]+)(\d*))?$/);
      var f1 = m[2] ? +m[2] : 1, c1 = letra(m[1]);
      var c2 = m[3] ? letra(m[3]) : c1, f2 = m[3] ? (m[4] ? +m[4] : h.maxF) : f1;
      return new Rango(h, f1, c1, f2 - f1 + 1, c2 - c1 + 1);
    };
    Rango.prototype = {
      cada: function (fn) {
        for (var i = 0; i < this.nf; i++) for (var j = 0; j < this.nc; j++) fn(this.f + i, this.c + j, i, j);
        return this;
      },
      matriz: function (fn) {
        var m = [];
        this.cada(function (f, c, i, j) { (m[i] = m[i] || [])[j] = fn(f, c); });
        return m;
      },
      getValues: function () { cuenta.lecturas++; var h = this.h; return this.matriz(function (f, c) { return h.valor(f, c); }); },
      getValue: function () { return this.getValues()[0][0]; },
      getFormulas: function () { cuenta.lecturas++; var h = this.h; return this.matriz(function (f, c) { var x = h.celda(f, c); return (x && x.f) || ''; }); },
      getNumberFormat: function () { var x = this.h.celda(this.f, this.c); return (x && x.nf) || ''; },
      setValues: function (m) {
        cuenta.escrituras++;
        if (m.length !== this.nf || m[0].length !== this.nc) {
          throw new Error('Los datos tienen ' + m.length + 'x' + m[0].length + ' y el rango es ' + this.nf + 'x' + this.nc + '.');
        }
        var h = this.h;
        return this.cada(function (f, c, i, j) {
          var x = h.celda(f, c, true), n = interpretar(m[i][j], x.nf);
          x.v = n.v; x.f = n.f || '';
        });
      },
      setValue: function (v) { return new Rango(this.h, this.f, this.c, 1, 1).setValues([[v]]); },
      setFormula: function (f) { return this.setValue(f); },
      setNumberFormat: function (nf) {
        // Sin crear celdas de más en un rango gigante: solo interesa el formato
        var h = this.h; return this.cada(function (f, c) { h.celda(f, c, true).nf = nf; });
      },
      setDataValidation: function (r) { cuenta.escrituras++; this.h.validaciones[this.c] = r; return this; },
      clearContent: function () { cuenta.escrituras++; var h = this.h; return this.cada(function (f, c) { var x = h.celda(f, c); if (x) { x.v = ''; x.f = ''; } }); },
      clearDataValidations: function () { return this; },
      createFilter: function () { this.h.filtro = { rango: this }; return this.h.filtro; },
      copyTo: function () { cuenta.escrituras++; },
      getCell: function (i, j) { return new Rango(this.h, this.f + i - 1, this.c + j - 1, 1, 1); },
      getA1Notation: function () { return 'F' + this.f + 'C' + this.c; }
    };
    ['setFontWeight', 'setFontSize', 'setFontColor', 'setFontStyle', 'setBackground', 'setNote', 'setWrap', 'setHorizontalAlignment']
      .forEach(function (n) { Rango.prototype[n] = function () { return this; }; });

    // ------------------------------------------------ Libro
    function Libro(id, nombre) { this.id = id; this.nombre = nombre; this.hojas = []; this.tz = 'America/Bogota'; this.idioma = 'es_ES'; }
    Libro.prototype = {
      getId: function () { return this.id; },
      getName: function () { return this.nombre; },
      getUrl: function () { return 'https://docs.google.com/spreadsheets/d/EJEMPLO/edit'; },
      getOwner: function () { return { getEmail: function () { return 'dueno@ejemplo.com'; } }; },
      getSheets: function () { return this.hojas.slice(); },
      getSheetByName: function (n) { return this.hojas.filter(function (h) { return h.nombre === n; })[0] || null; },
      insertSheet: function (n, pos) {
        if (this.getSheetByName(n)) throw new Error('Ya existe una hoja llamada ' + n);
        cuenta.escrituras++;
        var h = new Hoja(this, n, this.hojas.length + 1);
        if (pos === undefined) this.hojas.push(h); else this.hojas.splice(pos, 0, h);
        return h;
      },
      getSpreadsheetTimeZone: function () { return this.tz; },
      setSpreadsheetTimeZone: function (t) { this.tz = t; },
      getSpreadsheetLocale: function () { return this.idioma; },
      setSpreadsheetLocale: function (i) { this.idioma = i; },
      createDeveloperMetadataFinder: function () {
        var libro = this;
        return { withKey: function (k) { return { find: function () {
          return libro.hojas.filter(function (h) { return h.meta.some(function (m) { return m[0] === k; }); })
            .map(function (h) { return { getLocation: function () { return { getLocationType: function () { return 'SHEET'; }, getSheet: function () { return h; } }; } }; });
        } }; } };
      }
    };
    function crearLibro(nombre) {
      var l = new Libro('libro' + (++creados), nombre);
      l.insertSheet('Hoja 1');
      libros[l.id] = l;
      return l;
    }
    /** Arma un libro a partir de { Pestaña: [[fila], ...] }, como si se tecleara todo. */
    function libroDe(pestanas) {
      var l = crearLibro('Prueba');
      l.hojas = [];
      Object.keys(pestanas).forEach(function (n) {
        var h = l.insertSheet(n), m = pestanas[n];
        h.maxF = Math.max(h.maxF, m.length + 100);
        var ancho = Math.max.apply(null, m.map(function (f) { return f.length; }));
        m.forEach(function (f, i) {
          for (var j = 0; j < ancho; j++) {
            var v = f[j] === undefined ? '' : f[j];
            // { texto: 'x' } = celda en formato texto, como las que escribe la app
            if (v && v.texto !== undefined) h.getRange(i + 1, j + 1).setNumberFormat('@').setValue(v.texto);
            else if (v !== '') h.getRange(i + 1, j + 1).setValue(v);
          }
        });
      });
      return l;
    }

    // ------------------------------------------------ Servicios de Google
    var props = {};
    var candado = { ocupado: false }; // ponlo en true para simular otra ejecución
    function crearCandado() {
      var c = {
        waitLock: function () { if (candado.ocupado) throw new Error('No se pudo obtener el candado'); },
        tryLock: function () { return !candado.ocupado; },
        releaseLock: function () {}
      };
      return c;
    }
    function encadenable(final) {
      var datos = {}, o = new Proxy({}, { get: function (_, k) {
        if (k === 'build') return function () { return final(datos); };
        return function () { datos[k] = [].slice.call(arguments); return o; };
      } });
      return o;
    }
    function formatDate(fecha, tz, formato) {
      var d = new Date(fecha.getTime() - 5 * 3600 * 1000);
      var iso = d.toISOString().substring(0, 10);
      return formato === 'yyyy-MM' ? iso.substring(0, 7) : iso;
    }

    return {
      cuenta: cuenta, candado: candado, props: props, libroDe: libroDe, libros: libros,
      globales: {
        Utilities: { formatDate: function (f, tz, fmt) { return formatDate(f || ahora(), tz, fmt); } },
        SpreadsheetApp: {
          openById: function (id) { if (!libros[id]) throw new Error('No existe la hoja ' + id); return libros[id]; },
          create: function (n) { return crearLibro(n); },
          getActiveSpreadsheet: function () { return null; },
          flush: function () {},
          newDataValidation: function () { return encadenable(function (d) { return { datos: d }; }); },
          newConditionalFormatRule: function () {
            return encadenable(function (d) {
              return {
                datos: d,
                getBooleanCondition: function () { return { getCriteriaValues: function () { return d.whenFormulaSatisfied || []; } }; }
              };
            });
          },
          CopyPasteType: { PASTE_FORMAT: 'PASTE_FORMAT' }, ProtectionType: { SHEET: 'SHEET' }, DeveloperMetadataLocationType: { SHEET: 'SHEET' }
        },
        LockService: { getUserLock: crearCandado, getScriptLock: crearCandado },
        PropertiesService: { getUserProperties: function () {
          return { getProperty: function (k) { return props[k] || null; }, setProperty: function (k, v) { props[k] = v; } };
        } },
        CacheService: { getUserCache: function () { return { get: function () { return null; }, put: function () {}, remove: function () {} }; } },
        Session: { getActiveUser: function () { return { getEmail: function () { return 'otra@ejemplo.com'; } }; } }
      }
    };
  };
});
