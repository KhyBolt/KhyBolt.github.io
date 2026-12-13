// Optional 3D view. The 512 × 512 height field contains little-endian
// decimetres, north first. Both layers cover the same 20 km square.
const vertex = `#version 300 es
  precision highp float;
  uniform highp usampler2D heights;
  uniform vec2 center, origin, scale;
  uniform vec4 angle;
  uniform float depth;
  out vec2 uv;
  out float distanceY;

  void main() {
    // One triangle strip with duplicate vertices at the row boundaries.
    int v = clamp(gl_VertexID % 1026 - 1, 0, 1023);
    ivec2 cell = ivec2(v / 2, gl_VertexID / 1026 + v % 2);
    uv = vec2(cell) / 511.;
    vec2 ground = uv * 2000. - vec2(600., 700.) - center;
    float elevation = float(texelFetch(heights, cell, 0).r) * .1;
    // Fourfold terrain relief, with zero at the reference level.
    float z = (elevation - 148.21) * .4;
    float east = dot(ground, vec2(angle.x, -angle.y));
    float south = dot(ground, angle.yx);
    float w = depth - (angle.w * south + angle.z * z);
    vec2 projected = vec2(east, angle.w * z - angle.z * south);
    gl_Position = vec4(origin * w + depth * scale * projected, w - .68 * depth, w);
    distanceY = south * angle.w;
  }`;

const fragment = `#version 300 es
  precision highp float;
  uniform sampler2D terrain;
  uniform bool light;
  in vec2 uv;
  in float distanceY;
  out vec4 color;
  void main() {
    vec3 tex = texture(terrain, uv, -.3).rgb;
    float fade = smoothstep(-830., -120., distanceY);
    float edge = 1. - smoothstep(.41, .5, max(abs(uv.x - .5), abs(uv.y - .5)));
    vec3 shade = max(vec3(0), tex - vec3(.024, .033, .044)) * fade * edge;
    vec3 dark = vec3(7., 9., 11.) / 255. + shade;
    vec3 paper = vec3(244., 243., 239.) / 255. - vec3(shade.g * .90);
    color = vec4(light ? paper : dark, 1.);
  }`;

export async function createTerrain(canvas, center) {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "low-power" });
  if (!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 3072) return null;

  const image = new Image();
  image.src = "./assets/may16/relief.webp";
  const [buffer] = await Promise.all([
    fetch("./assets/may16/heights.bin").then(r => r.arrayBuffer()),
    image.decode()
  ]);
  if (buffer.byteLength !== 512 * 512 * 2) throw new Error("Incomplete height data");

  const program = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER, vertex);
  attach(gl.FRAGMENT_SHADER, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const locations = {};
  for (const name of ["heights", "terrain", "center", "origin", "scale", "angle", "depth", "light"]) {
    locations[name] = gl.getUniformLocation(program, name);
  }
  function layer(name, index, filter) {
    gl.activeTexture(gl.TEXTURE0 + index);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, index ? gl.LINEAR_MIPMAP_LINEAR : filter);
    gl.uniform1i(locations[name], index);
  }
  layer("heights", 0, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16UI, 512, 512, 0, gl.RED_INTEGER, gl.UNSIGNED_SHORT, new Uint16Array(buffer));
  layer("terrain", 1, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.uniform2fv(locations.center, center);
  gl.enable(gl.DEPTH_TEST);
  if (gl.getError() !== gl.NO_ERROR) throw new Error("Terrain textures unavailable");

  return function paint({ width, height, ox, oy, scale, cos, sin, tilt, rise, depth, light }) {
    const factor = Math.min(window.devicePixelRatio || 1, 2, 3500 / width);
    const w = Math.round(width * factor), h = Math.round(height * factor);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    if (light) gl.clearColor(244 / 255, 243 / 255, 239 / 255, 1);
    else gl.clearColor(7 / 255, 9 / 255, 11 / 255, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(locations.origin, 2 * ox / width - 1, 1 - 2 * oy / height);
    gl.uniform2f(locations.scale, 2 * scale / width, 2 * scale / height);
    gl.uniform4f(locations.angle, cos, sin, tilt, rise);
    gl.uniform1f(locations.depth, depth);
    gl.uniform1i(locations.light, light);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 511 * 1026);
  };
}
