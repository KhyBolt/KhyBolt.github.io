import { sample, listener } from "./acoustics.js";

// The valley and the tracks use the same perspective. Map coordinates
// increase to the east and south, in tens of metres. Heights are in metres.
const tau = Math.PI * 2;
const plane = new Path2D(
  "M0-24 Q-2.4-23-2.8-18 L-3.1-8 -10-5 -10-8 Q-11.5-10-13-8 L-13-3.6 -23 .9 -23 4.5 -3.1 1.8 -2 14 -8 18 -8 20 -1 19 0 22 1 19 8 20 8 18 2 14 3.1 1.8 23 4.5 23 .9 13-3.6 13-8 Q11.5-10 10-8 L10-5 3.1-8 2.8-18 Q2.4-23 0-24Z"
);

export function surface(canvas) {
  const ctx = canvas.getContext("2d");
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
  const w = Math.round(width * ratio), h = Math.round(height * ratio);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  return { ctx, width, height };
}

function routePoint(f, index) {
  const lo = Math.floor(index);
  const hi = Math.ceil(index);
  const p = f.positions[lo], q = f.positions[hi];
  return [
    p[0] + (q[0] - p[0]) * (index - lo),
    p[1] + (q[1] - p[1]) * (index - lo),
    sample(f.height, index)
  ];
}

export function createMap({ phone, estimate, flights }, change, players) {
  const canvas = document.querySelector("#air");
  const valley = document.querySelector(".valley");
  const pin = document.querySelector(".phone");
  const main = document.querySelector(".replay");
  const info = document.querySelector("#announce");
  const reset = document.querySelector(".reset");
  const legend = document.querySelector(".legend");
  const offset = legend.querySelector("span");
  const background = document.createElement("canvas");
  let view = { expanded: false, paint: null, yaw: -.07, tilt: .48 };
  let sin = Math.sin(view.yaw), cos = Math.cos(view.yaw);
  let tilt = view.tilt, rise = Math.sqrt(1 - tilt ** 2), depth = 1600;
  let ctx, width, height, ox, oy, scale, size, light, colors;
  let originY, baseScale, cameraShift, zoomOut, margin, sky, horizon;
  let user = listener(0, 0), point, drag;
  players.forEach((player, i) => {
    const jet = document.createElement("button");
    jet.type = "button";
    jet.className = "jet pass-" + (i + 1);
    jet.setAttribute("aria-label", "Play the " + player.name + " on the map");
    jet.addEventListener("click", () => player.toggle.click());
    pin.before(jet);
    player.jet = jet;
  });

  function project([x, y, metres = 0]) {
    const east = x - phone[0], south = y - phone[1];
    const u = cos * east - sin * south, v = sin * east + cos * south;
    const z = metres / 10;
    const k = scale * depth / (depth - rise * v - tilt * z);
    return { x: ox + k * u, y: oy + k * (tilt * v - rise * z) };
  }

  function fromScreen(x, y) {
    const dy = (y - oy) / scale;
    const v = dy * depth / (tilt * depth + rise * dy);
    const u = (x - ox) * (depth - rise * v) / (scale * depth);
    return listener(
      10 * (phone[0] + cos * u + sin * v - estimate[0]),
      10 * (estimate[1] - phone[1] + sin * u - cos * v)
    );
  }

  function drawPin() {
    point = project([estimate[0] + user.east / 10, estimate[1] - user.north / 10]);
    pin.style.left = point.x + "px";
    pin.style.top = point.y + "px";
  }

  function setPosition(next) {
    user = next;
    const moved = user.distance > 0;
    drawPin();
    main.classList.toggle("explore", moved);
    legend.hidden = reset.hidden = !moved;
    offset.textContent = Math.round(user.distance).toLocaleString("en") + " m from estimate";
    pin.setAttribute("aria-label", moved ? "Drag the phone, " + offset.textContent : "Drag the phone from the estimate");
    change(user);
  }

  const restore = () => {
    setPosition(listener(0, 0));
    info.textContent = "Phone returned to the estimated position.";
  };
  reset.addEventListener("click", () => {
    pin.focus({ preventScroll: true });
    restore();
  });
  pin.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    pin.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, y: event.clientY, point, moved: false };
  });
  pin.addEventListener("pointermove", event => {
    if (!drag || !pin.hasPointerCapture(event.pointerId)) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    setPosition(fromScreen(drag.point.x + dx, drag.point.y + dy));
  });
  pin.addEventListener("pointerup", event => {
    if (!drag || !pin.hasPointerCapture(event.pointerId)) return;
    if (drag.moved && user.distance < 80) restore();
  });
  pin.addEventListener("pointercancel", () => { drag = null; });
  pin.addEventListener("click", event => {
    if (!event.detail || !drag?.moved) {
      if (user.distance) restore();
      else setPosition(listener(1100, -1200));
    }
    drag = null;
  });
  pin.addEventListener("keydown", event => {
    if (event.key === "Escape" && user.distance) {
      event.preventDefault();
      return restore();
    }
    const step = event.shiftKey ? 500 : 100;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[event.key];
    if (!delta) return;
    event.preventDefault();
    setPosition(listener(user.east + delta[0], user.north + delta[1]));
  });

  function path(points, color, lineWidth, alpha = 1, dash = []) {
    ctx.beginPath();
    for (const p of points) ctx.lineTo(p.x, p.y);
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  function ring(p, r, color, alpha, ratio = 1, lineWidth = 1) {
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r, r * ratio, 0, 0, tau);
    ctx.lineWidth = lineWidth;
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function curtain(f, color) {
    const points = [], span = [];
    const start = (f.start + 35) / 2, end = (f.end + 35) / 2;
    for (let i = 0; i < f.positions.length - 1; i += .25) {
      const p = routePoint(f, i);
      const top = project(p);
      const ground = project(p.slice(0, 2));
      const distance = Math.max(0, start - i, i - end);
      const strength = .24 + .76 * Math.exp(-distance / 10);
      points.push(top);
      if (distance === 0) span.push(top);
      const fade = ctx.createLinearGradient(top.x, top.y, ground.x, ground.y);
      fade.addColorStop(0, color);
      fade.addColorStop(1, color + "00");
      path([top, ground], fade, i % 1 === 0 ? 1 : .55, strength * (i % 1 === 0 ? .44 : .2));
    }
    path(points, color, 1.25, .74, [3, 4]);
    ctx.shadowColor = color;
    ctx.shadowBlur = light ? 0 : 13;
    path(span, color, 3, .95);
    ctx.shadowBlur = 0;
    path(span, light ? color : "#ffffff", 1, .8);
  }

  function fitOrbit() {
    // Find a single framing for the whole pair, keeping every excerpt
    // and the complete listener area in frame at any camera angle.
    ox = oy = 0;
    scale = 1;
    const points = [];
    for (const flight of flights) {
      for (let t = flight.start; t <= flight.end; t += 2) {
        const p = routePoint(flight, (t + 35) / 2);
        points.push(project(p), project(p.slice(0, 2)));
      }
    }
    for (let i = 0; i < 32; i++) {
      const theta = i * tau / 32;
      points.push(project([estimate[0] + Math.cos(theta) * 175, estimate[1] + Math.sin(theta) * 175]));
    }
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const inset = Math.min(width * .12, 155);
    scale = baseScale = Math.min(
      (width - 2 * inset) / (maxX - minX),
      (height - Math.min(156, .4 * height)) / (maxY - minY),
      2.75
    );
    ox = width / 2 - (minX + maxX) * scale / 2;
    oy = originY = height / 2 - (minY + maxY) * scale / 2;
    zoomOut = cameraShift = 0;
    view.paint({ width, height, ox, oy, scale, cos, sin, tilt, rise, depth, light });
  }

  function orient(next) {
    view = next;
    sin = Math.sin(view.yaw);
    cos = Math.cos(view.yaw);
    tilt = view.tilt;
    rise = Math.sqrt(1 - tilt ** 2);
    depth = 1600 / Math.max(.001, Math.min(1, (1 - tilt) * 6));
    resize();
  }

  // Cache the static projection between changes in the camera angle.
  function resize() {
    ({ ctx, width, height } = surface(canvas));
    valley.style.transform = "";
    const rect = canvas.getBoundingClientRect(), box = valley.getBoundingClientRect();
    ox = box.x + box.width / 2 - rect.x;
    oy = originY = box.y + box.height / 2 - rect.y;
    scale = baseScale = box.width / 1000;
    size = Math.min(1.3, Math.max(.66, width / 1330));
    const nav = document.querySelector("header").getBoundingClientRect();
    const ceiling = view.expanded ? 88 : Math.max(height * .15, nav.bottom - rect.y + size * 31);
    const finish = project(routePoint(flights[1], (flights[1].end + 35) / 2));
    const lift = Math.max(0, ceiling - finish.y);
    zoomOut = Math.min(.19, .37 * lift / (originY - finish.y));
    cameraShift = lift - zoomOut * (originY - finish.y);
    light = document.documentElement.dataset.referenceTheme === "light";
    colors = light ? ["#006a54", "#b24400"] : ["#73ffda", "#ffac64"];
    if (view.paint) fitOrbit();
    sky = ctx.createLinearGradient(0, 0, 0, height);
    const top = view.expanded ? .045 : Math.max(0, (nav.bottom - rect.y - 30) / height);
    for (const [t, a] of [[0, 0], [top, 0], [top + .125, 1], [.8, 1], [1, 0]]) {
      sky.addColorStop(t, "rgba(0,0,0," + a + ")");
    }
    horizon = ctx.createLinearGradient(0, 0, width, 0);
    horizon.addColorStop(.36, "transparent");
    horizon.addColorStop(.49, "black");

    // Leave space above the frame to follow the second aircraft uphill.
    const screen = ctx;
    margin = view.paint ? 0 : height * .34;
    const h = Math.ceil(canvas.height * (1 + margin / height));
    if (background.width !== canvas.width || background.height !== h) {
      background.width = canvas.width;
      background.height = h;
    }
    ctx = background.getContext("2d");
    ctx.resetTransform();
    ctx.clearRect(0, 0, background.width, background.height);
    ctx.setTransform(screen.getTransform());
    ctx.translate(0, margin);
    ctx.lineCap = "round";
    flights.forEach((f, i) => curtain(f, colors[i]));
    ctx = screen;
    ctx.lineCap = "round";
    pin.hidden = false;
    for (const p of players) {
      p.jet.style.width = p.jet.style.height = Math.max(46, size * 62) + "px";
    }
  }

  function camera(seconds) {
    const f = flights[1];
    // Spread the adjustment over the whole excerpt so the aircraft
    // keeps advancing along its track instead of sticking to the header.
    const q = seconds / (f.end - f.start);
    const zoom = 1 - zoomOut * q;
    const pan = cameraShift * q;
    scale = baseScale * zoom;
    oy = originY + pan;
    valley.style.transform = "translate(-50%, -50%) translateY(" + pan + "px) scale(" + zoom + ")";
    drawPin();
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(background, ox * (1 - zoom), oy - (originY + margin) * zoom,
      width * zoom, (height + margin) * zoom);
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);
    if (!view.expanded && width > 875) {
      ctx.fillStyle = horizon;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.globalCompositeOperation = "source-over";
  }

  function receiver(phase, playing) {
    const ink = light ? "#10151b" : "#ffffff";
    if (user.distance) {
      const fix = project(estimate);
      path([fix, point], ink, 1, .9, [3, 4]);
      ring(fix, 8, ink, 1, tilt, 2);
    }
    ring(point, 16 * size, ink, 1, tilt, 1.6);
    for (let i = 0; i < 3; i++) {
      const t = ((phase * .16 + i / 3) % 1);
      ring(point, size * (17 + 94 * t), ink, .6 * (1 - t), tilt);
    }
    if (playing >= 0) {
      ctx.fillStyle = colors[playing];
      ctx.beginPath();
      ctx.ellipse(point.x, point.y, 7, 3.6, 0, 0, tau);
      ctx.fill();
    }
  }

  function sound(p, color, phase, active, amplitude, delay) {
    const dx = point.x - p.x, dy = point.y - p.y;
    const len = Math.hypot(dx, dy);
    if (len < 18) return;
    const direction = Math.atan2(dy, dx);
    const travel = active ? phase / delay : phase * .12;
    path([p, point], color, 1.1, active ? .9 : .68, [2, 4]);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(direction);
    ctx.lineWidth = active ? 1.8 : 1.25;
    ctx.strokeStyle = color;
    for (let i = 0; i < 5; i++) {
      const t = (travel + i / 5) % 1;
      const r = t * len;
      const angle = Math.min(.62, (active ? 30 + amplitude * 24 : 20) * size / (r + 1));
      ctx.globalAlpha = (active ? .97 : .6) * Math.sin(Math.PI * t);
      ctx.beginPath();
      ctx.arc(0, 0, r, -angle, angle);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPlane(f, i, elapsed, active, phase, amplitude) {
    // The study positions are keyed by reception time. Index zero is
    // 35 seconds before the full recording, with 2 s between samples.
    const index = (f.start + 35 + elapsed) / 2;
    const xyz = routePoint(f, index);
    const p = project(xyz), q = project(routePoint(f, index + .5));
    const ground = project(xyz.slice(0, 2));
    const color = colors[i];
    const jet = players[i].jet;
    jet.style.left = p.x + "px";
    jet.style.top = p.y + "px";
    const angle = Math.atan2(q.y - p.y, q.x - p.x) + Math.PI / 2;
    path([p, ground], color, 1, .75, [1, 4]);
    ring(ground, 7 * size, color, .9, tilt, 1.5);
    const range = Math.hypot((xyz[0] - estimate[0]) * 10 - user.east,
      (xyz[1] - estimate[1]) * 10 + user.north, xyz[2]);
    sound(p, color, phase, active, amplitude, range / 343);
    const tail = [];
    for (let n = index - 13; n <= index; n += .25) tail.push(project(routePoint(f, n)));
    const glow = ctx.createLinearGradient(tail[0].x, tail[0].y, p.x, p.y);
    glow.addColorStop(0, color + "00");
    glow.addColorStop(1, color);
    ctx.shadowColor = color;
    ctx.shadowBlur = light ? 0 : 9;
    path(tail, glow, 3.1 * size);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(angle);
    ctx.scale(size, size);
    ctx.shadowBlur = light ? 2 : active ? 24 : 13;
    ctx.strokeStyle = light ? "#fff" : "#10161d";
    ctx.lineWidth = 2.5;
    ctx.stroke(plane);
    ctx.fillStyle = color;
    ctx.fill(plane);
    ctx.restore();
    ctx.shadowBlur = 0;
  }

  function draw(times, playing, phase, amplitude) {
    camera(times[1]);
    flights.forEach((f, i) => drawPlane(f, i, times[i], playing === i, phase, amplitude));
    receiver(phase, playing);
  }

  return { resize, draw, orient };
}
