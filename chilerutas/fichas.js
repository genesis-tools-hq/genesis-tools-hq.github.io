/* Chile Rutas — parte 4/5: ficha completa de destino que se escucha.
   Foto solo con licencia y autor (si no hay, ilustración hecha por código; nunca fotos de @chilerutas.cl).
   «Escuchar» usa la voz del propio teléfono (speechSynthesis): no envía nada a ningún servidor. */
(function () {
  "use strict";
  var CR = window.CR = window.CR || {};
  CR.modulos = CR.modulos || [];

  function sinDato(v) { return v == null || (typeof v === "string" && (/^\s*sin dato/i.test(v) || !v.trim())); }
  function texto(v) { return v && typeof v === "object" ? v.texto : v; }

  // ---------- ilustración por tipo (SVG, sin fotos) ----------
  var PALETAS = {
    cascada: ["#1C4E6E", "#2B7BB9", "#BFE3F2"], lago: ["#1C4E6E", "#3B8FC4", "#D6EEF7"], rio: ["#1E5B43", "#3B8FC4", "#D6EEF7"],
    playa: ["#2B7BB9", "#E8C98A", "#F7EBD0"], volcan: ["#5A3A2E", "#C8453A", "#F3D2C4"], parque: ["#1E5B43", "#3C8D4F", "#DCEFD9"],
    termas: ["#6B4E8A", "#E39A2D", "#F5E1C4"], mirador: ["#1E5B43", "#E39A2D", "#F6E7C8"]
  };
  function claveTipo(t) {
    t = String(t || "").toLowerCase();
    if (/cascad|salto/.test(t)) return "cascada";
    if (/lago|laguna/.test(t)) return "lago";
    if (/r[ií]o/.test(t)) return "rio";
    if (/playa|costa|caleta/.test(t)) return "playa";
    if (/volc/.test(t)) return "volcan";
    if (/term/.test(t)) return "termas";
    if (/mirador/.test(t)) return "mirador";
    return "parque";
  }
  function ilustracion(p) {
    var k = claveTipo(p.tipo), c = PALETAS[k];
    var agua = k === "cascada" ? '<path d="M150 30 C146 70 154 100 150 150" stroke="' + c[2] + '" stroke-width="16" fill="none" opacity=".9"/><ellipse cx="150" cy="150" rx="46" ry="8" fill="' + c[2] + '"/>'
      : (k === "lago" || k === "rio" || k === "playa") ? '<path d="M0 128 Q75 118 150 128 T300 128 V170 H0Z" fill="' + c[1] + '" opacity=".85"/>'
      : k === "volcan" ? '<path d="M120 52 L180 52 L176 44 L124 44Z" fill="#fff" opacity=".75"/>' : "";
    var svg = '<svg viewBox="0 0 300 170" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Ilustración de ' + k + '">' +
      '<rect width="300" height="170" fill="' + c[2] + '"/><circle cx="248" cy="38" r="18" fill="#F2B85C"/>' +
      '<path d="M0 140 L70 62 L118 112 L170 44 L236 120 L300 76 V170 H0Z" fill="' + c[0] + '"/>' +
      '<path d="M170 44 L186 62 L176 60 L168 70 L160 58Z" fill="#fff" opacity=".7"/>' + agua +
      '<path d="M20 170 C80 146 120 156 170 140 S250 128 300 132" stroke="#E39A2D" stroke-width="5" fill="none" stroke-linecap="round"/></svg>';
    var d = document.createElement("div"); d.className = "ilustracion"; d.innerHTML = svg; // SVG fijo: no incluye datos externos
    return d;
  }
  // Fotos reales: solo Wikimedia Commons con licencia libre, autor y enlace (las sirve la propia app: datos/fotos/).
  function urlFoto(u) {
    if (typeof u !== "string") return null;
    if (/^datos\/fotos\/[a-z0-9-]+\.jpg$/.test(u)) return u;
    return CR.util.https(u);
  }
  function fotosDe(p) {
    var lista = Array.isArray(p.fotos) ? p.fotos : (p.foto && typeof p.foto === "object" ? [p.foto] : []);
    return lista.filter(function (f) { return f && urlFoto(f.url) && f.autor && f.licencia; }).slice(0, 4);
  }
  function foto(p) {
    var lista = fotosDe(p);
    if (!lista.length) return null;
    var fig = document.createElement("figure"); fig.className = "foto-ficha";
    var carrusel = document.createElement("div"); carrusel.className = "carrusel";
    var cap = document.createElement("figcaption");
    function credito(i) {
      var f = lista[i];
      cap.textContent = (lista.length > 1 ? (i + 1) + "/" + lista.length + " · " : "") + "Foto: " + f.autor + " · " + f.licencia + " · ";
      var a = document.createElement("a"); a.target = "_blank"; a.rel = "noopener";
      a.href = CR.util.https(f.fuente) || "https://commons.wikimedia.org/"; a.textContent = "Wikimedia Commons";
      cap.appendChild(a);
    }
    lista.forEach(function (f, i) {
      var img = document.createElement("img");
      img.src = urlFoto(f.url); img.alt = (p.nombre || "Foto") + (lista.length > 1 ? " (" + (i + 1) + ")" : "");
      img.loading = i ? "lazy" : "eager"; img.decoding = "async"; img.referrerPolicy = "no-referrer";
      img.onerror = function () { img.remove(); if (!carrusel.querySelector("img")) fig.replaceWith(ilustracion(p)); };
      carrusel.appendChild(img);
    });
    if (lista.length > 1) {
      var puntos = document.createElement("div"); puntos.className = "puntos-carrusel"; puntos.setAttribute("aria-hidden", "true");
      lista.forEach(function () { puntos.appendChild(document.createElement("span")); });
      var marcar = function (i) { Array.prototype.forEach.call(puntos.children, function (s, j) { s.className = j === i ? "activo" : ""; }); credito(i); };
      carrusel.addEventListener("scroll", function () {
        var i = Math.round(carrusel.scrollLeft / Math.max(1, carrusel.clientWidth));
        if (i !== carrusel._i) { carrusel._i = i; marcar(Math.min(i, lista.length - 1)); }
      }, { passive: true });
      fig.appendChild(carrusel); fig.appendChild(puntos); fig.appendChild(cap);
      marcar(0);
    } else {
      fig.appendChild(carrusel); fig.appendChild(cap); credito(0);
    }
    return fig;
  }

  function masCercano(p, clave) {
    var m = null;
    Object.keys(CR.datos).forEach(function (s) {
      (CR.datos[s][clave] || []).forEach(function (q) {
        if (typeof q.lat !== "number") return;
        var d = CR.util.distanciaKm(p.lat, p.lon, q.lat, q.lon);
        if (!m || d < m.d) m = { q: q, d: d };
      });
    });
    return m;
  }

  function dominio(u) { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return u; } }
  function kmHablados(d) { return d < 1 ? Math.round(d * 1000) + " metros" : (d < 10 ? d.toFixed(1).replace(".", ",") : Math.round(d)) + " kilómetros"; }

  // ---------- armado de la ficha (sin efectos: lo usa también la prueba) ----------
  function datosFicha(p) {
    var reg = CR.region(p._region || p.region_slug);
    var filas = [];
    [["acceso", "Cómo llegar"], ["temporada", "Temporada"], ["dificultad", "Dificultad"], ["recomendaciones", "Recomendaciones"]].forEach(function (f) {
      var v = texto(p[f[0]]); if (!sinDato(v)) filas.push({ campo: f[0], titulo: f[1], valor: v });
    });
    var precio = texto(p.precio_entrada), det = (p.fuentes_detalle || {}).precio_entrada;
    var pista = sinDato(precio) && typeof precio === "string" ? (precio.match(/\(([^)]+)\)/) || [])[1] : null;
    filas.push({ campo: "precio_entrada", titulo: "Entrada", valor: sinDato(precio) ? "Sin dato confirmado: " + (pista || "consulta antes de ir") + "." : precio,
      fuente: det && CR.util.https(det.fuente) ? det.fuente : null, fecha: det && det.fecha_consulta });
    var b = masCercano(p, "bencineras"), c = masCercano(p, "camping");
    var fuentes = (p.fuentes || []).map(CR.util.https).filter(Boolean);
    var sub = [CR.util.etiquetaTipo(p.tipo), sinDato(p.comuna) ? null : p.comuna, reg && reg.nombre].filter(Boolean).join(" · ");
    var hablado = [p.nombre + ".", sub + ".", sinDato(p.resumen) ? "" : texto(p.resumen)];
    filas.forEach(function (f) { hablado.push(f.titulo + ": " + f.valor); });
    if (b) hablado.push("Bencinera más cercana: " + (b.q.nombre || "sin nombre") + ", a " + kmHablados(b.d) + " en línea recta.");
    if (c) hablado.push("Camping más cercano: " + (c.q.nombre || "sin nombre") + ", a " + kmHablados(c.d) + ".");
    if (!p.verificado) hablado.push("Atención: estos datos están en verificación. Confírmalos antes de ir.");
    return { sub: sub, filas: filas, bencinera: b, camping: c, fuentes: fuentes, hablado: hablado.filter(Boolean).join(" ") };
  }

  // ---------- voz ----------
  var voz = null;
  function hayVoz() { return "speechSynthesis" in window && typeof SpeechSynthesisUtterance === "function"; }
  function elegirVoz() {
    if (!hayVoz()) return null;
    var vs = speechSynthesis.getVoices() || [];
    return vs.filter(function (v) { return /^es[-_]CL/i.test(v.lang); })[0] || vs.filter(function (v) { return /^es[-_](419|US|MX|AR)/i.test(v.lang); })[0]
      || vs.filter(function (v) { return /^es/i.test(v.lang); })[0] || null;
  }
  function detener() { if (hayVoz()) speechSynthesis.cancel(); pintarControles("parado"); }
  var controles = null;
  function pintarControles(estado) {
    if (!controles) return;
    controles.escuchar.hidden = estado !== "parado";
    controles.pausa.hidden = estado === "parado";
    controles.detener.hidden = estado === "parado";
    controles.pausa.textContent = estado === "pausa" ? "▶ Seguir" : "⏸ Pausa";
  }
  function hablar(txt) {
    speechSynthesis.cancel();
    // Frases cortas: algunos teléfonos cortan los textos largos.
    var partes = txt.match(/[^.!?:]+[.!?:]?/g) || [txt], v = elegirVoz();
    partes.forEach(function (t, i) {
      var u = new SpeechSynthesisUtterance(t.trim());
      u.lang = v ? v.lang : "es-CL"; if (v) u.voice = v; u.rate = 1;
      if (i === partes.length - 1) u.onend = function () { pintarControles("parado"); };
      speechSynthesis.speak(u);
    });
    pintarControles("hablando");
  }

  // ---------- hoja ----------
  function fichaCompleta(p, capa) {
    var el = CR.util.el, d = datosFicha(p);
    var nodos = [foto(p) || ilustracion(p), el("h2", { id: "hoja-titulo", texto: p.nombre || "Sin nombre" }), el("p", { clase: "tipo", texto: d.sub })];
    nodos.push(el("p", {}, [el("span", { clase: "etiqueta " + (p.verificado ? "ok" : "rev"), texto: p.verificado ? "✓ Datos verificados" : "Datos en verificación: confírmalos antes de ir" })]));
    if (p.coordenadas_nota && !p.coordenadas_fuente) nodos.push(el("p", { clase: "nota", texto: "Ubicación aproximada: no la uses para navegar sin confirmar." }));

    controles = null;
    if (hayVoz()) {
      controles = {
        escuchar: el("button", { clase: "boton primario", type: "button", texto: "🔊 Escuchar", onclick: function () { hablar(d.hablado); } }),
        pausa: el("button", { clase: "boton secundario", type: "button", texto: "⏸ Pausa", onclick: function () {
          if (speechSynthesis.paused) { speechSynthesis.resume(); pintarControles("hablando"); } else { speechSynthesis.pause(); pintarControles("pausa"); }
        } }),
        detener: el("button", { clase: "boton secundario", type: "button", texto: "⏹ Detener", onclick: detener })
      };
      var barra = el("div", { clase: "barra-audio" }, [controles.escuchar, controles.pausa, controles.detener]);
      nodos.push(barra);
      pintarControles("parado");
      // Si el teléfono no tiene ninguna voz instalada, el botón se oculta.
      setTimeout(function () { var vs = speechSynthesis.getVoices(); if (vs && vs.length === 0) { setTimeout(function () { if (!speechSynthesis.getVoices().length) barra.hidden = true; }, 1500); } }, 300);
    }

    if (!sinDato(p.resumen)) nodos.push(el("p", { clase: "resumen", texto: texto(p.resumen) }));
    var dl = el("dl", { clase: "datos-ficha" });
    d.filas.forEach(function (f) {
      dl.appendChild(el("dt", { texto: f.titulo }));
      var dd = el("dd", { texto: f.valor });
      if (f.fuente) { dd.appendChild(document.createTextNode(" ")); dd.appendChild(el("a", { href: f.fuente, target: "_blank", rel: "noopener", texto: "(fuente" + (f.fecha ? ", " + f.fecha : "") + ")" })); }
      dl.appendChild(dd);
    });
    if (d.bencinera) { dl.appendChild(el("dt", { texto: "⛽ Bencinera más cercana" })); dl.appendChild(el("dd", { texto: (d.bencinera.q.nombre || CR.util.etiquetaTipo(d.bencinera.q.tipo)) + " · " + CR.util.fmtKm(d.bencinera.d) })); }
    if (d.camping) { dl.appendChild(el("dt", { texto: "⛺ Camping más cercano" })); dl.appendChild(el("dd", { texto: (d.camping.q.nombre || "Camping") + " · " + CR.util.fmtKm(d.camping.d) })); }
    nodos.push(dl);

    var fav = el("button", { clase: "boton secundario", type: "button", texto: CR.favoritos && CR.favoritos.es(p) ? "★ Favorito" : "☆ Favorito" });
    fav.addEventListener("click", function () { if (!CR.favoritos) return; var on = CR.favoritos.alternar(p); fav.textContent = on ? "★ Favorito" : "☆ Favorito"; });
    nodos.push(el("div", { clase: "acciones" }, [
      el("a", { clase: "boton primario", href: "https://www.google.com/maps/dir/?api=1&destination=" + p.lat + "," + p.lon, target: "_blank", rel: "noopener", texto: "Cómo llegar" }),
      CR.ruta ? el("button", { clase: "boton secundario", type: "button", texto: "+ Mi ruta", onclick: function () { CR.ruta.agregar(p, capa); } }) : null,
      CR.favoritos ? fav : null,
      el("button", { clase: "boton secundario", type: "button", texto: "Ver en el mapa", onclick: function () { CR.cerrarHoja(); CR.verEnMapa(p); } })
    ].filter(Boolean)));

    if (d.fuentes.length) {
      nodos.push(el("h3", { texto: "Fuentes" }));
      nodos.push(el("ul", { clase: "fuentes" }, d.fuentes.map(function (u) { return el("li", {}, [el("a", { href: u, target: "_blank", rel: "noopener", texto: dominio(u) })]); })));
    }
    nodos.push(el("p", { clase: "nota", texto: "Distancias en línea recta. Datos: " + ((CR.indice && CR.indice.atribucion) || "© colaboradores de OpenStreetMap") + "." }));
    CR.abrirHoja(nodos);
  }

  CR.fichaCompleta = fichaCompleta;
  CR.fichas = { datosFicha: datosFicha, claveTipo: claveTipo };

  CR.modulos.push({
    nombre: "fichas",
    iniciar: function () {
      if (hayVoz() && speechSynthesis.onvoiceschanged !== undefined) speechSynthesis.onvoiceschanged = function () {};
      var cerrar = CR.cerrarHoja;
      CR.cerrarHoja = function () { if (controles) detener(); controles = null; return cerrar.apply(this, arguments); };
      window.addEventListener("pagehide", function () { if (hayVoz()) speechSynthesis.cancel(); });
    }
  });
})();
