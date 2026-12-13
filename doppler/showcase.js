(() => {
  "use strict";

  const chart = document.querySelector(".chart");
  const compare = chart.querySelector(".compare");
  const detail = document.querySelector("#distance");
  const error = document.querySelector("#error");
  const players = [...document.querySelectorAll(".pass")];
  const routes = chart.querySelectorAll(".route");

  function zoom(show) {
    compare.setAttribute("aria-expanded", String(show));
    compare.querySelector("span").textContent = show ? "Flight paths" : "Compare positions";
    detail.hidden = !show;
  }

  compare.hidden = false;
  compare.addEventListener("click", () => zoom(detail.hidden));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !detail.hidden) zoom(false);
  });

  function warn(message) {
    error.hidden = false;
    error.textContent = message;
  }

  function interpolate(a, b, f) {
    return a + (b - a) * f;
  }

  // The study paths are sampled every two seconds from 35 s before each
  // file starts. Their timestamps include estimated sound travel time.
  function at(flight, seconds) {
    const t = (seconds + 35) / 2;
    const index = Math.floor(t);
    const [x, y] = flight.positions[index];
    const [u, v] = flight.positions[index + 1];
    return [interpolate(x, u, t - index), interpolate(y, v, t - index)];
  }

  function drawRoute(route, flight, phone) {
    const icon = route.querySelector("use");
    const line = route.querySelector(".line");
    const path = points => "M" + points.join("L");
    route.querySelector(".trail").setAttribute("d", path(flight.positions));
    const segment = [];
    for (let t = flight.start; t <= flight.end; ++t) segment.push(at(flight, t));
    route.querySelector(".segment").setAttribute("d", path(segment));
    route.classList.add("ready");
    return seconds => {
      const [x, y] = at(flight, flight.start + seconds);
      const [u, v] = at(flight, flight.start + seconds + .5);
      const heading = Math.atan2(u - x, y - v) * 180 / Math.PI;
      icon.setAttribute("transform", `translate(${x} ${y}) rotate(${heading})`);
      line.setAttribute("d", path([[x, y], phone]));
    };
  }

  function connect(player, index, data) {
    const audio = player.querySelector("audio");
    const button = player.querySelector(".toggle");
    const label = player.querySelector("h2").textContent.toLowerCase();
    const slider = player.querySelector("input");
    const elapsed = player.querySelector(".elapsed");
    const pitch = player.querySelector(".pitch");
    const spectrum = player.querySelector(".spectrum");
    const duration = Number(slider.max);
    const route = routes[index];
    const flight = data?.flights[index];
    const position = flight && drawRoute(route, flight, data.phone);
    let frame;
    let lastSecond, lastHz;

    function pauseOthers() {
      for (const other of players) {
        if (other !== player) other.querySelector("audio").pause();
      }
    }

    function render() {
      const now = Math.min(audio.currentTime, duration);
      const second = Math.floor(now);
      slider.value = now;
      if (second !== lastSecond) {
        slider.setAttribute("aria-valuetext", `${second} of ${duration} seconds`);
        elapsed.textContent = "0:" + String(second).padStart(2, "0");
        lastSecond = second;
      }
      spectrum.style.setProperty("--x", 100 * now / duration + "%");
      if (!flight) return;
      position(now);
      // The pitch trace is sampled four times per second, from 80 to 160 Hz.
      const i = Math.min(flight.hz.length - 2, Math.floor(4 * now));
      const hz = interpolate(flight.hz[i], flight.hz[i + 1], 4 * now - i);
      if (Math.round(hz) !== lastHz) {
        lastHz = Math.round(hz);
        pitch.textContent = lastHz + " Hz";
      }
      spectrum.style.setProperty("--y", 100 * (160 - hz) / 80 + "%");
    }

    function update() {
      render();
      if (!audio.paused && !audio.ended) frame = requestAnimationFrame(update);
    }

    function state() {
      const playing = !audio.paused && !audio.ended;
      button.setAttribute("aria-label", (playing ? "Pause" : "Play") + " the " + label);
      player.classList.toggle("playing", playing);
      route.classList.toggle("active", playing);
      chart.classList.toggle("playing", !!chart.querySelector(".active"));
      cancelAnimationFrame(frame);
      update();
    }

    button.disabled = false;
    button.addEventListener("click", async () => {
      if (!audio.paused) {
        audio.pause();
        return;
      }
      pauseOthers();
      zoom(false);
      if (audio.ended || audio.currentTime >= duration) audio.currentTime = 0;
      try {
        await audio.play();
      } catch (e) {
        if (e.name !== "AbortError") warn("The recording couldn’t play. Check your connection and try again.");
      }
    });
    slider.addEventListener("input", () => {
      pauseOthers();
      zoom(false);
      audio.currentTime = Number(slider.value);
      render();
    });
    audio.addEventListener("seeked", render);
    for (const event of ["play", "pause", "ended"]) audio.addEventListener(event, state);
    if (!flight) {
      pitch.hidden = true;
      spectrum.querySelector("i").hidden = true;
    }
    render();
  }

  fetch("./assets/may16/passes.json")
    .then(response => {
      if (!response.ok) throw new Error();
      return response.json();
    })
    .catch(() => warn("The flight paths didn’t load. You can still play both recordings."))
    .then(data => players.forEach((player, i) => connect(player, i, data)));
})();
