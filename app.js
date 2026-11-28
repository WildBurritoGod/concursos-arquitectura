/* Concursos de Arquitectura — sitio público (estático).
 * Lee datos/competencias.json y arma la lista, el mapa, los filtros, las fichas y el calendario.
 * No tiene dependencias salvo MapLibre GL para el mapa. */
(() => {
  'use strict';

  const CFG = Object.assign({
    nombre: 'Concursos de Arquitectura',
    bajada: 'Concursos, licitaciones y convocatorias de Argentina y el mundo',
    email_contacto: '',
    mapa_estilo_claro: 'https://tiles.openfreemap.org/styles/positron',
    mapa_estilo_oscuro: 'https://tiles.openfreemap.org/styles/dark',
    dias_proximo_cierre: 7,
  }, window.CONFIG_SITIO || {});

  const DIA = 86400000;
  const POR_PAGINA = 60;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  const T = {
    tipo: { concurso: 'Concurso', licitacion: 'Licitación', invitacion_abierta: 'Invitación abierta', premio: 'Premio', otro: 'Otra convocatoria' },
    modalidad: { gratuita_abierta: 'Gratuita', arancelada: 'Arancelada', sin_dato: 'Costo sin informar' },
    alcance: { local_ar: 'Argentina', regional: 'Regional', internacional: 'Internacional', local_otro: 'Nacional de otro país' },
    alcanceFaceta: { local_ar: 'Sólo Argentina', regional: 'Regional', internacional: 'Internacional', local_otro: 'Nacional de otro país' },
    alcanceLargo: {
      local_ar: 'Sólo participantes de Argentina',
      regional: 'Participantes de una región (por ejemplo, Latinoamérica)',
      internacional: 'Abierta a participantes de todo el mundo',
      local_otro: 'Sólo participantes de otro país',
    },
    estado: { proxima_apertura: 'Abre pronto', activa: 'Abierta', proxima_cierre: 'Cierra pronto', cerrada: 'Cerrada', cancelada: 'Cancelada', suspendida: 'Suspendida', sin_fecha: 'Sin fecha de cierre' },
    organizador: { organismo_publico: 'Organismo público', colegio_profesional: 'Colegio o sociedad profesional', universidad: 'Universidad', privado: 'Organizador privado', ong: 'ONG o fundación', plataforma_comercial: 'Plataforma comercial de concursos', otro: '' },
    concepto: { inscripcion: 'Inscripción', bases: 'Compra de bases', pliego: 'Valor del pliego', otro: 'Otro' },
    aplica: { general: 'General', estudiantes: 'Estudiantes', matriculados: 'Matriculados', socios: 'Socios' },
    precision: { exacta: '', ciudad: 'Ubicación aproximada (ciudad)', provincia: 'Ubicación aproximada (provincia)', pais: 'Ubicación aproximada (país)', ninguna: '' },
  };
  const COLOR = { gratuita_abierta: '#009E73', arancelada: '#E69F00', sin_dato: '#8C8C8C' };
  const FORMA = { concurso: 'circulo', licitacion: 'cuadrado', invitacion_abierta: 'triangulo', premio: 'estrella', otro: 'rombo' };
  const PROVINCIAS = {
    'AR-C': 'Ciudad Autónoma de Buenos Aires', 'AR-B': 'Buenos Aires', 'AR-K': 'Catamarca', 'AR-H': 'Chaco', 'AR-U': 'Chubut',
    'AR-X': 'Córdoba', 'AR-W': 'Corrientes', 'AR-E': 'Entre Ríos', 'AR-P': 'Formosa', 'AR-Y': 'Jujuy', 'AR-L': 'La Pampa',
    'AR-F': 'La Rioja', 'AR-M': 'Mendoza', 'AR-N': 'Misiones', 'AR-Q': 'Neuquén', 'AR-R': 'Río Negro', 'AR-A': 'Salta',
    'AR-J': 'San Juan', 'AR-D': 'San Luis', 'AR-Z': 'Santa Cruz', 'AR-S': 'Santa Fe', 'AR-G': 'Santiago del Estero',
    'AR-V': 'Tierra del Fuego', 'AR-T': 'Tucumán',
  };
  const ATAJOS = [
    { id: 'gratis-ar', texto: 'Gratis en Argentina', f: { modalidad: ['gratuita_abierta'], pais: 'AR' } },
    { id: 'intl-gratis', texto: 'Internacionales sin costo', f: { modalidad: ['gratuita_abierta'], alcance: ['internacional'] } },
    { id: 'semana', texto: 'Cierran esta semana', f: { cierra: '7' } },
    { id: 'estudiantes', texto: 'Para estudiantes', f: { estudiantes: true } },
    { id: 'licitaciones', texto: 'Licitaciones', f: { tipo: ['licitacion'] } },
  ];

  const S = {
    todas: [], porId: new Map(), meta: {}, ejemplo: false, errorCarga: false,
    filtros: null, base: [], filtradas: [], mostrar: POR_PAGINA,
    vista: 'mapa', vistaBase: 'mapa', fichaAbierta: null, focoPrevio: null,
    mapa: null, mapaListo: false, popup: null, zona: false, encuadrado: false,
  };

  // ------------------------------------------------------------------ utilidades
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const urlSegura = (u) => { try { const x = new URL(u); return (x.protocol === 'https:' || x.protocol === 'http:') ? x.href : null; } catch { return null; } };
  const normalizar = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const pad = (n) => String(n).padStart(2, '0');
  const diaCompacto = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  const nombresPais = (() => { try { return new Intl.DisplayNames(['es'], { type: 'region' }); } catch { return null; } })();
  const nombrePais = (c) => { if (!c) return ''; try { return (nombresPais && nombresPais.of(c)) || c; } catch { return c; } };

  const fmtDia = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });
  const fmtDiaLargo = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const fmtHora = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const fmtMes = new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric' });
  const fmtSemana = new Intl.DateTimeFormat('es-AR', { weekday: 'short' });

  function leerFecha(s, inicioDelDia = false) {
    if (!s || typeof s !== 'string') return null;
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      const f = inicioDelDia ? new Date(+m[1], +m[2] - 1, +m[3], 0, 0, 0) : new Date(+m[1], +m[2] - 1, +m[3], 23, 59, 59);
      return isNaN(f) ? null : { fecha: f, hora: false, dia: `${m[1]}${m[2]}${m[3]}` };
    }
    const d = new Date(s);
    return isNaN(d) ? null : { fecha: d, hora: true, dia: diaCompacto(d) };
  }
  function textoFecha(f, largo = false) {
    if (!f) return 'Sin fecha';
    const base = (largo ? fmtDiaLargo : fmtDia).format(f.fecha);
    return f.hora ? `${base}, ${fmtHora.format(f.fecha)} h` : base;
  }
  function dinero(monto, moneda) {
    if (!Number.isFinite(monto)) return '';
    try {
      return new Intl.NumberFormat('es-AR', { style: 'currency', currency: moneda || 'USD', maximumFractionDigits: monto % 1 ? 2 : 0 }).format(monto);
    } catch { return `${moneda || ''} ${monto.toLocaleString('es-AR')}`.trim(); }
  }
  function aproxUSD(monto, moneda) {
    const t = S.meta && S.meta.tasas;
    if (!t || !t.valores || !moneda || moneda === 'USD' || !Number.isFinite(monto)) return '';
    const v = t.valores[moneda];
    return v ? '≈ ' + dinero(monto / v, 'USD') : '';
  }
  function tostada(texto) {
    const el = $('#tostada');
    el.textContent = texto; el.hidden = false;
    clearTimeout(tostada.t); tostada.t = setTimeout(() => { el.hidden = true; }, 2600);
  }
  function svgForma(forma, color, tam = 14) {
    const c = tam / 2, r = tam * 0.36;
    let d;
    switch (forma) {
      case 'cuadrado': d = `<rect x="${c - r * 0.88}" y="${c - r * 0.88}" width="${r * 1.76}" height="${r * 1.76}"/>`; break;
      case 'triangulo': d = `<polygon points="${c},${c - r * 1.12} ${c + r * 1.05},${c + r * 0.82} ${c - r * 1.05},${c + r * 0.82}"/>`; break;
      case 'rombo': d = `<polygon points="${c},${c - r * 1.15} ${c + r},${c} ${c},${c + r * 1.15} ${c - r},${c}"/>`; break;
      case 'estrella': {
        const p = [];
        for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.5 : r * 1.18; p.push(`${(c + Math.cos(a) * rr).toFixed(2)},${(c + Math.sin(a) * rr).toFixed(2)}`); }
        d = `<polygon points="${p.join(' ')}"/>`; break;
      }
      default: d = `<circle cx="${c}" cy="${c}" r="${r}"/>`;
    }
    return `<svg class="forma" width="${tam}" height="${tam}" viewBox="0 0 ${tam} ${tam}" aria-hidden="true" style="fill:${color}">${d}</svg>`;
  }

  // ------------------------------------------------------------------ datos
  function estadoDe(c, ahora) {
    if (c.estado_manual === 'cancelada' || c.estado_manual === 'suspendida') return c.estado_manual;
    if (c._apertura && c._apertura.fecha > ahora) return 'proxima_apertura';
    if (!c._cierre) return 'sin_fecha';
    if (c._cierre.fecha < ahora) return 'cerrada';
    if (c._cierre.fecha - ahora <= CFG.dias_proximo_cierre * DIA) return 'proxima_cierre';
    return 'activa';
  }

  function preparar(lista) {
    const ahora = new Date();
    const hoy0 = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
    const salida = [];
    for (const original of lista) {
      if (!original || typeof original !== 'object' || !original.titulo) continue;
      const c = Object.assign({}, original);
      c.fechas = c.fechas || {}; c.ubicacion = c.ubicacion || {}; c.organizador = c.organizador || {};
      c.elegibilidad = c.elegibilidad || {}; c.aranceles = Array.isArray(c.aranceles) ? c.aranceles : [];
      c.fuentes = Array.isArray(c.fuentes) ? c.fuentes : []; c.premios = c.premios || {};
      c.id = String(c.id || c.slug || normalizar(c.titulo).replace(/[^a-z0-9]+/g, '-'));
      c.slug = String(c.slug || c.id);
      c._cierre = leerFecha(c.fechas.cierre);
      c._inscripcion = leerFecha(c.fechas.cierre_inscripcion);
      c._apertura = leerFecha(c.fechas.apertura, true);
      c._resultados = leerFecha(c.fechas.resultados, true);
      c._estado = estadoDe(c, ahora);
      c._cerrada = c._estado === 'cerrada' || c._estado === 'cancelada';
      if (c._cierre) {
        const d0 = new Date(c._cierre.fecha.getFullYear(), c._cierre.fecha.getMonth(), c._cierre.fecha.getDate());
        c._dias = Math.round((d0 - hoy0) / DIA);
      } else c._dias = null;
      const u = c.ubicacion;
      c._tieneSitio = Number.isFinite(u.lat) && Number.isFinite(u.lng) && u.tipo !== 'sin_sitio';
      c._lat = u.lat; c._lng = u.lng;
      c._lugar = [u.ciudad, u.provincia && u.provincia !== u.ciudad ? u.provincia : null, nombrePais(u.pais)].filter(Boolean).join(', ');
      c._buscable = normalizar([c.titulo, c.organizador.nombre, c._lugar, c.resumen, (c.categorias || []).join(' ')].join(' '));
      salida.push(c);
    }
    separarCoincidentes(salida);
    return salida;
  }

  // Varias convocatorias en el mismo punto (p. ej., el centro de una ciudad): se reparten en un círculo chico.
  function separarCoincidentes(lista) {
    const grupos = new Map();
    for (const c of lista) {
      if (!c._tieneSitio) continue;
      const k = c._lat.toFixed(4) + ',' + c._lng.toFixed(4);
      if (!grupos.has(k)) grupos.set(k, []);
      grupos.get(k).push(c);
    }
    for (const g of grupos.values()) {
      if (g.length < 2) continue;
      const r = 0.004 + 0.0012 * g.length;
      g.forEach((c, i) => {
        const a = (2 * Math.PI * i) / g.length;
        c._lat += Math.sin(a) * r;
        c._lng += (Math.cos(a) * r) / Math.max(0.3, Math.cos((c._lat * Math.PI) / 180));
      });
    }
  }

  function datosDeEjemplo() {
    const hoy = new Date();
    const fecha = (dias, hora) => {
      const d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + dias);
      const f = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      return hora ? `${f}T${hora}:00-03:00` : f;
    };
    const fuente = [{ nombre: 'Fuente de ejemplo', url: 'https://example.org/', rol: 'oficial', visto: fecha(0) }];
    const base = (o) => Object.assign({ ejemplo: true, categorias: [], aranceles: [], elegibilidad: {}, premios: {}, fuentes: fuente, fecha_verificacion: fecha(0), elegible_desde_ar: true }, o);
    return [
      base({ id: 'ej-parque-central', titulo: '[Ejemplo] Concurso Nacional de Ideas Parque Central', tipo: 'concurso', modalidad_entrada: 'gratuita_abierta', alcance: 'local_ar',
        resumen: 'Concurso de ideas a una vuelta para convertir un predio ferroviario en parque urbano. Participación gratuita para profesionales con matrícula vigente en el país.',
        categorias: ['ideas', 'paisaje'], ubicacion: { tipo: 'sitio_proyecto', pais: 'AR', provincia: 'Mendoza', provincia_iso: 'AR-M', ciudad: 'Mendoza', lat: -32.8897, lng: -68.8444, precision: 'ciudad' },
        fechas: { apertura: fecha(-20), cierre: fecha(40, '12:00'), resultados: fecha(95) }, premios: { total: 30000000, moneda: 'ARS', detalle: 'Tres premios y menciones honoríficas' },
        organizador: { nombre: 'Municipalidad de Ejemplo', tipo: 'organismo_publico' }, url_oficial: 'https://example.org/parque-central', url_bases: 'https://example.org/parque-central/bases.pdf' }),
      base({ id: 'ej-biblioteca', titulo: '[Ejemplo] Concurso de Anteproyectos Biblioteca Ribereña', tipo: 'concurso', modalidad_entrada: 'arancelada', alcance: 'local_ar',
        resumen: 'Concurso de anteproyectos para una biblioteca pública frente al río. La compra de bases tiene costo, sin cargo para socios de la entidad organizadora.',
        aranceles: [{ monto: 45000, moneda: 'ARS', concepto: 'bases', aplica_a: 'general' }, { monto: 0, moneda: 'ARS', concepto: 'bases', aplica_a: 'socios' }],
        ubicacion: { tipo: 'sitio_proyecto', pais: 'AR', provincia: 'Santa Fe', provincia_iso: 'AR-S', ciudad: 'Rosario', lat: -32.9468, lng: -60.6393, precision: 'ciudad' },
        fechas: { apertura: fecha(-30), cierre: fecha(5, '14:00') }, organizador: { nombre: 'Colegio profesional de ejemplo', tipo: 'colegio_profesional' }, url_oficial: 'https://example.org/biblioteca' }),
      base({ id: 'ej-escuela', titulo: '[Ejemplo] Licitación pública: proyecto ejecutivo Escuela N.º 5', tipo: 'licitacion', modalidad_entrada: 'arancelada', alcance: 'local_ar',
        resumen: 'Licitación para el proyecto ejecutivo y la dirección de obra de una escuela. El pliego tiene un valor fijo y la apertura de ofertas es la fecha de cierre.',
        aranceles: [{ monto: 50000, moneda: 'ARS', concepto: 'pliego', aplica_a: 'general' }],
        ubicacion: { tipo: 'sitio_proyecto', pais: 'AR', provincia: 'Neuquén', provincia_iso: 'AR-Q', ciudad: 'Neuquén', lat: -38.9516, lng: -68.0591, precision: 'ciudad' },
        fechas: { cierre: fecha(18, '10:00') }, organizador: { nombre: 'Ministerio de ejemplo', tipo: 'organismo_publico' }, url_oficial: 'https://example.org/licitacion-escuela' }),
      base({ id: 'ej-housing', titulo: '[Ejemplo] Open Call: Housing for the Future', tipo: 'concurso', modalidad_entrada: 'arancelada', alcance: 'internacional',
        resumen: 'Concurso internacional de ideas sobre vivienda colectiva, sin un sitio físico definido. Abierto a profesionales y estudiantes de cualquier país.',
        aranceles: [{ monto: 50, moneda: 'EUR', concepto: 'inscripcion', aplica_a: 'general', vigente_hasta: fecha(10) }, { monto: 80, moneda: 'EUR', concepto: 'inscripcion', aplica_a: 'general' }],
        elegibilidad: { estudiantes: true }, ubicacion: { tipo: 'sin_sitio', precision: 'ninguna' }, fechas: { cierre_inscripcion: fecha(50), cierre: fecha(60) },
        organizador: { nombre: 'Plataforma de ejemplo', tipo: 'plataforma_comercial' }, url_oficial: 'https://example.org/housing' }),
      base({ id: 'ej-museo', titulo: '[Ejemplo] International Competition: Museum of the River', tipo: 'concurso', modalidad_entrada: 'gratuita_abierta', alcance: 'internacional',
        resumen: 'Concurso internacional para un museo en Buenos Aires, abierto a equipos de todo el mundo y sin costo de inscripción.',
        ubicacion: { tipo: 'sitio_proyecto', pais: 'AR', provincia: 'Ciudad Autónoma de Buenos Aires', provincia_iso: 'AR-C', ciudad: 'Buenos Aires', lat: -34.6037, lng: -58.3816, precision: 'ciudad' },
        fechas: { cierre: fecha(75) }, organizador: { nombre: 'Fundación de ejemplo', tipo: 'ong' }, url_oficial: 'https://example.org/museo' }),
      base({ id: 'ej-bienal', titulo: '[Ejemplo] Premio Bienal de Obra Construida', tipo: 'premio', modalidad_entrada: 'gratuita_abierta', alcance: 'regional',
        resumen: 'Premio regional a obras construidas en los últimos cinco años en Latinoamérica.',
        ubicacion: { tipo: 'sede_organizador', pais: 'UY', ciudad: 'Montevideo', lat: -34.9011, lng: -56.1645, precision: 'ciudad' },
        fechas: { cierre: fecha(25) }, organizador: { nombre: 'Asociación de ejemplo', tipo: 'colegio_profesional' }, url_oficial: 'https://example.org/bienal' }),
      base({ id: 'ej-pabellon', titulo: '[Ejemplo] Expressions of Interest: Waterfront Pavilion', tipo: 'invitacion_abierta', modalidad_entrada: 'gratuita_abierta', alcance: 'internacional',
        resumen: 'Llamado a expresiones de interés para un pabellón costero: se preselecciona a cinco equipos por portfolio.',
        ubicacion: { tipo: 'sitio_proyecto', pais: 'PT', ciudad: 'Lisboa', lat: 38.7223, lng: -9.1393, precision: 'ciudad' },
        fechas: { cierre: fecha(12) }, organizador: { nombre: 'Autoridad portuaria de ejemplo', tipo: 'organismo_publico' }, url_oficial: 'https://example.org/pabellon' }),
      base({ id: 'ej-plaza', titulo: '[Ejemplo] Concurso de ideas Plaza del Puerto', tipo: 'concurso', modalidad_entrada: 'gratuita_abierta', alcance: 'local_ar',
        resumen: 'Convocatoria ya cerrada: aparece sólo si activás "Incluir cerradas".',
        ubicacion: { tipo: 'sitio_proyecto', pais: 'AR', provincia: 'Buenos Aires', provincia_iso: 'AR-B', ciudad: 'Mar del Plata', lat: -38.0055, lng: -57.5426, precision: 'ciudad' },
        fechas: { cierre: fecha(-6) }, organizador: { nombre: 'Municipio de ejemplo', tipo: 'organismo_publico' }, url_oficial: 'https://example.org/plaza' }),
      base({ id: 'ej-taller', titulo: '[Ejemplo] Taller de diseño participativo', tipo: 'otro', modalidad_entrada: 'sin_dato', alcance: 'local_ar',
        resumen: 'Taller abierto sobre diseño participativo de espacios públicos.',
        ubicacion: { tipo: 'sitio_proyecto', pais: 'AR', provincia: 'Córdoba', provincia_iso: 'AR-X', ciudad: 'Córdoba', lat: -31.4201, lng: -64.1888, precision: 'ciudad' },
        fechas: { cierre: fecha(33) }, organizador: { nombre: 'Universidad de ejemplo', tipo: 'universidad' }, url_oficial: 'https://example.org/taller' }),
      base({ id: 'ej-chile', titulo: '[Ejemplo] Concurso nacional sólo para profesionales chilenos', tipo: 'concurso', modalidad_entrada: 'gratuita_abierta', alcance: 'local_otro', elegible_desde_ar: false,
        resumen: 'Restringido a profesionales del país organizador: se oculta mientras esté activo "Sólo las que puedo presentar desde Argentina".',
        ubicacion: { tipo: 'sitio_proyecto', pais: 'CL', ciudad: 'Santiago', lat: -33.4489, lng: -70.6693, precision: 'ciudad' },
        fechas: { cierre: fecha(28) }, organizador: { nombre: 'Organismo de ejemplo', tipo: 'organismo_publico' }, url_oficial: 'https://example.org/chile' }),
    ];
  }

  // ------------------------------------------------------------------ filtros
  const filtrosVacios = () => ({ q: '', modalidad: [], alcance: [], tipo: [], pais: '', provincia: '', cierra: '', cerradas: false, elegible: true, estudiantes: false });

  function filtrosDesdeURL() {
    const p = new URLSearchParams(location.search), f = filtrosVacios();
    f.q = p.get('q') || '';
    for (const k of ['modalidad', 'alcance', 'tipo']) f[k] = (p.get(k) || '').split(',').filter(Boolean);
    f.pais = p.get('pais') || ''; f.provincia = p.get('provincia') || ''; f.cierra = p.get('cierra') || '';
    f.cerradas = p.get('cerradas') === '1'; f.elegible = p.get('elegible') !== '0'; f.estudiantes = p.get('estudiantes') === '1';
    return f;
  }
  function guardarFiltrosEnURL() {
    const f = S.filtros, p = new URLSearchParams();
    if (S.ejemplo) p.set('ejemplo', '1');
    if (f.q) p.set('q', f.q);
    for (const k of ['modalidad', 'alcance', 'tipo']) if (f[k].length) p.set(k, f[k].join(','));
    if (f.pais) p.set('pais', f.pais);
    if (f.provincia) p.set('provincia', f.provincia);
    if (f.cierra) p.set('cierra', f.cierra);
    if (f.cerradas) p.set('cerradas', '1');
    if (!f.elegible) p.set('elegible', '0');
    if (f.estudiantes) p.set('estudiantes', '1');
    const qs = p.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
  }
  function cantidadFiltros(f) {
    return f.modalidad.length + f.alcance.length + f.tipo.length + (f.pais ? 1 : 0) + (f.provincia ? 1 : 0) + (f.cierra ? 1 : 0) + (f.cerradas ? 1 : 0) + (f.estudiantes ? 1 : 0) + (f.elegible ? 0 : 1);
  }

  function coincide(c, f, omitir = '') {
    if (!f.cerradas && c._cerrada) return false;
    if (f.elegible && c.elegible_desde_ar === false) return false;
    if (f.estudiantes && !(c.elegibilidad && c.elegibilidad.estudiantes)) return false;
    if (omitir !== 'modalidad' && f.modalidad.length && !f.modalidad.includes(c.modalidad_entrada)) return false;
    if (omitir !== 'alcance' && f.alcance.length && !f.alcance.includes(c.alcance)) return false;
    if (omitir !== 'tipo' && f.tipo.length && !f.tipo.includes(c.tipo)) return false;
    if (omitir !== 'pais' && f.pais) {
      if (f.pais === '_sin') { if (c._tieneSitio) return false; } else if (c.ubicacion.pais !== f.pais) return false;
    }
    if (omitir !== 'provincia' && omitir !== 'pais' && f.provincia && c.ubicacion.provincia_iso !== f.provincia) return false;
    if (omitir !== 'cierra' && f.cierra) {
      const d = Number(f.cierra);
      if (c._dias == null || c._dias < 0 || c._dias > d || c._cerrada) return false;
    }
    if (f.q) {
      const palabras = normalizar(f.q).split(/\s+/).filter(Boolean);
      if (!palabras.every((w) => c._buscable.includes(w))) return false;
    }
    return true;
  }
  function dentroDeZona(c) {
    if (!S.zona || !S.mapaListo) return true;
    if (!c._tieneSitio) return false;
    return S.mapa.getBounds().contains([c._lng, c._lat]);
  }
  function ordenar(lista) {
    lista.sort((a, b) => {
      if (a._cerrada !== b._cerrada) return a._cerrada ? 1 : -1;
      const fa = a._cierre ? a._cierre.fecha.getTime() : Infinity, fb = b._cierre ? b._cierre.fecha.getTime() : Infinity;
      return a._cerrada ? fb - fa : fa - fb;
    });
  }

  // ------------------------------------------------------------------ actualización general
  function actualizar({ encuadrar = false, reiniciarPagina = true } = {}) {
    const f = S.filtros;
    S.base = S.todas.filter((c) => coincide(c, f));
    ordenar(S.base);
    S.filtradas = S.zona ? S.base.filter(dentroDeZona) : S.base;
    if (reiniciarPagina) S.mostrar = POR_PAGINA;
    renderAtajos();
    renderFacetas();
    renderLista();
    actualizarMapa(encuadrar);
    if (S.vista === 'calendario') renderCalendario();
    guardarFiltrosEnURL();
  }

  function renderAtajos() {
    const f = S.filtros;
    $('#atajos').innerHTML = ATAJOS.map((a) => {
      const activo = Object.entries(a.f).every(([k, v]) => Array.isArray(v) ? (f[k].length === v.length && v.every((x) => f[k].includes(x))) : f[k] === v);
      return `<button type="button" class="chip" data-atajo="${a.id}" aria-pressed="${activo}">${esc(a.texto)}</button>`;
    }).join('');
  }

  function contar(faceta, obtener) {
    const f = S.filtros, n = new Map();
    for (const c of S.todas) if (coincide(c, f, faceta)) { const v = obtener(c); if (v) n.set(v, (n.get(v) || 0) + 1); }
    return n;
  }

  function renderFacetas() {
    const f = S.filtros;
    const foco = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.clave : null;
    const grupo = (faceta, titulo, etiquetas, conteo, adorno) => {
      const chips = Object.keys(etiquetas).filter((v) => (conteo.get(v) || 0) > 0 || f[faceta].includes(v)).map((v) => {
        const on = f[faceta].includes(v);
        return `<button type="button" class="chip" data-faceta="${faceta}" data-valor="${v}" data-clave="${faceta}:${v}" aria-pressed="${on}">${adorno ? adorno(v) : ''}${esc(etiquetas[v])} <span class="n">${conteo.get(v) || 0}</span></button>`;
      }).join('');
      return chips ? `<div class="faceta"><h3>${titulo}</h3><div class="chips">${chips}</div></div>` : '';
    };
    const nPais = contar('pais', (c) => c._tieneSitio ? c.ubicacion.pais : '_sin');
    const paises = [...nPais.entries()].filter(([k]) => k !== '_sin').sort((a, b) => b[1] - a[1] || nombrePais(a[0]).localeCompare(nombrePais(b[0]), 'es'));
    if (f.pais && f.pais !== '_sin' && !nPais.has(f.pais)) paises.push([f.pais, 0]);
    const opcPais = ['<option value="">Todos los países</option>']
      .concat(paises.map(([k, n]) => `<option value="${esc(k)}"${f.pais === k ? ' selected' : ''}>${esc(nombrePais(k))} (${n})</option>`))
      .concat((nPais.get('_sin') || f.pais === '_sin') ? [`<option value="_sin"${f.pais === '_sin' ? ' selected' : ''}>Sin sitio físico (${nPais.get('_sin') || 0})</option>`] : []);
    let campoProvincia = '';
    if (f.pais === 'AR') {
      const nProv = contar('provincia', (c) => c.ubicacion.pais === 'AR' ? c.ubicacion.provincia_iso : null);
      const provs = [...nProv.entries()].sort((a, b) => (PROVINCIAS[a[0]] || a[0]).localeCompare(PROVINCIAS[b[0]] || b[0], 'es'));
      campoProvincia = `<label class="campo">Provincia<select data-campo="provincia" data-clave="provincia"><option value="">Todas</option>${provs.map(([k, n]) => `<option value="${esc(k)}"${f.provincia === k ? ' selected' : ''}>${esc(PROVINCIAS[k] || k)} (${n})</option>`).join('')}</select></label>`;
    }
    const opcCierra = [['', 'Cualquier fecha'], ['7', 'En los próximos 7 días'], ['30', 'En los próximos 30 días'], ['90', 'En los próximos 90 días']]
      .map(([v, t]) => `<option value="${v}"${f.cierra === v ? ' selected' : ''}>${t}</option>`).join('');
    $('#facetas').innerHTML = [
      grupo('modalidad', 'Costo de participación', T.modalidad, contar('modalidad', (c) => c.modalidad_entrada), (v) => `<span class="punto" style="--c:${COLOR[v]}"></span>`),
      grupo('alcance', '¿Quién puede participar?', T.alcanceFaceta, contar('alcance', (c) => c.alcance)),
      grupo('tipo', 'Tipo', T.tipo, contar('tipo', (c) => c.tipo), (v) => svgForma(FORMA[v], 'currentColor', 12)),
      `<div class="fila-campos"><label class="campo">País<select data-campo="pais" data-clave="pais">${opcPais.join('')}</select></label>${campoProvincia || `<label class="campo">Cierra<select data-campo="cierra" data-clave="cierra">${opcCierra}</select></label>`}</div>`,
      campoProvincia ? `<label class="campo">Cierra<select data-campo="cierra" data-clave="cierra">${opcCierra}</select></label>` : '',
      `<div class="interruptores">
        <label class="interruptor"><input type="checkbox" data-campo="elegible" data-clave="elegible"${f.elegible ? ' checked' : ''}><span>Sólo las que puedo presentar desde Argentina</span></label>
        <label class="interruptor"><input type="checkbox" data-campo="estudiantes" data-clave="estudiantes"${f.estudiantes ? ' checked' : ''}><span>Abiertas a estudiantes</span></label>
        <label class="interruptor"><input type="checkbox" data-campo="cerradas" data-clave="cerradas"${f.cerradas ? ' checked' : ''}><span>Incluir convocatorias cerradas</span></label>
      </div>`,
    ].join('');
    const n = cantidadFiltros(f);
    $('#n-filtros').hidden = !n; $('#n-filtros').textContent = n;
    $('#limpiar').hidden = !(n || f.q || (f.elegible === false));
    if (foco) { const el = $(`[data-clave="${CSS.escape(foco)}"]`); if (el) el.focus(); }
  }

  // ------------------------------------------------------------------ lista
  function cuentaRegresiva(c) {
    if (c._estado === 'cancelada' || c._estado === 'suspendida') return { texto: T.estado[c._estado], clase: 'cerrada' };
    if (c._estado === 'proxima_apertura') return { texto: `Abre el ${fmtDia.format(c._apertura.fecha)}`, clase: '' };
    if (c._dias == null) return { texto: 'Sin fecha de cierre', clase: '' };
    if (c._cerrada) {
      const hace = -c._dias;
      return { texto: hace <= 0 ? 'Cerró hoy' : hace === 1 ? 'Cerró ayer' : `Cerró hace ${hace} días`, clase: 'cerrada' };
    }
    const hora = c._cierre.hora ? ` a las ${fmtHora.format(c._cierre.fecha)}` : '';
    if (c._dias === 0) return { texto: `Cierra hoy${hora}`, clase: 'urgente' };
    if (c._dias === 1) return { texto: `Cierra mañana${hora}`, clase: 'urgente' };
    return { texto: `Cierra en ${c._dias} días`, clase: c._estado === 'proxima_cierre' ? 'urgente' : '' };
  }
  // Precio de referencia para tarjetas, mapa y calendario: el general que sigue vigente.
  // Los precios para estudiantes, socios o matriculados quedan en la tabla de la ficha.
  function precioReferencia(c) {
    const pagos = c.aranceles.filter((a) => Number.isFinite(a.monto) && a.monto > 0);
    if (!pagos.length) return null;
    const ahora = new Date();
    const limite = (a) => leerFecha(a.vigente_hasta);
    let grupo = pagos.filter((a) => { const v = limite(a); return !v || v.fecha >= ahora; });
    if (!grupo.length) { // todos vencidos: vale la última tarifa
      const ultima = Math.max(...pagos.map((a) => limite(a).fecha.getTime()));
      grupo = pagos.filter((a) => limite(a).fecha.getTime() === ultima);
    }
    const generales = grupo.filter((a) => !a.aplica_a || a.aplica_a === 'general');
    const elegidos = (generales.length ? generales : grupo).slice().sort((a, b) => a.monto - b.monto);
    return {
      arancel: elegidos[0],
      varios: new Set(elegidos.map((a) => `${a.moneda} ${a.monto}`)).size > 1,
      para: generales.length ? '' : (T.aplica[elegidos[0].aplica_a] || '').toLowerCase(),
    };
  }
  function textoCosto(c) {
    if (c.modalidad_entrada === 'gratuita_abierta') return 'Gratuita';
    if (c.modalidad_entrada === 'arancelada') {
      const p = precioReferencia(c);
      if (!p) return 'Arancelada';
      const { monto, moneda } = p.arancel;
      const usd = aproxUSD(monto, moneda);
      return `Arancelada · ${p.varios ? 'desde ' : ''}${dinero(monto, moneda)}${usd ? ` (${usd})` : ''}${p.para ? ` · ${p.para}` : ''}`;
    }
    return 'Costo sin informar';
  }
  function etiquetasDe(c) {
    return `<span class="etiqueta">${svgForma(FORMA[c.tipo] || 'rombo', COLOR[c.modalidad_entrada] || COLOR.sin_dato, 11)}${esc(T.tipo[c.tipo] || 'Convocatoria')}</span>`
      + `<span class="etiqueta">${esc(T.alcance[c.alcance] || '')}</span>`
      + (c.ejemplo ? '<span class="etiqueta ejemplo">Ejemplo</span>' : '');
  }
  function tarjeta(c) {
    const cr = cuentaRegresiva(c);
    const meta = [c.organizador.nombre, c._lugar || (c.ubicacion.tipo === 'sin_sitio' ? 'Sin sitio físico' : '')].filter(Boolean).join(' · ');
    return `<article class="tarjeta${c._cerrada ? ' cerrada' : ''}" data-id="${esc(c.id)}" style="--c:${COLOR[c.modalidad_entrada] || COLOR.sin_dato}">
      <a href="#/c/${encodeURIComponent(c.slug)}">
        <div class="tarjeta-sup">${etiquetasDe(c)}<span class="cuenta ${cr.clase}">${esc(cr.texto)}</span></div>
        <h3>${esc(c.titulo)}</h3>
        ${meta ? `<p class="tarjeta-meta">${esc(meta)}</p>` : ''}
        <p class="tarjeta-costo"><span class="punto"></span>${esc(textoCosto(c))}</p>
      </a></article>`;
  }
  function renderLista() {
    const lista = S.filtradas, total = lista.length;
    $('#n-resultados').textContent = S.todas.length ? `${total} ${total === 1 ? 'convocatoria' : 'convocatorias'}${S.zona ? ' en esta zona del mapa' : ''}` : '';
    let html;
    if (!S.todas.length) {
      html = S.errorCarga
        ? `<div class="vacio"><h3>No se pudieron cargar los datos</h3><p>Si abriste el archivo directamente, usá el panel (<strong>iniciar_panel.bat</strong>) y entrá a la vista previa, o publicá la carpeta <code>sitio</code>.</p><button type="button" class="boton" data-ejemplo>Ver el diseño con datos de ejemplo</button></div>`
        : `<div class="vacio"><h3>Todavía no hay convocatorias publicadas</h3><p>Se cargan desde el panel con el botón <strong>Buscar ahora</strong>.</p><button type="button" class="boton" data-ejemplo>Ver el diseño con datos de ejemplo</button></div>`;
    } else if (!total) {
      html = `<div class="vacio"><h3>No hay convocatorias con estos filtros</h3><p>Probá quitar alguno o incluir las cerradas.</p><button type="button" class="boton" data-limpiar>Limpiar filtros</button></div>`;
    } else {
      html = lista.slice(0, S.mostrar).map(tarjeta).join('');
      if (total > S.mostrar) html += `<button type="button" class="boton" data-mas>Mostrar más (${total - S.mostrar})</button>`;
    }
    $('#lista').innerHTML = html;
  }

  // ------------------------------------------------------------------ mapa
  function iniciarMapa() {
    if (!window.maplibregl) { errorMapa('No se pudo cargar el mapa (¿sin conexión?). La lista funciona igual.'); return; }
    const oscuro = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
    let mapa;
    try {
      mapa = new maplibregl.Map({
        container: 'mapa', style: oscuro ? CFG.mapa_estilo_oscuro : CFG.mapa_estilo_claro,
        center: [-62, -32], zoom: 2.6, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false, touchPitch: false,
      });
    } catch (e) { errorMapa('Tu navegador no puede mostrar el mapa (WebGL no disponible). La lista funciona igual.'); return; }
    S.mapa = mapa;
    mapa.touchZoomRotate.disableRotation();
    mapa.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    mapa.on('load', () => {
      crearIconos(mapa);
      agregarCapas(mapa);
      S.mapaListo = true;
      actualizarMapa(true);
    });
    mapa.on('error', (e) => console.warn('Mapa:', e && e.error ? e.error.message : e));
    // El estilo base pide algunos íconos que no trae: se reemplazan por uno vacío para no llenar la consola de avisos.
    mapa.on('styleimagemissing', (e) => {
      if (!e.id.startsWith('ic-') && !mapa.hasImage(e.id)) mapa.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) });
    });
    mapa.on('moveend', () => { if (S.zona) { S.filtradas = S.base.filter(dentroDeZona); renderLista(); } });
    renderLeyenda();
  }
  function errorMapa(texto) { const el = $('#mapa-error'); el.textContent = texto; el.hidden = false; }

  function dibujarForma(ctx, forma, s, color) {
    const c = s / 2, r = s * 0.33;
    ctx.beginPath();
    if (forma === 'cuadrado') ctx.rect(c - r * 0.88, c - r * 0.88, r * 1.76, r * 1.76);
    else if (forma === 'triangulo') { ctx.moveTo(c, c - r * 1.12); ctx.lineTo(c + r * 1.05, c + r * 0.82); ctx.lineTo(c - r * 1.05, c + r * 0.82); ctx.closePath(); }
    else if (forma === 'rombo') { ctx.moveTo(c, c - r * 1.15); ctx.lineTo(c + r, c); ctx.lineTo(c, c + r * 1.15); ctx.lineTo(c - r, c); ctx.closePath(); }
    else if (forma === 'estrella') {
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.5 : r * 1.18; const x = c + Math.cos(a) * rr, y = c + Math.sin(a) * rr; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.closePath();
    } else ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = s * 0.085; ctx.strokeStyle = '#ffffff'; ctx.lineJoin = 'round'; ctx.stroke();
  }
  function crearIconos(mapa) {
    const px = 2, s = 28 * px;
    for (const [tipo, forma] of Object.entries(FORMA)) {
      for (const [mod, color] of Object.entries(COLOR)) {
        const nombre = `ic-${tipo}-${mod}`;
        if (mapa.hasImage(nombre)) continue;
        const lienzo = document.createElement('canvas'); lienzo.width = lienzo.height = s;
        const ctx = lienzo.getContext('2d');
        dibujarForma(ctx, forma, s, color);
        mapa.addImage(nombre, ctx.getImageData(0, 0, s, s), { pixelRatio: px });
      }
    }
  }
  const coleccion = (features = []) => ({ type: 'FeatureCollection', features });

  function agregarCapas(mapa) {
    mapa.addSource('conv', {
      type: 'geojson', data: coleccion(), cluster: true, clusterRadius: 46, clusterMaxZoom: 11,
      clusterProperties: { gratuitas: ['+', ['case', ['==', ['get', 'modalidad'], 'gratuita_abierta'], 1, 0]] },
    });
    mapa.addSource('resaltado', { type: 'geojson', data: coleccion() });
    mapa.addLayer({
      id: 'conv-halo', type: 'circle', source: 'conv',
      filter: ['all', ['!', ['has', 'point_count']], ['!=', ['get', 'precision'], 'exacta']],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 9, 10, 24], 'circle-color': ['get', 'color'],
        'circle-opacity': 0.14, 'circle-stroke-width': 1, 'circle-stroke-color': ['get', 'color'], 'circle-stroke-opacity': 0.35,
      },
    });
    mapa.addLayer({
      id: 'conv-cluster', type: 'circle', source: 'conv', filter: ['has', 'point_count'],
      paint: {
        'circle-color': ['interpolate', ['linear'], ['/', ['get', 'gratuitas'], ['get', 'point_count']], 0, COLOR.arancelada, 1, COLOR.gratuita_abierta],
        'circle-radius': ['step', ['get', 'point_count'], 15, 5, 19, 15, 24, 40, 30],
        'circle-stroke-width': 3, 'circle-stroke-color': 'rgba(255,255,255,0.92)',
      },
    });
    mapa.addLayer({
      id: 'conv-cluster-n', type: 'symbol', source: 'conv', filter: ['has', 'point_count'],
      layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-allow-overlap': true },
      paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(0,0,0,0.25)', 'text-halo-width': 1 },
    });
    mapa.addLayer({
      id: 'conv-punto', type: 'symbol', source: 'conv', filter: ['!', ['has', 'point_count']],
      layout: {
        'icon-image': ['concat', 'ic-', ['get', 'tipo'], '-', ['get', 'modalidad']],
        'icon-allow-overlap': true, 'icon-ignore-placement': true,
        'icon-size': ['case', ['==', ['get', 'urgente'], true], 1.15, 1],
      },
      paint: { 'icon-opacity': ['case', ['==', ['get', 'cerrada'], true], 0.45, 1] },
    });
    mapa.addLayer({
      id: 'resaltado', type: 'circle', source: 'resaltado',
      paint: { 'circle-radius': 18, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': 3, 'circle-stroke-color': '#1f4e79' },
    });
    mapa.on('click', 'conv-cluster', async (e) => {
      const f = e.features && e.features[0]; if (!f) return;
      let zoom = mapa.getZoom() + 2;
      try { const z = await mapa.getSource('conv').getClusterExpansionZoom(f.properties.cluster_id); if (typeof z === 'number') zoom = z; } catch (_) { /* se usa el zoom por defecto */ }
      mapa.easeTo({ center: f.geometry.coordinates, zoom });
    });
    mapa.on('click', 'conv-punto', (e) => { const f = e.features && e.features[0]; if (f) abrirPopup(f.properties.id, f.geometry.coordinates); });
    for (const capa of ['conv-cluster', 'conv-punto']) {
      mapa.on('mouseenter', capa, () => { mapa.getCanvas().style.cursor = 'pointer'; });
      mapa.on('mouseleave', capa, () => { mapa.getCanvas().style.cursor = ''; });
    }
  }

  function geojsonDe(lista) {
    return coleccion(lista.filter((c) => c._tieneSitio).map((c) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [c._lng, c._lat] },
      properties: {
        id: c.id, tipo: FORMA[c.tipo] ? c.tipo : 'otro', modalidad: COLOR[c.modalidad_entrada] ? c.modalidad_entrada : 'sin_dato',
        color: COLOR[c.modalidad_entrada] || COLOR.sin_dato, precision: c.ubicacion.precision || 'ciudad', cerrada: !!c._cerrada, urgente: c._estado === 'proxima_cierre',
      },
    })));
  }
  function actualizarMapa(encuadrar) {
    const sinSitio = S.base.filter((c) => !c._tieneSitio).length;
    const boton = $('#sin-sitio');
    boton.hidden = !sinSitio || S.filtros.pais === '_sin';
    boton.textContent = `${sinSitio} sin sitio físico`;
    if (!S.mapaListo) return;
    S.mapa.getSource('conv').setData(geojsonDe(S.base));
    if (encuadrar || !S.encuadrado) encuadrarMapa(S.base);
  }
  function encuadrarMapa(lista) {
    const puntos = lista.filter((c) => c._tieneSitio);
    if (!puntos.length || !S.mapaListo) return;
    S.encuadrado = true;
    if (puntos.length === 1) { S.mapa.easeTo({ center: [puntos[0]._lng, puntos[0]._lat], zoom: 9, duration: 600 }); return; }
    const b = new maplibregl.LngLatBounds();
    puntos.forEach((c) => b.extend([c._lng, c._lat]));
    S.mapa.fitBounds(b, { padding: { top: 70, bottom: 70, left: 50, right: 60 }, maxZoom: 9, duration: 600 });
  }
  function resaltar(id) {
    if (!S.mapaListo) return;
    const c = id && S.porId.get(id);
    S.mapa.getSource('resaltado').setData(coleccion(c && c._tieneSitio ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: [c._lng, c._lat] }, properties: {} }] : []));
  }
  function abrirPopup(id, coords) {
    const c = S.porId.get(id); if (!c || !S.mapaListo) return;
    if (S.popup) S.popup.remove();
    const cr = cuentaRegresiva(c);
    S.popup = new maplibregl.Popup({ offset: 14, maxWidth: '300px' })
      .setLngLat(coords || [c._lng, c._lat])
      .setHTML(`<div class="popup"><div class="tarjeta-sup">${etiquetasDe(c)}</div><h4>${esc(c.titulo)}</h4>
        <p><span class="punto" style="--c:${COLOR[c.modalidad_entrada] || COLOR.sin_dato}"></span>${esc(textoCosto(c))} · <strong>${esc(cr.texto)}</strong></p>
        <a class="boton chico primario" href="#/c/${encodeURIComponent(c.slug)}">Ver ficha</a></div>`)
      .addTo(S.mapa);
  }
  function renderLeyenda() {
    $('#leyenda').innerHTML = `<h4>Costo</h4><ul>${Object.keys(COLOR).map((k) => `<li><span class="punto" style="--c:${COLOR[k]}"></span>${esc(T.modalidad[k])}</li>`).join('')}</ul>
      <h4>Tipo</h4><ul>${Object.keys(FORMA).map((k) => `<li>${svgForma(FORMA[k], 'var(--tinta-2)', 13)}${esc(T.tipo[k])}</li>`).join('')}</ul>`;
  }

  // ------------------------------------------------------------------ ficha
  function eventosDe(c) {
    const ev = [];
    if (c._inscripcion && (!c._cierre || c._inscripcion.dia !== c._cierre.dia)) ev.push({ clave: 'inscripcion', etiqueta: 'Cierre de inscripción', f: c._inscripcion });
    if (c._cierre) ev.push({ clave: 'cierre', etiqueta: c.tipo === 'licitacion' ? 'Presentación de ofertas' : 'Cierre', f: c._cierre });
    return ev;
  }
  function renderFicha(c) {
    const ahora = new Date();
    const cr = cuentaRegresiva(c);
    const u = c.ubicacion;
    const lugar = c._lugar || (u.tipo === 'sin_sitio' ? 'Sin sitio físico' : 'Sin informar');
    const notaLugar = u.tipo === 'sede_organizador' ? 'Sede del organizador' : (T.precision[u.precision] || '');
    const elegibilidad = [c.elegibilidad.estudiantes ? 'Abierta a estudiantes' : '', c.elegibilidad.matricula_requerida || '', c.elegibilidad.texto || ''].filter(Boolean).join(' · ');
    const hitos = [
      c._apertura && { t: 'Apertura', f: c._apertura },
      c._inscripcion && { t: 'Cierre de inscripción', f: c._inscripcion },
      c._cierre && { t: c.tipo === 'licitacion' ? 'Presentación de ofertas (cierre)' : 'Cierre de entrega', f: c._cierre, principal: true },
      c._resultados && { t: 'Resultados', f: c._resultados },
    ].filter(Boolean).sort((a, b) => a.f.fecha - b.f.fecha);
    const aranceles = c.aranceles.filter((a) => Number.isFinite(a.monto));
    const tablaAranceles = aranceles.length ? `<section><h3>Costo de participación</h3><table class="tabla"><thead><tr><th>Concepto</th><th>Para</th><th>Monto</th><th>Vigencia</th></tr></thead><tbody>${aranceles.map((a) => {
      const v = leerFecha(a.vigente_hasta);
      return `<tr><td>${esc(T.concepto[a.concepto] || 'Inscripción')}</td><td>${esc(T.aplica[a.aplica_a] || 'General')}</td><td>${a.monto > 0 ? esc(dinero(a.monto, a.moneda)) + (aproxUSD(a.monto, a.moneda) ? `<br><span class="usd">${esc(aproxUSD(a.monto, a.moneda))}</span>` : '') : 'Sin cargo'}</td><td>${v ? 'Hasta el ' + esc(fmtDia.format(v.fecha)) : '—'}</td></tr>`;
    }).join('')}</tbody></table></section>` : '';
    const premios = c.premios && (Number.isFinite(c.premios.total) || c.premios.detalle)
      ? `<section><h3>Premios</h3><p>${Number.isFinite(c.premios.total) ? `<strong>${esc(dinero(c.premios.total, c.premios.moneda))}</strong>${aproxUSD(c.premios.total, c.premios.moneda) ? ' (' + esc(aproxUSD(c.premios.total, c.premios.moneda)) + ')' : ''} en total. ` : ''}${esc(c.premios.detalle || '')}</p></section>` : '';
    const bases = urlSegura(c.url_bases), oficial = urlSegura(c.url_oficial);
    const verificado = leerFecha(c.fecha_verificacion);
    const fuentes = c.fuentes.map((f) => urlSegura(f.url) ? `<a href="${esc(urlSegura(f.url))}" target="_blank" rel="noopener nofollow">${esc(f.nombre || new URL(f.url).hostname)}</a>` : esc(f.nombre || '')).filter(Boolean).join(', ');
    const asunto = encodeURIComponent(`Corrección o baja: ${c.titulo}`);
    const reporte = CFG.email_contacto ? `<p><a href="mailto:${esc(CFG.email_contacto)}?subject=${asunto}">Reportar un error o pedir la baja de esta convocatoria</a></p>` : '';
    const orgTipo = T.organizador[c.organizador.tipo] || '';
    $('#ficha-panel').innerHTML = `
      <div class="ficha-cabecera"><div class="tarjeta-sup">${etiquetasDe(c)}<span class="etiqueta">${esc(T.estado[c._estado] || '')}</span></div>
        <button type="button" class="cerrar" data-cerrar aria-label="Cerrar la ficha">×</button></div>
      <h2 id="ficha-titulo">${esc(c.titulo)}</h2>
      <p class="org">${c.organizador.nombre ? 'Organiza: <strong>' + esc(c.organizador.nombre) + '</strong>' + (orgTipo ? ' · ' + esc(orgTipo) : '') : ''}</p>
      <div class="claves">
        <div class="clave"><span>${c.tipo === 'licitacion' ? 'Presentación de ofertas' : 'Cierre'}</span><strong>${esc(textoFecha(c._cierre))}</strong><em class="${cr.clase === 'urgente' ? 'urgente' : ''}">${esc(cr.texto)}</em></div>
        <div class="clave"><span>Costo</span><strong>${esc(textoCosto(c))}</strong></div>
        <div class="clave"><span>Quién puede participar</span><strong>${esc(T.alcanceLargo[c.alcance] || '')}</strong>${elegibilidad ? `<em>${esc(elegibilidad)}</em>` : ''}</div>
        <div class="clave"><span>Lugar</span><strong>${esc(lugar)}</strong>${notaLugar ? `<em>${esc(notaLugar)}</em>` : ''}</div>
      </div>
      ${c.resumen ? `<section><h3>Resumen</h3><p>${esc(c.resumen)}</p></section>` : ''}
      ${hitos.length ? `<section><h3>Fechas</h3><ol class="linea-tiempo">${hitos.map((h) => `<li class="${h.f.fecha < ahora ? 'pasada' : ''}${h.principal ? ' principal' : ''}"><div><strong>${esc(h.t)}</strong><span>${esc(textoFecha(h.f, true))}</span></div></li>`).join('')}</ol></section>` : ''}
      ${tablaAranceles}
      ${premios}
      <div class="acciones">
        ${bases ? `<a class="boton primario" href="${esc(bases)}" target="_blank" rel="noopener nofollow">Bases oficiales ↗</a>` : ''}
        ${oficial ? `<a class="boton${bases ? '' : ' primario'}" href="${esc(oficial)}" target="_blank" rel="noopener nofollow">Sitio oficial ↗</a>` : ''}
        ${c._cierre ? '<button type="button" class="boton" data-ics-uno>Agregar al calendario</button>' : ''}
        ${c._tieneSitio ? '<button type="button" class="boton" data-ver-mapa>Ver en el mapa</button>' : ''}
        <button type="button" class="boton" data-copiar>Copiar enlace</button>
      </div>
      <div class="fuentes-ficha">
        ${fuentes ? `<p>Fuentes: ${fuentes}.${verificado ? ` Datos verificados por última vez el ${esc(fmtDia.format(verificado.fecha))}.` : ''}</p>` : ''}
        <p class="aviso-legal">Información de referencia. Verificá siempre las bases oficiales antes de participar: las fechas y las condiciones pueden cambiar.</p>
        ${reporte}
      </div>`;
  }
  function abrirFicha(slug) {
    const c = S.todas.find((x) => x.slug === slug || x.id === slug);
    if (!c) { cerrarFicha(true); return; }
    if (!S.fichaAbierta) S.focoPrevio = document.activeElement;
    S.fichaAbierta = c;
    renderFicha(c);
    $('#ficha').hidden = false;
    document.title = `${c.titulo} · ${CFG.nombre}`;
    $('#ficha-panel').focus();
    resaltar(c.id);
  }
  function cerrarFicha(soloOcultar = false) {
    if (!S.fichaAbierta && $('#ficha').hidden) return;
    $('#ficha').hidden = true;
    S.fichaAbierta = null;
    document.title = CFG.nombre;
    resaltar(null);
    if (!soloOcultar) location.hash = S.vistaBase === 'calendario' ? '#/calendario' : '#/';
    if (S.focoPrevio && S.focoPrevio.focus) { try { S.focoPrevio.focus(); } catch (_) { /* nada */ } }
  }

  // ------------------------------------------------------------------ calendario e ICS
  function renderCalendario() {
    const hoy0 = new Date(); hoy0.setHours(0, 0, 0, 0);
    const eventos = [];
    for (const c of S.base) for (const ev of eventosDe(c)) if (S.filtros.cerradas || ev.f.fecha >= hoy0) eventos.push({ c, ev });
    eventos.sort((a, b) => a.ev.f.fecha - b.ev.f.fecha);
    if (!eventos.length) { $('#agenda').innerHTML = `<div class="vacio"><h3>No hay cierres para mostrar</h3><p>Cambiá los filtros en la vista Mapa o incluí las convocatorias cerradas.</p></div>`; return; }
    const meses = new Map();
    for (const e of eventos) {
      const k = `${e.ev.f.fecha.getFullYear()}-${pad(e.ev.f.fecha.getMonth() + 1)}`;
      if (!meses.has(k)) meses.set(k, []);
      meses.get(k).push(e);
    }
    $('#agenda').innerHTML = [...meses.values()].map((lista) => `<section class="mes"><h3>${esc(fmtMes.format(lista[0].ev.f.fecha))}</h3>${lista.map(({ c, ev }) => `
      <a class="evento${ev.f.fecha < hoy0 ? ' pasado' : ''}" href="#/c/${encodeURIComponent(c.slug)}" style="--c:${COLOR[c.modalidad_entrada] || COLOR.sin_dato}">
        <div class="dia"><strong>${ev.f.fecha.getDate()}</strong><small>${esc(fmtSemana.format(ev.f.fecha))}</small></div>
        <div><h4>${esc(c.titulo)}</h4><p>${esc(ev.etiqueta)}${ev.f.hora ? ' · ' + esc(fmtHora.format(ev.f.fecha)) + ' h' : ''} · ${esc(T.tipo[c.tipo] || '')} · ${esc(textoCosto(c))}${c._lugar ? ' · ' + esc(c._lugar) : ''}</p></div>
      </a>`).join('')}</section>`).join('');
  }
  const escICS = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const fmtUTC = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  function plegar(linea) {
    const cod = new TextEncoder();
    if (cod.encode(linea).length <= 75) return linea;
    const partes = []; let actual = '';
    for (const ch of linea) {
      if (cod.encode(actual + ch).length > (partes.length ? 74 : 75)) { partes.push(actual); actual = ch; } else actual += ch;
    }
    partes.push(actual);
    return partes.join('\r\n ');
  }
  function generarICS(items) {
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Concursos de Arquitectura//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + escICS(CFG.nombre)];
    const sello = fmtUTC(new Date());
    for (const c of items) {
      for (const ev of eventosDe(c)) {
        L.push('BEGIN:VEVENT', `UID:${c.id}-${ev.clave}@concursos-arquitectura`, `DTSTAMP:${sello}`);
        if (ev.f.hora) L.push(`DTSTART:${fmtUTC(ev.f.fecha)}`, `DTEND:${fmtUTC(new Date(ev.f.fecha.getTime() + 30 * 60000))}`);
        else {
          const d = ev.f.fecha, sig = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
          L.push(`DTSTART;VALUE=DATE:${ev.f.dia}`, `DTEND;VALUE=DATE:${diaCompacto(sig)}`);
        }
        L.push('SUMMARY:' + escICS(`${ev.etiqueta}: ${c.titulo}`));
        const desc = [
          c.organizador.nombre ? 'Organiza: ' + c.organizador.nombre : '',
          urlSegura(c.url_bases) ? 'Bases: ' + urlSegura(c.url_bases) : '',
          urlSegura(c.url_oficial) ? 'Sitio oficial: ' + urlSegura(c.url_oficial) : '',
          'Información de referencia: verificá siempre las bases oficiales.',
        ].filter(Boolean).join('\n');
        L.push('DESCRIPTION:' + escICS(desc));
        if (urlSegura(c.url_oficial)) L.push('URL:' + urlSegura(c.url_oficial));
        L.push('END:VEVENT');
      }
    }
    L.push('END:VCALENDAR');
    return L.map(plegar).join('\r\n') + '\r\n';
  }
  function descargar(nombre, texto, tipo) {
    const url = URL.createObjectURL(new Blob([texto], { type: tipo }));
    const a = document.createElement('a'); a.href = url; a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  // ------------------------------------------------------------------ rutas y vistas
  function aplicarRuta() {
    const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    let vista = 'mapa', ficha = null;
    if (h.startsWith('c/')) { ficha = h.slice(2); vista = S.vistaBase; }
    else if (h === 'calendario') vista = 'calendario';
    else if (h === 'acerca') vista = 'acerca';
    if (!ficha) S.vistaBase = vista;
    mostrarVista(vista);
    if (ficha) abrirFicha(ficha); else if (S.fichaAbierta) cerrarFicha(true);
  }
  function mostrarVista(vista) {
    S.vista = vista;
    document.body.classList.remove('vista-mapa', 'vista-calendario', 'vista-acerca');
    document.body.classList.add('vista-' + vista);
    $('#panel-mapa').hidden = vista !== 'mapa';
    $('#panel-calendario').hidden = vista !== 'calendario';
    $('#panel-acerca').hidden = vista !== 'acerca';
    $$('.pestanas a').forEach((a) => { if (a.dataset.vista === vista) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (vista === 'calendario') renderCalendario();
    if (vista === 'mapa' && S.mapa) requestAnimationFrame(() => S.mapa.resize());
  }
  function modoMovil(modo) {
    document.body.classList.toggle('movil-lista', modo === 'lista');
    document.body.classList.toggle('movil-mapa', modo === 'mapa');
    $$('.conmutador button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.movil === modo)));
    if (modo === 'mapa' && S.mapa) {
      requestAnimationFrame(() => {
        S.mapa.resize();
        // En el celular el mapa arranca oculto: la primera vez que se muestra se vuelve a encuadrar.
        if (!S.encuadreMovil && S.mapaListo) { S.encuadreMovil = true; encuadrarMapa(S.base); }
      });
    }
  }

  // ------------------------------------------------------------------ eventos
  function cambiarFiltros(cambios, opciones = {}) {
    Object.assign(S.filtros, cambios);
    actualizar(opciones);
  }
  function enlazarEventos() {
    let espera;
    $('#q').addEventListener('input', (e) => { clearTimeout(espera); espera = setTimeout(() => cambiarFiltros({ q: e.target.value.trim() }), 160); });
    $('#atajos').addEventListener('click', (e) => {
      const b = e.target.closest('[data-atajo]'); if (!b) return;
      const a = ATAJOS.find((x) => x.id === b.dataset.atajo);
      const activo = b.getAttribute('aria-pressed') === 'true';
      S.filtros = Object.assign(filtrosVacios(), { q: S.filtros.q }, activo ? {} : JSON.parse(JSON.stringify(a.f)));
      actualizar({ encuadrar: true });
    });
    $('#facetas').addEventListener('click', (e) => {
      const b = e.target.closest('[data-faceta]'); if (!b) return;
      const { faceta, valor } = b.dataset, lista = S.filtros[faceta];
      const i = lista.indexOf(valor);
      if (i >= 0) lista.splice(i, 1); else lista.push(valor);
      actualizar({ encuadrar: faceta === 'alcance' });
    });
    $('#facetas').addEventListener('change', (e) => {
      const el = e.target.closest('[data-campo]'); if (!el) return;
      const campo = el.dataset.campo;
      if (el.type === 'checkbox') cambiarFiltros({ [campo]: el.checked });
      else if (campo === 'pais') cambiarFiltros({ pais: el.value, provincia: '' }, { encuadrar: true });
      else cambiarFiltros({ [campo]: el.value }, { encuadrar: campo === 'provincia' });
    });
    $('#limpiar').addEventListener('click', () => { S.filtros = filtrosVacios(); $('#q').value = ''; actualizar({ encuadrar: true }); });
    $('#lista').addEventListener('click', (e) => {
      if (e.target.closest('[data-mas]')) { S.mostrar += POR_PAGINA; renderLista(); return; }
      if (e.target.closest('[data-limpiar]')) { S.filtros = filtrosVacios(); $('#q').value = ''; actualizar({ encuadrar: true }); return; }
      if (e.target.closest('[data-ejemplo]')) usarEjemplo();
    });
    $('#lista').addEventListener('mouseover', (e) => { const t = e.target.closest('.tarjeta'); if (t && t.dataset.id !== resaltar.ultimo) { resaltar.ultimo = t.dataset.id; resaltar(t.dataset.id); } });
    $('#lista').addEventListener('mouseleave', () => { resaltar.ultimo = null; if (!S.fichaAbierta) resaltar(null); });
    $('#filtro-zona').addEventListener('change', (e) => { S.zona = e.target.checked; S.filtradas = S.zona ? S.base.filter(dentroDeZona) : S.base; S.mostrar = POR_PAGINA; renderLista(); });
    $('#sin-sitio').addEventListener('click', () => { cambiarFiltros({ pais: '_sin', provincia: '' }); modoMovil('lista'); $('#filtros').open = true; });
    $('#descargar-ics').addEventListener('click', () => {
      if (!S.base.some((c) => eventosDe(c).length)) { tostada('No hay fechas para exportar con estos filtros.'); return; }
      descargar('convocatorias-arquitectura.ics', generarICS(S.base.filter((c) => !c._cerrada || S.filtros.cerradas)), 'text/calendar;charset=utf-8');
    });
    $('#ficha').addEventListener('click', async (e) => {
      if (e.target.closest('[data-cerrar]')) { cerrarFicha(); return; }
      const c = S.fichaAbierta; if (!c) return;
      if (e.target.closest('[data-ics-uno]')) descargar(`${c.slug}.ics`, generarICS([c]), 'text/calendar;charset=utf-8');
      if (e.target.closest('[data-copiar]')) {
        try { await navigator.clipboard.writeText(location.href); tostada('Enlace copiado'); } catch (_) { tostada('No se pudo copiar el enlace'); }
      }
      if (e.target.closest('[data-ver-mapa]')) {
        S.vistaBase = 'mapa'; location.hash = '#/'; modoMovil('mapa');
        setTimeout(() => { if (S.mapaListo) { S.mapa.flyTo({ center: [c._lng, c._lat], zoom: Math.max(S.mapa.getZoom(), 12), duration: 800 }); abrirPopup(c.id); } }, 60);
      }
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.fichaAbierta) cerrarFicha(); });
    $$('.conmutador button').forEach((b) => b.addEventListener('click', () => modoMovil(b.dataset.movil)));
    $('#salir-ejemplo').addEventListener('click', () => { const url = new URL(location.href); url.searchParams.delete('ejemplo'); location.href = url.pathname + url.search; });
    window.addEventListener('hashchange', aplicarRuta);
  }

  function indexar() { S.porId = new Map(S.todas.map((c) => [c.id, c])); }
  function usarEjemplo() {
    S.ejemplo = true;
    S.todas = preparar(datosDeEjemplo());
    S.meta = { tasas: { base: 'USD', valores: { EUR: 0.93, ARS: 1450 } } };
    indexar();
    $('#aviso-ejemplo').hidden = false;
    S.encuadrado = false;
    actualizar({ encuadrar: true });
  }

  async function cargar() {
    if (new URLSearchParams(location.search).get('ejemplo') === '1') { usarEjemplo(); return; }
    try {
      const r = await fetch('datos/competencias.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      S.meta = d || {};
      S.todas = preparar(Array.isArray(d && d.convocatorias) ? d.convocatorias : []);
    } catch (e) {
      console.warn('No se pudieron cargar las convocatorias:', e);
      S.errorCarga = true; S.todas = [];
    }
    indexar();
    actualizar({ encuadrar: true });
  }

  function iniciar() {
    $$('[data-cfg]').forEach((el) => { el.textContent = CFG[el.dataset.cfg] || ''; });
    document.title = CFG.nombre;
    if (CFG.email_contacto) {
      $('#texto-contacto').insertAdjacentHTML('beforeend', ` Escribinos a <a href="mailto:${esc(CFG.email_contacto)}">${esc(CFG.email_contacto)}</a>.`);
    }
    S.filtros = filtrosDesdeURL();
    $('#q').value = S.filtros.q;
    if (window.matchMedia && matchMedia('(min-width: 901px)').matches) $('#filtros').open = true;
    enlazarEventos();
    iniciarMapa();
    aplicarRuta();
    cargar().then(() => { if (S.fichaAbierta == null && location.hash.startsWith('#/c/')) aplicarRuta(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
