import { surface } from "./airspace.js";

const mix = (a, b, t) => a + (b - a) * t;
const clamp = value => Math.min(1, Math.max(0, value));
const ease = t => t * t * (3 - 2 * t);

export function createSearch(model, recording, reduced) {
  const canvas = document.querySelector("#search");
  const replay = document.querySelector("#reveal");
  const steps = [...document.querySelectorAll(".steps button")];
  const captions = [
    "441 positions across ten kilometres. Brighter points show better pitch matches.",
    "42 more positions tested on a 25 metre grid. Brighter points show better pitch matches.",
    canvas.getAttribute("aria-label")
  ];
  const [xe, yn] = model.estimate;
  const east = (recording.estimate[0] - recording.phone[0]) * 10;
  const south = (recording.estimate[1] - recording.phone[1]) * 10;
  const stages = model.stages.map(rows => {
    const values = rows.map(row => Math.log(row[2]));
    const best = Math.min(...values), worst = Math.max(...values);
    return rows.map(([x, y], i) => ({
      x: x - xe, y: yn - y, fit: (worst - values[i]) / (worst - best)
    }));
  });
  let ctx, width, height, frames, colors, font;
  let progress = 2, playing = false, frame;
  // North-up imagery in ground metres. The wide view is centred on
  // the search area. Both closer views are centred on the estimate.
  const tiles = [
    { name: "valley", metres: 32000, x: -xe, y: yn },
    { name: "district", metres: 2400, x: 0, y: 0 },
    { name: "block", metres: 150, x: 0, y: 0 }
  ];
  const nearResult = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    nearResult.disconnect();
    for (const tile of tiles) {
      const image = new Image();
      image.decoding = "async";
      image.onload = () => {
        tile.image = image;
        if (frames) draw();
      };
      image.src = "./assets/may16/search-" + tile.name + ".webp";
    }
  }, { rootMargin: "550px" });
  nearResult.observe(canvas);
  document.querySelector(".search-controls").hidden = false;

  function basemap(x, y, scale) {
    // Crossfade only once the higher-resolution tile covers the viewport.
    const extent = 2 * Math.max(x, width - x, y, height - y) / scale;
    let base, detail, blend;
    for (const tile of tiles) {
      if (!tile.image) continue;
      if (tile === tiles[0] || extent <= tile.metres * .8) base = tile;
      else if (extent < tile.metres) {
        detail = tile;
        blend = ease((1 - extent / tile.metres) * 5);
      }
    }
    function paint(tile) {
      const size = scale * tile.metres;
      ctx.drawImage(tile.image, x + tile.x * scale - size / 2, y + tile.y * scale - size / 2, size, size);
    }
    if (base) paint(base);
    if (detail) {
      ctx.globalAlpha = blend;
      paint(detail);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = colors.ground;
    ctx.globalAlpha = .48 + .1 * Math.min(progress, 1) - .19 * clamp(progress - 1);
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = 1;
    const shade = ctx.createLinearGradient(0, 0, 0, height);
    shade.addColorStop(0, colors.ground);
    shade.addColorStop(.18, "transparent");
    shade.addColorStop(.8, "transparent");
    shade.addColorStop(1, colors.ground);
    ctx.fillStyle = shade;
    ctx.globalAlpha = .8;
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = 1;
  }

  function line(x, y, u, v, color, opacity = 1, weight = 1) {
    ctx.strokeStyle = color;
    ctx.globalAlpha = opacity;
    ctx.lineWidth = weight;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(u, v);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function type(text, x, y, align = "left", color = colors.ink, scale = 1) {
    ctx.font = "480 " + font * scale + "px 'Geist Mono', monospace";
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.strokeStyle = colors.ground;
    ctx.lineJoin = "round";
    ctx.lineWidth = 3.2;
    ctx.globalAlpha = .8;
    ctx.strokeText(text, x, y);
    ctx.globalAlpha = 1;
    ctx.shadowColor = colors.ground;
    ctx.shadowBlur = 4;
    ctx.fillText(text, x, y);
    ctx.shadowBlur = 0;
  }

  function dot(x, y, radius, color, hollow = false) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    if (hollow) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else {
      ctx.fillStyle = color;
      ctx.fill();
    }
  }

  function grid(x, y, size, alpha) {
    if (alpha <= 0 || size < 6) return;
    const a = (x % size + size) % size;
    const b = (y % size + size) % size;
    for (let u = a; u < width; u += size) {
      line(u, 0, u, height, colors.ink, .105 * alpha);
      if (size < 17 || progress < 1.65) continue;
      for (let v = b; v < height; v += size) {
        line(u - 1.7, v, u + 1.7, v, colors.ink, .32 * alpha);
        line(u, v - 1.7, u, v + 1.7, colors.ink, .32 * alpha);
      }
    }
    for (let v = b; v < height; v += size) line(0, v, width, v, colors.ink, .105 * alpha);
  }

  function compare(x, y, scale) {
    const a = x - east * scale, b = y - south * scale;
    const midwayX = (a + x) / 2, midwayY = (b + y) / 2;
    line(a, b, x, y, colors.ground, .85, 3.5);
    ctx.setLineDash([5, 5]);
    line(a, b, x, y, colors.ink, .9, 1.5);
    ctx.setLineDash([]);
    dot(a, b, 8, colors.ground);
    dot(a, b, 8, colors.ink, true);
    dot(a, b, 2, colors.ink);
    dot(x, y, 13, colors.ground);
    dot(x, y, 7, colors.mint);
    dot(x, y, 13, colors.mint, true);
    type("Recording", a - 18, b, "right");
    type("Estimate", x + 23, y, "left", colors.mint);
    type(recording.miss + " m", midwayX + 15, midwayY, "left", colors.ink, 1.38);
    const unitY = height - 18, bar = scale * 5;
    line(12, unitY, 12 + bar, unitY, colors.ink, .8, 1.5);
    for (const s of [12, 12 + bar]) line(s, unitY - 4, s, unitY + 4, colors.ink, .8, 1.5);
    type("5 m", 22 + bar, unitY, "left", colors.soft, .92);
  }

  function draw() {
    const index = Math.min(Math.floor(progress), 1);
    const a = frames[index], b = frames[index + 1], t = progress - index;
    // Interpolate the estimate in screen space to keep it visible while
    // traversing three orders of magnitude in ground scale.
    const scale = Math.exp(mix(Math.log(a.scale), Math.log(b.scale), t));
    const x = mix(a.x, b.x, t), y = mix(a.y, b.y, t);
    ctx.clearRect(0, 0, width, height);
    basemap(x, y, scale);
    grid(x - xe * scale, y + yn * scale, scale * 500, .62 * clamp(1.3 - progress));
    grid(x - xe * scale, y + yn * scale, scale * 25, .6 * clamp(1 - Math.abs(progress - 1)));
    grid(x - east * scale, y - south * scale, scale * 5, clamp((progress - 1.45) * 2));
    stages.forEach((rows, level) => {
      const visible = clamp(1 - Math.abs(progress - level));
      if (!visible) return;
      const r = Math.max(3, Math.min(width, height) / 94);
      for (const point of rows) {
        const u = x + scale * point.x, v = y + scale * point.y;
        ctx.globalAlpha = visible * (.56 + .44 * point.fit);
        dot(u, v, r * (.62 + .69 * point.fit), point.fit > .24 ? colors.mint : colors.soft);
      }
      ctx.globalAlpha = 1;
    });
    if (progress > 1.86) compare(x, y, scale);
    else {
      if (progress === 0 || progress === 1) {
        type(stages[progress].length + " positions", 12, 17, "left", colors.secondary);
        type(progress ? "25 m grid" : "500 m grid", width - 12, 17, "right", colors.secondary);
        type("Larger dots fit the pitch better", width - 12, height - 17, "right", colors.secondary, .94);
      }
      const box = Math.max(9, scale * (progress < 1 ? 250 : 32));
      const next = frames[index + 1];
      const u = x + (width / 2 - next.x) * scale / next.scale;
      const v = y + (height / 2 - next.y) * scale / next.scale;
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = colors.ink;
      ctx.strokeRect(u - box, v - box, box * 2, box * 2);
    }
  }

  function resize() {
    ({ ctx, width, height } = surface(canvas));
    colors = {};
    const css = getComputedStyle(canvas);
    for (const key of ["ink", "ground", "mint", "soft", "secondary"]) colors[key] = css.getPropertyValue("--" + key).trim();
    font = Math.min(16, Math.max(10.5, width / 40));
    const span = Math.min(width - 30, height - 78);
    const detail = Math.max(5, width / 116, height / 66);
    frames = [
      { x: width / 2 + xe * span / 10000, y: height / 2 - yn * span / 10000, scale: span / 10000 },
      { x: width / 2 + (xe - 3400) * span / 500, y: height / 2 - (yn + 3535) * span / 500, scale: span / 500 },
      { x: width / 2 + east * detail / 2, y: height / 2 + south * detail / 2, scale: detail }
    ];
    draw();
  }

  function label(i) {
    steps.forEach((step, index) => step.setAttribute("aria-pressed", index === i));
    canvas.setAttribute("aria-label", captions[i]);
    const text = playing ? "Stop replay" : reduced.matches ? "Next view" : "Replay search";
    replay.querySelector("span").textContent = text;
    replay.setAttribute("aria-label", text);
  }

  // Only the explicit result link cues the zoom. Scrolling past the
  // section leaves the final measurement still and immediately readable.
  const onScreen = new IntersectionObserver(([entry]) => {
    if (entry.intersectionRatio >= .48) {
      onScreen.disconnect();
      if (!reduced.matches && !playing) start();
    }
  }, { threshold: .48 });
  document.querySelector(".read-result").addEventListener("click", event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (reduced.matches) return show(2);
    show(0);
    onScreen.observe(canvas);
  });

  function show(index) {
    onScreen.disconnect();
    cancelAnimationFrame(frame);
    playing = false;
    progress = index;
    label(index);
    draw();
  }

  function start() {
    onScreen.disconnect();
    if (playing) return show(Math.round(progress));
    if (reduced.matches) return show((Math.round(progress) + 1) % 3);
    const start = performance.now();
    playing = true;
    label(0);
    function tick(now) {
      const time = Math.max(0, now - start);
      if (time >= 5200) return show(2);
      const index = time < 2600 ? 0 : 1;
      if (Math.floor(progress) !== index) label(index);
      progress = index + ease(clamp((time % 2600 - 1300) / 1300));
      draw();
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }

  steps.forEach((step, index) => step.addEventListener("click", () => show(index)));
  replay.addEventListener("click", start);
  reduced.addEventListener("change", () => show(2));
  label(2);
  return { resize };
}
