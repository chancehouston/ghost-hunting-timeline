/* Globe view for the ghost hunting timeline. Draft, 2026-12-22.
   A stylized dot globe drawn on a canvas, no libraries. Drag to spin, pinch or use the buttons to zoom,
   tap a place to list what happened there. Data comes from places.js (PLACES, LAND, WATER).
   index.html calls Globe.init({...}) and then .show() / .refresh(). */
(function () {
  var RAD = Math.PI / 180;

  function inPoly(lon, lat, poly) {
    var inside = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function isLand(lon, lat) {
    var k, land = false;
    for (k = 0; k < window.LAND.length; k++) if (inPoly(lon, lat, window.LAND[k])) { land = true; break; }
    if (land) for (k = 0; k < window.WATER.length; k++) if (inPoly(lon, lat, window.WATER[k])) return false;
    return land;
  }
  /* an even scatter of dots over the sphere; keep the ones on land */
  function landDots(step) {
    var out = [];
    for (var lat = -88; lat <= 88; lat += step) {
      var n = Math.max(1, Math.round(360 * Math.cos(lat * RAD) / step));
      for (var i = 0; i < n; i++) {
        var lon = -180 + (i + (Math.round(lat / step) % 2 ? 0.5 : 0)) * 360 / n;
        if (isLand(lon, lat)) out.push(unit(lat * RAD, lon * RAD));
      }
    }
    return out;
  }
  function unit(lat, lon) { return [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)]; }

  window.Globe = {
    init: function (o) {
      var cv = o.canvas, ctx = cv.getContext("2d"), card = o.card, stage = cv.parentNode;
      var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      var byTitle = {}; o.data.forEach(function (d) { byTitle[d.t] = d; });
      var places = (window.PLACES || []).map(function (p) {
        return { n: p.n, lat: p.lat * RAD, lon: p.lon * RAD, v: unit(p.lat * RAD, p.lon * RAD),
          all: p.t.map(function (t) { return byTitle[t]; }).filter(Boolean), m: [], c: "#E0A84A", rank: p.rank || 0, score: 0 };
      }).filter(function (p) { return p.all.length; });
      var placed = 0; places.forEach(function (p) { placed += p.all.length; });
      var dots = landDots(2.1);

      /* the grid of latitude and longitude lines, as runs of unit vectors */
      var grid = [], a, b, run;
      for (a = -60; a <= 60; a += 30) { run = []; for (b = -180; b <= 180; b += 4) run.push(unit(a * RAD, b * RAD)); grid.push(run); }
      for (b = -180; b < 180; b += 30) { run = []; for (a = -80; a <= 80; a += 4) run.push(unit(a * RAD, b * RAD)); grid.push(run); }

      var W = 0, H = 0, dpr = 1, lon0 = -40 * RAD, lat0 = 26 * RAD, zoom = 1, sel = null, raf = 0, hits = [], tucked = 0;
      var sl, cl, sp, cp;
      function setTrig() { sl = Math.sin(lon0); cl = Math.cos(lon0); sp = Math.sin(lat0); cp = Math.cos(lat0); }
      /* rotate a unit vector so the view centre faces the reader; returns x right, y up, z toward the reader */
      function turn(v) {
        var x = v[0] * cl - v[2] * sl, z1 = v[0] * sl + v[2] * cl;
        return [x, v[1] * cp - z1 * sp, v[1] * sp + z1 * cp];
      }
      function radius() { return (Math.min(W, H) / 2 - 12) * zoom; }

      function draw() {
        raf = 0;
        if (!W) return;
        setTrig();
        var R = radius(), cx = W / 2, cy = H / 2, i, j, q;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);

        var g = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.05, cx, cy, R);
        g.addColorStop(0, "#2B2A35"); g.addColorStop(1, "#19181F");
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.2832); ctx.fillStyle = g; ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = "rgba(224,168,74,.35)"; ctx.stroke();

        ctx.strokeStyle = "rgba(242,236,225,.07)"; ctx.lineWidth = 1;
        for (i = 0; i < grid.length; i++) {
          var pen = false; ctx.beginPath();
          for (j = 0; j < grid[i].length; j++) {
            q = turn(grid[i][j]);
            if (q[2] > 0) { if (pen) ctx.lineTo(cx + R * q[0], cy - R * q[1]); else ctx.moveTo(cx + R * q[0], cy - R * q[1]); pen = true; } else pen = false;
          }
          ctx.stroke();
        }

        var dr = Math.max(1.1, Math.min(4.2, R * 0.0105)); /* dots stop growing when you zoom in, so the land recedes behind the marks */
        for (i = 0; i < dots.length; i++) {
          q = turn(dots[i]);
          if (q[2] <= 0.02) continue;
          var x = cx + R * q[0], y = cy - R * q[1];
          if (x < -4 || y < -4 || x > W + 4 || y > H + 4) continue;
          ctx.globalAlpha = 0.14 + 0.26 * q[2];
          ctx.beginPath(); ctx.arc(x, y, dr * (0.55 + 0.45 * q[2]), 0, 6.2832); ctx.fillStyle = "#A39B8B"; ctx.fill();
        }
        ctx.globalAlpha = 1;

        hits = [];
        for (i = 0; i < places.length; i++) {
          var p = places[i];
          if (!p.m.length) continue;
          q = turn(p.v);
          if (q[2] <= 0.06) continue;
          hits.push({ p: p, x: cx + R * q[0], y: cy - R * q[1], z: q[2], r: (3 + 1.7 * Math.sqrt(p.m.length)) * Math.pow(zoom, 0.25) });
        }
        /* Crowded areas: the highest-ranked place claims its patch of screen and lower-ranked neighbours
           shrink to a faint speck until you zoom in far enough to give them room. */
        hits.sort(function (m, n) { return n.p.score - m.p.score; });
        var kept = [], h;
        for (i = 0; i < hits.length; i++) {
          h = hits[i];
          var room = true;
          if (h.p !== sel) for (j = 0; j < kept.length; j++) {
            var ddx = h.x - kept[j].x, ddy = h.y - kept[j].y, need2 = h.r + kept[j].r + 7;
            if (ddx * ddx + ddy * ddy < need2 * need2) { room = false; break; }
          }
          if (room) kept.push(h);
          else { ctx.globalAlpha = 0.5 * h.z; ctx.beginPath(); ctx.arc(h.x, h.y, 1.6, 0, 6.2832); ctx.fillStyle = h.p.c; ctx.fill(); }
        }
        tucked = hits.length - kept.length;
        hits = kept;
        for (i = hits.length - 1; i >= 0; i--) {
          h = hits[i];
          ctx.globalAlpha = 0.45 + 0.55 * h.z;
          ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, 6.2832);
          ctx.fillStyle = h.p.c; ctx.fill();
          ctx.lineWidth = h.p === sel ? 2.6 : 1.2; ctx.strokeStyle = h.p === sel ? "#F2ECE1" : "#16151B"; ctx.stroke();
        }
        ctx.globalAlpha = 1;

        /* names: the busiest places first, more of them as you zoom in, none overlapping */
        ctx.font = "12.5px 'Public Sans', system-ui, sans-serif"; ctx.textBaseline = "middle";
        var boxes = [], need = 9 / (zoom * zoom);
        for (i = 0; i < hits.length; i++) {
          h = hits[i];
          if (h.p !== sel && (h.p.score < need || h.z < 0.35)) continue;
          var w = ctx.measureText(h.p.n).width, bx = h.x + h.r + 8, by = h.y - 10;
          if (bx + w > W - 8) bx = h.x - h.r - 9 - w;
          var clash = false;
          for (j = 0; j < boxes.length; j++) if (bx < boxes[j][0] + boxes[j][2] + 12 && bx + w + 12 > boxes[j][0] && by < boxes[j][1] + 22 && by + 22 > boxes[j][1]) { clash = true; break; }
          /* a name must not sit on top of another place's mark */
          if (!clash) for (j = 0; j < hits.length; j++) { var o2 = hits[j]; if (o2 !== h && o2.x + o2.r > bx - 4 && o2.x - o2.r < bx + w + 4 && o2.y + o2.r > h.y - 10 && o2.y - o2.r < h.y + 10) { clash = true; break; } }
          if (clash && h.p !== sel) continue;
          boxes.push([bx, by, w]);
          /* a dark plate behind each name keeps it readable over the land dots */
          ctx.fillStyle = "rgba(22,21,27,.86)";
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(bx - 4, h.y - 10, w + 8, 20, 5); else ctx.rect(bx - 4, h.y - 10, w + 8, 20);
          ctx.fill();
          ctx.fillStyle = h.p === sel ? "#FFFFFF" : "#E6DFD2"; ctx.fillText(h.p.n, bx, h.y + 0.5);
        }
      }
      function redraw() { if (!raf) raf = requestAnimationFrame(draw); }

      function size() {
        var r = stage.getBoundingClientRect();
        if (!r.width) return;
        W = r.width; H = r.height; dpr = Math.min(window.devicePixelRatio || 1, 2);
        cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
        redraw();
      }
      if (window.ResizeObserver) new ResizeObserver(size).observe(stage); else window.addEventListener("resize", size);

      function clamp() { lat0 = Math.max(-80 * RAD, Math.min(80 * RAD, lat0)); zoom = Math.max(1, Math.min(9, zoom)); }
      function zoomBy(f) { zoom *= f; clamp(); redraw(); }

      /* ---------- the panel beside the globe ---------- */
      function renderCard() {
        if (!sel) {
          var shown = 0, spots = 0;
          places.forEach(function (p) { if (p.m.length) { spots++; shown += p.m.length; } });
          var top = places.filter(function (p) { return p.m.length; }).sort(function (m, n) { return n.score - m.score; }).slice(0, 12);
          card.innerHTML = "<h3>Where it happened</h3>" +
            '<p>Drag to spin the globe. Pinch, or use the + and − buttons, to zoom. Tap a mark to see what happened there.</p>' +
            '<p class="hint">' + shown + (shown === 1 ? " entry" : " entries") + " at " + spots + (spots === 1 ? " place" : " places") + ". Where places crowd together, the leading one shows and the rest wait as faint specks until you zoom in. Positions are approximate. " +
            (o.data.length - placed) + " entries have no single place and are only in the list.</p>" +
            (top.length ? '<h4>Leading places</h4><div class="chips">' + top.map(function (p) {
              return '<button class="chip" data-place="' + places.indexOf(p) + '">' + o.esc(p.n) + ' <span class="n">' + p.m.length + "</span></button>"; }).join("") + "</div>" : "");
          return;
        }
        var items = sel.m.slice().sort(function (m, n) { return n.y - m.y; });
        card.innerHTML = '<div class="g-head"><h3>' + o.esc(sel.n) + '</h3><button class="close" data-a="close" aria-label="Close">×</button></div>' +
          '<p class="hint">' + items.length + (items.length === 1 ? " entry" : " entries") + (items.length < sel.all.length ? " shown of " + sel.all.length : "") + ", newest first. Choose one to read it in the list.</p>" +
          '<ol class="g-list">' + items.map(function (d) {
            return '<li><button data-id="' + d.id + '" style="--c:' + o.colour(d) + '"><span class="yr">' + o.esc(o.when(d)) + "</span><span><b>" + o.esc(d.t) + "</b><br>" + o.esc(d.x) + "</span></button></li>"; }).join("") + "</ol>";
        card.scrollTop = 0;
      }
      function pick(p) { sel = p; renderCard(); redraw(); }
      function flyTo(p) {
        var lonA = lon0, latA = lat0, zA = zoom, zB = Math.max(zoom, 2.2), dl = p.lon - lon0, t0 = null;
        dl = Math.atan2(Math.sin(dl), Math.cos(dl));
        if (calm) { lon0 = p.lon; lat0 = p.lat; zoom = zB; clamp(); pick(p); return; }
        pick(p);
        (function stepFly(ts) {
          if (t0 === null) t0 = ts || performance.now();
          var u = Math.min(1, ((ts || t0) - t0) / 650), e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
          lon0 = lonA + dl * e; lat0 = latA + (p.lat - latA) * e; zoom = zA + (zB - zA) * e; clamp(); draw();
          if (u < 1) requestAnimationFrame(stepFly);
        })();
      }
      card.addEventListener("click", function (e) {
        var b = e.target.closest("button"); if (!b) return;
        if (b.dataset.a === "close") pick(null);
        else if (b.dataset.place) flyTo(places[+b.dataset.place]);
        else if (b.dataset.id) o.go(b.dataset.id);
      });

      /* ---------- spinning, pinching, tapping ---------- */
      var ptrs = {}, count = 0, moved = 0, downAt = 0, pinch0 = 0, zoom0 = 1, vx = 0, vy = 0, glide = 0;
      function pos(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
      function gap() { var k = Object.keys(ptrs), m = ptrs[k[0]], n = ptrs[k[1]]; return Math.hypot(m[0] - n[0], m[1] - n[1]); }
      cv.addEventListener("pointerdown", function (e) {
        cv.setPointerCapture(e.pointerId);
        ptrs[e.pointerId] = pos(e); count = Object.keys(ptrs).length;
        cancelAnimationFrame(glide); vx = vy = 0;
        if (count === 1) { moved = 0; downAt = Date.now(); }
        if (count === 2) { pinch0 = gap(); zoom0 = zoom; moved = 99; }
        cv.style.cursor = "grabbing";
      });
      cv.addEventListener("pointermove", function (e) {
        var was = ptrs[e.pointerId]; if (!was) return;
        var now = pos(e), dx = now[0] - was[0], dy = now[1] - was[1];
        ptrs[e.pointerId] = now;
        if (count === 1) {
          moved += Math.abs(dx) + Math.abs(dy);
          var R = radius(); vx = -dx / R; vy = dy / R;
          lon0 += vx; lat0 += vy; clamp(); redraw();
        } else if (count === 2 && pinch0) { zoom = zoom0 * gap() / pinch0; clamp(); redraw(); }
      });
      function up(e) {
        if (!ptrs[e.pointerId]) return;
        var at = ptrs[e.pointerId];
        delete ptrs[e.pointerId]; count = Object.keys(ptrs).length;
        if (count) return;
        cv.style.cursor = "grab";
        if (e.type === "pointerup" && moved < 7 && Date.now() - downAt < 600) {
          var best = null, bd = 24 * 24;
          hits.forEach(function (h) { var dx = h.x - at[0], dy = h.y - at[1], dd = dx * dx + dy * dy - h.r * h.r; if (dd < bd) { bd = dd; best = h.p; } });
          pick(best);
          return;
        }
        if (!calm && (Math.abs(vx) > 0.002 || Math.abs(vy) > 0.002)) {
          (function coast() {
            vx *= 0.93; vy *= 0.93; lon0 += vx; lat0 += vy; clamp(); draw();
            if (Math.abs(vx) > 0.0004 || Math.abs(vy) > 0.0004) glide = requestAnimationFrame(coast);
          })();
        }
      }
      cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
      /* trackpad pinch arrives as a wheel event with ctrl held; a plain wheel still scrolls the page */
      cv.addEventListener("wheel", function (e) { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomBy(Math.exp(-e.deltaY * 0.012)); }, { passive: false });
      cv.addEventListener("dblclick", function () { zoomBy(1.6); });
      cv.addEventListener("keydown", function (e) {
        var s = 8 * RAD / zoom, k = e.key;
        if (k === "ArrowLeft") lon0 -= s; else if (k === "ArrowRight") lon0 += s; else if (k === "ArrowUp") lat0 += s; else if (k === "ArrowDown") lat0 -= s;
        else if (k === "+" || k === "=") zoom *= 1.3; else if (k === "-") zoom /= 1.3; else return;
        e.preventDefault(); clamp(); redraw();
      });
      o.zoomIn.addEventListener("click", function () { zoomBy(1.5); });
      o.zoomOut.addEventListener("click", function () { zoomBy(1 / 1.5); });
      o.reset.addEventListener("click", function () { lon0 = -40 * RAD; lat0 = 26 * RAD; zoom = 1; pick(null); });

      function refresh() {
        places.forEach(function (p) {
          p.m = p.all.filter(o.match);
          var tally = {}, best = 0;
          /* rank: one point an entry, two more for a turning point, a little for Arizona, plus any rank set by hand in places.js */
          p.score = p.rank;
          p.m.forEach(function (d) {
            tally[d.s] = (tally[d.s] || 0) + 1; if (tally[d.s] > best) { best = tally[d.s]; p.c = o.colour(d); }
            p.score += 1 + (d.k === "turn" ? 2 : 0) + (d.az ? 0.5 : 0);
          });
        });
        if (sel && !sel.m.length) sel = null;
        renderCard(); redraw();
      }
      refresh();
      return { refresh: refresh, show: function () { size(); redraw(); } };
    }
  };
})();
