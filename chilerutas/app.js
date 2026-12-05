/* Chile Rutas — núcleo y mapa (parte 1/5).
   Sin cuentas, sin datos personales, sin servidor: la ubicación se usa solo en el dispositivo.
   Partes siguientes: se registran con window.CR.modulos.push({nombre, iniciar(CR)}) o CR.registrar(m).
   - Acceso (parte 2) define CR.acceso = {desbloqueada(slug) -> bool, pedirCodigo()}.
   - Vistas: CR.registrarVista(nombre, render(contenedor)) reemplaza el contenido de esa vista. */
(function () {
  "use strict";

  var CR = window.CR = window.CR || {};
  CR.modulos = CR.modulos || [];
  CR.version = "1.0.0";
  // App de Google Play (TWA): se abre con ?app=android o con referrer android-app://. Dentro de ella no se muestran
  // precios ni enlaces de compra externos (política de pagos de Google Play); solo se ingresa un código ya obtenido.
  // Se guarda en sessionStorage, no en localStorage: Chrome comparte almacenamiento entre la app y el navegador.
  CR.enPlay = (function () {
    try {
      if (/[?&]app=android(&|$)/.test(location.search) || /^android-app:\/\/cl\.chilerutas\.app/.test(document.referrer || "")) sessionStorage.setItem("cr_play", "1");
      return sessionStorage.getItem("cr_play") === "1";
    } catch (e) { return false; }
  })();
  if (CR.enPlay) document.documentElement.classList.add("en-play");
  CR.regiones = [];          // índice de cr_regiones.json
  CR.indice = null;
  CR.datos = {};             // slug -> datos de la región cargada
  CR.regionActual = null;
  CR.capas = {};             // clave -> L.markerClusterGroup
  CR.marcadores = {};        // id de punto -> marcador

  var CAPAS = [
    { clave: "destinos", nombre: "Atractivos", icono: "★", color: "--c-destinos" },
    { clave: "pesca", nombre: "Pesca", icono: "🎣", color: "--c-pesca" },
    { clave: "camping", nombre: "Camping", icono: "⛺", color: "--c-camping" },
    { clave: "trekking", nombre: "Trekking", icono: "🥾", color: "--c-trekking" },
    { clave: "alojamiento", nombre: "Alojamiento", icono: "🛏️", color: "--c-alojamiento" },
    { clave: "comida", nombre: "Restoranes", icono: "🍽️", color: "--c-comida" },
    { clave: "bencineras", nombre: "Bencineras", icono: "⛽", color: "--c-bencineras" },
    { clave: "servicios", nombre: "Tiendas de pesca y outdoor", icono: "🛍️", color: "--c-servicios" }
  ];
  CR.CAPAS = CAPAS;
  // Proveedor satelital: vacío hasta tener cuenta con licencia comercial (p. ej. Esri Location Platform, capa
  // «arcgis/imagery», con clave de API restringida al dominio). url con {z}/{y}/{x} o {z}/{x}/{y}.
  var SATELITE = { url: "", atribucion: "", maxZoom: 18 };
  CR.SATELITE = SATELITE;

  var TIPOS = {
    fuel: "Bencinera", camp_site: "Camping", caravan_site: "Camping para casas rodantes", fishing: "Pesca",
    outdoor: "Tienda outdoor", sports: "Tienda deportiva", hotel: "Hotel", hostel: "Hostal", guest_house: "Hospedaje",
    motel: "Motel", chalet: "Cabañas", alpine_hut: "Refugio", wilderness_hut: "Refugio", apartment: "Departamento", restaurant: "Restaurante",
    lago: "Lago", rio: "Río", laguna: "Laguna", embalse: "Embalse", slipway: "Rampa para botes", aguas: "Aguas con pesca autorizada", fishing_shop: "Tienda de pesca", hunting: "Caza y pesca",
    cafe: "Café", supermarket: "Supermercado", convenience: "Almacén", hardware: "Ferretería", bicycle: "Bicicletas",
    car_repair: "Taller mecánico", tyres: "Vulcanización", information: "Información turística",
    cascada: "Cascada", volcan: "Volcán", termas: "Termas", playa: "Playa", parque_nacional: "Parque nacional",
    reserva: "Reserva natural", monumento_natural: "Monumento natural", glaciar: "Glaciar", geiser: "Géiser",
    mirador: "Mirador", faro: "Faro", fuerte: "Fuerte histórico", museo: "Museo", salar: "Salar",
    sendero: "Sendero de trekking", inicio_sendero: "Inicio de sendero",
    humedal: "Humedal", cueva: "Cueva", dunas: "Dunas", cerro: "Cerro", formacion: "Formación rocosa", centro_esqui: "Centro de esquí",
    parque_acuatico: "Parque acuático", observatorio: "Observatorio astronómico", vina: "Viña", santuario: "Santuario de la naturaleza",
    area_protegida: "Área protegida", jardin_botanico: "Jardín botánico", sitio_arqueologico: "Sitio arqueológico", castillo: "Castillo",
    ruinas: "Ruinas", naufragio: "Naufragio", mina_historica: "Mina histórica", iglesia: "Iglesia patrimonial", zoologico: "Zoológico",
    acuario: "Acuario", parque_entretenciones: "Parque de entretenciones", plaza: "Plaza", parque: "Parque", isla: "Isla",
    atractivo: "Atractivo turístico"
  };

  // ---------- utilidades ----------
  function $(id) { return document.getElementById(id); }
  function el(tag, attrs, hijos) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (attrs[k] == null) return;
      if (k === "texto") n.textContent = attrs[k];
      else if (k === "clase") n.className = attrs[k];
      else if (k.indexOf("on") === 0) n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    });
    (hijos || []).forEach(function (h) { if (h) n.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
    return n;
  }
  function https(u) { return typeof u === "string" && /^https:\/\//i.test(u) ? u : null; }
  function sinDato(v) { return v == null || v === "" || v === "sin dato"; }
  function num(n) { return Number(n || 0).toLocaleString("es-CL"); }
  function color(capa) { return getComputedStyle(document.documentElement).getPropertyValue(capa.color).trim() || "#888"; }
  function capaDe(clave) { return CAPAS.filter(function (c) { return c.clave === clave; })[0]; }
  function etiquetaTipo(t) {
    if (!t) return "";
    if (TIPOS[t]) return TIPOS[t];
    t = String(t).replace(/_/g, " ");
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  function distanciaKm(a, b, c, d) {
    var R = 6371, r = Math.PI / 180, dl = (c - a) * r, dn = (d - b) * r;
    var x = Math.sin(dl / 2) * Math.sin(dl / 2) + Math.cos(a * r) * Math.cos(c * r) * Math.sin(dn / 2) * Math.sin(dn / 2);
    return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  }
  function fmtKm(k) { return k < 1 ? Math.round(k * 1000) + " m" : (k < 10 ? k.toFixed(1).replace(".", ",") : Math.round(k)) + " km"; }
  function enlaceSatelite(p) {
    return "https://www.google.com/maps/@?api=1&map_action=map&basemap=satellite&zoom=17&center=" + p.lat + "," + p.lon;
  }
  CR.util = { el: el, https: https, distanciaKm: distanciaKm, fmtKm: fmtKm, etiquetaTipo: etiquetaTipo, enlaceSatelite: enlaceSatelite };

  function cargarJSON(ruta) {
    return fetch(ruta, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error(ruta + ": " + r.status);
      return r.json();
    });
  }

  // ---------- acceso ----------
  CR.region = function (slug) { return CR.regiones.filter(function (r) { return r.slug === slug; })[0]; };
  CR.desbloqueada = function (slug) {
    var r = CR.region(slug);
    if (!r) return false;
    if (r.gratis) return true;
    try { return !!(CR.acceso && CR.acceso.desbloqueada && CR.acceso.desbloqueada(slug)); } catch (e) { return false; }
  };

  // ---------- hoja inferior ----------
  var ultimoFoco = null;
  CR.abrirHoja = function (nodos) {
    var c = $("hoja-contenido");
    c.textContent = "";
    nodos.forEach(function (n) { c.appendChild(n); });
    ultimoFoco = document.activeElement;
    $("velo").hidden = false;
    $("hoja").hidden = false;
    $("hoja-cerrar").focus();
  };
  CR.cerrarHoja = function () {
    $("velo").hidden = true;
    $("hoja").hidden = true;
    if (ultimoFoco && ultimoFoco.focus) ultimoFoco.focus();
  };

  CR.avisoPase = function () {
    if (CR.acceso && typeof CR.acceso.pedirCodigo === "function") return CR.acceso.pedirCodigo();
    if (CR.enPlay) return CR.abrirHoja([
      el("h2", { id: "hoja-titulo", texto: "Pase Chile Rutas" }),
      el("p", { texto: "Esta región se abre con un código del Pase. Mientras tanto, Los Ríos es gratis y completo." }),
      el("button", { clase: "boton primario", type: "button", texto: "Seguir en Los Ríos", onclick: function () { CR.cerrarHoja(); CR.cargarRegion(CR.indice.region_gratis); CR.irAInicio(); } })
    ]);
    CR.abrirHoja([
      el("h2", { id: "hoja-titulo", texto: "Pase Chile Rutas" }),
      el("p", { texto: "Desbloquea las 16 regiones, Mi ruta, fichas con audio, uso sin conexión y descuentos en comercios de la red." }),
      el("p", {}, [el("b", { texto: "$2.990 al año" }), " para los primeros 500 socios fundadores. Después, $7.990 al año."]),
      el("p", { clase: "nota", texto: "La venta del Pase abre muy pronto. Mientras tanto, Los Ríos es gratis y completo." }),
      el("div", { clase: "acciones" }, [
        el("a", { clase: "boton primario", href: "https://www.instagram.com/chilerutas.cl/", target: "_blank", rel: "noopener", texto: "Avísame en @chilerutas.cl" }),
        el("button", { clase: "boton secundario", type: "button", texto: "Seguir en Los Ríos", onclick: function () { CR.cerrarHoja(); CR.cargarRegion(CR.indice.region_gratis); CR.irAInicio(); } })
      ])
    ]);
  };

  CR.vistaPrevia = function (r) {
    var cont = r.conteos || {};
    var filas = [["destinos", "atractivos"], ["alojamiento", "alojamientos"], ["comida", "restoranes"], ["camping", "campings"], ["pesca", "lugares de pesca"], ["bencineras", "bencineras"]];
    CR.abrirHoja([
      el("h2", { id: "hoja-titulo", texto: "🔒 " + r.nombre }),
      el("p", { texto: "Esto te espera en " + r.nombre + ":" }),
      el("div", { clase: "conteos" }, filas.filter(function (f) { return cont[f[0]]; }).map(function (f) {
        return el("div", {}, [el("b", { texto: num(cont[f[0]]) }), el("span", { texto: f[1] })]);
      })),
      (r.vista_previa && r.vista_previa.length) ? el("ul", { clase: "vista-previa" }, r.vista_previa.map(function (n) { return el("li", { texto: n }); })) : null,
      el("div", { clase: "acciones" }, [
        el("button", { clase: "boton primario", type: "button", texto: "Desbloquear Chile completo", onclick: CR.avisoPase }),
        el("button", { clase: "boton secundario", type: "button", texto: "Ver Los Ríos gratis", onclick: function () { CR.cerrarHoja(); CR.cargarRegion(CR.indice.region_gratis); CR.irAInicio(); } })
      ])
    ].filter(Boolean));
  };

  CR.elegirRegion = function () {
    CR.abrirHoja([
      el("h2", { id: "hoja-titulo", texto: "Elige una región" }),
      listaRegiones(function (r) { CR.cerrarHoja(); abrirRegion(r); })
    ]);
  };

  // Cambiar de región abre el INICIO de esa región (foto, imperdibles, filas); desde ahí se entra al mapa,
  // que se ajusta solo a la región elegida (pedido del 05-12).
  function abrirRegion(r) {
    if (CR.desbloqueada(r.slug)) { CR.cargarRegion(r.slug); CR.irAInicio(); }
    else CR.vistaPrevia(r);
  }
  CR.irAInicio = function () {
    if (location.hash === "#inicio" || location.hash === "") { window.scrollTo(0, 0); return; }
    location.hash = "#inicio";
  };
  CR.abrirRegion = abrirRegion;

  function listaRegiones(alElegir) {
    var ul = el("ul", { clase: "lista-regiones" });
    // Primero las abiertas (la gratis arriba), luego el resto de norte a sur.
    CR.regiones.slice().sort(function (a, b) {
      return (b.gratis ? 2 : CR.desbloqueada(b.slug) ? 1 : 0) - (a.gratis ? 2 : CR.desbloqueada(a.slug) ? 1 : 0);
    }).forEach(function (r) {
      var abierta = CR.desbloqueada(r.slug), c = r.conteos || {};
      ul.appendChild(el("li", {}, [el("button", { type: "button", onclick: function () { alElegir(r); } }, [
        el("span", {}, [
          el("span", { clase: "nombre", texto: r.nombre }),
          el("span", { clase: "detalle", texto: [[c.destinos, " atractivos"], [c.alojamiento, " alojamientos"], [c.comida, " restoranes"], [c.camping, " campings"], [c.pesca, " de pesca"]]
            .filter(function (x) { return x[0]; }).map(function (x) { return num(x[0]) + x[1]; }).join(" · ") })
        ]),
        el("span", { clase: "etiqueta " + (r.gratis ? "gratis" : abierta ? "ok" : "bloq"), texto: r.gratis ? "Gratis" : abierta ? "Abierta" : "Con Pase" })
      ])]));
    });
    return ul;
  }
  CR.pintarRegiones = function () {
    var ul = $("lista-regiones"), nueva = listaRegiones(abrirRegion);
    ul.replaceWith(nueva);
    nueva.id = "lista-regiones";
  };

  // ---------- mapa ----------
  var mapa = null, capasVisibles = {};
  // Mapa limpio al abrir: atractivos, camping y bencineras. El resto se enciende con su botón.
  var VISIBLES = { destinos: 1, camping: 1, bencineras: 1 };
  CAPAS.forEach(function (c) { capasVisibles[c.clave] = !!VISIBLES[c.clave]; });

  // Marcadores simples: atractivos = círculo con ícono; servicios = punto de color (menos ruido visual).
  function iconoPunto(capa) {
    var t = capa.clave === "destinos" ? 32 : 26, ico = CR.iconoHTML ? CR.iconoHTML(capa.clave, capa.clave === "destinos" ? 16 : 13) : capa.icono;
    return L.divIcon({ className: "", iconSize: [t, t], iconAnchor: [t * 0.5, t * 0.5],
      html: '<div class="pin3' + (capa.clave === "destinos" ? " destino" : "") + '" style="--color:' + color(capa) + ";--t:" + t + 'px">' + ico + "</div>" });
  }

  function crearMapa() {
    if (mapa) return mapa;
    var tactil = window.matchMedia && matchMedia("(pointer: coarse)").matches;
    mapa = CR.mapa = L.map("mapa", { zoomControl: false, attributionControl: true, zoomSnap: 0.5, tap: false }).setView([-39.8, -72.6], 8);
    if (!tactil) L.control.zoom({ position: "bottomright" }).addTo(mapa);
    crearControlUbicacion(mapa);
    mapa.on("click", cerrarTarjeta);
    var base = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, crossOrigin: "anonymous",
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">colaboradores de OpenStreetMap</a>'
    }).addTo(mapa);
    mapa.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
    // Satélite DENTRO del mapa: se activa solo con un proveedor cuya licencia permita uso comercial (requiere cuenta
    // del propietario). Mientras SATELITE.url esté vacío, el botón abre la vista satélite en Google Maps.
    if (SATELITE.url) {
      var sat = L.tileLayer(SATELITE.url, { maxZoom: SATELITE.maxZoom || 18, attribution: SATELITE.atribucion });
      var Interruptor = L.Control.extend({
        options: { position: "bottomleft" },
        onAdd: function (m) {
          var caja = L.DomUtil.create("div", "interruptor-mapa");
          caja.setAttribute("role", "group"); caja.setAttribute("aria-label", "Tipo de mapa");
          [["mapa", "Mapa"], ["sat", "Satélite"]].forEach(function (o) {
            var b = L.DomUtil.create("button", "", caja);
            b.type = "button"; b.textContent = o[1]; b.setAttribute("aria-pressed", String(o[0] === "mapa"));
            L.DomEvent.on(b, "click", function () {
              var enSat = o[0] === "sat";
              if (enSat) { m.removeLayer(base); sat.addTo(m); } else { m.removeLayer(sat); base.addTo(m); }
              Array.prototype.forEach.call(caja.children, function (x) { x.setAttribute("aria-pressed", String(x === b)); });
              document.getElementById("mapa").classList.toggle("en-satelite", enSat);
            });
          });
          L.DomEvent.disableClickPropagation(caja);
          return caja;
        }
      });
      new Interruptor().addTo(mapa);
    } else {
    var Sat = L.Control.extend({
      options: { position: "bottomleft" },
      onAdd: function (m) {
        var a = L.DomUtil.create("a", "boton-satelite");
        a.textContent = "Satélite"; a.target = "_blank"; a.rel = "noopener"; a.href = "#";
        a.title = "Ver esta zona en vista satélite (Google Maps)";
        L.DomEvent.disableClickPropagation(a);
        L.DomEvent.on(a, "click", function () {
          var c = m.getCenter(), z = Math.max(5, Math.min(20, Math.round(m.getZoom())));
          a.href = "https://www.google.com/maps/@?api=1&map_action=map&basemap=satellite&center=" + c.lat.toFixed(5) + "," + c.lng.toFixed(5) + "&zoom=" + z;
        });
        return a;
      }
    });
    new Sat().addTo(mapa);
    }
    CAPAS.forEach(function (capa) {
      var col = color(capa);
      var g = L.markerClusterGroup({
        showCoverageOnHover: false, chunkedLoading: true, maxClusterRadius: capa.clave === "destinos" ? 55 : 80, spiderfyOnMaxZoom: true,
        disableClusteringAtZoom: 16,
        iconCreateFunction: function (cl) {
          var n = cl.getChildCount(), t = n < 10 ? 34 : n < 100 ? 40 : 46;
          var ico = CR.iconoHTML ? CR.iconoHTML(capa.clave, 12) : "";
          return L.divIcon({ className: "", iconSize: [t, t], html: '<div class="grupo3" style="--color:' + col + ";--t:" + t + 'px"><span class="g-ico">' + ico + "</span><b>" + (n > 999 ? (n * 0.001).toFixed(1).replace(".", ",") + "k" : n) + "</b></div>" });
        }
      });
      CR.capas[capa.clave] = g;
      if (capasVisibles[capa.clave]) g.addTo(mapa);
    });
    pintarBotonesCapas();
    return mapa;
  }

  function pintarBotonesCapas() {
    var cont = $("capas");
    cont.textContent = "";
    CAPAS.forEach(function (capa) {
      // Una capa sin datos en ninguna región cargada no muestra botón (p. ej. mientras se completa una descarga).
      var hay = Object.keys(CR.datos).some(function (s) { return Array.isArray(CR.datos[s][capa.clave]) && CR.datos[s][capa.clave].length; });
      if (!hay && capa.clave !== "destinos") return;
      var b = el("button", { clase: "capa", type: "button", "aria-pressed": String(!!capasVisibles[capa.clave]), style: "--color:" + color(capa) }, [
        el("span", { clase: "punto" }), capa.nombre
      ]);
      b.addEventListener("click", function () {
        capasVisibles[capa.clave] = !capasVisibles[capa.clave];
        b.setAttribute("aria-pressed", String(capasVisibles[capa.clave]));
        if (capasVisibles[capa.clave]) CR.capas[capa.clave].addTo(mapa); else mapa.removeLayer(CR.capas[capa.clave]);
      });
      cont.appendChild(b);
    });
  }

  CR.mostrarCapa = function (clave) {
    if (!mapa || capasVisibles[clave]) return;
    capasVisibles[clave] = true;
    CR.capas[clave].addTo(mapa);
    pintarBotonesCapas();
  };

  // Ficha simple (la ficha completa con audio es la parte 4: CR.fichaCompleta(punto, capa) si existe).
  CR.fichaSimple = function (p, capa) {
    var d = el("div", { clase: "ficha" });
    var f0 = Array.isArray(p.fotos) ? p.fotos[0] : null;
    if (f0 && /^datos\/fotos\/[a-z0-9-]+\.jpg$/.test(f0.url) && f0.autor && f0.licencia) {
      var mini = el("img", { clase: "foto-popup", src: f0.url, alt: p.nombre || "Foto", loading: "lazy" });
      mini.onerror = function () { mini.remove(); credito.remove(); };
      var credito = el("p", { clase: "credito-foto", texto: (f0.cerca_m >= 150 ? "Foto del sector (a " + fmtKm(f0.cerca_m / 1000) + ") · " : "") + "Foto: " + f0.autor + " · " + f0.licencia + " · Wikimedia Commons" });
      d.appendChild(mini); d.appendChild(credito);
    }
    d.appendChild(el("h3", { texto: p.nombre || "Sin nombre" }));
    var tipo = capa.clave === "destinos" ? etiquetaTipo(p.tipo) + (p.comuna && !sinDato(p.comuna) ? " · " + p.comuna : "") : etiquetaTipo(p.tipo) || capa.nombre;
    d.appendChild(el("p", { clase: "tipo", texto: tipo }));
    if (capa.clave === "destinos") {
      if (!sinDato(p.resumen)) d.appendChild(el("p", { texto: p.resumen }));
      d.appendChild(el("p", {}, [el("span", { clase: "etiqueta " + (p.verificado ? "ok" : "rev"), texto: p.verificado ? "✓ Datos verificados" : "Datos en verificación" })]));
      if (p.coordenadas_nota && !p.coordenadas_fuente) d.appendChild(el("p", { clase: "nota", texto: "Ubicación aproximada." }));
    } else {
      var lg = p.lugar || {}, det = p.detalle || {};
      var donde = lg.cerca_de ? "a " + fmtKm(lg.km) + " de " + lg.cerca_de : [lg.localidad, lg.comuna && lg.comuna !== lg.localidad ? lg.comuna : null].filter(Boolean).join(", ");
      if (donde) d.appendChild(el("p", { clase: "nota", texto: "📍 " + donde }));
      if (det.estrellas) d.appendChild(el("p", { clase: "nota", texto: "★".repeat(Math.floor(Number(det.estrellas))) + " " + det.estrellas + " estrellas" }));
      if (det.cocina) d.appendChild(el("p", { clase: "nota", texto: "Cocina " + det.cocina.join(", ") }));
      if (det.temporada) d.appendChild(el("p", { clase: "nota", texto: "🎣 " + det.temporada }));
      var iconos = (det.servicios || []).map(function (s) { return s[1]; }).join(" ") + (det.combustibles ? " ⛽ " + det.combustibles.join(" · ") : "");
      if (iconos.trim()) d.appendChild(el("p", { clase: "iconos-servicios", title: (det.servicios || []).map(function (s) { return s[0]; }).join(", "), texto: iconos }));
      if (det.precio) d.appendChild(el("p", { clase: "nota", texto: "💲 " + det.precio }));
    }
    var acciones = el("div", { clase: "acciones" });
    var wa = capa.clave !== "destinos" && CR.fichas && CR.fichas.enlaceWhatsApp ? CR.fichas.enlaceWhatsApp(p, p.detalle || {}) : null;
    if (wa) d.appendChild(el("a", { clase: "boton whatsapp ancho", href: wa, target: "_blank", rel: "noopener", texto: "WhatsApp directo" }));
    var fuentes = (p.fuentes || []).map(https).filter(Boolean);
    var fuente = fuentes[0] || https(p.fuente) || https(p.sitio_web);
    acciones.appendChild(el("a", { clase: "boton secundario", href: CR.util.enlaceSatelite(p), target: "_blank", rel: "noopener", texto: "Satélite" }));
    if (fuente) acciones.appendChild(el("a", { clase: "boton secundario", href: fuente, target: "_blank", rel: "noopener", texto: "Fuente" }));
    if (https(p.sitio_web) && https(p.sitio_web) !== fuente) acciones.appendChild(el("a", { clase: "boton secundario", href: https(p.sitio_web), target: "_blank", rel: "noopener", texto: "Sitio web" }));
    acciones.appendChild(el("a", {
      clase: "boton primario", target: "_blank", rel: "noopener", texto: "Cómo llegar",
      href: "https://www.google.com/maps/dir/?api=1&destination=" + p.lat + "," + p.lon
    }));
    if (typeof CR.fichaCompleta === "function") {
      acciones.appendChild(el("button", { clase: "boton secundario", type: "button", texto: "Ficha completa", onclick: function () { CR.fichaCompleta(p, capa); } }));
    }
    if (CR.ruta && typeof CR.ruta.agregar === "function") {
      acciones.appendChild(el("button", { clase: "boton secundario", type: "button", texto: "+ Mi ruta", onclick: function () { CR.ruta.agregar(p, capa); } }));
    }
    if (CR.favoritos) {
      var fav = el("button", { clase: "boton secundario", type: "button", texto: CR.favoritos.es(p) ? "★ Favorito" : "☆ Favorito", "aria-pressed": String(CR.favoritos.es(p)) });
      fav.addEventListener("click", function () {
        var on = CR.favoritos.alternar(p);
        fav.textContent = on ? "★ Favorito" : "☆ Favorito"; fav.setAttribute("aria-pressed", String(on));
      });
      acciones.appendChild(fav);
    }
    d.appendChild(acciones);
    return d;
  };

  function idPunto(slug, clave, p, i) { return p.id || (slug + ":" + clave + ":" + i); }

  function agregarRegionAlMapa(slug) {
    var d = CR.datos[slug];
    if (!d || d._enMapa) return;
    CAPAS.forEach(function (capa) {
      var lista = d[capa.clave] || [], icono = iconoPunto(capa), marcas = [];
      lista.forEach(function (p, i) {
        if (typeof p.lat !== "number" || typeof p.lon !== "number") return;
        if (sinDato(p.nombre) || /^\s*sin dato/i.test(String(p.nombre))) p.nombre = etiquetaTipo(p.tipo) || capa.nombre; // OSM sin nombre
        p._id = idPunto(slug, capa.clave, p, i);
        p._capa = capa.clave;
        p._region = slug;
        var m = L.marker([p.lat, p.lon], { icon: icono, title: p.nombre || capa.nombre, alt: p.nombre || capa.nombre });
        m.on("click", function () { abrirTarjeta(p, capa, m); });
        CR.marcadores[p._id] = m;
        marcas.push(m);
      });
      CR.capas[capa.clave].addLayers(marcas);
    });
    d._enMapa = true;
    pintarBotonesCapas();  // el mapa pudo crearse antes de que llegaran los datos: rehacer los botones de capas
  }

  var cargando = {};
  CR.cargarRegion = function (slug) {
    var r = CR.region(slug);
    if (!r) return Promise.reject(new Error("Región desconocida: " + slug));
    if (!CR.desbloqueada(slug)) { CR.vistaPrevia(r); return Promise.resolve(null); }
    CR.regionActual = slug;
    $("region-actual").textContent = r.nombre;
    // Regiones pagadas: archivo cifrado que solo el módulo de acceso (parte 2) sabe abrir con la llave del Pase.
    function carga() {
      if (!r.cifrado) return cargarJSON("datos/" + r.archivo);
      return CR.acceso && CR.acceso.cargarCifrado ? CR.acceso.cargarCifrado(r) : Promise.reject(new Error("sin módulo de acceso"));
    }
    // Una sola descarga por región aunque la pidan dos módulos a la vez (portada y mapa).
    var p = CR.datos[slug] ? Promise.resolve(CR.datos[slug]) : (cargando[slug] = cargando[slug] || carga().then(function (d) {
      if (!CR.datos[slug]) CR.datos[slug] = d; delete cargando[slug]; return CR.datos[slug];
    }, function (e) { delete cargando[slug]; throw e; }));
    return p.then(function (d) {
      crearMapa();
      agregarRegionAlMapa(slug);
      if (r.limites && r.limites.length === 4) {
        CR.ajustarVista = [[r.limites[0], r.limites[1]], [r.limites[2], r.limites[3]]];
        if (estaVisible("mapa")) { mapa.fitBounds(CR.ajustarVista, { padding: [20, 20] }); CR._vistaAjustada = true; }
        else CR._vistaAjustada = false;
      }
      document.dispatchEvent(new CustomEvent("cr:region", { detail: { slug: slug } }));
      return d;
    }).catch(function (e) {
      aviso("No pudimos cargar " + r.nombre + ". Revisa tu conexión e inténtalo de nuevo.");
      throw e;
    });
  };

  CR.verEnMapa = function (p) {
    location.hash = "#mapa";
    setTimeout(function () {
      CR.mostrarCapa(p._capa);
      var m = CR.marcadores[p._id];
      if (!m) return;
      var g = CR.capas[p._capa];
      g.zoomToShowLayer(m, function () { abrirTarjeta(p, capaDe(p._capa), m); });
    }, 120);
  };

  // ---------- tarjeta del lugar (al tocar un punto del mapa) ----------
  var tarjeta = null, marcaSel = null;
  function cerrarTarjeta() {
    if (tarjeta) tarjeta.hidden = true;
    if (marcaSel && marcaSel._icon) marcaSel._icon.classList.remove("sel");
    marcaSel = null;
    var v = $("vista-mapa"); if (v) v.classList.remove("con-tarjeta");
  }
  CR.cerrarTarjetaMapa = cerrarTarjeta;
  function abrirTarjeta(p, capa, m) {
    if (!tarjeta) {
      tarjeta = el("div", { clase: "tarjeta-mapa", id: "tarjeta-mapa", role: "dialog", "aria-label": "Lugar seleccionado" });
      $("vista-mapa").appendChild(tarjeta);
      L.DomEvent.disableClickPropagation(tarjeta);
    }
    if (marcaSel && marcaSel._icon) marcaSel._icon.classList.remove("sel");
    marcaSel = m || null;
    if (m && m._icon) m._icon.classList.add("sel");
    tarjeta.textContent = "";
    var f0 = Array.isArray(p.fotos) ? p.fotos[0] : null, foto = null;
    if (f0 && /^datos\/fotos\/[a-z0-9-]+\.jpg$/.test(f0.url) && f0.autor && f0.licencia) {
      foto = el("img", { clase: "tm-foto", src: f0.url, alt: "", loading: "lazy", title: "Foto: " + f0.autor + " · " + f0.licencia + " · Wikimedia Commons" });
      foto.onerror = function () { foto.replaceWith(icoTile()); };
    }
    function icoTile() { return el("div", { clase: "tm-ico", style: "--color:" + color(capa) }, [CR.iconoNodo ? CR.iconoNodo(capa.clave, 26) : capa.icono]); }
    var tipo = etiquetaTipo(p.tipo) || capa.nombre;
    var lg = p.lugar || {};
    var donde = !sinDato(p.comuna) && p.comuna ? p.comuna : (lg.cerca_de ? "cerca de " + lg.cerca_de : lg.localidad || "");
    var dist = yo.pos ? distanciaKm(yo.pos.lat, yo.pos.lon, p.lat, p.lon) : null;
    var cab = el("div", { clase: "tm-cab" }, [
      foto || icoTile(),
      el("div", { clase: "tm-txt" }, [
        el("h3", { texto: p.nombre || capa.nombre }),
        el("p", { clase: "tm-tipo", texto: [tipo, donde].filter(Boolean).join(" · ") }),
        dist != null ? el("p", { clase: "tm-dist", texto: "A " + fmtKm(dist) + " de ti (en línea recta)" }) : null
      ]),
      el("button", { clase: "tm-cerrar", type: "button", "aria-label": "Cerrar", texto: "×", onclick: cerrarTarjeta })
    ]);
    tarjeta.appendChild(cab);
    if (capa.clave === "destinos" && !sinDato(p.resumen)) tarjeta.appendChild(el("p", { clase: "tm-resumen", texto: p.resumen }));
    var acc = el("div", { clase: "tm-acciones" });
    acc.appendChild(el("a", { clase: "boton primario", target: "_blank", rel: "noopener", texto: "Cómo llegar",
      href: "https://www.google.com/maps/dir/?api=1&destination=" + p.lat + "," + p.lon }));
    if (typeof CR.fichaCompleta === "function") acc.appendChild(el("button", { clase: "boton secundario", type: "button", texto: "Ver ficha", onclick: function () { CR.fichaCompleta(p, capa); } }));
    var wa = capa.clave !== "destinos" && CR.fichas && CR.fichas.enlaceWhatsApp ? CR.fichas.enlaceWhatsApp(p, p.detalle || {}) : null;
    if (wa) acc.appendChild(el("a", { clase: "boton whatsapp", href: wa, target: "_blank", rel: "noopener", texto: "WhatsApp" }));
    if (CR.ruta && typeof CR.ruta.agregar === "function") acc.appendChild(el("button", { clase: "boton secundario", type: "button", texto: "+ Mi ruta", onclick: function () { CR.ruta.agregar(p, capa); } }));
    tarjeta.appendChild(acc);
    tarjeta.hidden = false;
    $("vista-mapa").classList.add("con-tarjeta");
    // Que el punto no quede tapado por la tarjeta
    if (mapa) {
      var pt = mapa.latLngToContainerPoint([p.lat, p.lon]), alto = mapa.getSize().y, limite = alto - tarjeta.offsetHeight - 40;
      if (pt.y > limite || pt.y < 90) mapa.panBy([0, pt.y - Math.max(110, limite * 0.55)], { animate: true });
    }
  }
  CR.abrirTarjetaMapa = abrirTarjeta;

  // ---------- mi ubicación en tiempo real ----------
  // Solo en el teléfono: no se guarda ni se envía. Se sigue mientras el mapa está a la vista (ahorra batería).
  var yo = CR.yo = { pos: null, watch: null, siguiendo: false, marca: null, circulo: null, boton: null, pedido: false, avisoRegion: null };
  function crearControlUbicacion(m) {
    var Ctl = L.Control.extend({
      options: { position: "bottomright" },
      onAdd: function () {
        var b = L.DomUtil.create("button", "boton-yo");
        b.type = "button"; b.setAttribute("aria-label", "Mostrar mi ubicación"); b.title = "Mi ubicación";
        b.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/></svg>';
        L.DomEvent.disableClickPropagation(b);
        L.DomEvent.on(b, "click", function () { centrarEnMi(true); });
        yo.boton = b;
        return b;
      }
    });
    new Ctl().addTo(m);
    m.on("dragstart", function () { if (yo.siguiendo) { yo.siguiendo = false; pintarBotonYo(); } });
  }
  function pintarBotonYo() {
    if (!yo.boton) return;
    yo.boton.classList.toggle("activo", !!yo.pos);
    yo.boton.classList.toggle("siguiendo", !!yo.siguiendo);
    yo.boton.classList.toggle("buscando", !!yo.watch && !yo.pos);
  }
  function empezarSeguir() {
    if (yo.watch != null || !("geolocation" in navigator)) return;
    yo.watch = navigator.geolocation.watchPosition(nuevaPosicion, errorPosicion, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
    pintarBotonYo();
  }
  function pararSeguir() {
    if (yo.watch != null) navigator.geolocation.clearWatch(yo.watch);
    yo.watch = null;
    pintarBotonYo();
  }
  function centrarEnMi(desdeBoton) {
    if (!("geolocation" in navigator)) { (CR.toast || aviso)("Este navegador no entrega ubicación."); return; }
    yo.pedido = true;
    yo.siguiendo = true;
    if (yo.pos && mapa) mapa.setView([yo.pos.lat, yo.pos.lon], Math.max(mapa.getZoom(), 14), { animate: true });
    else if (desdeBoton && CR.toast) CR.toast("Buscando tu ubicación…");
    empezarSeguir();
    pintarBotonYo();
  }
  CR.centrarEnMi = centrarEnMi;
  function nuevaPosicion(pos) {
    var primera = !yo.pos;
    yo.pos = { lat: pos.coords.latitude, lon: pos.coords.longitude, precision: pos.coords.accuracy || 0 };
    if (!mapa) return;
    var ll = [yo.pos.lat, yo.pos.lon];
    if (!yo.marca) {
      yo.marca = L.marker(ll, { icon: L.divIcon({ className: "", iconSize: [22, 22], iconAnchor: [11, 11], html: '<div class="yo-punto"><i></i></div>' }),
        keyboard: false, interactive: false, zIndexOffset: 1000 }).addTo(mapa);
      yo.circulo = L.circle(ll, { radius: yo.pos.precision, className: "yo-precision", interactive: false, weight: 1 }).addTo(mapa);
    } else { yo.marca.setLatLng(ll); yo.circulo.setLatLng(ll); }
    yo.circulo.setRadius(Math.min(yo.pos.precision, 3000));
    if (yo.siguiendo && yo.pedido) mapa.setView(ll, primera ? Math.max(mapa.getZoom(), 14) : mapa.getZoom(), { animate: !primera });
    if (primera) avisarRegion();
    pintarBotonYo();
  }
  function errorPosicion(err) {
    pararSeguir();
    if (!yo.pedido) return;  // ubicación automática: si falla, no molestamos
    yo.pedido = false; yo.siguiendo = false; pintarBotonYo();
    (CR.toast || aviso)(err && err.code === 1
      ? "Para verte en el mapa, permite la ubicación para este sitio en los ajustes del navegador."
      : "No pudimos obtener tu ubicación. Revisa que el GPS esté activo.");
  }
  // Si estás en otra región abierta, ofrecemos cambiarla (nunca se cambia sola).
  function avisarRegion() {
    var aqui = regionDe(yo.pos.lat, yo.pos.lon);
    if (!aqui || aqui.slug === CR.regionActual) return;
    var v = $("vista-mapa");
    if (yo.avisoRegion) yo.avisoRegion.remove();
    var abierta = CR.desbloqueada(aqui.slug);
    yo.avisoRegion = el("div", { clase: "aviso-region" }, [
      el("span", {}, ["Estás en ", el("b", { texto: aqui.nombre })]),
      el("button", { type: "button", clase: "boton primario", texto: abierta ? "Ver " + aqui.nombre : "Ver región",
        onclick: function () { yo.avisoRegion.remove(); yo.avisoRegion = null; if (abierta) CR.cargarRegion(aqui.slug).then(function () { if (yo.pos) mapa.setView([yo.pos.lat, yo.pos.lon], 12); }); else CR.vistaPrevia(aqui); } }),
      el("button", { type: "button", clase: "x", "aria-label": "Cerrar", texto: "×", onclick: function () { yo.avisoRegion.remove(); yo.avisoRegion = null; } })
    ]);
    v.appendChild(yo.avisoRegion);
  }
  // Al abrir el mapa: si el permiso ya estaba dado, mostramos tu punto sin preguntar ni mover el mapa.
  function ubicacionAlAbrirMapa() {
    if (yo.pedido) { empezarSeguir(); return; }
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: "geolocation" }).then(function (st) { if (st.state === "granted") empezarSeguir(); }).catch(function () {});
    }
  }
  document.addEventListener("cr:vista", function (e) {
    if (e.detail.vista === "mapa") ubicacionAlAbrirMapa(); else { pararSeguir(); cerrarTarjeta(); }
  });
  document.addEventListener("cr:region", function () { cerrarTarjeta(); yo.siguiendo = false; pintarBotonYo(); if (yo.avisoRegion) { yo.avisoRegion.remove(); yo.avisoRegion = null; } });

  // ---------- cerca de mí ----------
  function puntosCargados(clave) {
    var out = [];
    Object.keys(CR.datos).forEach(function (s) { (CR.datos[s][clave] || []).forEach(function (p) { if (typeof p.lat === "number") out.push(p); }); });
    return out;
  }
  function regionDe(lat, lon) {
    // Límites rectangulares: pueden solaparse; se elige la de menor área que contenga el punto.
    var cands = CR.regiones.filter(function (r) {
      var l = r.limites; return l && lat >= l[0] && lat <= l[2] && lon >= l[1] && lon <= l[3];
    });
    cands.sort(function (a, b) {
      function area(r) { var l = r.limites; return (l[2] - l[0]) * (l[3] - l[1]); }
      return area(a) - area(b);
    });
    return cands[0] || null;
  }

  function buscarCerca() {
    var res = $("resultado-cerca");
    res.textContent = "";
    if (!("geolocation" in navigator)) { sinUbicacion("Este navegador no entrega ubicación."); return; }
    res.appendChild(el("p", { clase: "nota", texto: "Buscando tu ubicación…" }));
    navigator.geolocation.getCurrentPosition(function (pos) {
      mostrarCerca(pos.coords.latitude, pos.coords.longitude);
    }, function (err) {
      sinUbicacion(err && err.code === 1
        ? "No diste permiso para usar tu ubicación. Puedes activarlo en los ajustes del navegador, o elegir una región y explorar el mapa."
        : "No pudimos obtener tu ubicación. Revisa que el GPS esté activo, o elige una región.");
    }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 });
  }

  function sinUbicacion(msg) {
    var res = $("resultado-cerca");
    res.textContent = "";
    res.appendChild(el("div", { clase: "tarjeta aviso" }, [
      el("p", { texto: msg }),
      el("button", { clase: "boton primario", type: "button", texto: "Elegir región", onclick: CR.elegirRegion })
    ]));
  }

  function mostrarCerca(lat, lon) {
    var res = $("resultado-cerca");
    var aqui = regionDe(lat, lon);
    var cargas = [];
    if (aqui && CR.desbloqueada(aqui.slug) && !CR.datos[aqui.slug]) cargas.push(CR.cargarRegion(aqui.slug));
    if (!CR.datos[CR.indice.region_gratis]) cargas.push(CR.cargarRegion(CR.indice.region_gratis));
    Promise.all(cargas).then(function () {
      res.textContent = "";
      if (aqui && !CR.desbloqueada(aqui.slug)) {
        res.appendChild(el("div", { clase: "tarjeta aviso" }, [
          el("p", {}, ["Estás en ", el("b", { texto: aqui.nombre }), ". Esa región se abre con el Pase Chile Rutas. Por ahora te mostramos lo más cercano de las regiones abiertas."]),
          el("button", { clase: "boton primario", type: "button", texto: "Desbloquear Chile completo", onclick: CR.avisoPase })
        ]));
      }
      var hay = false;
      CAPAS.forEach(function (capa) {
        var lista = puntosCargados(capa.clave).map(function (p) { return { p: p, d: distanciaKm(lat, lon, p.lat, p.lon) }; })
          .sort(function (a, b) { return a.d - b.d; }).slice(0, 3);
        if (!lista.length) return;
        hay = true;
        var g = el("div", { clase: "grupo-cerca", style: "--color:" + color(capa) }, [el("h2", {}, [el("span", { clase: "punto" }), capa.nombre])]);
        lista.forEach(function (x) {
          g.appendChild(el("div", { clase: "item-cerca" }, [
            el("span", {}, [el("span", { texto: x.p.nombre || capa.nombre }), el("span", { clase: "sub", texto: etiquetaTipo(x.p.tipo) })]),
            el("span", { clase: "dist", texto: fmtKm(x.d) }),
            el("button", { clase: "boton secundario", type: "button", texto: "Ver", "aria-label": "Ver " + (x.p.nombre || capa.nombre) + " en el mapa", onclick: function () { CR.verEnMapa(x.p); } })
          ]));
        });
        res.appendChild(g);
      });
      if (!hay) res.appendChild(el("p", { clase: "nota", texto: "No encontramos puntos cargados cerca." }));
      res.appendChild(el("p", { clase: "nota", texto: "Distancias en línea recta. Tu ubicación no se guardó." }));
    }).catch(function () { sinUbicacion("No pudimos cargar los datos. Revisa tu conexión."); });
  }

  // ---------- navegación ----------
  var VISTAS = ["inicio", "mapa", "explorar", "cerca", "ruta", "viaje", "descuentos", "planifica"];
  var renderVistas = {};
  CR.registrarVista = function (nombre, render) {
    renderVistas[nombre] = render;
    if (estaVisible(nombre)) ejecutarVista(nombre);
  };
  function ejecutarVista(nombre) {
    var cont = nombre === "ruta" ? $("contenido-ruta") : $("vista-" + nombre);
    try { renderVistas[nombre](cont, CR); } catch (e) { console.error(e); }
  }
  function estaVisible(nombre) { var v = $("vista-" + nombre); return v && !v.hidden; }

  function mostrarVista() {
    var nombre = (location.hash || "#inicio").slice(1);
    if (VISTAS.indexOf(nombre) < 0) nombre = "inicio";
    VISTAS.forEach(function (v) { $("vista-" + v).hidden = v !== nombre; });
    document.querySelectorAll(".tabs a").forEach(function (a) {
      if (a.getAttribute("data-tab") === nombre) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    if (nombre === "mapa") {
      var listo = CR.regionActual ? Promise.resolve() : CR.cargarRegion(CR.indice ? CR.indice.region_gratis : "los-rios");
      listo.then(function () {
        crearMapa();
        setTimeout(function () {
          mapa.invalidateSize();
          if (CR.ajustarVista && !CR._vistaAjustada) { mapa.fitBounds(CR.ajustarVista, { padding: [20, 20] }); CR._vistaAjustada = true; }
        }, 30);
      });
    }
    if (renderVistas[nombre]) ejecutarVista(nombre);
    if (nombre !== "mapa") window.scrollTo(0, 0);
    document.dispatchEvent(new CustomEvent("cr:vista", { detail: { vista: nombre } }));
  }

  function aviso(msg) {
    CR.abrirHoja([el("h2", { id: "hoja-titulo", texto: "Aviso" }), el("p", { texto: msg })]);
  }
  CR.aviso = aviso;

  // ---------- módulos ----------
  var listo = false;
  function iniciarModulo(m) {
    if (!m || m._iniciado) return;
    m._iniciado = true;
    try { if (typeof m.iniciar === "function") m.iniciar(CR); } catch (e) { console.error("Módulo " + (m.nombre || "?"), e); }
  }
  CR.registrar = function (m) { CR.modulos.push(m); if (listo) iniciarModulo(m); };

  // ---------- arranque ----------
  function iniciar() {
    // Siempre por referencia tardía: los módulos pueden envolver CR.cerrarHoja (p. ej., para detener el audio).
    $("hoja-cerrar").addEventListener("click", function () { CR.cerrarHoja(); });
    $("velo").addEventListener("click", function () { CR.cerrarHoja(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("hoja").hidden) CR.cerrarHoja(); });
    $("btn-region").addEventListener("click", function () { CR.elegirRegion(); });
    $("btn-ubicar").addEventListener("click", buscarCerca);
    document.querySelectorAll('[data-accion="desbloquear"]').forEach(function (b) { b.addEventListener("click", function () { CR.avisoPase(); }); });
    window.addEventListener("hashchange", mostrarVista);

    cargarJSON("datos/cr_regiones.json").then(function (idx) {
      CR.indice = idx;
      CR.regiones = idx.regiones || [];
      $("atribucion-inicio").textContent = "Datos: " + (idx.atribucion || "© colaboradores de OpenStreetMap") + ". Actualizados el " + (idx.fecha || "") + ".";
      listo = true;
      CR.modulos.forEach(iniciarModulo);
      CR.pintarRegiones();
      var gratis = CR.region(idx.region_gratis);
      if (gratis) $("region-actual").textContent = gratis.nombre;
      mostrarVista();
      document.dispatchEvent(new CustomEvent("cr:listo"));
    }).catch(function (e) {
      console.error(e);
      $("lista-regiones").textContent = "";
      $("lista-regiones").appendChild(el("li", { clase: "nota", texto: "No pudimos cargar los datos. Revisa tu conexión y recarga la página." }));
    });

    // Parte 5: el service worker se registra solo si sw.js existe.
    if ("serviceWorker" in navigator && location.protocol !== "file:") {
      fetch("sw.js", { method: "HEAD", cache: "no-store" }).then(function (r) {
        if (r.ok) navigator.serviceWorker.register("sw.js").catch(function () {});
      }).catch(function () {});
      // Versión nueva publicada: si entra en los primeros segundos de uso, se recarga una vez sola
      // (así nadie ve la versión vieja); más tarde no se interrumpe y queda para la próxima apertura.
      var habia = !!navigator.serviceWorker.controller, t0 = Date.now(), recargada = false;
      navigator.serviceWorker.addEventListener("controllerchange", function () {
        if (habia && !recargada && Date.now() - t0 < 20000) { recargada = true; location.reload(); }
      });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
