/* Interactive map of the tidewater goby lagoons. Plain JavaScript, no build step; needs Leaflet (leaflet/).
   Data: lagoons.json and outlines.json, written by scripts/10_geo/make_lagoon_map.py in the goby project.
   A single-file copy can set window.LAGOONS and window.LAGOON_OUTLINES instead of fetching them. */
(function () {
  "use strict";
  const root = document.getElementById("lagoon-map");
  if (!root) return;
  const $ = (s) => root.querySelector(s);
  const load = (name, path) => window[name] ? Promise.resolve(window[name])
    : fetch(path + (root.dataset.v ? "?v=" + root.dataset.v : "")).then((r) => { if (!r.ok) throw new Error(path + ": HTTP " + r.status); return r.json(); });
  load("LAGOONS", "lagoons.json").then(start).catch((e) => {
    console.error(e);
    $(".lm-side").innerHTML = '<p class="lm-msg">The lagoon data did not load. Reload the page to try again.</p>';
  });

  function start(D) {
    const U = D.units, SB = D.subunits, LG = D.lagoons, COAST = D.coast;
    LG.forEach((x, i) => { x.i = i; });                                    // north to south
    const inUnit = U.map((_, u) => LG.filter((x) => x.u === u));
    const inSub = SB.map((_, s) => LG.filter((x) => x.s === s));
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

    // ---- distances ------------------------------------------------------------------------------------------------
    // a lagoon has one position along the shoreline (km) and, inside a closed bay, a leg out to it
    const dist = (a, b) => a === b ? 0 : Math.abs(a.km - b.km) + a.leg + b.leg;
    const rad = Math.PI / 180;
    const straight = (a, b) => {
      const h = Math.sin((b.mlat - a.mlat) * rad / 2) ** 2 +
        Math.cos(a.mlat * rad) * Math.cos(b.mlat * rad) * Math.sin((b.mlon - a.mlon) * rad / 2) ** 2;
      return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
    };
    // two groups: the mean over every pair of their lagoons, and the closest pair
    const between = (A, B) => {
      let sum = 0, n = 0, near = null;
      for (const a of A) for (const b of B) {
        if (a === b) continue;
        const d = dist(a, b); sum += d; n++;
        if (!near || d < near.d) near = { d, a, b };
      }
      return n ? { mean: sum / n, near } : null;
    };
    const span = (A) => A[A.length - 1].km - A[0].km;

    // ---- wording ----------------------------------------------------------------------------------------------------
    const km = (v) => v < 99.95 ? v.toFixed(1) : Math.round(v).toLocaleString("en-US");
    const hect = (v) => v < 0.995 ? String(+v.toFixed(2)) : v < 9.95 ? String(+v.toFixed(1)) : Math.round(v).toLocaleString("en-US");
    const planText = (p) => p[0] === p[1] ? hect(p[0]) + " ha" : hect(p[0]) + " to " + hect(p[1]) + " ha";
    const many = (n, one, more) => n + " " + (n === 1 ? one : more || one + "s");
    const area = (x) => x.ha != null ? x.ha : x.plan ? (x.plan[0] + x.plan[1]) / 2 : null;
    const BREAKS = [0.5, 2, 10, 50], RADII = [4, 5.5, 7.5, 10, 13];
    let scale = 1;                                                          // dots shrink when much of the coast is in view
    const radius = (x) => { const a = area(x); let k = 0; if (a != null) while (k < 4 && a >= BREAKS[k]) k++; return RADII[k] * scale; };
    const dot = (u, cls) => `<i class="lm-dot ${cls || ""}" style="background:${U[u].c}"></i>`;

    // ---- state --------------------------------------------------------------------------------------------------------
    const S = { type: null, i: -1, tab: "lagoons", sort: "near", pin: -1, hover: -1, strip: "coast" };
    const selected = () => S.type === "lagoon" ? LG[S.i] : null;
    const members = () => S.type === "unit" ? inUnit[S.i] : S.type === "sub" ? inSub[S.i] : S.type === "lagoon" ? [LG[S.i]] : [];
    const unitOf = () => S.type === "unit" ? S.i : S.type === "sub" ? SB[S.i].u : S.type === "lagoon" ? LG[S.i].u : -1;

    // ---- the map ----------------------------------------------------------------------------------------------------------
    const still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const map = L.map($(".lm-map"), {
      zoomSnap: 0.5, minZoom: 5, maxZoom: 18, zoomControl: false, scrollWheelZoom: false,
      zoomAnimation: !still, fadeAnimation: !still, maxBounds: [[28, -133], [47, -108]], maxBoundsViscosity: 0.7
    });
    L.control.zoom({ position: "topright" }).addTo(map);
    L.control.scale({ position: "bottomleft", imperial: true }).addTo(map);
    map.attributionControl.setPrefix(false);
    // the wheel scrolls the page until the map has been clicked, and again once the pointer has left it
    map.on("mousedown focus", () => map.scrollWheelZoom.enable());
    map.getContainer().addEventListener("mouseleave", () => map.scrollWheelZoom.disable());

    const usgs = (layer) => L.tileLayer("https://basemap.nationalmap.gov/arcgis/rest/services/" + layer + "/MapServer/tile/{z}/{y}/{x}",
      { maxNativeZoom: 16, maxZoom: 18, attribution: 'Base map: <a href="https://www.usgs.gov/programs/national-geospatial-program/national-map">USGS The National Map</a>' });
    const BASE = { map: usgs("USGSTopo"), photo: usgs("USGSImageryOnly") };
    BASE.map.addTo(map);
    const pane = (name, z) => { const p = map.createPane(name); p.style.zIndex = z; return name; };
    pane("lm-outline", 405); pane("lm-coast", 410); pane("lm-path", 430); pane("lm-dots", 450);
    const labelPane = map.createPane("lm-labels"); labelPane.style.zIndex = 620; labelPane.style.pointerEvents = "none";

    // positions along the shoreline
    const coastAt = (k) => {
      let a = 0, b = COAST.length - 1;
      if (k <= COAST[0][2]) return [COAST[0][0], COAST[0][1]];
      if (k >= COAST[b][2]) return [COAST[b][0], COAST[b][1]];
      while (b - a > 1) { const m = (a + b) >> 1; if (COAST[m][2] <= k) a = m; else b = m; }
      const t = (k - COAST[a][2]) / (COAST[b][2] - COAST[a][2] || 1);
      return [COAST[a][0] + t * (COAST[b][0] - COAST[a][0]), COAST[a][1] + t * (COAST[b][1] - COAST[a][1])];
    };
    const coastBetween = (k0, k1) => {
      const a = Math.min(k0, k1), b = Math.max(k0, k1);
      return [coastAt(a)].concat(COAST.filter((c) => c[2] > a && c[2] < b).map((c) => [c[0], c[1]]), [coastAt(b)]);
    };

    // the coast: grey where nothing was sampled, thin in the unit's colour, thick where a subunit's lagoons lie
    const coastLines = [], thin = (l) => { coastLines.push([l, l.options.weight, l.options.opacity]); return l; };
    const coastOpt = { pane: "lm-coast", interactive: false, lineCap: "round", lineJoin: "round" };
    const k0 = LG[0].km, k1 = LG[LG.length - 1].km;
    L.polyline(coastBetween(k0 - 25, k1 + 40), { ...coastOpt, color: "#ffffff", weight: 4, opacity: 0.8 }).addTo(map);
    L.polyline(coastBetween(k0 - 25, k1 + 40), { ...coastOpt, color: "#5b6570", weight: 1.6, opacity: 0.9, dashArray: "1 5" }).addTo(map);
    U.forEach((u, i) => {
      const A = inUnit[i], line = coastBetween(A[0].km, A[A.length - 1].km);
      thin(L.polyline(line, { ...coastOpt, color: "#ffffff", weight: 6, opacity: 0.85 }).addTo(map));
      thin(L.polyline(line, { ...coastOpt, color: u.c, weight: 3, opacity: 1 }).addTo(map));
    });
    SB.forEach((s, i) => {
      const A = inSub[i];
      if (A.length < 2) return;
      const line = coastBetween(A[0].km, A[A.length - 1].km);
      thin(L.polyline(line, { ...coastOpt, color: U[s.u].c, weight: 8, opacity: 0.95 }).addTo(map));
      L.polyline(line, { pane: "lm-coast", weight: 18, opacity: 0, interactive: true }).addTo(map)
        .on("click", () => select("sub", i)).bindTooltip(`<b>${s.id}</b> ${esc(s.where)}`, { sticky: true, className: "lm-tip" });
    });

    // lagoons, the largest underneath
    const dots = [];
    LG.slice().sort((a, b) => radius(b) - radius(a)).forEach((x) => {
      const none = area(x) == null;
      dots[x.i] = L.circleMarker([x.lat, x.lon], {
        pane: "lm-dots", radius: radius(x), color: "#14181c", weight: 1.2, opacity: 0.95,
        fillColor: none ? "#ffffff" : U[x.u].c, fillOpacity: 0.95, dashArray: x.ok ? null : "2 2.5"
      }).addTo(map).on("click", (e) => { L.DomEvent.stopPropagation(e); select("lagoon", x.i); })
        .on("mouseover", () => hover(x.i)).on("mouseout", () => hover(-1))
        .bindTooltip(() => tip(x), { direction: "top", offset: [0, -6], className: "lm-tip", opacity: 1 });
    });
    const tip = (x) => {
      const o = selected(), a = area(x);
      return `<b>${esc(x.n)}</b> ${SB[x.s].id}` + (o && o !== x ? `<br>${km(dist(o, x))} km from ${esc(o.n)}` : a == null ? "" : `<br>${hect(a)} ha`);
    };
    const ring = [["#ffffff", 7], ["#14181c", 3]].map(([color, weight]) =>
      L.circleMarker([0, 0], { pane: "lm-dots", radius: 12, color, weight, fill: false, interactive: false }));

    // lagoon shapes, fetched the first time the map is close enough to show them
    let shapes = null, shapesAsked = false;
    const SHAPE_ZOOM = 11;
    let close = false;
    const drawDots = () => {
      const z = map.getZoom();
      if ((z >= 12) !== close) { close = z >= 12; coastLines.forEach(([l, w, o]) => l.setStyle({ weight: close ? w * 0.45 : w, opacity: close ? o * 0.6 : o })); }
      const f = z < 7 ? 0.5 : z < 8 ? 0.65 : z < 9 ? 0.8 : 1;
      if (f === scale) return;
      scale = f; LG.forEach((x) => dots[x.i].setRadius(radius(x)));
      const x = selected(); if (x) ring.forEach((r) => r.setRadius(radius(x) + 5));
    };
    const drawShapes = () => {
      if (map.getZoom() < SHAPE_ZOOM) { if (shapes) shapes.remove(); return; }
      if (shapes) { shapes.addTo(map); return; }
      if (shapesAsked) return;
      shapesAsked = true;
      load("LAGOON_OUTLINES", "outlines.json").then((O) => {
        shapes = L.layerGroup();
        LG.forEach((x) => {
          const o = O[x.id];
          if (!o) return;
          const opt = { pane: "lm-outline", interactive: false, color: U[x.u].c };
          if (o.e) L.polygon(o.e, { ...opt, weight: 1.6, dashArray: "4 3", fillColor: U[x.u].c, fillOpacity: 0.12 }).addTo(shapes);
          if (o.w) L.polygon(o.w, { ...opt, weight: 1.6, color: "#0b5c9e", fillColor: "#2f8fdd", fillOpacity: 0.4 }).addTo(shapes);
        });
        drawShapes();
      }).catch((e) => { shapesAsked = false; console.error(e); });
    };

    // ---- the path between two lagoons -----------------------------------------------------------------------------------
    const path = L.layerGroup().addTo(map);
    const other = () => S.hover >= 0 && S.hover !== S.i ? LG[S.hover] : S.pin >= 0 ? LG[S.pin] : null;
    const drawPath = () => {
      path.clearLayers();
      const a = selected(), b = a && other(), cap = $(".lm-pair");
      if (!a || !b) { cap.hidden = true; return; }
      const line = coastBetween(a.km, b.km), o = { pane: "lm-path", interactive: false, lineCap: "round", lineJoin: "round" };
      L.polyline(line, { ...o, color: "#ffffff", weight: 9, opacity: 0.9 }).addTo(path);
      L.polyline(line, { ...o, color: "#14181c", weight: 4 }).addTo(path);
      [a, b].forEach((x) => L.polyline([[x.lat, x.lon], [x.slat, x.slon]], { ...o, color: "#14181c", weight: 2, dashArray: "2 4" }).addTo(path));
      cap.hidden = false;
      cap.innerHTML = `<span><b>${esc(a.n)}</b> to <b>${esc(b.n)}</b></span><span><strong>${km(dist(a, b))} km</strong> along the coast</span><span>${km(straight(a, b))} km in a straight line</span>`;
    };
    const hover = (i) => {
      if (S.hover === i) return;
      S.hover = i; drawPath(); drawLabels(); markStrip();
      root.querySelectorAll(".lm-row.is-hover").forEach((r) => r.classList.remove("is-hover"));
      const r = i >= 0 && root.querySelector(`.lm-row[data-lagoon="${i}"]`);
      if (r) r.classList.add("is-hover");
    };

    // ---- labels: units and subunits stand offshore, lagoon names go where there is room -------------------------------------
    const svgNS = "http://www.w3.org/2000/svg";
    const leaders = document.createElementNS(svgNS, "svg"); leaders.setAttribute("class", "lm-leaders"); labelPane.appendChild(leaders);
    const makeLabel = (cls, html, onClick) => {
      const e = document.createElement(onClick ? "button" : "div");
      e.className = "lm-label " + cls; e.innerHTML = html;
      if (onClick) { e.type = "button"; e.tabIndex = -1; L.DomEvent.disableClickPropagation(e); e.addEventListener("click", onClick); }
      labelPane.appendChild(e); return e;
    };
    const unitLabels = U.map((u, i) => makeLabel("lm-label-unit", `<b style="border-color:${u.c}">${esc(u.n)}</b><span>${km(span(inUnit[i]))} km of coast</span>`, () => select("unit", i)));
    const subLabels = SB.map((s, i) => makeLabel("lm-label-sub", `<i style="background:${U[s.u].c}"></i>${s.id}`, () => select("sub", i)));
    const nameLabels = LG.map((x) => makeLabel("lm-label-name", esc(x.n)));
    const sizes = new Map();
    const sizeOf = (e) => { let s = sizes.get(e); if (!s || !s.w) { s = { w: e.offsetWidth, h: e.offsetHeight }; sizes.set(e, s); } return s; };
    const hit = (a, b, m) => a.x0 - m < b.x1 && b.x0 - m < a.x1 && a.y0 - m < b.y1 && b.y0 - m < a.y1;
    const boxAt = (c, s) => ({ x0: c.x - s.w / 2, x1: c.x + s.w / 2, y0: c.y - s.h / 2, y1: c.y + s.h / 2 });

    const SHORE = []; inUnit.forEach((A) => { for (let k = A[0].km; k <= A[A.length - 1].km; k += 4) SHORE.push(k); });
    const bySpan = U.map((_, i) => i).sort((a, b) => span(inUnit[a]) - span(inUnit[b]));       // the short units have the least room
    function drawLabels() {
      const wide = map.getZoom() < 8;
      if (labelPane.classList.contains("is-far") !== wide) { labelPane.classList.toggle("is-far", wide); unitLabels.forEach((e) => sizes.delete(e)); }
      const z = map.getZoom(), size = map.getSize(), o = map.containerPointToLayerPoint([0, 0]);
      const view = { x0: o.x + 4, y0: o.y + 4, x1: o.x + size.x - 4, y1: o.y + size.y - 4 };
      const pt = (ll) => map.latLngToLayerPoint(ll);
      const inside = (p, m) => p.x > view.x0 - m && p.x < view.x1 + m && p.y > view.y0 - m && p.y < view.y1 + m;
      const put = (e, c) => { const s = sizeOf(e); e.style.transform = `translate(${Math.round(c.x - s.w / 2)}px,${Math.round(c.y - s.h / 2)}px)`; e.classList.add("is-on"); };
      let lines = "";
      const kmPerPx = 40075 * Math.cos(37.5 * rad) / (256 * 2 ** z);
      // where along the visible part of its coast a group's label belongs, and which way the sea is there
      const anchor = (A) => {
        const a = A[0].km, b = A[A.length - 1].km, seen = [];
        for (let j = 0; j <= 40; j++) { const p = pt(coastAt(a + (b - a) * j / 40)); if (inside(p, -8)) seen.push(a + (b - a) * j / 40); }
        if (!seen.length) return null;
        const k = seen[seen.length >> 1], w = Math.max(12, 40 * kmPerPx), p = pt(coastAt(k)), q0 = pt(coastAt(k - w)), q1 = pt(coastAt(k + w));
        const tx = q1.x - q0.x, ty = q1.y - q0.y, n = Math.hypot(tx, ty) || 1;
        return { p, t: { x: tx / n, y: ty / n }, n: { x: -ty / n, y: tx / n } };
      };
      const away = (a, s, gap) => { const r = gap + Math.abs(a.n.x) * s.w / 2 + Math.abs(a.n.y) * s.h / 2; return { x: a.p.x + a.n.x * r, y: a.p.y + a.n.y * r }; };

      // subunits: start just offshore, then slide along the coast until none overlap
      const at = (x0, y0, x1, y1) => ({ x0: o.x + x0, y0: o.y + y0, x1: o.x + x1, y1: o.y + y1 });
      const placed = [at(size.x - 230, 0, size.x, 48), at(size.x - 54, 0, size.x, 96), at(0, size.y - 58, 112, size.y), at(size.x - 200, size.y - 20, size.x, size.y)], subs = [];      // the map's own buttons
      if (selected() && other()) placed.push(at(0, 0, 350, 100));
      const marks = LG.map((x) => { const p = pt([x.lat, x.lon]), r = radius(x) + 1; return { x, p, r, x0: p.x - r, x1: p.x + r, y0: p.y - r, y1: p.y + r }; });
      const near = marks.filter((m) => inside(m.p, 60));
      SB.forEach((_, i) => {
        subLabels[i].classList.remove("is-on");
        const a = z < 13 && anchor(inSub[i]);
        if (a) { const s = sizeOf(subLabels[i]), base = away(a, s, 26); subs.push({ i, a, s, base, c: { ...base } }); }
      });
      for (let it = 0; it < 160; it++) {
        let moved = false;
        for (let m = 0; m < subs.length; m++) for (let n = m + 1; n < subs.length; n++) {
          const A = subs[m], B = subs[n], dx = B.c.x - A.c.x, dy = B.c.y - A.c.y;
          const ox = (A.s.w + B.s.w) / 2 + 3 - Math.abs(dx), oy = (A.s.h + B.s.h) / 2 + 2 - Math.abs(dy);
          if (ox <= 0 || oy <= 0) continue;
          let tx = A.a.t.x + B.a.t.x, ty = A.a.t.y + B.a.t.y; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
          const step = Math.min(ox / (Math.abs(tx) || 1e-6), oy / (Math.abs(ty) || 1e-6)) / 2 + 0.2;
          A.c.x -= tx * step; A.c.y -= ty * step; B.c.x += tx * step; B.c.y += ty * step; moved = true;
        }
        for (const q of subs) if (near.some((m) => hit(boxAt(q.c, q.s), m, 1))) { q.c.x += q.a.n.x * 3; q.c.y += q.a.n.y * 3; moved = true; }
        if (!moved) break;
      }
      subs.forEach((q) => {
        q.c.x = Math.min(view.x1 - q.s.w / 2, Math.max(view.x0 + q.s.w / 2, q.c.x)); q.c.y = Math.min(view.y1 - q.s.h / 2, Math.max(view.y0 + q.s.h / 2, q.c.y));
        if (hit(boxAt(q.c, q.s), placed[2], 2)) q.c.x = placed[2].x1 + q.s.w / 2 + 4;
        put(subLabels[q.i], q.c); placed.push(boxAt(q.c, q.s));
        lines += `<line x1="${q.a.p.x.toFixed(1)}" y1="${q.a.p.y.toFixed(1)}" x2="${(q.c.x - q.a.n.x * q.s.w * 0.45).toFixed(1)}" y2="${(q.c.y - q.a.n.y * q.s.h * 0.45).toFixed(1)}" stroke="${U[SB[q.i].u].c}"/>`;
      });
      // units: past the subunit labels, as close to their own coast as there is room, never over a lagoon or the coast
      const far = z < 8 ? 300 : 200, shore = SHORE.map((k) => pt(coastAt(k))).filter((q) => inside(q, 0));
      bySpan.forEach((i) => {
        const e = unitLabels[i]; e.classList.remove("is-on");
        const a = z < 13 && !(wide && size.x < 620) && anchor(inUnit[i]);      // on a phone the buttons above name the units
        if (!a) return;
        const s = sizeOf(e); let best = null;
        for (const turn of [0, 20, -20, 40, -40, 60, -60, 85, -85, 180, 155, -155, 130, -130]) {
          const inland = Math.abs(turn) > 90, co = Math.cos(turn * rad), si = Math.sin(turn * rad), n = { x: a.n.x * co - a.n.y * si, y: a.n.x * si + a.n.y * co };
          for (let gap = inland ? 18 : 64; gap < far; gap += 8) {
            const cost = gap + Math.abs(turn) * 0.8 + (inland ? 40 : 0);
            if (best && cost >= best.cost) break;
            const c = away({ p: a.p, n }, s, gap), b = boxAt(c, s);
            if (b.x0 < view.x0 || b.x1 > view.x1 || b.y0 < view.y0 || b.y1 > view.y1 || placed.some((q) => hit(b, q, 5)) || near.some((q) => hit(b, q, 4)) ||
              shore.some((q) => q.x > b.x0 - 5 && q.x < b.x1 + 5 && q.y > b.y0 - 5 && q.y < b.y1 + 5)) continue;
            best = { cost, c, b }; break;
          }
        }
        if (!best) return;
        put(e, best.c); placed.push(best.b);
        const ex = Math.min(best.b.x1, Math.max(best.b.x0, a.p.x)), ey = Math.min(best.b.y1, Math.max(best.b.y0, a.p.y));
        lines += `<line class="is-unit" x1="${a.p.x.toFixed(1)}" y1="${a.p.y.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${U[i].c}"/>`;
      });
      leaders.innerHTML = lines;

      // lagoon names, with the distance from the selected one
      const from = selected(), b = other();
      const first = (x) => x === from ? 0 : x === b ? 1 : from ? 2 + dist(from, x) / 1e4 : 3 - radius(x) / 100;
      marks.slice().sort((p, q) => first(p.x) - first(q.x)).forEach((m) => {
        const e = nameLabels[m.x.i], must = m.x === from || m.x === b;
        const text = esc(m.x.n) + (from && m.x !== from ? ` <em>${km(dist(from, m.x))} km</em>` : "");
        if (e.dataset.text !== text) { e.innerHTML = text; e.dataset.text = text; sizes.delete(e); }
        e.classList.toggle("is-main", must); e.classList.remove("is-on");
        if (!inside(m.p, 0) || (!must && z < 8)) return;
        const s = sizeOf(e), g = m.r + 4, sp = m.x === from ? 7 : 0;
        const spots = [[g + sp + s.w / 2, 0], [-g - sp - s.w / 2, 0], [g + s.w / 2, -s.h * 0.7], [g + s.w / 2, s.h * 0.7], [-g - s.w / 2, -s.h * 0.7], [-g - s.w / 2, s.h * 0.7], [0, -g - sp - s.h / 2], [0, g + sp + s.h / 2]];
        for (let k = 0; k < spots.length; k++) {
          const c = { x: m.p.x + spots[k][0], y: m.p.y + spots[k][1] }, bx = boxAt(c, s);
          const clash = placed.some((q) => hit(bx, q, 2)) || marks.some((q) => q !== m && hit(bx, q, 1)) || bx.x1 > view.x1 || bx.x0 < view.x0;
          if (!clash || (must && k === spots.length - 1)) { const cc = clash ? { x: m.p.x + spots[0][0], y: m.p.y + spots[0][1] } : c; put(e, cc); placed.push(boxAt(cc, s)); return; }
        }
      });
    }
    map.on("zoomstart", () => labelPane.classList.add("is-moving"));
    map.on("zoomend", () => { labelPane.classList.remove("is-moving"); drawDots(); drawShapes(); });
    map.on("moveend resize", drawLabels);

    // ---- moving the map ---------------------------------------------------------------------------------------------------------
    const boundsOf = (A) => L.latLngBounds(A.map((x) => [x.lat, x.lon]));
    const room = () => map.getSize().x < 620 ? 44 : 150;                       // space at sea for the labels
    // Leaflet drops a move asked for while it is still zooming, and starts zooming one frame after it is asked to. So
    // requests are gathered per frame, the latest one wins, and it waits for a zoom under way to end.
    let waiting = null, queued = false;
    const soon = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; if (!waiting || map._animatingZoom) return; const m = waiting; waiting = null; m(); }); } };
    const go = (move) => { waiting = move; soon(); };
    map.on("zoomend", () => { if (waiting) soon(); });
    const fit = (A, max) => go(() => map.fitBounds(boundsOf(A), { paddingTopLeft: [room(), 46], paddingBottomRight: [room() / 2, 60], maxZoom: max || 12, animate: !still }));
    const showAll = (animate) => map.fitBounds(boundsOf(LG), { paddingTopLeft: [room(), 18], paddingBottomRight: [40, 48], animate });
    const wholeCoast = () => go(() => showAll(!still));

    // ---- choosing something -------------------------------------------------------------------------------------------------------
    const slug = () => S.type === "lagoon" ? LG[S.i].id : S.type === "sub" ? SB[S.i].id : S.type === "unit" ? U[S.i].slug : "";
    function select(type, i, how) {
      const same = S.type === type && S.i === i;
      if (!same) { S.pin = -1; S.tab = type === "lagoon" ? (S.type === "lagoon" ? S.tab : "lagoons") : "inside"; }
      S.type = type; S.i = i; S.hover = -1; S.strip = type ? "unit" : "coast";
      const x = selected();
      ring.forEach((r) => { if (x) r.setLatLng([x.lat, x.lon]).setRadius(radius(x) + 5).addTo(map); else r.remove(); });
      if (type === "unit" || type === "sub") fit(members(), type === "sub" ? 13 : 12);
      else if (x && (how === "zoom" || !map.getBounds().pad(-0.06).contains([x.lat, x.lon]))) {
        const o = how === "zoom" ? Math.max(map.getZoom(), area(x) > 100 ? 12 : area(x) > 10 ? 14 : 15) : Math.max(map.getZoom(), 8);
        go(() => map.setView([x.lat, x.lon], o, { animate: !still }));
      } else if (x && (how === "name" || how === "hash") && map.getZoom() < 9) go(() => map.setView([x.lat, x.lon], 9, { animate: !still }));
      else if (!type) wholeCoast();
      if (how !== "hash") { const h = slug(); try { history.replaceState(null, "", h ? "#" + h : location.pathname + location.search); } catch (e) { /* a file opened from disk */ } }
      render();
    }
    const pin = (i) => {
      S.pin = S.pin === i ? -1 : i; S.hover = -1;
      const a = selected(), b = S.pin >= 0 && LG[S.pin];
      if (b && !map.getBounds().contains([b.lat, b.lon])) fit([a, b], 13);
      render(true);
    };

    // ---- the side panel --------------------------------------------------------------------------------------------------------------
    const side = $(".lm-side");
    const fact = (k, v, small) => `<div><dt>${k}</dt><dd>${v}${small ? `<small>${small}</small>` : ""}</dd></div>`;
    const tabs = (list) => `<div class="lm-tabs" role="group" aria-label="What to list">${list.map(([id, label]) => `<button type="button" data-tab="${id}" aria-pressed="${S.tab === id}">${label}</button>`).join("")}</div>`;
    const sorter = `<div class="lm-sort" role="group" aria-label="Order"><button type="button" data-sort="near">Nearest first</button><button type="button" data-sort="coast">North to south</button></div>`;
    const ordered = (rows) => S.sort === "near" ? rows.slice().sort((a, b) => a.d - b.d) : rows;

    const lagoonFacts = (x) => {
      const gap = x.ha != null && x.plan && (x.ha > 3 * x.plan[1] || x.ha < x.plan[0] / 3);
      const map_ = x.src === "NWI" ? "National Wetlands Inventory" : "West Coast estuary map";
      const lines = [];
      if (x.ha != null) lines.push(`<b>${hect(x.ha)} ha</b> of open water${x.ext && x.ext > x.ha * 1.05 ? `, ${hect(x.ext)} ha with its marsh` : ""}<small>${map_}</small>`);
      if (x.plan) lines.push(`${x.ha == null ? `<b>${planText(x.plan)}</b>` : planText(x.plan)} of goby habitat<small>2005 recovery plan${gap ? "; more than threefold from the mapped figure, so the size is uncertain" : ""}</small>`);
      if (!lines.length) lines.push("None on file");
      const note = [x.note && esc(x.note), x.tkm != null && `Our earlier distance table had this lagoon ${x.away} km from where it is; the distances here start from the lagoon itself.`].filter(Boolean);
      return `<dl class="lm-facts"><div><dt>Size</dt>${lines.map((t) => `<dd>${t}</dd>`).join("")}</div></dl>` + (note.length ? `<p class="lm-note">${note.join(" ")}</p>` : "");
    };

    const lagoonRows = (o) => ordered(LG.filter((x) => x !== o).map((x) => ({ x, d: dist(o, x) }))).map(({ x, d }) =>
      `<li><button type="button" class="lm-row${S.pin === x.i ? " is-pin" : ""}" data-lagoon="${x.i}" aria-pressed="${S.pin === x.i}">${dot(x.u)}<span class="lm-name">${esc(x.n)}</span><span class="lm-code">${SB[x.s].id}</span><span class="lm-km">${km(d)}</span><span class="lm-km lm-soft">${km(straight(o, x))}</span></button></li>`).join("");
    const groupRows = (from, groups, kind, mine) => ordered(groups.map((A, i) => ({ i, A, r: between(from, A) })).filter((g) => g.r && !(from.length > 1 && g.i === mine) && !(from.length === 1 && S.type !== "lagoon" && g.i === mine)).map((g) => ({ ...g, d: g.r.mean }))).map((g) => {
      const u = kind === "sub" ? SB[g.i].u : g.i, name = kind === "sub" ? SB[g.i].id : U[g.i].n;
      const near = S.type === "lagoon" ? g.r.near.b.n : `${g.r.near.a.n} to ${g.r.near.b.n}`;
      return `<li><button type="button" class="lm-row lm-row-group${g.i === mine ? " is-own" : ""}" data-${kind}="${g.i}">${dot(u)}<span class="lm-name">${esc(name)}${g.i === mine ? " <small>its own</small>" : ""}<small>${kind === "sub" ? esc(SB[g.i].where) : many(g.A.length, "lagoon")}</small></span><span class="lm-km">${km(g.r.mean)}</span><span class="lm-km lm-soft" title="${esc(near)}">${km(g.r.near.d)}</span></button></li>`;
    }).join("");
    const head = (a, b, c, cls) => `<div class="lm-cols ${cls || ""}" aria-hidden="true"><span>${a}</span><span>${b}</span><span>${c}</span></div>`;

    const insideRows = (A) => A.map((x, j) => {
      const a = area(x), last = j === A.length - 1;
      return `<li><button type="button" class="lm-row" data-lagoon="${x.i}" data-choose="1">${dot(x.u)}<span class="lm-name">${esc(x.n)}</span><span class="lm-code">${SB[x.s].id}</span><span class="lm-km">${km(x.km - A[0].km)}</span><span class="lm-km lm-soft">${a == null ? "" : hect(a) + " ha"}</span></button>${last ? "" : `<div class="lm-gap">${km(dist(x, A[j + 1]))} km</div>`}</li>`;
    }).join("");

    function panel() {
      const x = selected();
      if (x) {
        const list = S.tab === "subs" ? head("Subunit", "average km", "nearest km") + `<ul class="lm-list">${groupRows([x], inSub, "sub", x.s)}</ul>`
          : S.tab === "units" ? head("Unit", "average km", "nearest km") + `<ul class="lm-list">${groupRows([x], inUnit, "unit", x.u)}</ul>`
          : head("Lagoon", "km along coast", "km straight") + `<ul class="lm-list">${lagoonRows(x)}</ul>`;
        return `<header class="lm-head"><h3>${esc(x.n)}</h3><button type="button" class="lm-x" data-clear aria-label="Clear the selection">&times;</button>
          <p>${esc(x.kind[0].toUpperCase() + x.kind.slice(1))}</p>
          <p>${dot(x.u)}<button type="button" class="lm-link" data-unit="${x.u}">${esc(U[x.u].n)}</button>, subunit <button type="button" class="lm-link" data-sub="${x.s}">${SB[x.s].id}</button><button type="button" class="lm-zoom" data-zoom>Zoom to it</button></p></header>
          ${lagoonFacts(x)}<h4>Distance from ${esc(x.n)}</h4>${tabs([["lagoons", `${LG.length - 1} lagoons`], ["subs", `${SB.length} subunits`], ["units", `${U.length} units`]])}${sorter}${list}`;
      }
      if (S.type) {
        const isSub = S.type === "sub", A = members(), g = isSub ? SB[S.i] : U[S.i], u = unitOf();
        const known = A.filter((y) => area(y) != null).sort((a, b) => area(b) - area(a));
        const title = isSub ? g.id : U[S.i].n;
        const list = S.tab === "groups" ? sorter + head(isSub ? "Subunit" : "Unit", "average km", "nearest km") + `<ul class="lm-list">${groupRows(A, isSub ? inSub : inUnit, isSub ? "sub" : "unit", S.i)}</ul>`
          : head("Lagoon, north to south", "km from first", "size") + `<ul class="lm-list lm-inside">${insideRows(A)}</ul>`;
        return `<header class="lm-head"><h3>${esc(title)}</h3><button type="button" class="lm-x" data-clear aria-label="Clear the selection">&times;</button>
          <p>${dot(u)}${isSub ? `<button type="button" class="lm-link" data-unit="${u}">${esc(U[u].n)}</button>, ` : ""}${esc(g.where)}</p></header>
          <dl class="lm-facts">${fact("Coast, first to last lagoon", A.length > 1 ? km(span(A)) + " km" : "One lagoon only")}${fact("Lagoons sampled", String(A.length), isSub ? "" : "in " + many(SB.filter((s) => s.u === S.i).length, "subunit"))}
          ${known.length ? fact(known.length > 1 ? "Size, smallest to largest" : "Size", known.length > 1 ? `${hect(area(known[known.length - 1]))} to ${hect(area(known[0]))} ha` : hect(area(known[0])) + " ha") : ""}</dl>
          ${tabs([["inside", "Along its coast"], ["groups", isSub ? "To other subunits" : "To other units"]])}${list}`;
      }
      return `<header class="lm-head"><h3>Units and subunits</h3><p>Click a lagoon on the map to list its distance to all the others. Click a unit or subunit to see the coast inside it.</p></header>
        ${head("North to south", "km of coast", "lagoons", "is-tree")}<ul class="lm-list lm-tree">${U.map((u, i) => `<li><button type="button" class="lm-row lm-row-unit" data-unit="${i}">${dot(i)}<span class="lm-name">${esc(u.n)}</span><span class="lm-km">${km(span(inUnit[i]))}</span><span class="lm-km lm-soft">${inUnit[i].length}</span></button>
        <ul>${SB.map((s, j) => s.u !== i ? "" : `<li><button type="button" class="lm-row lm-row-sub" data-sub="${j}"><span class="lm-code">${s.id}</span><span class="lm-name"><small>${esc(s.where)}</small></span><span class="lm-km">${inSub[j].length > 1 ? km(span(inSub[j])) : "&ndash;"}</span><span class="lm-km lm-soft">${inSub[j].length}</span></button></li>`).join("")}</ul></li>`).join("")}</ul>`;
    }

    side.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      const d = b.dataset;
      if (d.tab) { S.tab = d.tab; render(true); }
      else if (d.sort) { S.sort = d.sort; render(true); }
      else if ("clear" in d) select(null, -1);
      else if ("zoom" in d) select("lagoon", S.i, "zoom");
      else if (d.sub) select("sub", +d.sub);
      else if (d.unit) select("unit", +d.unit);
      else if (d.lagoon) { if (S.type === "lagoon" && !d.choose) pin(+d.lagoon); else select("lagoon", +d.lagoon); }
    });
    const rowUnder = (e) => { const r = e.target.closest && e.target.closest(".lm-row[data-lagoon]"); return r ? +r.dataset.lagoon : -1; };
    side.addEventListener("mouseover", (e) => hover(rowUnder(e)));
    side.addEventListener("mouseleave", () => hover(-1));
    side.addEventListener("focusin", (e) => { const i = rowUnder(e); if (i >= 0) hover(i); });

    // ---- the coast laid out straight ------------------------------------------------------------------------------------------------------
    const strip = $(".lm-strip-svg"), stripTitle = $(".lm-strip-title"), whole = $("[data-strip='coast']"), one = $("[data-strip='unit']");
    let stripX = null;
    function drawStrip() {
      const u = unitOf(), zoomed = S.strip === "unit" && u >= 0, A = zoomed ? inUnit[u] : LG, from = selected();
      one.disabled = u < 0; whole.setAttribute("aria-pressed", String(!zoomed)); one.setAttribute("aria-pressed", String(zoomed));
      one.textContent = u >= 0 ? U[u].n : "One unit";
      const W = Math.max(860, strip.parentNode.clientWidth), pad = zoomed ? 46 : 40, padR = zoomed ? 122 : 40, H = zoomed ? 236 : 158, y = zoomed ? 146 : 84;
      const a = A[0].km, b = A[A.length - 1].km, X = (k) => pad + (k - a) / (b - a) * (W - pad - padR);
      stripX = X;
      let g = "";
      const text = (tx, ty, s, cls, extra) => `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" class="${cls || ""}" ${extra || ""}>${s}</text>`;
      // axis, counted from the selected lagoon when there is one in view
      const zero = from && from.km >= a - 1e-6 && from.km <= b + 1e-6 ? from.km : a;
      const steps = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200], step = steps.find((s) => (b - a) / s <= W / 78) || 200;
      const ya = H - 26;
      g += `<line class="lm-axis" x1="${X(a)}" x2="${X(b)}" y1="${ya}" y2="${ya}"/>`;
      for (let k = Math.ceil((a - zero) / step - 1e-9) * step; zero + k <= b + 1e-6; k += step) {
        const v = Math.abs(+k.toFixed(2));
        g += `<line class="lm-axis" x1="${X(zero + k)}" x2="${X(zero + k)}" y1="${ya}" y2="${ya + 5}"/>` + text(X(zero + k), ya + 18, v === 0 ? "0 km" : v.toLocaleString("en-US"), "lm-tick", 'text-anchor="middle"');
      }
      g += `<line class="lm-line" x1="${X(a)}" x2="${X(b)}" y1="${y}" y2="${y}"/>`;
      if (!zoomed) {
        U.forEach((un, i) => {
          const B = inUnit[i], x0 = X(B[0].km), x1 = X(B[B.length - 1].km), mid = (x0 + x1) / 2;
          g += `<g class="lm-hit" data-unit="${i}"><rect x="${x0 - 3}" y="14" width="${x1 - x0 + 6}" height="${y + 4}" fill="transparent"/><line x1="${x0}" x2="${x1}" y1="${y}" y2="${y}" stroke="${un.c}" stroke-width="5" stroke-linecap="round"/>` +
            text(mid, 26, esc(un.n), "lm-strip-unit", 'text-anchor="middle"') + text(mid, 42, km(span(B)) + " km", "lm-strip-km", 'text-anchor="middle"') + "</g>";
          if (i < U.length - 1) { const x2 = X(inUnit[i + 1][0].km), d = dist(B[B.length - 1], inUnit[i + 1][0]); if (x2 - x1 > 20) g += text((x1 + x2) / 2, y + 30, km(d), "lm-strip-gap", 'text-anchor="middle"'); }
        });
      } else {
        const mine = SB.map((s, i) => i).filter((i) => SB[i].u === u), mid = mine.map((i) => (X(inSub[i][0].km) + X(inSub[i][inSub[i].length - 1].km)) / 2);
        for (let it = 0; it < 300; it++) {
          let moved = false;
          for (let j = 1; j < mid.length; j++) { const o = 50 - (mid[j] - mid[j - 1]); if (o > 0.05) { mid[j - 1] -= o / 2; mid[j] += o / 2; moved = true; } }
          if (!moved) break;
        }
        SB.forEach((s, i) => {
          if (s.u !== u) return;
          const B = inSub[i], x0 = X(B[0].km), x1 = X(B[B.length - 1].km), yb = y + 40, xm = mid[mine.indexOf(i)];
          g += `<g class="lm-hit" data-sub="${i}"><rect x="${x0 - 8}" y="${yb - 12}" width="${x1 - x0 + 16}" height="32" fill="transparent"/>` +
            (B.length > 1 ? `<path d="M${x0} ${yb - 7}V${yb}H${x1}V${yb - 7}" fill="none" stroke="${U[u].c}" stroke-width="2"/>` : `<path d="M${x0} ${yb - 7}V${yb}" stroke="${U[u].c}" stroke-width="2"/>`) +
            text(xm, yb + 14, s.id + (B.length > 1 && x1 - x0 > 90 ? ` <tspan class="lm-strip-km">${km(span(B))} km</tspan>` : ""), "lm-strip-sub", 'text-anchor="middle"') + "</g>";
        });
        g += `<line x1="${X(a)}" x2="${X(b)}" y1="${y}" y2="${y}" stroke="${U[u].c}" stroke-width="5" stroke-linecap="round"/>`;
        // names stand at an angle; spread them just enough that none collide
        const gapPx = 22, xs = A.map((x) => X(x.km)), at = xs.slice();
        for (let it = 0; it < 400; it++) {
          let moved = false;
          for (let j = 1; j < at.length; j++) { const o = gapPx - (at[j] - at[j - 1]); if (o > 0.05) { at[j - 1] -= o / 2; at[j] += o / 2; moved = true; } }
          if (at[0] < 14) { at[0] = 14; }
          if (at[at.length - 1] > W - 108) { at[at.length - 1] = W - 108; }
          if (!moved) break;
        }
        A.forEach((x, j) => {
          g += `<path class="lm-lead" d="M${xs[j].toFixed(1)} ${y - 8}L${at[j].toFixed(1)} ${y - 26}"/><text class="lm-strip-name" data-lagoon="${x.i}" transform="translate(${(at[j] + 2).toFixed(1)},${y - 29}) rotate(-38)">${esc(x.n)}</text>`;
          if (j < A.length - 1 && xs[j + 1] - xs[j] > 30) g += text((xs[j] + xs[j + 1]) / 2, y + 20, km(dist(x, A[j + 1])), "lm-strip-gap", 'text-anchor="middle"');
        });
      }
      g += '<path class="lm-strip-path"/>';
      A.slice().sort((p, q) => radius(q) - radius(p)).forEach((x) => {
        const r = zoomed ? Math.max(4.5, Math.min(8, radius(x) / scale * 0.8)) : 3.6;
        g += `<circle class="lm-strip-dot" data-lagoon="${x.i}" cx="${X(x.km).toFixed(1)}" cy="${y}" r="${r}" fill="${U[x.u].c}"><title>${esc(x.n)}</title></circle>`;
      });
      strip.setAttribute("viewBox", `0 0 ${W} ${H}`); strip.setAttribute("width", W); strip.setAttribute("height", H); strip.innerHTML = g; strip.dataset.y = y;
      stripTitle.innerHTML = zoomed ? `The coast of ${esc(U[u].n)}, laid out straight<small>${from ? "Kilometres along the coast from " + esc(from.n) : "Kilometres along the coast from " + esc(A[0].n)}. Numbers under the line are the gaps between neighbours.</small>`
        : `The whole coast, laid out straight<small>${from ? "Kilometres along the coast from " + esc(from.n) : "Kilometres along the coast from " + esc(A[0].n)}. Numbers under the line are the unsampled gaps between units.</small>`;
      markStrip();
    }
    function markStrip() {
      if (!stripX) return;
      const a = selected(), b = other(), p = strip.querySelector(".lm-strip-path"), y = strip.dataset.y;
      strip.querySelectorAll("[data-lagoon]").forEach((e) => { const i = +e.dataset.lagoon; e.classList.toggle("is-from", !!a && i === a.i); e.classList.toggle("is-to", !!b && i === b.i); });
      if (p) p.setAttribute("d", a && b ? `M${Math.max(-20, stripX(a.km)).toFixed(1)} ${y}H${stripX(b.km).toFixed(1)}` : "");
    }
    strip.addEventListener("click", (e) => {
      const c = e.target.closest("[data-lagoon]"), g = e.target.closest("[data-unit],[data-sub]");
      if (c) select("lagoon", +c.dataset.lagoon); else if (g && g.dataset.sub) select("sub", +g.dataset.sub); else if (g) select("unit", +g.dataset.unit);
    });
    strip.addEventListener("mouseover", (e) => { const c = e.target.closest("[data-lagoon]"); hover(c ? +c.dataset.lagoon : -1); });
    strip.addEventListener("mouseleave", () => hover(-1));
    whole.addEventListener("click", () => { S.strip = "coast"; drawStrip(); });
    one.addEventListener("click", () => { S.strip = "unit"; drawStrip(); });

    // ---- toolbar ------------------------------------------------------------------------------------------------------------------------------
    const chips = $(".lm-chips");
    chips.innerHTML = `<button type="button" data-u="-1">Whole coast</button>` + U.map((u, i) => `<button type="button" data-u="${i}">${dot(i)}${esc(u.n)}</button>`).join("");
    chips.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; const i = +b.dataset.u; if (i < 0) { if (S.type === "lagoon") { wholeCoast(); S.strip = "coast"; drawStrip(); } else select(null, -1); } else select("unit", i); });
    const pick = $(".lm-pick");
    pick.innerHTML = `<option value="">Find a lagoon&hellip;</option>` + U.map((u, i) => `<optgroup label="${esc(u.n)}">${inUnit[i].map((x) => `<option value="${x.i}">${esc(x.n)}</option>`).join("")}</optgroup>`).join("");
    pick.addEventListener("change", () => { if (pick.value !== "") select("lagoon", +pick.value, "name"); });
    root.querySelectorAll("[data-base]").forEach((b) => b.addEventListener("click", () => {
      Object.values(BASE).forEach((l) => l.remove()); BASE[b.dataset.base].addTo(map);
      root.querySelectorAll("[data-base]").forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    }));
    $(".lm-key").innerHTML = `<b>Size of the lagoon</b>` + ["under 0.5 ha", "0.5 to 2", "2 to 10", "10 to 50", "over 50 ha"].map((t, i) => `<span><i style="width:${2 * RADII[i]}px;height:${2 * RADII[i]}px"></i>${t}</span>`).join("") +
      `<span><i class="is-none"></i>none on file</span>`;

    function render(keepScroll) {
      const top = side.scrollTop;
      side.innerHTML = panel(); side.scrollTop = keepScroll ? top : 0;
      side.querySelectorAll("[data-sort]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.sort === S.sort)));
      const u = unitOf();
      chips.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.u === u)));
      pick.value = S.type === "lagoon" ? String(S.i) : "";
      drawPath(); drawLabels(); drawStrip();
    }
    const fromHash = () => {
      const h = decodeURIComponent(location.hash.slice(1)); if (!h) return false;
      const i = LG.findIndex((x) => x.id === h), s = SB.findIndex((x) => x.id.toLowerCase() === h.toLowerCase()), u = U.findIndex((x) => x.slug === h);
      if (i >= 0) { select("lagoon", i, "hash"); return true; }
      if (s >= 0) { select("sub", s, "hash"); return true; }
      if (u >= 0) { select("unit", u, "hash"); return true; }
      return false;
    };
    showAll(false);
    if (!fromHash()) render();
    window.addEventListener("hashchange", fromHash);
    let t = 0; window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(() => { map.invalidateSize(); drawStrip(); drawLabels(); }, 120); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { sizes.clear(); drawLabels(); });
    root.classList.add("is-ready");
    window.LAGOON_MAP = { data: D, dist, straight, between, inSub, inUnit, select, map, state: S };        // for the checks in the goby project
  }
})();
