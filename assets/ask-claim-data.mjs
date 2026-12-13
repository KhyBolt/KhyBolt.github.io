const base = "https://khybolt.github.io/";
const solver = "https://github.com/KhyBolt/aircraft-doppler/blob/main/";

export const sources = Object.freeze({
  projects: Object.freeze({ label: "Featured projects", url: base + "#projects" }),
  replay: Object.freeze({ label: "Synthetic benchmark evidence", url: solver + "README.md#replay-the-synthetic-benchmark" }),
  search: Object.freeze({ label: "Synthetic search results", url: solver + "evidence/scorecard.csv" }),
  doppler: Object.freeze({ label: "Audio and Video Geolocation", url: base + "doppler/" }),
  sofa: Object.freeze({ label: "3D Moving Sofa Problem paper and Lean files", url: "https://doi.org/10.5281/zenodo.24747014" }),
  install: Object.freeze({ label: "Install Aircraft Doppler", url: "https://github.com/KhyBolt/aircraft-doppler#install" }),
  field: Object.freeze({ label: "Dayton field replay", url: base + "doppler/field/" }),
  fieldResult: Object.freeze({ label: "Field replay result", url: base + "doppler/field/#result" }),
});

function claim(topic, text, ...sourceIds) {
  return Object.freeze({ topic, text, sourceIds: Object.freeze(sourceIds) });
}

// Public launch option. Review each record before using it with a provider.
export const evidence = Object.freeze({
  about: claim("projects", "Khy’s projects include Audio and Video Geolocation, Corner Pond, the 3D Moving Sofa Problem and this portfolio.", "projects"),
  "pond-gallery": claim("pond", "Corner Pond is an idle fishing game marked Coming soon. Its gallery shows five screenshots, including the title screen.", "projects"),
  "d-method": claim("doppler", "Khy built Aircraft Doppler to estimate where an audio clip or video was recorded. It detects two flyovers and matches the changes in engine pitch to public flight tracks.", "doppler"),
  "d-inputs": claim("doppler", "One audio or video file with two flyovers from the same spot is enough. Enter the approximate start time with its time zone and a rough location. The app finds the flyovers and downloads nearby flight tracks automatically.", "install"),
  "d-use": claim("doppler", "Install Aircraft Doppler with Python 3.12 and run python -m aircraft_doppler app. Choose one recording with two flyovers. Enter the approximate start time with its time zone and a rough location. The app detects the flyovers and downloads the flight tracks for you.", "install"),
  "d-phone": claim("doppler", "The closest estimate was 8.3 m from the phone’s reported location in Livermore. The median error among the phone estimates returned with default settings at two sites was 105 m.", "doppler"),
  "d-result": claim("doppler", "In the synthetic benchmark the estimate was 14.2 m from the known microphone position. The Livermore example uses real phone recordings.", "search", "replay"),
  "d-clock": claim("doppler", "Both flyovers must fit the same location and clock offset.", "doppler"),
  "d-run": claim("doppler", "The linked Python project documents how to rerun the synthetic benchmark with Python 3.12 and the three supplied example files.", "replay"),
  "f-outcome": claim("field", "In the real Dayton field recording, the solver abstained and reported no microphone location.", "fieldResult"),
  "f-data": claim("field", "The field replay used an Eclipse Soundscapes recording from Dayton, Ohio, and historical ADS-B trajectories.", "field"),
  "f-checks": claim("field", "The registered five-minute field clip yielded one usable pitch ridge. The fit passed only half of the withheld audio blocks, and the solver abstained.", "fieldResult"),
  "f-diagnostic": claim("field", "In the registered field clip, the lowest-residual candidate was 395 m from the published station. That distance is diagnostic only. The solver abstained.", "fieldResult"),
});
