// The matched flights are sampled at emission time in the solver's local
// east/north/up frame. Each row stores seconds relative to the excerpt,
// position in metres and velocity in m/s. Keep the clock and source tone
// fixed while the listener moves. Only the predicted curve changes.
const soundSpeed = 343;

export function predict({ flight, source }, east, north, count) {
  const tones = [];
  let lastTime, lastPitch;
  for (const [time, x, y, z, vx, vy, vz] of flight) {
    const dx = x - east;
    const dy = y - north;
    const distance = Math.hypot(dx, dy, z);
    const arrival = time + distance / soundSpeed;
    const rate = (dx * vx + dy * vy + z * vz) / distance;
    const pitch = source / (1 + rate / soundSpeed);
    while (tones.length < count && tones.length / 4 <= arrival) {
      const fraction = (tones.length / 4 - lastTime) / (arrival - lastTime);
      tones.push(lastPitch + fraction * (pitch - lastPitch));
    }
    if (tones.length === count) return tones;
    lastTime = arrival;
    lastPitch = pitch;
  }
  throw new Error("Flight does not cover this excerpt");
}

// Keep the phone inside the area covered by both time series, even when
// a pointer is dragged off the page. Coordinates are relative to the fix.
const radius = 1750;
export function listener(east, north) {
  const d = Math.hypot(east, north);
  const k = Math.min(1, radius / (d || 1));
  return { east: east * k, north: north * k, distance: Math.min(radius, d) };
}

export function sample(values, t) {
  const i = Math.max(0, Math.min(values.length - 1, t));
  const low = Math.floor(i), high = Math.ceil(i);
  return values[low] + (values[high] - values[low]) * (i - low);
}
