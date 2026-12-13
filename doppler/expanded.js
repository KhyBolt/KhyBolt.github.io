// Expansion preserves the live audio and both seek positions. The WebGL
// code and terrain are requested only when someone opens this view.
export function setupExpanded(center, update, reduced) {
  const panel = document.querySelector(".replay");
  const expand = document.querySelector("#expand");
  const canvas = document.querySelector("#relief");
  const tools = document.querySelector(".view-tools");
  const home = document.querySelector("#home-view");
  const overhead = document.querySelector("#overhead");
  const compass = document.querySelector(".compass");
  const status = document.querySelector(".orbit-status");
  const outside = [...document.querySelectorAll(".skip, header, main > :not(.replay), footer")];
  let active = false, paint, loading, drag, frame;
  let yaw = -.07, tilt = .48;
  const base = () => ({ expanded: active, paint: null, yaw: -.07, tilt: .48 });

  function apply() {
    frame = 0;
    const orbit = !!(active && paint);
    panel.classList.toggle("orbit", orbit);
    tools.hidden = !orbit;
    canvas.tabIndex = orbit ? 0 : -1;
    if (orbit) {
      compass.style.transform = "rotate(" + yaw + "rad)";
      const top = tilt >= 1;
      overhead.textContent = top ? "Tilt view" : "Top view";
      overhead.setAttribute("aria-pressed", top);
    }
    update(orbit ? { expanded: true, paint, yaw, tilt } : base());
  }

  function change(a, t) {
    yaw = a;
    tilt = Math.max(.26, Math.min(1, t));
    if (!frame) frame = requestAnimationFrame(apply);
  }

  function turn(a, t) {
    cancelAnimationFrame(frame);
    frame = 0;
    if (reduced.matches) return change(a, t);
    const from = performance.now(), start = yaw, elevation = tilt;
    const angle = Math.atan2(Math.sin(a - yaw), Math.cos(a - yaw));
    function tick(now) {
      const f = Math.max(0, Math.min(1, (now - from) / 550));
      const p = f * f * (3 - 2 * f);
      yaw = start + angle * p;
      tilt = f === 1 ? t : elevation + (t - elevation) * p;
      apply();
      if (f < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }

  async function enable() {
    if (paint || loading) return;
    status.textContent = "Loading terrain…";
    loading = true;
    try {
      const { createTerrain } = await import("./terrain.js");
      paint = await createTerrain(canvas, center);
    } catch {
      paint = null;
    }
    loading = false;
    status.textContent = paint ? "" : "Fixed view · 3D unavailable";
    if (active) apply();
  }

  function toggle(open) {
    cancelAnimationFrame(frame);
    frame = 0;
    active = open;
    if (open) {
      panel.parentElement.style.setProperty("--space", panel.offsetHeight - document.querySelector("header").offsetHeight + "px");
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-modal", "true");
      panel.removeAttribute("aria-labelledby");
      panel.setAttribute("aria-label", "Livermore flight replay");
    } else {
      panel.removeAttribute("role");
      panel.removeAttribute("aria-modal");
      panel.removeAttribute("aria-label");
      panel.setAttribute("aria-labelledby", "title");
    }
    outside.forEach(element => { element.inert = open; });
    panel.classList.toggle("expanded", open);
    expand.setAttribute("aria-expanded", open);
    expand.title = open ? "Close expanded replay" : "Explore map";
    expand.setAttribute("aria-label", expand.title);
    panel.scrollTop = 0;
    expand.focus({ preventScroll: true });
    apply();
    if (open) enable();
  }

  canvas.removeAttribute("aria-hidden");
  canvas.setAttribute("role", "group");
  canvas.setAttribute("aria-label", "Terrain. Use arrow keys to rotate or tilt the map. Press Home to reset.");
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    paint = null;
    status.textContent = "Fixed view · 3D unavailable";
    apply();
  });
  canvas.addEventListener("webglcontextrestored", () => { if (active) enable(); });
  canvas.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    cancelAnimationFrame(frame);
    frame = 0;
    canvas.setPointerCapture(event.pointerId);
    drag = { yaw, tilt, x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener("pointermove", event => {
    if (!drag || !canvas.hasPointerCapture(event.pointerId)) return;
    const a = drag.yaw + (event.clientX - drag.x) * 4 / Math.min(900, canvas.clientWidth);
    const t = drag.tilt + (event.clientY - drag.y) * 1.2 / canvas.clientHeight;
    change(a, t);
  });
  canvas.addEventListener("lostpointercapture", () => { drag = null; });
  canvas.addEventListener("keydown", event => {
    if (event.key === "Home") {
      event.preventDefault();
      return turn(-.07, .48);
    }
    const delta = { ArrowLeft: [-.15, 0], ArrowRight: [.15, 0], ArrowUp: [0, .075], ArrowDown: [0, -.075] }[event.key];
    if (!delta) return;
    event.preventDefault();
    cancelAnimationFrame(frame);
    frame = 0;
    change(yaw + delta[0], tilt + delta[1]);
  });
  home.addEventListener("click", () => turn(-.07, .48));
  overhead.addEventListener("click", () => turn(tilt > .999 ? -.07 : 0, tilt > .999 ? .48 : 1));
  expand.addEventListener("click", () => toggle(!active));
  document.addEventListener("keydown", event => {
    if (!active || event.defaultPrevented) return;
    if (event.key === "Tab") {
      const first = panel.querySelector(".orbit #relief, .jet");
      const last = panel.querySelector(".pass-2 input");
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
      return;
    }
    if (event.key !== "Escape") return;
    event.preventDefault();
    toggle(false);
  });
  expand.hidden = false;
}
