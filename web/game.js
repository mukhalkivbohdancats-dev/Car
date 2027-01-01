import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { clamp } = THREE.MathUtils;
const msg = document.getElementById('msg'), speedEl = document.getElementById('speed');
window.onerror = e => { msg.textContent = e; };

const R = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
R.setPixelRatio(Math.min(devicePixelRatio, 1.5));
document.body.prepend(R.domElement);
const scene = new THREE.Scene();
const sky = canvasTex(1024, c => {
  const gr = c.createLinearGradient(0, 0, 0, 1024);
  for (const [at, col] of [[0, '#2f62b0'], [0.4, '#8fbbe8'], [0.495, '#dde8f0'], [0.51, '#777'], [1, '#333']]) gr.addColorStop(at, col);
  c.fillStyle = gr;
  c.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 260; i++) {
    const x = (i * 397) % 960 + 32, y = 250 + (i * 131) % 200, r = 8 + (i * 53) % 30;
    const cl = c.createRadialGradient(x, y, 0, x, y, r);
    cl.addColorStop(0, 'rgba(255,255,255,.22)');
    cl.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = cl;
    c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
});
sky.mapping = THREE.EquirectangularReflectionMapping;
scene.background = sky;
scene.fog = new THREE.Fog(0xd2dfe9, 90, 430);
scene.environment = new THREE.PMREMGenerator(R).fromEquirectangular(sky).texture;
const cam = new THREE.PerspectiveCamera(60, 1, 0.06, 900);
scene.add(new THREE.HemisphereLight(0xffffff, 0x555555, 0.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
R.shadowMap.enabled = true;
R.shadowMap.type = THREE.PCFSoftShadowMap;
R.shadowMap.autoUpdate = false;
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 40 });
sun.shadow.bias = -0.0004;
scene.add(sun, sun.target);
function resize() {
  R.setSize(innerWidth, innerHeight);
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// сіра платформа
const HALF = 250;
function canvasTex(size, paint) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  paint(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const tex = canvasTex(256, g => {
  g.fillStyle = '#7d7d7d';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const c = 112 + Math.random() * 28 | 0;
    g.fillStyle = `rgb(${c},${c},${c})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  g.strokeStyle = '#666';
  g.lineWidth = 4;
  g.strokeRect(0, 0, 256, 256);
});
tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
tex.repeat.set(50, 50);
tex.anisotropy = R.capabilities.getMaxAnisotropy();
const ground = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), new THREE.MeshLambertMaterial({ map: tex }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
const wallMat = new THREE.MeshLambertMaterial({ color: 0x555555 });
for (const [x, z, w, d] of [[0, HALF, 500, 1], [0, -HALF, 500, 1], [HALF, 0, 1, 500], [-HALF, 0, 1, 500]]) {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 1.2, d), wallMat);
  wall.position.set(x, 0.6, z);
  scene.add(wall);
}

// сліди дрифту: фіксований буфер, пам'ять не росте
const MAX = 3000, pos = new Float32Array(MAX * 18);
const attr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
const skid = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', attr),
  new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.6, depthWrite: false,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
skid.frustumCulled = false;
scene.add(skid);
let skidN = 0;
const prev = [null, null];
function mark(i, p) {
  const q = prev[i];
  if (!q) { prev[i] = p; return; }
  const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz);
  if (d < 0.25) return;
  const nx = -dz / d * 0.13, nz = dx / d * 0.13, o = (skidN++ % MAX) * 18;
  const a = [q.x + nx, 0.015, q.z + nz], b = [q.x - nx, 0.015, q.z - nz];
  const c = [p.x + nx, 0.015, p.z + nz], e = [p.x - nx, 0.015, p.z - nz];
  pos.set([...a, ...b, ...c, ...c, ...b, ...e], o);
  attr.addUpdateRange(o, 18);
  attr.needsUpdate = true;
  prev[i] = p;
}

// машина
const car = new THREE.Group(), chassis = new THREE.Group();
car.add(chassis);
scene.add(car);
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 5.6), new THREE.MeshBasicMaterial({
  transparent: true, depthWrite: false, map: canvasTex(128, g => {
    g.filter = 'blur(10px)';
    g.fillStyle = 'rgba(0,0,0,.3)';
    g.fillRect(28, 20, 72, 88);
  }) }));
shadow.rotation.x = -Math.PI / 2;
shadow.position.y = 0.008;
car.add(shadow);

let P = null, tail = null, fpv = false;
new GLTFLoader().load('car.glb', gltf => {
  const m = gltf.scene;
  const get = n => {
    const o = m.getObjectByName(n);
    if (!o) throw new Error('У car.glb немає об’єкта ' + n);
    return o;
  };
  const parts = {
    wheels: ['WheelFL', 'WheelFR', 'WheelRL', 'WheelRR'].map(get),
    sw: get('SteeringWheel'), eye: get('Eye'), hide: [get('Head'), get('Glass')],
    arms: ['L', 'R'].map(s => ({ side: s === 'L' ? 1 : -1, sh: get('Shoulder' + s), w: get('Wrist' + s),
      up: get('Upper' + s), fo: get('Fore' + s) }))
  };
  parts.swBase = parts.sw.quaternion.clone();
  get('Body').traverse(o => {
    if (o.material && o.material.name === 'Tail') o.material = tail = tail || o.material.clone();
  });
  m.traverse(o => {
    if (o.material && o.material.name === 'Glass') Object.assign(o.material, { transparent: true, opacity: 0.5, depthWrite: false });
  });
  m.traverse(o => { if (o.isMesh) o.castShadow = true; });
  chassis.add(...m.children);
  parts.wheels.forEach(w => car.add(w));
  P = parts;
  msg.textContent = '';
}, undefined, e => { msg.textContent = 'Помилка car.glb: ' + e.message; });

// дзеркала: ліве і салонне, малюються по черзі лише з кабіни
function glassShape(hw, hh) {
  const p = [0, 0, 0], uv = [0.5, 0.5], idx = [], sg = v => Math.sign(v) * Math.abs(v) ** 0.6;
  for (let i = 0; i < 32; i++) {
    const t = i / 32 * Math.PI * 2, x = hw * sg(Math.cos(t)), y = hh * sg(Math.sin(t));
    p.push(x, y, 0);
    uv.push(0.5 - x / (2 * hw), 0.5 + y / (2 * hh));
    idx.push(0, i + 1, (i + 1) % 32 + 1);
  }
  const geo = new THREE.BufferGeometry().setIndex(idx);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  return geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
}
const mirrors = [
  { at: V(1.07, 1.01, 0.4555), eye: V(1.07, 1.01, 0.44), hw: 0.1008, hh: 0.0538, fov: 22, yaw: -0.16 },
  { at: V(0.08, 1.22, 0.083), eye: V(0.08, 1.22, 0.07), hw: 0.086, hh: 0.031, fov: 16, yaw: 0 }
].map(m => {
  m.rt = new THREE.WebGLRenderTarget(320, Math.round(320 * m.hh / m.hw));
  m.cam = new THREE.PerspectiveCamera(m.fov, m.hw / m.hh, 0.08, 400);
  m.q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), m.yaw);
  m.mesh = new THREE.Mesh(glassShape(m.hw, m.hh), new THREE.MeshBasicMaterial({ map: m.rt.texture }));
  m.mesh.position.copy(m.at);
  m.mesh.rotation.y = Math.PI;
  m.mesh.visible = false;
  chassis.add(m.mesh);
  return m;
});
let frame = 0;
function drawMirrors() {
  if (!fpv) return;
  const m = mirrors[frame++ % 2];
  chassis.localToWorld(m.cam.position.copy(m.eye));
  chassis.getWorldQuaternion(m.cam.quaternion).multiply(m.q);
  R.setRenderTarget(m.rt);
  R.render(scene, m.cam);
  R.setRenderTarget(null);
}

// приладова панель: тахометр, передача, спідометр
const dc = document.createElement('canvas');
dc.width = 512;
dc.height = 192;
const dg = dc.getContext('2d'), dtex = new THREE.CanvasTexture(dc);
dtex.colorSpace = THREE.SRGBColorSpace;
const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.12), new THREE.MeshBasicMaterial({ map: dtex }));
panel.position.set(0.40, 0.855, 0.35);
panel.rotation.y = Math.PI;
chassis.add(panel);
function dial(x, value, max, step) {
  dg.strokeStyle = '#3ad';
  dg.lineWidth = 6;
  dg.beginPath();
  dg.arc(x, 98, 82, 0.75 * Math.PI, 2.25 * Math.PI);
  dg.stroke();
  dg.fillStyle = '#fff';
  dg.font = '17px sans-serif';
  for (let k = 0; k <= max; k += step) {
    const a = (0.75 + 1.5 * k / max) * Math.PI;
    dg.fillText(k, x + 62 * Math.cos(a), 104 + 62 * Math.sin(a));
  }
  const a = (0.75 + 1.5 * clamp(value / max, 0, 1)) * Math.PI;
  dg.strokeStyle = '#f32';
  dg.lineWidth = 6;
  dg.beginPath();
  dg.moveTo(x, 98);
  dg.lineTo(x + 74 * Math.cos(a), 98 + 74 * Math.sin(a));
  dg.stroke();
}
const ENG = { rpm: 900, gear: 'N' }, TOP = [0, 45, 80, 115, 145, 200];
let dashT = 1;
function cluster(dt) {
  dashT += dt;
  if (!fpv || dashT < 0.05) return;
  dashT = 0;
  const kmh = Math.abs(S.f) * 3.6;
  dg.fillStyle = '#080b10';
  dg.fillRect(0, 0, 512, 192);
  dg.textAlign = 'center';
  dial(100, ENG.rpm / 1000, 8, 1);
  dial(412, kmh, 200, 40);
  dg.fillStyle = '#6cf';
  dg.font = 'bold 58px sans-serif';
  dg.fillText(ENG.gear, 256, 98);
  dg.font = '22px sans-serif';
  dg.fillText(Math.round(kmh) + ' км/год', 256, 142);
  dtex.needsUpdate = true;
}

// звук двигуна і вереск шин (вмикається з першим дотиком)
let au = null;
function sound() {
  if (au) { au.ctx.resume(); return; }
  const ctx = new AudioContext(), eng = ctx.createGain(), lp = ctx.createBiquadFilter(), sq = ctx.createGain();
  eng.gain.value = sq.gain.value = 0;
  lp.connect(eng).connect(ctx.destination);
  const osc = [['sawtooth', 0.5], ['square', 0.35], ['sawtooth', 0.18]].map(([type, vol]) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    g.gain.value = vol;
    o.connect(g).connect(lp);
    o.start();
    return o;
  });
  const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource(), bp = ctx.createBiquadFilter();
  noise.buffer = buf;
  noise.loop = true;
  bp.type = 'bandpass';
  bp.frequency.value = 1300;
  bp.Q.value = 7;
  noise.connect(bp).connect(sq).connect(ctx.destination);
  noise.start();
  au = { ctx, osc, lp, eng, sq };
}
function engine(dt) {
  const v = Math.abs(S.f) * 3.6;
  let g = 1;
  while (g < 5 && v > TOP[g]) g++;
  const base = g === 1 ? 900 : 3200;
  const target = base + (v - TOP[g - 1]) / (TOP[g] - TOP[g - 1]) * (6800 - base) + (key.f ? 500 + 900 * S.drift : 0);
  ENG.rpm += (clamp(target, 900, 7600) - ENG.rpm) * Math.min(1, dt * 8);
  ENG.gear = S.f < -0.5 ? 'R' : v < 1 ? 'N' : g;
  if (!au) return;
  const t = au.ctx.currentTime, f = ENG.rpm / 30;
  [1, 0.5, 1.51].forEach((k, i) => au.osc[i].frequency.setTargetAtTime(f * k, t, 0.03));
  au.lp.frequency.setTargetAtTime(300 + ENG.rpm * 0.22, t, 0.05);
  au.eng.gain.setTargetAtTime(key.f || key.b ? 0.16 : 0.08, t, 0.08);
  au.sq.gain.setTargetAtTime(skidding ? Math.min(0.3, 0.06 + Math.abs(S.l) * 0.025) : 0, t, 0.08);
}

// дим з-під задніх коліс
const puffTex = canvasTex(64, g => {
  const r = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  r.addColorStop(0, 'rgba(255,255,255,.8)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
});
const puffs = Array.from({ length: 96 }, () => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, depthWrite: false }));
  s.visible = false;
  scene.add(s);
  return s;
});
let puffN = 0, puffT = 0;
function smoke(dt) {
  puffT += dt;
  if (skidding && puffT > 0.022) {
    puffT = 0;
    for (const i of [2, 3]) {
      const s = puffs[puffN++ % puffs.length];
      P.wheels[i].getWorldPosition(s.position);
      s.position.y = 0.2;
      s.life = 1;
      s.vel = V(S.vx * 0.6, 0, S.vz * 0.6);
      s.visible = true;
    }
  }
  for (const s of puffs) {
    if (!s.visible) continue;
    s.life -= dt * 1.1;
    if (s.life <= 0) { s.visible = false; continue; }
    s.position.addScaledVector(s.vel, dt);
    s.vel.multiplyScalar(Math.max(0, 1 - 3 * dt));
    s.position.y += dt * 0.5;
    s.scale.setScalar(0.5 + (1 - s.life) * 2.4);
    s.material.opacity = s.life * 0.45;
  }
}
function fx(dt) {
  sun.position.set(S.x + 6, 14, S.z + 4);
  sun.target.position.set(S.x, 0, S.z);
  engine(dt);
  smoke(dt);
  cluster(dt);
}

// кнопки
const key = { f: false, b: false, l: false, r: false };
function toggle() {
  if (!P) return;
  fpv = !fpv;
  P.hide.forEach(o => { o.visible = !fpv; });
  mirrors.forEach(m => { m.mesh.visible = fpv; });
  fitFov();
  speedEl.style.display = fpv ? 'none' : '';
}
function fitFov() {
  cam.fov = fpv ? clamp(2 * Math.atan(1.35 / cam.aspect) * 180 / Math.PI, 72, 84) : 60;
  cam.updateProjectionMatrix();
}
addEventListener('resize', fitFov);
const paint = () => document.querySelectorAll('.b').forEach(e => e.classList.toggle('on', !!key[e.dataset.k]));
function reset() { key.f = key.b = key.l = key.r = false; }
function touch(e) {
  e.preventDefault();
  if (e.type === 'touchstart' || e.type === 'touchend') sound();
  if (e.type === 'touchstart') for (const t of e.changedTouches) if (t.target.dataset.k === 'cam') toggle();
  reset();
  for (const t of e.touches) {
    const el = document.elementFromPoint(t.clientX, t.clientY);
    if (el && el.dataset.k in key) key[el.dataset.k] = true;
  }
  paint();
}
['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach(n => addEventListener(n, touch, { passive: false }));
const map = { ArrowUp: 'f', ArrowDown: 'b', ArrowLeft: 'l', ArrowRight: 'r' };
addEventListener('keydown', e => { sound(); if (map[e.key]) key[map[e.key]] = true; if (e.key === 'c') toggle(); });
addEventListener('keyup', e => { if (map[e.key]) key[map[e.key]] = false; });
document.addEventListener('visibilitychange', () => {
  reset();
  paint();
  if (au) document.hidden ? au.ctx.suspend() : au.ctx.resume();
});

// фізика (120 кроків за секунду)
const S = { x: 0, z: 0, h: 0, vx: 0, vz: 0, w: 0, f: 0, l: 0, ax: 0, steer: 0, drift: 0, spin: 0, brake: false };
function step(dt) {
  const fx = Math.sin(S.h), fz = Math.cos(S.h);
  let f = S.vx * fx + S.vz * fz;
  const l = S.vx * fz - S.vz * fx, f0 = f, sp = Math.abs(f), turn = key.l - key.r;
  S.steer += clamp(turn * 0.6 / (1 + sp / 18) - S.steer, -2.2 * dt, 2.2 * dt);
  S.brake = false;
  if (key.f && !key.b) {
    if (f < -0.5) { f += 14 * dt; S.brake = true; } else f += 7 * (1 - (f / 58) ** 2) * dt;
  } else if (key.b) {
    if (f > 0.5) { f -= 14 * dt; S.brake = true; } else f -= 5 * (1 - (f / 12) ** 2) * dt;
  }
  f -= f * (key.f || key.b ? 0.03 : 0.2) * dt;
  const want = turn && sp > 13 && (key.f || key.b) ? 1 : turn && Math.abs(l) > 3 ? 0.6 : 0;
  S.drift += (want - S.drift) * Math.min(1, dt * (want > S.drift ? 2.5 : 2));
  const lim = 12 / Math.max(sp, 6);
  const wT = clamp(f * Math.tan(S.steer) / 2.65, -lim, lim) * (1 + 0.7 * S.drift);
  S.w += (wT - S.w) * Math.min(1, dt * (8 - 5 * S.drift));
  const wx = fx * f + fz * l, wz = fz * f - fx * l;
  S.h += S.w * dt;
  const nx = Math.sin(S.h), nz = Math.cos(S.h);
  let f2 = wx * nx + wz * nz;
  const l2 = wx * nz - wz * nx;
  const grip = 9 - 7.4 * S.drift + (Math.abs(l2) > Math.abs(f2) * 1.1 ? 6 : 0);
  const l3 = l2 * Math.exp(-grip * dt);
  f2 += Math.sign(f2) * (Math.abs(l2) - Math.abs(l3)) * 0.4;
  S.vx = nx * f2 + nz * l3;
  S.vz = nz * f2 - nx * l3;
  S.x += S.vx * dt;
  S.z += S.vz * dt;
  if (Math.abs(S.x) > HALF - 3) { S.x = Math.sign(S.x) * (HALF - 3); S.vx *= -0.3; }
  if (Math.abs(S.z) > HALF - 3) { S.z = Math.sign(S.z) * (HALF - 3); S.vz *= -0.3; }
  S.ax += ((f2 - f0) / dt - S.ax) * 0.1;
  S.f = f2;
  S.l = l3;
  S.spin = (S.spin + f2 * dt / 0.34) % (Math.PI * 2);
}

// руки: дволанкова кінематика, долоні тримають кермо
let skidding = false;
const DOWN = V(0, -1, 0), W = V(), d = V(), pole = V(), E = V();
function ik(a) {
  chassis.worldToLocal(a.w.getWorldPosition(W));
  const s = a.sh.position, A = 0.3, B = 0.28;
  d.subVectors(W, s);
  const L = clamp(d.length(), 0.05, A + B - 0.001);
  d.normalize();
  const x = (A * A - B * B + L * L) / (2 * L);
  pole.set(a.side * 0.7, -1, 0);
  pole.addScaledVector(d, -pole.dot(d)).normalize();
  E.copy(s).addScaledVector(d, x).addScaledVector(pole, Math.sqrt(Math.max(0, A * A - x * x)));
  a.up.position.copy(s);
  a.up.quaternion.setFromUnitVectors(DOWN, d.subVectors(E, s).normalize());
  a.fo.position.copy(E);
  d.subVectors(W, E);
  a.fo.scale.y = d.length() / B;
  a.fo.quaternion.setFromUnitVectors(DOWN, d.normalize());
}

const look = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.22, Math.PI, 0, 'YXZ'));
const axis = V(0, 0, -1), q = new THREE.Quaternion();
let camH = 0, lastT = performance.now(), acc = 0;
function draw(dt) {
  car.position.set(S.x, 0, S.z);
  car.rotation.y = S.h;
  const k = Math.min(1, dt * 6);
  chassis.rotation.z += (clamp(S.w * S.f * 0.0035, -0.045, 0.045) - chassis.rotation.z) * k;
  chassis.rotation.x += (clamp(-S.ax * 0.0025, -0.03, 0.03) - chassis.rotation.x) * k;
  P.wheels.forEach((w, i) => w.rotation.set(S.spin, i < 2 ? S.steer : 0, 0, 'YXZ'));
  P.sw.quaternion.copy(P.swBase).multiply(q.setFromAxisAngle(axis, S.steer / 0.6 * 1.7));
  if (tail) tail.emissive.setHex(S.brake ? 0xff1100 : 0x220000);
  car.updateMatrixWorld(true);
  P.arms.forEach(ik);
  skidding = Math.abs(S.l) > 3 || (S.brake && Math.abs(S.f) > 8);
  [2, 3].forEach((w, i) => { if (skidding) mark(i, P.wheels[w].getWorldPosition(V())); else prev[i] = null; });
  if (fpv) {
    P.eye.getWorldPosition(cam.position);
    chassis.getWorldQuaternion(cam.quaternion).multiply(look);
  } else {
    camH += Math.atan2(Math.sin(S.h - camH), Math.cos(S.h - camH)) * (1 - Math.exp(-dt * 5));
    cam.position.set(S.x - Math.sin(camH) * 6.5, 2.5, S.z - Math.cos(camH) * 6.5);
    cam.lookAt(S.x, 0.9, S.z);
  }
  speedEl.textContent = Math.round(Math.hypot(S.vx, S.vz) * 3.6) + ' км/год';
}
let slow = 0;
R.setAnimationLoop(t => {
  const dt = clamp((t - lastT) / 1000, 0, 0.05);
  lastT = t;
  if (P) {
    acc += dt;
    while (acc >= 1 / 120) { step(1 / 120); acc -= 1 / 120; }
    draw(dt);
    fx(dt);
    // якщо планшет не встигає, самі вимикаємо тіні та зменшуємо роздільність
    if (sun.castShadow) {
      slow = dt > 0.034 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 90) { sun.castShadow = false; R.setPixelRatio(1); resize(); }
    }
    R.shadowMap.needsUpdate = true;
    drawMirrors();
  }
  R.render(scene, cam);
});
