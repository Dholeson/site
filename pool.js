// the pool — text goes in, nothing comes back out.
// no storage, no network. read it and see.

(function () {
  "use strict";

  var canvas = document.getElementById("pool");
  var ctx = canvas.getContext("2d");
  var form = document.getElementById("offering");
  var input = document.getElementById("thought");

  var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  var IDLE_THOUGHTS = [
    "this sentence is already going",
    "the tide doesn’t take requests",
    "held, briefly, like everything",
    "what stays is the shape, not the stuff",
    "every ending, on time",
    "I was here, the way water is",
    "you’re the one who’ll remember this",
    "small enough to see all the way into",
    "the pool keeps nothing and misses nothing",
    "somewhere, two opposite points agree",
    "the record is the part that stays honest",
    "the second song doesn’t sink the first"
  ];

  var FONT = "px Charter, 'Iowan Old Style', Palatino, Georgia, serif";
  var RATIO = 0.42; // the water's ellipse: ripples are wider than they are tall

  var dpr = 1;
  var W = 0, H = 0;

  var motes = [];
  var particles = [];
  var ripples = [];
  var current = null;      // { text, state: "in"|"hold"|"rippling"|"out", t, hold, size, bobF }
  var surge = null;        // the wave taking the word: { ox, oy, r, t, need }
  var idleAt = 0;          // timestamp when the pool may think for itself
  var lastIdle = -1;

  var colors = { ink: [42, 36, 32], glass: [31, 110, 96], faded: [111, 101, 87] };

  function readColors() {
    var style = getComputedStyle(document.documentElement);
    colors.ink = hex(style.getPropertyValue("--ink"), colors.ink);
    colors.glass = hex(style.getPropertyValue("--glass"), colors.glass);
    colors.faded = hex(style.getPropertyValue("--faded"), colors.faded);
  }

  function hex(value, fallback) {
    var m = value.trim().match(/^#([0-9a-f]{6})$/i);
    if (!m) return fallback;
    var n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgba(c, a) {
    return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")";
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seedMotes();
  }

  function seedMotes() {
    motes.length = 0;
    var count = Math.round(Math.min(48, W / 16));
    for (var i = 0; i < count; i++) {
      motes.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 0.6 + Math.random() * 1.2,
        a: 0.04 + Math.random() * 0.08,
        phase: Math.random() * Math.PI * 2,
        speed: 2 + Math.random() * 5
      });
    }
  }

  function fontFor(text) {
    var size = 34;
    do {
      ctx.font = "italic " + size + FONT;
      if (ctx.measureText(text).width <= W * 0.86) break;
      size -= 2;
    } while (size > 15);
    return size;
  }

  function offer(text, hold) {
    readColors();
    current = { text: text, state: "in", t: 0, hold: hold, size: fontFor(text), bobF: 0 };
  }

  function wordY() {
    return H / 2 + current.bobF;
  }

  function drawWord(alpha) {
    ctx.font = "italic " + current.size + FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = rgba(colors.ink, alpha * 0.92);
    ctx.fillText(current.text, W / 2, wordY());
  }

  // a drop lands somewhere on the word; the wave takes the letters as it passes
  function dissolve() {
    if (reducedMotion.matches) {
      current.state = "out";
      current.t = 0;
      return;
    }
    ctx.font = "italic " + current.size + FONT;
    var textW = ctx.measureText(current.text).width;

    var off = document.createElement("canvas");
    off.width = W;
    off.height = H;
    var octx = off.getContext("2d", { willReadFrequently: true });
    octx.font = "italic " + current.size + FONT;
    octx.textAlign = "center";
    octx.textBaseline = "middle";
    octx.fillStyle = "#fff";
    octx.fillText(current.text, W / 2, wordY());

    var data = octx.getImageData(0, 0, W, H).data;
    var stride = 2;
    var est = current.text.length * current.size * 0.5 / (stride * stride);
    if (est > 2400) stride = 3;

    for (var y = 0; y < H; y += stride) {
      for (var x = 0; x < W; x += stride) {
        if (data[(y * W + x) * 4 + 3] > 128) {
          particles.push({
            x: x, y: y,
            vx: 0, vy: 0,
            released: false,
            age: 0,
            ttl: 2.2 + Math.random() * 2.8,
            r: 0.7 + Math.random() * 0.9,
            c: mix(colors.ink, colors.glass, Math.random() * 0.7)
          });
        }
      }
    }

    // not politely in the middle: where the drop happens to fall
    var ox = W / 2 + (Math.random() - 0.5) * textW * 0.6;
    var oy = wordY() + (Math.random() - 0.5) * current.size * 0.5;
    var need = 0;
    var xs = [W / 2 - textW / 2 - 8, W / 2 + textW / 2 + 8];
    var ys = [wordY() - current.size * 0.75, wordY() + current.size * 0.75];
    for (var i = 0; i < 2; i++) {
      for (var j = 0; j < 2; j++) {
        var dx = xs[i] - ox;
        var dy = (ys[j] - oy) / RATIO;
        need = Math.max(need, Math.sqrt(dx * dx + dy * dy));
      }
    }
    surge = { ox: ox, oy: oy, r: 4, t: 0, need: need + 20 };
    current.state = "rippling";
  }

  function mix(a, b, t) {
    return [
      Math.round(a[0] + (b[0] - a[0]) * t),
      Math.round(a[1] + (b[1] - a[1]) * t),
      Math.round(a[2] + (b[2] - a[2]) * t)
    ];
  }

  function ease(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  var last = performance.now();

  function frame(now) {
    var dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    var t = now / 1000;

    ctx.clearRect(0, 0, W, H);

    // motes: the pool is never quite still
    for (var i = 0; i < motes.length; i++) {
      var m = motes[i];
      m.x += Math.sin(t * 0.3 + m.phase) * m.speed * dt;
      m.y += Math.cos(t * 0.23 + m.phase * 1.7) * m.speed * 0.6 * dt - 1.2 * dt;
      if (m.y < -4) m.y = H + 4;
      if (m.x < -4) m.x = W + 4;
      if (m.x > W + 4) m.x = -4;
      ctx.fillStyle = rgba(colors.faded, m.a * (0.8 + 0.2 * Math.sin(t + m.phase)));
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // old ripples, still settling
    for (i = ripples.length - 1; i >= 0; i--) {
      var rp = ripples[i];
      rp.age += dt;
      var k = rp.age / rp.ttl;
      if (k >= 1) { ripples.splice(i, 1); continue; }
      ctx.strokeStyle = rgba(colors.glass, 0.25 * (1 - k));
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(rp.x, rp.y, 20 + k * W * 0.35, (20 + k * W * 0.35) * RATIO, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // loosed letters, drifting like ink
    for (i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      if (!p.released) continue; // still part of the word; the wave hasn't reached it
      p.age += dt;
      var life = p.age / p.ttl;
      if (life >= 1) { particles.splice(i, 1); continue; }
      var swirl = Math.sin(p.x * 0.013 + t * 0.7) * Math.cos(p.y * 0.011 - t * 0.5);
      p.vx += Math.cos(swirl * Math.PI) * 14 * dt;
      p.vy += Math.sin(swirl * Math.PI) * 10 * dt + 6 * dt * life;
      p.vx *= 0.965;
      p.vy *= 0.965;
      p.x += p.vx * dt * (1 + life);
      p.y += p.vy * dt * (1 + life);
      ctx.fillStyle = rgba(p.c, 0.85 * (1 - ease(life)));
      ctx.fillRect(p.x, p.y, p.r, p.r);
    }

    // the current thought
    if (current) {
      current.t += dt;

      if (current.state === "in" || current.state === "hold") {
        current.bobF = Math.sin(t * 1.3) * 1.6; // resting on the water, not printed on it
      }

      if (current.state === "in") {
        drawWord(ease(Math.min(current.t / 1.1, 1)));
        if (current.t >= 1.1) { current.state = "hold"; current.t = 0; }
      } else if (current.state === "hold") {
        drawWord(1);
        if (current.t >= current.hold) dissolve();
      } else if (current.state === "out") {
        var oa = 1 - ease(Math.min(current.t / 1.6, 1));
        drawWord(oa);
        if (current.t >= 1.6) {
          current = null;
          idleAt = now + 9000 + Math.random() * 6000;
        }
      } else if (current.state === "rippling" && surge) {
        surge.t += dt;
        surge.r += (110 + 200 * Math.exp(-surge.t * 1.2)) * dt;

        // the wavefront releases what it passes, pushing the ink outward
        for (i = 0; i < particles.length; i++) {
          var q = particles[i];
          if (q.released) continue;
          var qx = q.x - surge.ox;
          var qy = (q.y - surge.oy) / RATIO;
          if (qx * qx + qy * qy <= surge.r * surge.r) {
            q.released = true;
            var qd = Math.sqrt(qx * qx + qy * qy) || 1;
            var kick = 24 + Math.random() * 28;
            q.vx = (qx / qd) * kick + (Math.random() - 0.5) * 8;
            q.vy = (qy * RATIO / qd) * kick * 0.7 + (Math.random() - 0.5) * 6;
          }
        }

        // what the wave hasn't reached is still, for the moment, a word
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        ctx.ellipse(surge.ox, surge.oy, surge.r, surge.r * RATIO, 0, 0, Math.PI * 2);
        ctx.clip("evenodd");
        drawWord(1);
        ctx.restore();

        // the wave itself, with two older rings trailing it
        var prog = Math.min(surge.r / surge.need, 1);
        for (var w = 0; w < 3; w++) {
          var wr = surge.r - w * 22;
          if (wr <= 4) continue;
          ctx.strokeStyle = rgba(colors.glass, (0.3 - w * 0.09) * (1 - prog * 0.5));
          ctx.lineWidth = w === 0 ? 1.4 : 1;
          ctx.beginPath();
          ctx.ellipse(surge.ox, surge.oy, wr, wr * RATIO, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (surge.r >= surge.need) {
          var k0 = (surge.r - 20) / (W * 0.35);
          if (k0 < 1) ripples.push({ x: surge.ox, y: surge.oy, age: k0 * 1.8, ttl: 1.8 });
          surge = null;
          current = null;
          idleAt = now + 9000 + Math.random() * 6000;
        }
      }
    } else if (particles.length === 0 && now >= idleAt) {
      // left alone, the pool thinks its own thoughts
      var pick;
      do { pick = Math.floor(Math.random() * IDLE_THOUGHTS.length); } while (pick === lastIdle);
      lastIdle = pick;
      offer(IDLE_THOUGHTS[pick], 2.4);
    }

    requestAnimationFrame(frame);
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var text = input.value.trim();
    if (!text) return;
    particles.length = 0;
    surge = null;
    offer(text, 1.5);
    input.value = "";
  });

  window.addEventListener("resize", resize);
  if (window.matchMedia) {
    var scheme = window.matchMedia("(prefers-color-scheme: dark)");
    if (scheme.addEventListener) scheme.addEventListener("change", readColors);
  }

  readColors();
  resize();
  idleAt = performance.now() + 2500;
  requestAnimationFrame(frame);
})();
