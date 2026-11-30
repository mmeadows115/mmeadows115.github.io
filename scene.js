/* scene.js — a little pixel-art Brooklyn waterfront, drawn live on a <canvas data-scene>.
   - The sky follows the real time in New York (dawn / day / dusk / night), or a mode you pick.
   - Trains cross the bridge, clouds drift, the river shimmers, windows flicker on at night.
   - A tiny pixel Matt walks the promenade. Click / tap the street to send him somewhere,
     click him to say hi, or focus the scene and use the arrow keys.
   - Pigeons scatter when he gets close. Cyclists ride by now and then.
   Everything is drawn at a low "virtual" resolution and scaled up with crisp pixels. */
(function () {
  var canvas = document.querySelector("canvas[data-scene]");
  if (!canvas) return;
  var ctx = canvas.getContext("2d");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------------- helpers ---------------- */

  function rng(seed) {
    return function () {
      seed = (seed + 0x6d2b79f5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hex(c) { var n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function mix(a, b, t) {
    var A = hex(a), B = hex(b);
    return "#" + A.map(function (v, i) {
      return Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0");
    }).join("");
  }
  function px(c, x, y, w, h, col) { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); }
  function sprite(c, rows, pal, x, y, flip) {
    x = Math.round(x); y = Math.round(y);
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      for (var i = 0; i < row.length; i++) {
        var ch = row[flip ? row.length - 1 - i : i];
        if (ch === "." || ch === " ") continue;
        c.fillStyle = pal[ch];
        c.fillRect(x + i, y + r, 1, 1);
      }
    }
  }
  function layer(w, h) {
    var c = document.createElement("canvas");
    c.width = w; c.height = h;
    return c;
  }

  /* ---------------- time of day ---------------- */

  var SKIES = {
    dawn: {
      sky: ["#2f2c6e", "#6b4a9e", "#c4669a", "#f59a8c", "#ffc99a"],
      far: "#4b3f78", farBack: "#7a5f9a", lit: "#ffd9a0", water: "#6d5fa6", glint: "#ffc99a",
      tint: "#3b2a55", light: 0.82, lights: 0.25, stars: 0.25, cloud: "#f5b8bd",
      orb: { kind: "sun", x: 0.78, y: 0.62, col: "#ffe1a8" }
    },
    day: {
      sky: ["#4fb0ff", "#69bfff", "#88cdff", "#aaddff", "#cdeeff"],
      far: "#7790c0", farBack: "#9db4d8", lit: null, water: "#3f86d4", glint: "#d6f0ff",
      tint: "#1d1b3a", light: 1, lights: 0, stars: 0, cloud: "#ffffff",
      orb: { kind: "sun", x: 0.82, y: 0.16, col: "#fff3b0" }
    },
    dusk: {
      sky: ["#241f5e", "#5b2f7e", "#b0477e", "#ec6a5e", "#ffa45c"],
      far: "#3a2a5e", farBack: "#6d3f72", lit: "#ffcf6a", water: "#56407e", glint: "#ffa45c",
      tint: "#3a1d3a", light: 0.74, lights: 0.55, stars: 0.4, cloud: "#e8848a",
      orb: { kind: "sun", x: 0.12, y: 0.66, col: "#ffcf6a" }
    },
    night: {
      sky: ["#07081f", "#0d1033", "#141846", "#1c2156", "#262c66"],
      far: "#11132f", farBack: "#1d2250", lit: "#ffd94a", water: "#121741", glint: "#3c4a9a",
      tint: "#0b0c2a", light: 0.48, lights: 0.85, stars: 1, cloud: "#252b5e",
      orb: { kind: "moon", x: 0.8, y: 0.2, col: "#f4f1d0" }
    }
  };
  var MODES = ["auto", "dawn", "day", "dusk", "night"];
  var modeSetting = "auto";

  function nycHour() {
    return +new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York", hour: "numeric", hourCycle: "h23"
    }).format(new Date());
  }
  function autoMode() {
    var h = nycHour();
    return h < 5 ? "night" : h < 8 ? "dawn" : h < 17 ? "day" : h < 20 ? "dusk" : "night";
  }
  function currentMode() { return modeSetting === "auto" ? autoMode() : modeSetting; }

  /* ---------------- sprites ---------------- */

  var MATT_PAL = {
    k: "#261b1e", h: "#f6d67d", H: "#d6aa4e", s: "#f8cdac", e: "#261b1e", w: "#ffffff",
    g: "#56967c", G: "#376958", t: "#c8ccd4", b: "#3d5a8a", B: "#1d1b3a", r: "#ff6a8a"
  };
  var HEAD = ["..kkkk..", ".khhhhk.", ".kHhhHk.", ".kssssk.", ".ksesek.", ".kswwsk.", "..kssk.."];
  var BODY = [".kgttgk.", "kggttggk", "kgGttGgk", "ksgttgsk", ".kbbbbk."];
  var MATT = {
    idle: HEAD.concat(BODY, [".kbbbbk.", ".kbkkbk.", ".kbkkbk.", ".BB..BB."]),
    walk: HEAD.concat(BODY, [".kbbbbk.", "kbbkkbbk", "kbk..kbk", "BB....BB"]),
    wave1: HEAD.slice(0, 4).concat([".ksesek.s", ".kswwsks", "..kssk.g", ".kgttgkg", "kggttggk", "kgGttGgk", "ksgttggk", ".kbbbbk.",
      ".kbbbbk.", ".kbkkbk.", ".kbkkbk.", ".BB..BB."]),
    wave2: HEAD.slice(0, 4).concat([".ksesek..", ".kswwsk.s", "..kssk.s", ".kgttgkg", "kggttggk", "kgGttGgk", "ksgttggk", ".kbbbbk.",
      ".kbbbbk.", ".kbkkbk.", ".kbkkbk.", ".BB..BB."])
  };
  var HEART = [".r.r.", "rrrrr", "rrrrr", ".rrr.", "..r.."];
  var BANG = ["k", "k", "k", ".", "k"];

  var PIGEON_PAL = { g: "#9aa0b4", G: "#6f7590", k: "#3a3650", e: "#1d1b3a", p: "#b58ac9" };
  var PIGEON = {
    stand: [".gg..", "gegp.", ".GGGG", "..k.k"],
    peck: [".....", "..GGG", "ggGGG", "e.k.k"],
    fly1: ["G...G", "GG.GG", ".gGg.", "..e.."],
    fly2: [".....", ".gGg.", "GG.GG", "G.e.G"]
  };

  var BIKER_PAL = { k: "#1d1b3a", s: "#e0a982", R: "#ff6a4d", b: "#2b2f55", y: "#ffcf3f" };
  var BIKER = [
    "....kkk.....", "....kssk....", "....kssk....", "...kRRRk....", "...kRRRRkkk.", "....kRRk..k.",
    ".kk.kbbk.kk.", "k..kkbk.kk.k", "k..k..kkk..k", ".kk......kk."
  ];

  /* ---------------- world ---------------- */

  var W = 0, H = 0, S = 1;
  var G = {};            // ground lines
  var L = {};            // prerendered layers
  var stars = [], clouds = [], glints = [], houses = [], windows = [], trees = [], lamps = [];
  var pigeons = [], train = null, trainTimer = 3, biker = null, bikerTimer = 8;
  var matt = { x: 40, dir: 1, target: null, state: "idle", t: 0, idle: 2, bubble: null };
  var pal, mode, t = 0, parallax = 0, parallaxTarget = 0;

  function shade(c, f) { return mix(pal.tint, c, f); }

  function resize() {
    var r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var dpr = window.devicePixelRatio || 1;
    S = Math.max(2, Math.round((r.height * dpr) / 172));
    var nw = Math.ceil((r.width * dpr) / S), nh = Math.ceil((r.height * dpr) / S);
    var rel = W ? matt.x / W : 0.3;
    W = nw; H = nh;
    canvas.width = W; canvas.height = H;
    matt.x = Math.max(6, Math.min(W - 14, rel * W));
    matt.target = null;
    build();
  }

  function build() {
    mode = currentMode();
    pal = SKIES[mode];
    var R = rng(115), Q = rng(7);
    var B = H;
    G = {
      street: B - 7, sidewalk: B - 20, rail: B - 27, river: B - 63, deck: B - 51,
      feet: B - 11
    };
    canvas.dataset.mode = mode;

    /* sky */
    L.sky = layer(W, H);
    var c = L.sky.getContext("2d");
    var band = Math.ceil(G.river / pal.sky.length);
    pal.sky.forEach(function (col, i) {
      px(c, 0, i * band, W, band + 1, col);
      if (i > 0) { // dithered seam between bands
        for (var x = 0; x < W; x += 2) px(c, x + (i % 2), i * band - 1, 1, 1, pal.sky[i - 1]);
        for (var x2 = 1; x2 < W; x2 += 2) px(c, x2, i * band, 1, 1, pal.sky[i - 1]);
      }
    });
    px(c, 0, G.river - 2, W, H, pal.sky[pal.sky.length - 1]);

    /* stars */
    stars = [];
    if (pal.stars) {
      for (var s = 0; s < Math.round(W / 5); s++) {
        stars.push({ x: Q() * W, y: Q() * (G.river - 40), p: Q() * 6.28, sp: 0.6 + Q() * 2, big: Q() < 0.12 });
      }
    }

    /* clouds */
    clouds = [];
    var nC = Math.max(3, Math.round(W / 90));
    for (var k = 0; k < nC; k++) {
      var cw = 14 + Math.floor(Q() * 22);
      clouds.push({ x: Q() * W, y: 8 + Q() * (G.river * 0.4), w: cw, sp: 1.5 + Q() * 2.5,
        bumps: [Q() * 0.4 + 0.2, Q() * 0.3 + 0.5] });
    }

    /* far skyline (Manhattan across the river), slightly wider than the view for parallax */
    var SW = W + 16;
    L.skyline = layer(SW, H);
    c = L.skyline.getContext("2d");
    [[pal.farBack, 1.25, 0.15], [pal.far, 1, 0.35]].forEach(function (row) {
      var col = row[0], tall = row[1], litP = row[2];
      var x = -4;
      while (x < SW) {
        var bw = 5 + Math.floor(R() * 10);
        var bh = Math.floor((10 + R() * 34 + (R() < 0.18 ? 26 : 0)) * tall);
        var top = G.river - bh;
        px(c, x, top, bw, bh, col);
        if (R() < 0.35 && bw > 7) px(c, x + 2, top - 4, bw - 4, 4, col);           // setback
        if (R() < 0.2) px(c, x + Math.floor(bw / 2), top - 9, 1, 9, col);          // antenna
        if (pal.lit) {
          for (var wy = top + 2; wy < G.river - 2; wy += 3) {
            for (var wx = x + 1; wx < x + bw - 1; wx += 2) {
              if (Q() < litP * pal.lights) px(c, wx, wy, 1, 1, pal.lit);
            }
          }
        }
        x += bw + (R() < 0.3 ? 1 : 0);
      }
    });
    px(c, 0, G.river - 1, SW, 2, mix(pal.far, "#000000", 0.2)); // far shore

    /* water glints */
    glints = [];
    for (var g = 0; g < Math.round(W / 6); g++) {
      glints.push({ x: Q() * W, y: G.river + 2 + Q() * (G.rail - G.river - 4), len: 2 + Math.floor(Q() * 5),
        p: Q() * 6.28, sp: 0.8 + Q() * 1.6, drift: 1 + Q() * 3 });
    }

    /* bridge (towers, deck, cables) */
    L.bridge = layer(SW, H);
    c = L.bridge.getContext("2d");
    var stone = shade("#b8a184", pal.light), stoneD = shade("#8f7a62", pal.light);
    var cable = shade("#3a3650", Math.max(0.6, pal.light));
    var tA = Math.round(W * 0.16), tB = Math.round(W * 0.5);
    var towerTop = G.deck - 40, deckY = G.deck;
    var drawCable = function (x0, y0, x1, y1, sag) {
      var last = null;
      for (var x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) {
        var u = (x - x0) / (x1 - x0);
        var y = y0 + (y1 - y0) * u + sag * 4 * u * (1 - u);
        px(c, x, y, 1, 1, cable);
        if (last !== null && Math.abs(y - last) > 1) px(c, x, Math.min(y, last), 1, Math.abs(y - last), cable);
        if (x % 4 === 0 && y < deckY - 1) px(c, x, y, 1, deckY - y, mix(cable, pal.sky[3], 0.35)); // suspenders
        if (pal.lights > 0.5 && x % 6 === 0) px(c, x, y - 1, 1, 1, "#fff3c4");                       // necklace lights
        last = y;
      }
    };
    drawCable(-20, deckY + 2, tA + 5, towerTop + 2, 6);
    drawCable(tA + 5, towerTop + 2, tB + 5, towerTop + 2, 30);
    drawCable(tB + 5, towerTop + 2, Math.round(W * 0.82), deckY + 2, 6);
    px(c, 0, deckY, SW, 3, stoneD);
    px(c, 0, deckY + 3, SW, 1, mix(stoneD, "#000000", 0.3));
    [tA, tB].forEach(function (tx) {
      px(c, tx, towerTop, 11, G.rail - towerTop, stone);               // tower body
      px(c, tx - 1, towerTop - 2, 13, 3, stoneD);                       // cap
      var arch = mix(stoneD, "#000000", 0.45);
      px(c, tx + 3, towerTop + 7, 5, 9, arch);                          // gothic arch (upper)
      px(c, tx + 4, towerTop + 6, 3, 1, arch);
      px(c, tx + 3, deckY - 12, 5, 12, arch);                           // arch the deck runs through
      px(c, tx + 4, deckY - 13, 3, 1, arch);
      px(c, tx + 3, deckY, 5, 3, stoneD);
      if (pal.lights > 0.3) px(c, tx + 5, towerTop - 4, 1, 2, "#ff5a5a");  // aircraft light
    });

    /* foreground: railing, sidewalk, street, brownstones, trees, lamps */
    L.front = layer(W, H);
    c = L.front.getContext("2d");
    var rail = shade("#2d2a4a", Math.max(0.7, pal.light));
    px(c, 0, G.rail, W, 1, rail);
    px(c, 0, G.rail + 3, W, 1, rail);
    for (var rx = 0; rx < W; rx += 6) px(c, rx, G.rail, 1, G.sidewalk - G.rail, rail);
    px(c, 0, G.sidewalk, W, G.street - G.sidewalk, shade("#d9d2c3", pal.light));
    for (var sx = 0; sx < W; sx += 14) px(c, sx, G.sidewalk + 1, 1, G.street - G.sidewalk - 2, shade("#c4bcab", pal.light));
    px(c, 0, G.street - 1, W, 1, shade("#8f887a", pal.light));
    px(c, 0, G.street, W, H - G.street, shade("#3a3845", Math.max(0.8, pal.light)));
    for (var lx = 2; lx < W; lx += 12) px(c, lx, G.street + 3, 6, 1, shade("#d8c46a", pal.light));

    // brownstones: a row on the right, and a couple on the left when there's room
    houses = []; windows = [];
    var tones = ["#9c5537", "#86452f", "#b0663f", "#7a3d2b", "#a35a3c"];
    var addRow = function (x0, x1) {
      var x = x0;
      while (x < x1) {
        var hw = 22 + Math.floor(R() * 8), hh = 46 + Math.floor(R() * 16);
        houses.push({ x: x, w: hw, h: hh, tone: tones[Math.floor(R() * tones.length)], tank: R() < 0.3 });
        x += hw;
      }
    };
    addRow(W - Math.max(96, Math.round(W * 0.3)), W);
    if (W > 380) addRow(-10, Math.round(W * 0.07));
    houses.forEach(function (h) {
      var top = G.sidewalk - h.h, col = shade(h.tone, pal.light), dark = shade(mix(h.tone, "#000000", 0.35), pal.light);
      px(c, h.x, top, h.w, h.h, col);
      px(c, h.x - 1, top - 2, h.w + 2, 3, dark);                                 // cornice
      px(c, h.x, top + 1, h.w, 1, mix(dark, col, 0.5));
      px(c, h.x + h.w - 1, top, 1, h.h, dark);                                   // party wall line
      if (h.tank) {                                                              // water tower
        var tx = h.x + 6, ty = top - 13;
        var wood = shade("#8a5a3a", pal.light);
        px(c, tx + 1, ty + 9, 1, 2, dark); px(c, tx + 6, ty + 9, 1, 2, dark);
        px(c, tx, ty + 3, 8, 6, wood);
        px(c, tx, ty + 5, 8, 1, mix(wood, "#000000", 0.3));
        px(c, tx + 1, ty + 1, 6, 2, dark); px(c, tx + 3, ty, 2, 1, dark);
      }
      // windows: 2 columns x 3 floors above the parlor
      var floors = Math.floor((h.h - 18) / 11);
      for (var f = 0; f < floors; f++) {
        for (var wcol = 0; wcol < 2; wcol++) {
          var wx = h.x + 4 + wcol * (h.w - 13), wy = top + 5 + f * 11;
          px(c, wx - 1, wy - 1, 6, 8, mix(col, "#f0e0c8", 0.35));                 // stone lintel/frame
          windows.push({ x: wx, y: wy, w: 4, h: 6, on: Q() < pal.lights * 0.6, p: Q() });
        }
      }
      // stoop + door
      var dx = h.x + h.w - 10, dy = G.sidewalk - 18;
      px(c, dx - 1, dy - 1, 7, 12, mix(col, "#f0e0c8", 0.3));
      px(c, dx, dy, 5, 10, shade("#3b2418", pal.light));
      px(c, dx + 3, dy + 5, 1, 1, "#ffcf3f");
      for (var st = 0; st < 7; st++) px(c, dx - 3 - st * 2, dy + 10 + st, 10, 1, shade("#9a8b78", pal.light));
      px(c, h.x + 3, G.sidewalk - 6, 6, 4, shade("#2a1d1a", pal.light));       // basement window
    });

    trees = [];
    [0.1, 0.36, 0.62].forEach(function (f) {
      var tx = Math.round(W * f);
      if (houses.some(function (h) { return tx > h.x - 6 && tx < h.x + h.w + 6; })) return;
      px(c, tx, G.sidewalk - 16, 2, 16, shade("#5a3a2a", pal.light));
      px(c, tx - 3, G.sidewalk - 1, 8, 1, shade("#6b5a3a", pal.light));
      trees.push({ x: tx, p: Q() * 6.28 });
    });
    lamps = [];
    [0.25, 0.48].forEach(function (f) {
      var lx = Math.round(W * f);
      px(c, lx, G.sidewalk - 30, 1, 30, rail);
      px(c, lx - 1, G.sidewalk - 1, 3, 1, rail);
      px(c, lx - 1, G.sidewalk - 31, 4, 1, rail);
      lamps.push({ x: lx + 2 });
    });

    // pigeons on the sidewalk
    if (!pigeons.length) {
      for (var p = 0; p < 3; p++) pigeons.push(newPigeon(Q() * W, false));
    }
    pigeons.forEach(function (pg) { pg.y = pg.state === "fly" ? pg.y : G.sidewalk + 3; });
  }

  function newPigeon(x, landing) {
    return { x: x, y: landing ? -6 : G.sidewalk + 3, vx: 0, vy: landing ? 18 : 0, state: landing ? "land" : "peck",
      t: Math.random() * 2, dir: Math.random() < 0.5 ? 1 : -1, respawn: 0 };
  }

  /* ---------------- update ---------------- */

  function spawnTrain() {
    var dir = Math.random() < 0.5 ? 1 : -1, cars = 3 + Math.floor(Math.random() * 2);
    var len = cars * 31;
    var graffiti = Math.floor(Math.random() * cars), tags = [];
    var colors = ["#ff6a4d", "#2bb6a3", "#ffcf3f", "#5b54e8", "#ff6a8a", "#ffffff"];
    for (var i = 0; i < 26; i++) {
      tags.push([Math.floor(Math.random() * 29), 4 + Math.floor(Math.random() * 4), 1 + Math.floor(Math.random() * 3),
        colors[Math.floor(Math.random() * colors.length)]]);
    }
    train = { x: dir > 0 ? -len - 4 : W + 20, dir: dir, cars: cars, len: len, graffiti: graffiti, tags: tags, sp: 42 + Math.random() * 14 };
  }

  function update(dt) {
    t += dt;
    parallax += (parallaxTarget - parallax) * Math.min(1, dt * 3);

    clouds.forEach(function (cl) { cl.x += cl.sp * dt; if (cl.x > W + 10) cl.x = -cl.w - 10; });
    glints.forEach(function (g) { g.x += g.drift * dt; if (g.x > W) g.x = -6; });

    // trains
    if (train) {
      train.x += train.dir * train.sp * dt;
      if ((train.dir > 0 && train.x > W + 20) || (train.dir < 0 && train.x < -train.len - 20)) {
        train = null; trainTimer = 5 + Math.random() * 9;
      }
    } else if ((trainTimer -= dt) <= 0) spawnTrain();

    // cyclists
    if (biker) {
      biker.x += biker.dir * 52 * dt;
      if (biker.x > W + 20 || biker.x < -20) { biker = null; bikerTimer = 8 + Math.random() * 14; }
    } else if ((bikerTimer -= dt) <= 0) {
      var d = Math.random() < 0.5 ? 1 : -1;
      biker = { x: d > 0 ? -14 : W + 2, dir: d };
    }

    // window lights flicker on/off now and then at night
    if (pal.lights > 0 && windows.length && Math.random() < dt * 0.5) {
      var w = windows[Math.floor(Math.random() * windows.length)];
      w.on = Math.random() < pal.lights * 0.7;
    }

    // Matt
    matt.t += dt;
    if (matt.state === "wave") {
      if (matt.t > 1.6) { matt.state = "idle"; matt.t = 0; matt.idle = 3 + Math.random() * 4; }
    } else if (matt.target !== null) {
      var dx = matt.target - matt.x;
      matt.dir = dx > 0 ? 1 : -1;
      var step = 22 * dt;
      if (Math.abs(dx) <= step) { matt.x = matt.target; matt.target = null; matt.state = "idle"; matt.t = 0; matt.idle = 3 + Math.random() * 5; }
      else { matt.x += matt.dir * step; matt.state = "walk"; }
    } else if (matt.t > matt.idle) {
      matt.target = 8 + Math.random() * (W - 24);
      matt.clicked = false;
      matt.t = 0;
    }
    if (matt.bubble) { matt.bubble.t -= dt; if (matt.bubble.t <= 0) matt.bubble = null; }

    // pigeons
    pigeons.forEach(function (pg, i) {
      pg.t += dt;
      if (pg.state === "peck") {
        if (Math.abs(pg.x - (matt.x + 4)) < 14 && matt.state === "walk") {
          pg.state = "fly"; pg.vx = (pg.x < matt.x ? -1 : 1) * (24 + Math.random() * 16); pg.vy = -30 - Math.random() * 12;
          pg.dir = pg.vx > 0 ? 1 : -1;
        }
      } else if (pg.state === "fly") {
        pg.x += pg.vx * dt; pg.y += pg.vy * dt; pg.vy -= 6 * dt;
        if (pg.y < -10 || pg.x < -10 || pg.x > W + 10) { pg.state = "gone"; pg.respawn = 6 + Math.random() * 10; }
      } else if (pg.state === "gone") {
        if ((pg.respawn -= dt) <= 0) {
          var x = 10 + Math.random() * (W - 20);
          if (Math.abs(x - matt.x) < 30) x = (x + W / 2) % W;
          pigeons[i] = newPigeon(x, true);
        }
      } else if (pg.state === "land") {
        pg.y += pg.vy * dt;
        if (pg.y >= G.sidewalk + 3) { pg.y = G.sidewalk + 3; pg.state = "peck"; }
      }
    });
  }

  /* ---------------- draw ---------------- */

  function drawOrb() {
    var o = pal.orb, cx = Math.round(W * o.x), cy = Math.round(G.river * o.y), r = o.kind === "sun" ? 9 : 7;
    var halo = mix(o.col, pal.sky[2], 0.55);
    for (var y = -r - 3; y <= r + 3; y++) {
      for (var x = -r - 3; x <= r + 3; x++) {
        var d = x * x + y * y;
        if (d <= r * r) px(ctx, cx + x, cy + y, 1, 1, o.col);
        else if (d <= (r + 3) * (r + 3) && (x + y) % 2 === 0) px(ctx, cx + x, cy + y, 1, 1, halo);
      }
    }
    if (o.kind === "moon") {
      var shadow = mix(o.col, pal.sky[1], 0.8);
      for (var y2 = -r; y2 <= r; y2++) for (var x2 = -r; x2 <= r; x2++) {
        if (x2 * x2 + y2 * y2 <= r * r && (x2 - 4) * (x2 - 4) + (y2 + 2) * (y2 + 2) <= r * r) px(ctx, cx + x2, cy + y2, 1, 1, shadow);
      }
    }
  }

  function drawReflection() {
    var o = pal.orb, cx = Math.round(W * o.x);
    for (var ry = G.river + 2; ry < G.rail - 1; ry += 2) {
      var wob = Math.round(Math.sin(t * 2 + ry) * 2), wlen = Math.max(1, 7 - Math.floor((ry - G.river) / 6));
      px(ctx, cx - wlen + wob, ry, wlen * 2, 1, mix(o.col, pal.water, 0.45));
    }
  }

  function drawCloud(cl) {
    var x = Math.round(cl.x + parallax * 0.4), y = Math.round(cl.y), w = cl.w;
    var col = pal.cloud, sh = mix(pal.cloud, pal.sky[1], 0.35);
    px(ctx, x, y + 3, w, 3, sh);
    px(ctx, x + 1, y + 2, w - 2, 3, col);
    px(ctx, x + Math.round(w * cl.bumps[0]) - 3, y, 7, 3, col);
    px(ctx, x + Math.round(w * cl.bumps[1]) - 2, y - 1, 6, 4, col);
  }

  function drawTrain(ox) {
    if (!train) return;
    var y = G.deck - 9;
    var silver = shade("#c9ccd6", Math.max(0.65, pal.light)), roof = shade("#9aa0b0", Math.max(0.65, pal.light));
    var win = pal.lights > 0.4 ? "#ffe27a" : shade("#7ec8e3", pal.light);
    for (var i = 0; i < train.cars; i++) {
      var x = Math.round(train.x + ox + i * 31);
      if (x > W + 2 || x < -32) continue;
      px(ctx, x, y, 30, 9, silver);
      px(ctx, x, y, 30, 1, roof);
      px(ctx, x, y + 8, 30, 1, roof);
      for (var wx = 2; wx < 28; wx += 5) px(ctx, x + wx, y + 2, 3, 3, win);
      px(ctx, x + 13, y + 2, 3, 6, roof);
      if (i === train.graffiti) {
        train.tags.forEach(function (tg) { px(ctx, x + tg[0], y + tg[1], tg[2], 1, tg[3]); });
      }
      if ((i === 0 && train.dir < 0) || (i === train.cars - 1 && train.dir > 0)) {
        px(ctx, train.dir > 0 ? x + 29 : x, y + 6, 1, 1, pal.lights > 0.3 ? "#fff3c4" : "#ffcf3f");
      }
    }
  }

  function drawMatt() {
    var frame;
    if (matt.state === "wave") frame = Math.floor(matt.t * 6) % 2 ? MATT.wave1 : MATT.wave2;
    else if (matt.state === "walk") frame = Math.floor(matt.t * 6) % 2 ? MATT.walk : MATT.idle;
    else frame = MATT.idle;
    var bob = matt.state === "walk" && Math.floor(matt.t * 6) % 2 ? -1 : 0;
    var x = Math.round(matt.x), y = G.feet - 16 + bob;
    px(ctx, x + 1, G.feet, 7, 1, "rgba(0,0,0,0.18)"); // shadow
    sprite(ctx, frame, MATT_PAL, x, y, matt.dir < 0 && matt.state !== "wave");
    if (matt.bubble) {
      var bx = x - 2, by = y - 11;
      px(ctx, bx, by, 11, 8, "#fffdf6");
      px(ctx, bx - 1, by + 1, 13, 6, "#fffdf6");
      px(ctx, bx + 3, by + 8, 2, 1, "#fffdf6");
      px(ctx, bx + 3, by + 9, 1, 1, "#fffdf6");
      sprite(ctx, matt.bubble.kind === "heart" ? HEART : BANG, { r: "#ff6a8a", k: "#1d1b3a" },
        matt.bubble.kind === "heart" ? bx + 3 : bx + 5, by + 1);
    }
  }

  function draw() {
    if (!L.sky) return;
    var ox = Math.round(parallax);
    ctx.drawImage(L.sky, 0, 0);
    stars.forEach(function (s) {
      var a = Math.sin(t * s.sp + s.p);
      if (a > -0.2 || reduce) {
        var col = a > 0.7 ? "#ffffff" : mix("#ffffff", pal.sky[1], 0.4);
        px(ctx, s.x, s.y, 1, 1, col);
        if (s.big && a > 0.6) { px(ctx, s.x - 1, s.y, 3, 1, col); px(ctx, s.x, s.y - 1, 1, 3, col); }
      }
    });
    drawOrb();
    clouds.forEach(drawCloud);
    ctx.drawImage(L.skyline, -8 + Math.round(ox * 0.5), 0);

    // river
    px(ctx, 0, G.river + 1, W, G.sidewalk - G.river - 1, pal.water);
    glints.forEach(function (g) {
      if (Math.sin(t * g.sp + g.p) > 0.1 || reduce) px(ctx, g.x, g.y, g.len, 1, pal.glint);
    });
    drawReflection();

    ctx.drawImage(L.bridge, -8 + ox, 0);
    drawTrain(ox);
    ctx.drawImage(L.front, 0, 0);

    // lit windows
    windows.forEach(function (w) {
      var col = w.on ? (w.p > 0.5 ? "#ffd27a" : "#ffe9a8") : shade("#3b3550", Math.max(0.55, pal.light));
      if (!pal.lights) col = shade(w.p > 0.5 ? "#9fd4ee" : "#b6def2", pal.light);
      px(ctx, w.x, w.y, w.w, w.h, col);
      px(ctx, w.x, w.y + 3, w.w, 1, shade("#6b4a3a", pal.light));
    });

    // street lamps
    lamps.forEach(function (l) {
      var on = pal.lights > 0.3;
      px(ctx, l.x - 2, G.sidewalk - 30, 3, 2, on ? "#fff3b0" : shade("#9aa0b0", pal.light));
      if (on) {
        ctx.globalAlpha = 0.16;
        for (var y = 0; y < 28; y++) px(ctx, l.x - 1 - y * 0.35, G.sidewalk - 28 + y, 1 + y * 0.7, 1, "#fff3b0");
        ctx.globalAlpha = 1;
      }
    });

    // trees, swaying a pixel in the breeze
    var leaf = shade("#4f9a5a", pal.light), leafD = shade("#3a7a46", pal.light), leafL = shade("#7cc47a", pal.light);
    trees.forEach(function (tr) {
      var sway = reduce ? 0 : Math.round(Math.sin(t * 1.3 + tr.p));
      var cx = tr.x + 1, top = G.sidewalk - 30;
      px(ctx, cx - 7, top + 6, 15, 8, leafD);
      px(ctx, cx - 6 + sway, top + 2, 13, 8, leaf);
      px(ctx, cx - 4 + sway, top, 9, 4, leaf);
      px(ctx, cx - 3 + sway, top + 1, 3, 2, leafL);
      px(ctx, cx + 2 + sway, top + 4, 2, 2, leafL);
    });

    // cyclist on the street
    if (biker) {
      var bob = Math.floor(t * 10) % 2;
      sprite(ctx, BIKER, BIKER_PAL, biker.x, G.street - 6 - bob * 0, biker.dir < 0);
      if (pal.lights > 0.3) px(ctx, biker.dir > 0 ? biker.x + 11 : biker.x, G.street - 2, 1, 1, "#fff3b0");
    }

    // pigeons
    pigeons.forEach(function (pg) {
      if (pg.state === "gone") return;
      var f = pg.state === "peck" ? (Math.floor(pg.t * 2.5 + pg.x) % 3 === 0 ? PIGEON.peck : PIGEON.stand)
        : Math.floor(pg.t * 12) % 2 ? PIGEON.fly1 : PIGEON.fly2;
      sprite(ctx, f, PIGEON_PAL, pg.x, pg.y - 4, pg.dir < 0);
    });

    // where Matt is headed
    if (matt.target !== null && matt.clicked && Math.floor(t * 4) % 2) {
      var tx = Math.round(matt.target + 4), ty = G.feet;
      px(ctx, tx - 2, ty - 1, 1, 1, "#ff6a4d"); px(ctx, tx + 2, ty - 1, 1, 1, "#ff6a4d");
      px(ctx, tx - 1, ty, 3, 1, "#ff6a4d");
      px(ctx, tx, ty - 1, 1, 1, "#ff6a4d"); px(ctx, tx - 2, ty + 1, 1, 1, "#ff6a4d"); px(ctx, tx + 2, ty + 1, 1, 1, "#ff6a4d");
    }
    drawMatt();
  }

  /* ---------------- loop ---------------- */

  var running = false, last = 0, visible = true;
  function frame(now) {
    if (!running) return;
    var dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }
  function start() {
    if (running || reduce || !visible || document.hidden || !pal) return;
    running = true; last = performance.now();
    requestAnimationFrame(frame);
  }
  function stop() { running = false; }

  /* ---------------- interaction ---------------- */

  function sayHi() {
    matt.state = "wave"; matt.t = 0; matt.target = null;
    matt.bubble = { kind: Math.random() < 0.7 ? "heart" : "bang", t: 2 };
    if (reduce) draw();
  }
  function walkTo(x) {
    matt.target = Math.max(4, Math.min(W - 12, x - 4));
    matt.clicked = true;
    matt.t = 0;
    if (matt.state === "wave") matt.state = "idle";
    if (reduce) { matt.x = matt.target; matt.target = null; draw(); }
  }
  canvas.addEventListener("click", function (e) {
    var r = canvas.getBoundingClientRect();
    var x = ((e.clientX - r.left) / r.width) * W, y = ((e.clientY - r.top) / r.height) * H;
    if (Math.abs(x - (matt.x + 4)) < 7 && y > G.feet - 20 && y < G.feet + 3) sayHi();
    else walkTo(x);
  });
  canvas.addEventListener("keydown", function (e) {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      walkTo(matt.x + 4 + (e.key === "ArrowLeft" ? -30 : 30));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      sayHi();
    }
  });
  window.addEventListener("pointermove", function (e) {
    parallaxTarget = ((e.clientX / window.innerWidth) - 0.5) * -8;
  }, { passive: true });

  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { resize(); draw(); }, 120);
  });
  document.addEventListener("visibilitychange", function () { document.hidden ? stop() : start(); });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      visible ? start() : stop();
    }).observe(canvas);
  }

  // Re-check the real sky every minute in auto mode
  setInterval(function () {
    if (modeSetting === "auto" && autoMode() !== mode) { build(); draw(); }
  }, 60000);

  // Public hooks for the menu bar's sky button
  window.scene = {
    modes: MODES,
    get mode() { return modeSetting; },
    get showing() { return mode; },
    setMode: function (m) { modeSetting = m; build(); draw(); document.dispatchEvent(new CustomEvent("scene:mode")); },
    sayHi: sayHi
  };

  var startScene = function () { resize(); draw(); start(); document.dispatchEvent(new CustomEvent("scene:mode")); };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(startScene); else startScene();
})();
