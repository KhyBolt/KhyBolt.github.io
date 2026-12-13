import { predict, sample } from "./acoustics.js";
import { setupExpanded } from "./expanded.js";
import { createMap } from "./airspace.js";
import { createSearch } from "./search.js";

const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const error = document.querySelector(".error");
const players = Array.from(document.querySelectorAll(".pass"), (article, i) => ({
  article,
  audio: article.querySelector("audio"),
  toggle: article.querySelector(".toggle"),
  input: article.querySelector("input"),
  timer: article.querySelector(".elapsed"),
  readout: article.querySelector(".pitch span"),
  cursor: article.querySelector(".cursor"),
  residual: article.querySelector(".residual"),
  path: article.querySelector("path[vector-effect]"),
  duration: Number(article.querySelector("input").max),
  name: i ? "second flyover" : "first flyover",
  time: 0,
  pendingSeek: null
}));
let map, search, flights, tracks;
let active = -1, inView = true, pending = 0, last = 0;
let audioContext, analyser, signal;
const intro = performance.now();

function warn(message) {
  error.hidden = false;
  error.textContent = message;
}

function move(user) {
  players.forEach(p => { if (p.residual) p.residual.hidden = !user.distance; });
  if (user.distance) {
    const errors = [];
    players.forEach((player, i) => {
      const measured = flights[i].hz;
      const prediction = predict(tracks[i], user.east, user.north, measured.length);
      const mse = prediction.reduce((total, hz, j) => total + (measured[j] - hz) ** 2, 0) / prediction.length;
      const rms = Math.sqrt(mse).toFixed(1);
      errors.push(rms);
      if (player.residual) player.residual.textContent = rms + " Hz RMS error";
      player.path.setAttribute("d", "M" + prediction.map((v, j) => j + " " + (160 - v).toFixed(2)).join("L"));
    });
    document.querySelector("#announce").textContent =
      "Root mean square pitch differences for the two clips are " + errors.join(" and ") + " Hz.";
  }
  requestDraw();
}

function requestDraw() {
  if (!pending && !document.hidden) pending = requestAnimationFrame(draw);
}

function draw(now) {
  pending = 0;
  const playing = active >= 0;
  const animating = !reduced.matches && now - intro < 4900;
  if (playing || (animating && inView)) requestDraw();
  if (pending && now - last < (playing ? 15 : 32)) return;
  last = now;
  if (playing) {
    const player = players[active];
    if (player.pendingSeek === null && player.audio.readyState && !player.scrub && !player.audio.seeking) {
      showTime(active, player.audio.currentTime);
    }
  }
  if (!map || !inView) return;
  let level = 0;
  if (playing && analyser && !reduced.matches) {
    analyser.getByteTimeDomainData(signal);
    for (const value of signal) level += ((value - 128) / 128) ** 2;
    level = Math.min(1, Math.sqrt(level / signal.length) * 8);
  }
  const phase = reduced.matches ? 1 : (playing ? players[active].time : Math.min(4.9, (now - intro) / 1000));
  map.draw(players.map(p => p.time), active, phase, level);
}

function showTime(i, time) {
  const p = players[i];
  p.time = Math.max(0, Math.min(time, p.duration));
  const hz = sample(flights[i].hz, p.time * 4);
  const whole = Math.floor(p.time);
  const pitch = Math.round(hz);
  if (whole !== p.lastSecond || pitch !== p.lastPitch) {
    p.timer.textContent = "0:" + String(whole).padStart(2, "0");
    p.readout.textContent = pitch;
    p.input.setAttribute("aria-valuetext", whole + " seconds, " + pitch + " Hz");
    p.lastSecond = whole;
    p.lastPitch = pitch;
  }
  p.cursor.style.setProperty("--progress", p.time / p.duration * 100 + "%");
  p.cursor.style.setProperty("--pitch", (160 - hz) * 1.25 + "%");
  p.input.value = p.time;
}

function seek(i, seconds) {
  const p = players[i];
  showTime(i, seconds);
  p.pendingSeek = p.audio.readyState ? null : p.time;
  if (p.pendingSeek === null) p.audio.currentTime = p.time;
  requestDraw();
}

// Audio is always user-initiated. The optional analyser drives the size
// of the wave fronts. The media element alone controls replay timing.
function connect(player) {
  if (!window.AudioContext || reduced.matches) return;
  try {
    audioContext ??= new AudioContext();
    if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
    if (!analyser) {
      analyser = audioContext.createAnalyser();
      analyser.fftSize = 1024;
      signal = new Uint8Array(analyser.fftSize);
      analyser.connect(audioContext.destination);
    }
    if (!player.source) {
      player.source = audioContext.createMediaElementSource(player.audio);
      player.source.connect(analyser);
    }
  } catch {
    // Browsers without a media source node retain native playback.
  }
}

function playerUI(i, playing) {
  const p = players[i];
  p.article.classList.toggle("playing", playing);
  const action = (playing ? "Pause" : "Play") + " the " + p.name;
  p.toggle.setAttribute("aria-label", action);
  p.jet.setAttribute("aria-label", action + " on the map");
  p.jet.dataset.playing = playing;
  if (playing) active = i;
  else if (active === i) active = -1;
  requestDraw();
}

// A fast drag can trigger a browser fling that swallows the next tap.
// Cancel only the gestures handled here. Vertical swipes on the
// spectrograms must still scroll the page.
function trackTouch(element, horizontal = false) {
  let start;
  element.addEventListener("touchstart", event => {
    start = event.touches[0];
  }, { passive: true });
  element.addEventListener("touchmove", event => {
    if (!event.cancelable || event.touches.length !== 1 || !start) return;
    const point = event.touches[0];
    if (!horizontal || Math.abs(point.clientX - start.clientX) > Math.abs(point.clientY - start.clientY)) {
      event.preventDefault();
    }
  }, { passive: false });
}

function prepare(player, i) {
  const { audio, toggle, input } = player;
  audio.controls = false;
  toggle.disabled = input.disabled = false;
  showTime(i, 0);
  audio.addEventListener("loadedmetadata", () => {
    // A playback frame can arrive before this event, even with readyState
    // already set. Keep the user's requested position until we can seek.
    if (player.pendingSeek !== null) {
      audio.currentTime = player.pendingSeek;
      player.pendingSeek = null;
    }
  });
  audio.addEventListener("play", () => playerUI(i, true));
  audio.addEventListener("pause", () => playerUI(i, false));
  audio.addEventListener("ended", () => {
    showTime(i, player.duration);
    playerUI(i, false);
  });
  toggle.addEventListener("click", async () => {
    if (!audio.paused) return audio.pause();
    players.forEach(other => { if (other !== player) other.audio.pause(); });
    if (player.time >= player.duration || audio.ended) seek(i, 0);
    error.hidden = true;
    connect(player);
    try {
      if (audio.error) audio.load();
      await audio.play();
    } catch (reason) {
      if (reason.name === "AbortError") return;
      playerUI(i, false);
      warn("Couldn’t play the " + player.name + ". Try again or use the audio controls below the plot.");
      audio.controls = true;
    }
  });
  trackTouch(input, true);
  input.addEventListener("input", () => seek(i, Number(input.value)));
  const scrub = event => {
    const rect = input.getBoundingClientRect();
    seek(i, player.duration * (event.clientX - rect.left) / rect.width);
  };
  input.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    input.focus({ preventScroll: true });
    input.setPointerCapture(event.pointerId);
    player.scrub = true;
    scrub(event);
  });
  input.addEventListener("pointermove", event => {
    if (player.scrub && input.hasPointerCapture(event.pointerId)) scrub(event);
  });
  input.addEventListener("lostpointercapture", () => { player.scrub = false; });
}

function resize() {
  map?.resize();
  search?.resize();
  requestDraw();
}

async function load(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(url);
  return response.json();
}

const copy = document.querySelector("#copy");
if (navigator.clipboard?.writeText) {
  const label = copy.querySelector("span");
  const commands = document.querySelector("#commands");
  let reset;
  copy.hidden = false;
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(commands.textContent);
      label.textContent = "Commands copied";
    } catch {
      const range = document.createRange();
      range.selectNodeContents(commands);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      label.textContent = "Copy the selected text";
    }
    clearTimeout(reset);
    reset = setTimeout(() => { label.textContent = "Copy commands"; }, 3000);
  });
}

try {
  const [recordings, model] = await Promise.all([load("./assets/may16/passes.json"), load("./assets/may16/model.json")]);
  flights = recordings.flights;
  tracks = model.tracks;
  flights.forEach((f, i) => { f.height = tracks[i].height; });
  map = createMap(recordings, move, players);
  search = createSearch(model, recordings, reduced);
  players.forEach(prepare);
  trackTouch(document.querySelector(".phone"));
  trackTouch(document.querySelector("#relief"));
  setupExpanded(recordings.phone, view => {
    map.orient(view);
    requestDraw();
  }, reduced);
  const observer = new ResizeObserver(resize);
  observer.observe(document.querySelector("#air"));
  observer.observe(document.querySelector("#search"));
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    if (inView) requestDraw();
  }).observe(document.querySelector("#air"));
  window.addEventListener("reference-theme", resize);
  document.addEventListener("visibilitychange", requestDraw);
  window.addEventListener("pagehide", () => players.forEach(p => p.audio.pause()));
  reduced.addEventListener("change", requestDraw);
  resize();
  document.fonts.ready.then(resize);
} catch (reason) {
  console.error(reason);
  warn("The flight replay couldn’t load. You can still listen to both recordings below the plots.");
}
