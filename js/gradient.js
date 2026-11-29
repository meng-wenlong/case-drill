// 跟随鼠标流动的 WebGL 渐变背景。没有 WebGL 时退回 CSS 渐变（见 style.css 的 body 背景）。
const FRAG = `
precision mediump float;
uniform vec2 uRes; uniform float uT; uniform vec2 uM;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
vec3 add(vec3 col, vec2 uv, vec2 c, float r, vec3 k){
  float d = length(uv - c);
  return mix(col, k, exp(-d*d/(r*r)) * 0.9);
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float a = uRes.x / uRes.y;
  uv.x *= a;
  float t = uT * 0.07;
  uv += 0.045 * vec2(sin(uv.y*3.1 + t*2.0), cos(uv.x*2.7 - t*1.6));
  vec3 col = vec3(0.972, 0.968, 0.988);
  col = add(col, uv, vec2(a*(0.18+0.08*sin(t*1.3)), 0.80+0.07*cos(t)),        0.42, vec3(0.80,0.74,1.00)); // lavender
  col = add(col, uv, vec2(a*(0.86+0.06*cos(t*1.1)), 0.78+0.08*sin(t*0.9)),    0.40, vec3(1.00,0.80,0.68)); // peach
  col = add(col, uv, vec2(a*(0.62+0.10*sin(t*0.7)), 0.30+0.08*cos(t*1.4)),    0.46, vec3(0.66,0.84,1.00)); // sky
  col = add(col, uv, vec2(a*(0.22+0.07*cos(t*0.8)), 0.18+0.06*sin(t*1.2)),    0.36, vec3(0.70,0.95,0.84)); // mint
  col = add(col, uv, vec2(uM.x*a, uM.y),                                       0.30, vec3(1.00,0.74,0.88)); // pink follows cursor
  col += (hash(gl_FragCoord.xy + uT) - 0.5) * 0.018; // grain
  gl_FragColor = vec4(col, 1.0);
}`;
const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';

export function initGradient(canvas) {
  const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: false });
  if (!gl) { canvas.remove(); return; }
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { canvas.remove(); return; }
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const uRes = gl.getUniformLocation(prog, 'uRes');
  const uT = gl.getUniformLocation(prog, 'uT');
  const uM = gl.getUniformLocation(prog, 'uM');

  const scale = 0.5; // 渐变很柔，半分辨率渲染足够，也更省电
  const resize = () => {
    canvas.width = Math.max(1, innerWidth * scale);
    canvas.height = Math.max(1, innerHeight * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  resize();
  addEventListener('resize', resize);

  const target = { x: 0.7, y: 0.6 }, m = { x: 0.7, y: 0.6 };
  addEventListener('pointermove', (e) => { target.x = e.clientX / innerWidth; target.y = 1 - e.clientY / innerHeight; });

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const t0 = performance.now();
  const frame = (now) => {
    m.x += (target.x - m.x) * 0.04; m.y += (target.y - m.y) * 0.04;
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uT, still ? 8 : (now - t0) / 1000);
    gl.uniform2f(uM, m.x, m.y);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!still) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
