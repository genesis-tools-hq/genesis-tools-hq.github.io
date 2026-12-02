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

  // ---------- gráfico del día ----------
  // Todo el SVG se arma con números y textos propios (horas formateadas): no entra texto de terceros.
  var nGraf = 0;
  function svg(tag, attrs, hijos) {
    var n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    (hijos || []).forEach(function (h) { if (h) n.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
    return n;
  }
  // Fase de la luna dibujada tal como se ve desde el hemisferio sur (creciente iluminada a la izquierda).
  function iconoLuna(il, sur, tam) {
    var r = tam / 2 - 1, c = tam / 2, k = il.fraccion, creciente = il.fase < 0.5;
    var derecha = sur ? !creciente : creciente, rx = Math.abs(1 - 2 * k) * r;
    var s1 = derecha ? 1 : 0, s2 = (k < 0.5) === derecha ? 0 : 1;
    var dLuz = "M" + c + " " + (c - r) + " A" + r + " " + r + " 0 0 " + s1 + " " + c + " " + (c + r) + " A" + rx.toFixed(2) + " " + r + " 0 0 " + s2 + " " + c + " " + (c - r) + "Z";
    return svg("svg", { viewBox: "0 0 " + tam + " " + tam, width: tam, height: tam, class: "luna-ico", "aria-hidden": "true" }, [
      svg("circle", { cx: c, cy: c, r: r, fill: "#2C3546" }),
      k > 0.01 ? svg("path", { d: dLuz, fill: "#F1EEDF" }) : null,
      svg("circle", { cx: c, cy: c, r: r, fill: "none", stroke: "rgba(255,255,255,.25)", "stroke-width": "1" })
    ]);
  }
  function iconoSol(sube) {
    return svg("svg", { viewBox: "0 0 32 32", width: 30, height: 30, "aria-hidden": "true" }, [
      svg("path", { d: "M5 21 A11 11 0 0 1 27 21Z", fill: "#F5B83D" }),
      svg("path", { d: "M16 5v4M6.5 9.5l2.8 2.8M25.5 9.5l-2.8 2.8M2 21h28", stroke: "#F5B83D", "stroke-width": "2", "stroke-linecap": "round" }),
      svg("path", { d: sube ? "M16 30v-5m-3 2.5l3-3 3 3" : "M16 24v5m-3-2.5l3 3 3-3", stroke: "currentColor", "stroke-width": "1.8", fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" })
    ]);
  }
  function minutos(ms) { var m = Math.round(ms / 60000); return m < 60 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : ""); }

  function periodos(d, ini) {
    var out = [];
    [d.lunaArriba, d.lunaAbajo].forEach(function (t) { if (t) out.push({ a: t - 36e5, b: t + 36e5, tipo: "mayor" }); });
    [d.salidaLuna, d.puestaLuna].forEach(function (t) { if (t) out.push({ a: t - 18e5, b: t + 18e5, tipo: "menor" }); });
    out.forEach(function (x) { x.a = Math.max(ini, x.a); x.b = Math.min(ini + dayMs, x.b); });
    return out.filter(function (x) { return x.b > x.a; }).sort(function (x, y) { return x.a - y.a; });
  }

  function grafico(p, d, ahora, esPesca, pers) {
    var id = "g" + (++nGraf), ini = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()).getTime();
    var X0 = 10, X1 = 310, HOR = 80, TOPE = 14;
    function x(t) { return X0 + (X1 - X0) * (t - ini) / dayMs; }
    function y(a) { return a >= 0 ? HOR - (HOR - TOPE) * a / 90 : HOR - 26 * a / 90; }
    function pct(t) { return Math.max(0, Math.min(100, 100 * (t - ini) / dayMs)).toFixed(2) + "%"; }
    var sale = d.salidaSol || ini + 6 * 36e5, pone = d.puestaSol || ini + 20 * 36e5, h = 36e5;
    var cielo = svg("linearGradient", { id: id + "c", x1: "0", x2: "1", y1: "0", y2: "0" }, [
      [ini, "#141B33"], [sale - 1.2 * h, "#1B2447"], [sale - 0.2 * h, "#E9875A"], [sale + 0.8 * h, "#8FCBEB"], [pone - 0.8 * h, "#8FCBEB"],
      [pone + 0.2 * h, "#E9875A"], [pone + 1.2 * h, "#1B2447"], [ini + dayMs, "#141B33"]
    ].map(function (s) { return svg("stop", { offset: pct(s[0]), "stop-color": s[1] }); }));
    var brillo = svg("linearGradient", { id: id + "s", x1: "0", x2: "0", y1: "0", y2: "1" }, [
      svg("stop", { offset: "0%", "stop-color": "#FFD36E", "stop-opacity": ".55" }), svg("stop", { offset: "100%", "stop-color": "#FFD36E", "stop-opacity": "0" })
    ]);
    // Curvas reales de altura de sol y luna, cada 10 minutos.
    var ps = [], pl = [];
    for (var t = ini; t <= ini + dayMs; t += 6e5) {
      ps.push([x(t), y(altura(t, p.lat, p.lon, sol))]);
      pl.push([x(t), y(altura(t, p.lat, p.lon, luna))]);
    }
    function linea(pts) { return pts.map(function (q, i) { return (i ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1); }).join(""); }
    var area = linea(ps) + "L" + X1 + " " + HOR + "L" + X0 + " " + HOR + "Z";
    var nodos = [
      svg("defs", {}, [cielo, brillo, svg("clipPath", { id: id + "k" }, [svg("rect", { x: X0, y: 4, width: X1 - X0, height: HOR - 4 })]),
        svg("clipPath", { id: id + "m" }, [svg("rect", { x: X0, y: 4, width: X1 - X0, height: 104, rx: 12 })])]),
      svg("rect", { x: X0, y: 4, width: X1 - X0, height: 104, rx: 12, fill: "url(#" + id + "c)" }),
      svg("g", { "clip-path": "url(#" + id + "m)" }, [
        svg("rect", { x: X0, y: HOR, width: X1 - X0, height: 28, fill: "rgba(8,14,28,.45)" }),
        svg("path", { d: area, fill: "url(#" + id + "s)", "clip-path": "url(#" + id + "k)" }),
        svg("path", { d: linea(pl), fill: "none", stroke: "#E6ECF2", "stroke-width": "1.6", "stroke-dasharray": "3 4", opacity: ".85" }),
        svg("path", { d: linea(ps), fill: "none", stroke: "#FFC24A", "stroke-width": "2.6", "stroke-linecap": "round" }),
        svg("line", { x1: X0, x2: X1, y1: HOR, y2: HOR, stroke: "rgba(255,255,255,.7)", "stroke-width": "1" })
      ])
    ];
    [[d.salidaSol, "▲ "], [d.puestaSol, "▼ "]].forEach(function (s) {
      if (!s[0]) return;
      var cx = x(s[0]);
      nodos.push(svg("circle", { cx: cx, cy: HOR, r: 3, fill: "#FFC24A" }));
      nodos.push(svg("text", { x: Math.min(X1 - 22, Math.max(X0 + 22, cx)), y: HOR + 15, "text-anchor": "middle", class: "g-hora" }, [s[1] + hora(s[0])]));
    });
    if (esPesca) {
      nodos.push(svg("rect", { x: X0, y: 116, width: X1 - X0, height: 16, rx: 8, class: "g-pista" }));
      pers.forEach(function (q) {
        var a = x(q.a), b = x(q.b);
        nodos.push(svg("rect", { x: a, y: q.tipo === "mayor" ? 116 : 119, width: Math.max(4, b - a), height: q.tipo === "mayor" ? 16 : 10, rx: q.tipo === "mayor" ? 8 : 5,
          fill: q.tipo === "mayor" ? "#E39A2D" : "#2B7BB9", opacity: q.tipo === "mayor" ? "1" : ".85" }));
      });
    }
    [0, 6, 12, 18, 24].forEach(function (hh) {
      nodos.push(svg("text", { x: X0 + (X1 - X0) * hh / 24, y: esPesca ? 146 : 124, "text-anchor": hh === 0 ? "start" : hh === 24 ? "end" : "middle", class: "g-eje" }, [String(hh).padStart(2, "0") + ":00"]));
    });
    var xa = x(ahora.getTime()), ys = y(altura(ahora.getTime(), p.lat, p.lon, sol)), yl = y(altura(ahora.getTime(), p.lat, p.lon, luna));
    nodos.push(svg("line", { x1: xa, x2: xa, y1: 6, y2: esPesca ? 134 : 108, stroke: "#fff", "stroke-width": "1.4", "stroke-dasharray": "2 3", opacity: ".9" }));
    nodos.push(svg("circle", { cx: xa, cy: yl, r: 4, fill: "#F1EEDF", stroke: "#2C3546", "stroke-width": "1" }));
    nodos.push(svg("circle", { cx: xa, cy: ys, r: 9, fill: "#FFC24A", opacity: ".3" }));
    nodos.push(svg("circle", { cx: xa, cy: ys, r: 5.5, fill: "#FFC24A", stroke: "#fff", "stroke-width": "1.5" }));
    nodos.push(svg("rect", { x: Math.min(X1 - 40, Math.max(X0 + 2, xa - 20)), y: 8, width: 40, height: 14, rx: 7, fill: "rgba(0,0,0,.45)" }));
    nodos.push(svg("text", { x: Math.min(X1 - 20, Math.max(X0 + 22, xa)), y: 18, "text-anchor": "middle", class: "g-ahora" }, [hora(ahora.getTime())]));
    return svg("svg", { viewBox: "0 0 320 " + (esPesca ? 152 : 130), class: "grafico-dia", role: "img",
      "aria-label": "Recorrido del sol y la luna hoy. Amanecer " + hora(d.salidaSol) + ", atardecer " + hora(d.puestaSol) + "." }, nodos);
  }

  function bloqueHoy(p, esPesca) {
    var el = CR.util.el, ahora = new Date(), d = dia(p.lat, p.lon, ahora), il = iluminacion(ahora.getTime()), fase = nombreFase(il.fase);
    var ini = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()).getTime(), pers = periodos(d, ini);
    var caja = el("section", { clase: "hoy-lugar" + (esPesca ? " con-pesca" : "") }, [
      el("div", { clase: "hoy-cabeza" }, [el("h3", { texto: "Hoy en el lugar" }), el("span", { clase: "hoy-fecha", texto: (function (s) { return s.charAt(0).toUpperCase() + s.slice(1); })(ahora.toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" })) })])
    ]);
    caja.appendChild(grafico(p, d, ahora, esPesca, pers));
    var leyenda = [el("span", {}, [el("i", { clase: "l-sol" }), "Sol"]), el("span", {}, [el("i", { clase: "l-luna" }), "Luna"])];
    if (esPesca) leyenda.push(el("span", {}, [el("i", { clase: "l-mayor" }), "Mejor hora"]), el("span", {}, [el("i", { clase: "l-menor" }), "Buena hora"]));
    caja.appendChild(el("div", { clase: "hoy-leyenda" }, leyenda));

    var horas = Math.max(0, (d.puestaSol || 0) - (d.salidaSol || 0));
    var tarjetas = [
      el("div", { clase: "hoy-dato" }, [iconoSol(true), el("b", { texto: hora(d.salidaSol) }), el("span", { texto: "Amanecer" })]),
      el("div", { clase: "hoy-dato" }, [iconoSol(false), el("b", { texto: hora(d.puestaSol) }), el("span", { texto: "Atardecer" })]),
      el("div", { clase: "hoy-dato" }, [iconoLuna(il, p.lat < 0, 30), el("b", { texto: Math.round(il.fraccion * 100) + "%" }), el("span", { texto: fase[1] })])
    ];
    var hLuz = Math.floor(horas / 36e5);
    var mLuz = Math.round((horas - hLuz * 36e5) / 6e4);
    if (!esPesca && horas) tarjetas.push(el("div", { clase: "hoy-dato" }, [el("span", { clase: "num-grande", texto: hLuz + "h" + String(mLuz).padStart(2, "0") }), el("b", { texto: "de luz" }), el("span", { texto: "Duración del día" })]));
    if (esPesca) {
      var nivel = il.fraccion > 0.9 || il.fraccion < 0.1 ? 4 : il.fraccion > 0.75 || il.fraccion < 0.25 ? 3 : 2;
      var peces = el("span", { clase: "peces", "aria-label": nivel + " de 4" });
      for (var i = 1; i <= 4; i++) peces.appendChild(svg("svg", { viewBox: "0 0 24 14", width: 18, height: 11, class: i <= nivel ? "pez on" : "pez", "aria-hidden": "true" },
        [svg("path", { d: "M2 7c4-6 11-6 15 0-4 6-11 6-15 0zm15 0l5-4v8z", fill: "currentColor" })]));
      tarjetas.push(el("div", { clase: "hoy-dato" }, [peces, el("b", { texto: ["", "", "Media", "Buena", "Alta"][nivel] }), el("span", { texto: "Actividad solunar" })]));
    }
    caja.appendChild(el("div", { clase: "hoy-datos" }, tarjetas));

    if (esPesca) {
      var t = ahora.getTime(), activo = pers.filter(function (q) { return q.a <= t && t < q.b; })[0], prox = pers.filter(function (q) { return q.a > t; })[0];
      var txt = activo ? ["Ahora: " + (activo.tipo === "mayor" ? "mejor hora" : "buena hora"), "hasta las " + hora(activo.b)]
        : prox ? ["Próxima " + (prox.tipo === "mayor" ? "mejor hora" : "buena hora") + ": " + hora(prox.a) + "–" + hora(prox.b), "en " + minutos(prox.a - t)]
        : ["Por hoy no quedan horas solunares", "mañana se recalcula"];
      caja.appendChild(el("div", { clase: "hoy-proxima" + (activo ? " activa" : "") }, [el("b", { texto: txt[0] }), el("span", { texto: txt[1] })]));
      caja.appendChild(el("ul", { clase: "hoy-periodos" }, pers.map(function (q) {
        return el("li", { clase: q.tipo }, [el("i"), el("span", { texto: hora(q.a) + "–" + hora(q.b) }), el("small", { texto: q.tipo === "mayor" ? "Mejor" : "Buena" })]);
      })));
      caja.appendChild(el("p", { clase: "nota", texto: "Tabla solunar: guía tradicional de pescadores según la luna, no una garantía. Horas de tu teléfono." }));
    }
    caja.appendChild(el("a", { clase: "boton secundario hoy-clima", href: "https://www.windy.com/" + p.lat.toFixed(3) + "/" + p.lon.toFixed(3) + "?" + p.lat.toFixed(3) + "," + p.lon.toFixed(3) + ",10",
      target: "_blank", rel: "noopener", texto: "Pronóstico, viento y lluvia ↗" }));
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
