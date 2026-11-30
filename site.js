/* site.js — the bits of matt.os that aren't the scene:
   live Brooklyn clock, sky switcher, typing dialog box, windows that boot in as you scroll
   (draggable by their title bars on desktop, minimizable everywhere), and a photo viewer. */
(function () {
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var canDrag = window.matchMedia("(pointer: fine) and (min-width: 821px)");

  /* ---------- clock (Brooklyn time) ---------- */
  var fmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
  function tick() {
    var s = fmt.format(new Date()).toLowerCase();
    document.querySelectorAll("[data-clock]").forEach(function (el) { el.textContent = s; });
  }
  tick();
  setInterval(tick, 10000);

  /* ---------- sky switcher ---------- */
  var skyBtn = document.querySelector("[data-sky]");
  if (skyBtn) {
    if (!document.querySelector("canvas[data-scene]")) skyBtn.hidden = true;
    var skyName = skyBtn.querySelector("[data-sky-name]");
    var label = function () {
      if (!window.scene) return;
      skyName.textContent = window.scene.mode === "auto" ? (window.scene.showing ? "live · " + window.scene.showing : "live") : window.scene.mode;
    };
    skyBtn.addEventListener("click", function () {
      if (!window.scene) return;
      var m = window.scene.modes, i = m.indexOf(window.scene.mode);
      window.scene.setMode(m[(i + 1) % m.length]);
    });
    document.addEventListener("scene:mode", label);
    label();
  }

  /* ---------- dialog box: types one line at a time ---------- */
  var dlg = document.querySelector("[data-dialog]");
  if (dlg) {
    var lines = Array.prototype.slice.call(dlg.querySelectorAll("[data-line]"));
    var texts = lines.map(function (l) { return l.textContent; });
    var next = dlg.querySelector("[data-next]");
    var box = dlg.querySelector(".dialog-lines");

    // Screen readers get the whole thing at once; the animated copy is hidden from them.
    var sr = document.createElement("p");
    sr.className = "sr-only";
    sr.textContent = texts.join(" ");
    dlg.insertBefore(sr, box);
    box.setAttribute("aria-hidden", "true");

    var idx = 0, typing = null, auto = null;
    var show = function (i) {
      idx = i;
      clearInterval(typing); clearTimeout(auto);
      lines.forEach(function (l, j) { l.classList.toggle("is-current", j === i); });
      var el = lines[i], full = texts[i], n = 0;
      next.classList.toggle("is-last", i === lines.length - 1);
      next.setAttribute("aria-label", i === lines.length - 1 ? "Start over" : "Next line");
      if (reduce) { el.textContent = full; return; }
      el.textContent = "";
      dlg.classList.add("is-typing");
      typing = setInterval(function () {
        n += 1;
        el.textContent = full.slice(0, n);
        if (n >= full.length) {
          clearInterval(typing); typing = null;
          dlg.classList.remove("is-typing");
          if (i < lines.length - 1) auto = setTimeout(function () { show(i + 1); }, 4200);
        }
      }, 32);
    };
    next.addEventListener("click", function () {
      if (typing) { // finish the current line right away
        clearInterval(typing); typing = null;
        lines[idx].textContent = texts[idx];
        dlg.classList.remove("is-typing");
        return;
      }
      show(idx + 1 < lines.length ? idx + 1 : 0);
    });
    if (lines.length < 2) next.hidden = true;
    var begin = function () { setTimeout(function () { show(0); }, reduce ? 0 : 500); };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(begin); else begin();
  }

  /* ---------- headings that type themselves out ---------- */
  document.querySelectorAll("[data-type]").forEach(function (el) {
    var full = el.textContent;
    if (reduce) return;
    el.setAttribute("aria-label", full);
    el.textContent = "";
    var n = 0;
    setTimeout(function () {
      var timer = setInterval(function () {
        el.textContent = full.slice(0, ++n);
        if (n >= full.length) clearInterval(timer);
      }, 95);
    }, 450);
  });

  /* ---------- windows ---------- */
  var wins = Array.prototype.slice.call(document.querySelectorAll(".win:not(.viewer)"));
  var z = 10;

  // boot in as they scroll into view
  if ("IntersectionObserver" in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      var batch = 0;
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.style.setProperty("--boot-delay", (batch++ * 0.12) + "s");
        e.target.classList.add("is-open");
        io.unobserve(e.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -5% 0px" });
    wins.forEach(function (w) { io.observe(w); });
  } else {
    wins.forEach(function (w) { w.classList.add("is-open"); });
  }

  wins.forEach(function (win) {
    var bar = win.querySelector(".win-bar");
    var min = win.querySelector("[data-min]");

    // minimize / restore
    if (min) {
      min.addEventListener("click", function () {
        var closed = win.classList.toggle("is-min");
        min.setAttribute("aria-expanded", String(!closed));
        min.textContent = closed ? "+" : "–";
      });
    }

    // drag by the title bar (mouse / trackpad on wide screens only)
    var sx, sy, ox = 0, oy = 0, dragging = false;
    bar.addEventListener("pointerdown", function (e) {
      if (!canDrag.matches || e.button !== 0 || e.target.closest("button")) return;
      dragging = true;
      sx = e.clientX - ox; sy = e.clientY - oy;
      win.style.zIndex = ++z;
      win.classList.add("is-dragging");
      bar.setPointerCapture(e.pointerId);
    });
    bar.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      ox = e.clientX - sx; oy = e.clientY - sy;
      win.style.translate = ox + "px " + oy + "px";
    });
    var drop = function () { dragging = false; win.classList.remove("is-dragging"); };
    bar.addEventListener("pointerup", drop);
    bar.addEventListener("pointercancel", drop);
    bar.addEventListener("dblclick", function (e) {
      if (e.target.closest("button")) return;
      ox = 0; oy = 0; win.style.translate = "";
    });
    win.addEventListener("pointerdown", function () { win.style.zIndex = ++z; });
  });

  /* ---------- photo viewer ---------- */
  var viewer = document.querySelector("dialog.viewer");
  if (viewer && viewer.showModal) {
    var vImg = viewer.querySelector("img"), vCap = viewer.querySelector("figcaption");
    document.querySelectorAll(".photo[data-full]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var img = btn.querySelector("img");
        vImg.src = btn.dataset.full;
        vImg.alt = img.alt;
        vCap.textContent = btn.querySelector(".photo-cap").textContent;
        viewer.showModal();
      });
    });
    viewer.querySelector("[data-close]").addEventListener("click", function () { viewer.close(); });
    viewer.addEventListener("click", function (e) { if (e.target === viewer) viewer.close(); });
  }
})();
