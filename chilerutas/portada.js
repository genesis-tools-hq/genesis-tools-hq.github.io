/* Chile Rutas — portada tipo revista, «Hoy en el lugar» (sol, luna, horas de pesca, pronóstico) y filtros del mapa.
   Módulo independiente: la app funciona igual si falta.
   - Sol y luna: cálculo en el teléfono, sin servicios externos. Fórmulas de posición basadas en SunCalc
     (Vladimir Agafonkin, licencia BSD-2-Clause, https://github.com/mourner/suncalc).
   - Pronóstico: enlace a Windy del punto exacto (sin API, sin cuenta).
   - Tabla solunar: tradición de pescadores; se presenta como guía, no como garantía. */
(function () {
  "use strict";
  var CR = window.CR = window.CR || {};
  CR.modulos = CR.modulos || [];

  // ---------- astronomía ----------
  var rad = Math.PI / 180, dayMs = 864e5, J1970 = 2440588, J2000 = 2451545, e = rad * 23.4397;
  function toDays(t) { return t / dayMs - 0.5 + J1970 - J2000; }
  function ra(l, b) { return Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l)); }
  function dec(l, b) { return Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l)); }
  function alt(H, phi, d) { return Math.asin(Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(H)); }
  function sidereal(d, lw) { return rad * (280.16 + 360.9856235 * d) - lw; }
  function sol(d) {
    var M = rad * (357.5291 + 0.98560028 * d);
    var L = M + rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + rad * 102.9372 + Math.PI;
    return { dec: dec(L, 0), ra: ra(L, 0) };
  }
  function luna(d) {
    var L = rad * (218.316 + 13.176396 * d), M = rad * (134.963 + 13.064993 * d), F = rad * (93.272 + 13.229350 * d);
    var l = L + rad * 6.289 * Math.sin(M), b = rad * 5.128 * Math.sin(F);
    return { ra: ra(l, b), dec: dec(l, b), dist: 385001 - 20905 * Math.cos(M) };
  }
  function altura(t, lat, lon, cuerpo) {
    var d = toDays(t), c = cuerpo(d), H = sidereal(d, rad * -lon) - c.ra;
    return alt(H, rad * lat, c.dec) / rad;
  }
  function iluminacion(t) {
    var d = toDays(t), s = sol(d), m = luna(d), sdist = 149598000;
    var phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
    var inc = Math.atan2(sdist * Math.sin(phi), m.dist - sdist * Math.cos(phi));
    var ang = Math.atan2(Math.cos(s.dec) * Math.sin(s.ra - m.ra), Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra));
    return { fraccion: (1 + Math.cos(inc)) / 2, fase: 0.5 + 0.5 * inc * (ang < 0 ? -1 : 1) / Math.PI };
  }
  function nombreFase(f) {
    if (f < 0.03 || f > 0.97) return ["🌑", "Luna nueva"];
    if (f < 0.22) return ["🌒", "Luna creciente"];
    if (f < 0.28) return ["🌓", "Cuarto creciente"];
    if (f < 0.47) return ["🌔", "Gibosa creciente"];
    if (f < 0.53) return ["🌕", "Luna llena"];
    if (f < 0.72) return ["🌖", "Gibosa menguante"];
    if (f < 0.78) return ["🌗", "Cuarto menguante"];
    return ["🌘", "Luna menguante"];
  }
  // Muestreo cada 5 minutos desde la medianoche local: salidas, puestas y tránsitos de sol y luna.
  function dia(lat, lon, fecha) {
    var ini = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate()).getTime(), paso = 5 * 60000;
    var r = { salidaSol: null, puestaSol: null, salidaLuna: null, puestaLuna: null, lunaArriba: null, lunaAbajo: null };
    var hs0 = -0.833, hl0 = 0.133, ps = altura(ini, lat, lon, sol) - hs0, pl = altura(ini, lat, lon, luna) - hl0;
    var maxL = -99, minL = 99;
    for (var t = ini + paso; t <= ini + dayMs; t += paso) {
      var s = altura(t, lat, lon, sol) - hs0, lv = altura(t, lat, lon, luna), l = lv - hl0;
      var cruce = function (a, b) { return t - paso + paso * a / (a - b); };
      if (ps < 0 && s >= 0 && !r.salidaSol) r.salidaSol = cruce(ps, s);
      if (ps >= 0 && s < 0 && !r.puestaSol) r.puestaSol = cruce(ps, s);
      if (pl < 0 && l >= 0 && !r.salidaLuna) r.salidaLuna = cruce(pl, l);
      if (pl >= 0 && l < 0 && !r.puestaLuna) r.puestaLuna = cruce(pl, l);
      if (lv > maxL) { maxL = lv; r.lunaArriba = t; }
      if (lv < minL) { minL = lv; r.lunaAbajo = t; }
      ps = s; pl = l;
    }
    // Un tránsito en el borde del día no es un tránsito real de hoy.
    if (r.lunaArriba >= ini + dayMs - paso) r.lunaArriba = null;
    if (r.lunaAbajo >= ini + dayMs - paso) r.lunaAbajo = null;
    return r;
  }
  function hora(t) {
    return t ? new Date(t).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false }) : "—";
  }
  function franja(t, mediaMin) { return hora(t - mediaMin * 60000) + "–" + hora(t + mediaMin * 60000); }

  function bloqueHoy(p, esPesca) {
    var el = CR.util.el, ahora = new Date(), d = dia(p.lat, p.lon, ahora), il = iluminacion(ahora.getTime()), fase = nombreFase(il.fase);
    var caja = el("div", { clase: "hoy-lugar" }, [el("h3", { texto: "Hoy en el lugar" })]);
    var fila = el("div", { clase: "hoy-datos" }, [
      el("div", {}, [el("span", { clase: "ico", texto: "🌅" }), el("b", { texto: hora(d.salidaSol) }), el("span", { texto: "amanecer" })]),
      el("div", {}, [el("span", { clase: "ico", texto: "🌇" }), el("b", { texto: hora(d.puestaSol) }), el("span", { texto: "atardecer" })]),
      el("div", {}, [el("span", { clase: "ico", texto: fase[0] }), el("b", { texto: Math.round(il.fraccion * 100) + "%" }), el("span", { texto: fase[1].toLowerCase() })])
    ]);
    caja.appendChild(fila);
    if (esPesca) {
      var mayores = [d.lunaArriba, d.lunaAbajo].filter(Boolean).sort().map(function (t) { return franja(t, 60); });
      var menores = [d.salidaLuna, d.puestaLuna].filter(Boolean).sort().map(function (t) { return franja(t, 30); });
      var fuerte = il.fraccion > 0.9 || il.fraccion < 0.1;
      caja.appendChild(el("p", { clase: "solunar" }, [
        el("b", { texto: "🎣 Horas de pesca (tabla solunar): " }),
        (mayores.length ? "mejores " + mayores.join(" y ") : "") + (menores.length ? (mayores.length ? "; buenas " : "buenas ") + menores.join(" y ") : "") + ".",
        fuerte ? " Día fuerte por luna " + (il.fraccion > 0.5 ? "llena" : "nueva") + "." : ""
      ]));
      caja.appendChild(el("p", { clase: "nota", texto: "La tabla solunar es una guía tradicional de pescadores, no una garantía. Horas locales de tu teléfono." }));
    }
    caja.appendChild(el("a", { clase: "boton secundario", href: "https://www.windy.com/" + p.lat.toFixed(3) + "/" + p.lon.toFixed(3) + "?" + p.lat.toFixed(3) + "," + p.lon.toFixed(3) + ",10",
      target: "_blank", rel: "noopener", texto: "🌦️ Pronóstico, viento y lluvia" }));
    return caja;
  }

  // ---------- portada ----------
  var FILAS = [
    { titulo: "Cascadas y saltos", ico: "💦", capa: "destinos", tipos: /cascad|salto/ },
    { titulo: "Termas y aguas calientes", ico: "♨️", capa: "destinos", tipos: /termas|geiser/ },
    { titulo: "Lagos y ríos para pescar", ico: "🎣", capa: "pesca", tipos: /lago|rio|laguna|embalse|aguas/, soloFoto: true },
    { titulo: "Volcanes, glaciares y salares", ico: "🌋", capa: "destinos", tipos: /volcan|glaciar|salar/ },
    { titulo: "Miradores", ico: "🔭", capa: "destinos", tipos: /mirador/ },
    { titulo: "Playas y costa", ico: "🌊", capa: "destinos", tipos: /playa|faro|costa|caleta/ },
    { titulo: "Parques y reservas", ico: "🌲", capa: "destinos", tipos: /parque|reserva|monumento_natural/ },
    { titulo: "Historia y museos", ico: "🏛️", capa: "destinos", tipos: /fuerte|museo/ },
    { titulo: "Cabañas y hoteles con WhatsApp", ico: "🛏️", capa: "alojamiento", whatsapp: true },
    { titulo: "Campings con WhatsApp", ico: "⛺", capa: "camping", whatsapp: true }
  ];
  function tieneFoto(p) { return Array.isArray(p.fotos) && p.fotos.some(function (f) { return f && f.url && f.autor && f.licencia; }); }
  function tieneWA(p) { return !!(CR.fichas && CR.fichas.enlaceWhatsApp && CR.fichas.enlaceWhatsApp(p, p.detalle || {})); }
  function capaDe(clave) { return (CR.CAPAS || []).filter(function (c) { return c.clave === clave; })[0]; }
  function lugarCorto(p) {
    var l = p.lugar || {};
    if (l.localidad) return l.localidad;
    if (l.cerca_de) return "cerca de " + l.cerca_de;
    if (p.comuna && !/sin dato/i.test(p.comuna)) return p.comuna;
    return "";
  }
  function tarjeta(p, capa) {
    var el = CR.util.el, f = tieneFoto(p) ? p.fotos[0] : null;
    var k = CR.fichas && CR.fichas.claveTipo ? CR.fichas.claveTipo(capa.clave === "destinos" || capa.clave === "pesca" ? p.tipo : capa.clave) : "parque";
    var b = el("button", { clase: "tarjeta-foto" + (f ? "" : " sin-foto t-" + k), type: "button", "aria-label": (p.nombre || "Lugar") + ", ver ficha",
      onclick: function () { CR.fichaCompleta ? CR.fichaCompleta(p, capa) : CR.verEnMapa(p); } });
    if (f) {
      var img = el("img", { src: f.url, alt: "", loading: "lazy", decoding: "async" });
      img.onerror = function () { img.remove(); b.className += " sin-foto t-" + k; };
      b.appendChild(img);
    } else b.appendChild(el("span", { clase: "emoji", "aria-hidden": "true", texto: capa.icono }));
    b.appendChild(el("span", { clase: "pie" }, [
      el("span", { clase: "nombre", texto: p.nombre || "Lugar" }),
      el("span", { clase: "sub", texto: [CR.util.etiquetaTipo(p.tipo), lugarCorto(p)].filter(Boolean).join(" · ") })
    ]));
    if (capa.clave !== "destinos" && capa.clave !== "pesca" && tieneWA(p)) b.appendChild(el("span", { clase: "sello-wa", texto: "WhatsApp" }));
    return b;
  }
  function pintarPortada() {
    var cont = document.getElementById("portada");
    if (!cont) return;
    var slug = CR.regionActual || (CR.indice && CR.indice.region_gratis), d = CR.datos[slug], reg = CR.region(slug);
    cont.textContent = "";
    if (!d) return;
    var el = CR.util.el;
    cont.appendChild(el("h2", { clase: "titulo-seccion", texto: "Explora " + (reg ? reg.nombre : "") }));
    var hay = 0;
    FILAS.forEach(function (fila) {
      var capa = capaDe(fila.capa);
      if (!capa) return;
      var lista = (d[fila.capa] || []).filter(function (p) {
        if (typeof p.lat !== "number") return false;
        if (fila.tipos && !fila.tipos.test(String(p.tipo || ""))) return false;
        if (fila.soloFoto && !tieneFoto(p)) return false;
        if (fila.whatsapp && !tieneWA(p)) return false;
        return true;
      });
      if (lista.length < 2) return;
      // Primero los que tienen foto; los verificados a mano antes que el resto.
      lista.sort(function (a, b) { return (tieneFoto(b) - tieneFoto(a)) || ((b.verificado ? 1 : 0) - (a.verificado ? 1 : 0)) || String(a.nombre).localeCompare(String(b.nombre), "es"); });
      var fotos = lista.filter(tieneFoto).length;
      if (!fila.whatsapp && fotos < 1) return;
      hay++;
      cont.appendChild(el("div", { clase: "fila-portada" }, [
        el("h3", {}, [el("span", { "aria-hidden": "true", texto: fila.ico + " " }), fila.titulo, el("span", { clase: "cuenta", texto: " " + lista.length })]),
        el("div", { clase: "carrusel-portada" }, lista.slice(0, 14).map(function (p) { return tarjeta(p, capa); }))
      ]));
    });
    if (!hay) cont.textContent = "";
  }

  // ---------- filtros del mapa ----------
  var filtros = { wa: false, foto: false };
  function pasa(p) {
    if (filtros.wa && !tieneWA(p)) return false;
    if (filtros.foto && !tieneFoto(p)) return false;
    return true;
  }
  function aplicarFiltros() {
    if (!CR.capas) return;
    (CR.CAPAS || []).forEach(function (capa) {
      var g = CR.capas[capa.clave];
      if (!g) return;
      var marcas = [];
      Object.keys(CR.datos).forEach(function (s) {
        (CR.datos[s][capa.clave] || []).forEach(function (p) {
          var m = p._id && CR.marcadores[p._id];
          if (m && pasa(p)) marcas.push(m);
        });
      });
      g.clearLayers();
      g.addLayers(marcas);
    });
  }
  function pintarFiltros() {
    var mapa = document.getElementById("vista-mapa");
    if (!mapa || document.getElementById("filtros-mapa")) return;
    var el = CR.util.el;
    var caja = el("div", { clase: "filtros-mapa", id: "filtros-mapa", role: "group", "aria-label": "Filtros" });
    [["wa", "💬 Con WhatsApp"], ["foto", "📷 Con foto"]].forEach(function (f) {
      var b = el("button", { clase: "filtro", type: "button", "aria-pressed": "false", texto: f[1] });
      b.addEventListener("click", function () {
        filtros[f[0]] = !filtros[f[0]];
        b.setAttribute("aria-pressed", String(filtros[f[0]]));
        aplicarFiltros();
      });
      caja.appendChild(b);
    });
    mapa.appendChild(caja);
  }

  CR.hoy = { bloque: bloqueHoy, dia: dia, iluminacion: iluminacion, nombreFase: nombreFase };
  CR.portada = { pintar: pintarPortada, filas: FILAS };

  CR.modulos.push({
    nombre: "portada",
    iniciar: function () {
      var hero = document.querySelector("#vista-inicio .botones-inicio");
      if (hero && !document.getElementById("portada")) {
        var div = document.createElement("div"); div.id = "portada"; div.className = "portada";
        hero.parentNode.insertBefore(div, hero.nextSibling);
      }
      pintarFiltros();
      document.addEventListener("cr:region", function () { pintarPortada(); if (filtros.wa || filtros.foto) aplicarFiltros(); });
      var gratis = CR.indice && CR.indice.region_gratis;
      if (gratis && !CR.datos[gratis] && CR.cargarRegion) CR.cargarRegion(gratis).catch(function () {});
      else pintarPortada();
    }
  });
})();
