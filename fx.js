// Fahr-Effekte für Stadt, Rennen und Stuntpark: Reifenrauch (Punkte mit eigenem kleinen Shader) und Bremsspuren
// (Ringspeicher aus dunklen Streifen auf dem Boden). puff() bläst eine Rauchwolke, mark() zieht eine Spur.
import * as THREE from 'three';

export function makeEffects(scene) {
  // Rauch: Punkte mit eigener Grösse und Durchsichtigkeit (kleiner eigener Shader)
  const MAXP = 180, pos = new Float32Array(MAXP * 3), alpha = new Float32Array(MAXP), size = new Float32Array(MAXP);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  geo.setAttribute('psize', new THREE.BufferAttribute(size, 1));
  const dot = document.createElement('canvas');
  dot.width = dot.height = 64;
  const dg = dot.getContext('2d'), rg = dg.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.6, 'rgba(255,255,255,0.5)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  dg.fillStyle = rg; dg.fillRect(0, 0, 64, 64);
  const smokeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { map: { value: new THREE.CanvasTexture(dot) }, scale: { value: 600 } },
    vertexShader: `attribute float alpha; attribute float psize; uniform float scale; varying float vA;
      void main() { vA = alpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = psize * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D map; varying float vA;
      void main() { float a = texture2D(map, gl_PointCoord).a * vA; if (a < 0.01) discard; gl_FragColor = vec4(0.86, 0.86, 0.88, a); }`,
  });
  const smoke = new THREE.Points(geo, smokeMat);
  smoke.frustumCulled = false;
  scene.add(smoke);
  const parts = Array.from({ length: MAXP }, () => ({ life: 1, max: 1, x: 0, y: -50, z: 0, vx: 0, vz: 0 }));
  let next = 0;
  // Bremsspuren: Ringspeicher aus dunklen Streifen auf dem Boden (älteste werden überschrieben)
  const MAXS = 1200, sp = new Float32Array(MAXS * 12), sIdx = [];
  for (let k = 0; k < MAXS; k++) { const b = k * 4; sIdx.push(b, b + 2, b + 1, b, b + 3, b + 2); }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sGeo.setIndex(sIdx);
  const marks = new THREE.Mesh(sGeo, new THREE.MeshBasicMaterial({ color: 0x141414, transparent: true, opacity: 0.55, depthWrite: false,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  marks.frustumCulled = false;
  scene.add(marks);
  let sNext = 0;
  const last = [null, null];
  return {
    puff(x, y, z, vx, vz) {
      const p = parts[next]; next = (next + 1) % MAXP;
      Object.assign(p, { life: 0, max: 1 + Math.random() * 0.8, x, y, z, vx: vx * 0.3 + (Math.random() - 0.5), vz: vz * 0.3 + (Math.random() - 0.5) });
    },
    // k: 0 = linkes, 1 = rechtes Hinterrad; on = Reifen rutschen gerade
    mark(k, x, y, z, on) {
      const L = last[k];
      if (!on) { last[k] = null; return; }
      if (L && Math.hypot(x - L[0], z - L[2]) < 0.35) return;
      if (L && Math.hypot(x - L[0], z - L[2]) < 3) {
        const dx = x - L[0], dz = z - L[2], d = Math.hypot(dx, dz), nx = -dz / d * 0.16, nz = dx / d * 0.16, o = sNext * 12;
        sp.set([L[0] - nx, L[1], L[2] - nz, L[0] + nx, L[1], L[2] + nz, x + nx, y, z + nz, x - nx, y, z - nz], o);
        sNext = (sNext + 1) % MAXS;
        sGeo.attributes.position.needsUpdate = true;
      }
      last[k] = [x, y, z];
    },
    update(dt, camera, renderer) {
      for (let i = 0; i < MAXP; i++) {
        const p = parts[i];
        p.life += dt;
        const t = Math.min(1, p.life / p.max);
        p.x += p.vx * dt; p.z += p.vz * dt; p.y += 0.7 * dt;
        p.vx *= 0.97; p.vz *= 0.97;
        pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
        alpha[i] = t >= 1 ? 0 : 0.55 * (1 - t);
        size[i] = 1.2 + t * 3.5;
      }
      geo.attributes.position.needsUpdate = geo.attributes.alpha.needsUpdate = geo.attributes.psize.needsUpdate = true;
      smokeMat.uniforms.scale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
    },
    clear() { sp.fill(0); sGeo.attributes.position.needsUpdate = true; for (const p of parts) p.life = p.max; last[0] = last[1] = null; },
  };
}

// Kamera beim Fahren: 0 = hinter dem Auto, 1 = seitlich, 2 = von vorne, 3 = von oben (Taste 📷 oder V wechselt)
export const CAM_NAMES = ['📷 Kamera: hinten', '🪑 Kamera: Fahrersitz', '📷 Kamera: Seite', '📷 Kamera: vorne', '📷 Kamera: oben'];
export const COCKPIT = 1; // Kamera im Kopf des Fahrers (siehe cockpit)
// Wohin die Kamera soll (want) und wohin sie schaut (look) für ein Auto bei (x, y, z) mit Richtung heading.
// back: Abstand für die normale Ansicht; gibt null für Modus 0 zurück (dann rechnet der Modus selbst)
export function camView(mode, x, y, z, heading, want, look) {
  const fx = Math.cos(heading), fz = Math.sin(heading);
  if (mode === 2) { want.set(x - fz * 7.5, y + 2.2, z + fx * 7.5); look.set(x, y + 0.7, z); return true; }
  if (mode === 3) { want.set(x + fx * 8.5, y + 2.4, z + fz * 8.5); look.set(x, y + 0.8, z); return true; }
  if (mode === 4) { want.set(x - fx * 3, y + 26, z - fz * 3); look.set(x + fx * 3, y, z + fz * 3); return true; }
  return false;
}

// Fahrersitz: die Kamera sitzt im Kopf des Fahrers (der ist dann unsichtbar) und schaut durch die Frontscheibe.
// Gibt true zurück, wenn die Kamera gesetzt ist (dann nicht mehr nachführen). eye kommt aus buildCar (cars3d.js).
const eyeV = new THREE.Vector3(), lookV = new THREE.Vector3();
// Innenraum fürs Fahrersitz-Bild (Wunsch Lionel: bei allen Autos schön, Arme sichtbar, die lenken): Armaturenbrett mit Rundinstrumenten
// (Nadeln für km/h und Drehzahl), Bildschirm in der Mitte, Lenkrad, Türverkleidungen, Mittelkonsole und deine Arme (Farben aus
// „Meine Figur“). Wird einmal je Auto gebaut (mesh.userData.cabin) und nur im Fahrersitz-Bild gezeigt.
let skinCache = null;
const skinCols = () => { if (skinCache) return skinCache; let s = {}; try { s = JSON.parse(localStorage.getItem('autoRetterSkin')) || {}; } catch (e) { /* egal */ }
  const D = { gucci: '#1e293b', lv: '#6b4423', balenci: '#111111', supreme: '#f8fafc' };
  const tone = s.tone || '#f2c9a0', top = s.top || 'hoodie', shirt = top === 'tux' ? '#111827' : top === 'astro' ? '#f1f5f9' : D[top] || s.topCol || '#dc2626';
  return (skinCache = { sleeve: shirt, fore: ['tee', 'jersey', 'hawaii', 'supreme'].includes(top) ? tone : shirt, hand: top === 'astro' ? '#e5e7eb' : tone, watch: (s.extras || []).includes('watch') }); };
export function resetCabinSkin() { skinCache = null; }
function gaugeTex(max, label) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#0b0f17'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill();
  g.strokeStyle = '#94a3b8'; g.lineWidth = 3; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.stroke();
  g.fillStyle = '#e5e7eb'; g.font = 'bold 13px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let k = 0; k <= 8; k++) {
    const a = Math.PI * 0.75 + k / 8 * Math.PI * 1.5, r0 = 50, r1 = 58;
    g.strokeStyle = k >= 7 && label === 'U/min' ? '#ef4444' : '#e5e7eb'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0); g.lineTo(64 + Math.cos(a) * r1, 64 + Math.sin(a) * r1); g.stroke();
    g.fillText(String(Math.round(max * k / 8)), 64 + Math.cos(a) * 38, 64 + Math.sin(a) * 38);
  }
  g.fillStyle = '#7dd3fc'; g.font = '11px system-ui, sans-serif'; g.fillText(label, 64, 92);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
let screenTex = null;
function screenMap() {
  if (screenTex) return screenTex;
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 256, 128); gr.addColorStop(0, '#0c4a6e'); gr.addColorStop(1, '#1e1b4b'); g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#e0f2fe'; g.font = 'bold 26px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('🚗 Car-Saver', 128, 52);
  g.fillStyle = '#7dd3fc'; g.font = '16px system-ui, sans-serif'; g.fillText('♪ Radio · 🗺️ Navi · ❄️ 21°', 128, 92);
  screenTex = new THREE.CanvasTexture(c); screenTex.colorSpace = THREE.SRGBColorSpace; return screenTex;
}
const Y_UP = new THREE.Vector3(0, 1, 0), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _m = new THREE.Vector3(), _q = new THREE.Quaternion();
function placeLimb(m, p0, p1, r) { // Zylinder von p0 nach p1
  _m.subVectors(p1, p0); const len = _m.length(); m.position.addVectors(p0, p1).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(Y_UP, _m.normalize()); m.scale.set(r, len, r);
}
function buildCabin(mesh) {
  const u = mesh.userData, [ex, ey, ez] = u.eye, cab = new THREE.Group(); cab.name = 'cabin'; cab.visible = false;
  // halbe Breite des Autos (aus den Teilen, im Auto gemessen)
  mesh.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(mesh.matrixWorld).invert(), bb = new THREE.Box3(), m4 = new THREE.Matrix4();
  (u.body || mesh).traverse(o => { if (o.isMesh && o.name !== 'shadow' && o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bb.union(o.geometry.boundingBox.clone().applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld))); } });
  const hw = bb.isEmpty() ? 0.9 : Math.min(1.1, Math.max(0.7, (bb.max.z - bb.min.z) / 2 - 0.08)), zc = bb.isEmpty() ? 0 : (bb.max.z + bb.min.z) / 2;
  const M = (o) => new THREE.MeshStandardMaterial({ roughness: 0.7, ...o });
  const leather = M({ color: 0x262a31, roughness: 0.85 }), dark = M({ color: 0x14171c }), trim = M({ color: 0xb8bec6, metalness: 0.8, roughness: 0.3 }), accent = M({ color: 0x7c2d12, roughness: 0.6 });
  const box = (w, h, d, mat, x, y, z, parent = cab) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); b.position.set(x, y, z); parent.add(b); return b; };
  const dx = ex + 0.95, dy = ey - 0.43, W = hw * 2;
  // Armaturenbrett: Körper, Deckel, Zierleiste, Lüftungsdüsen
  box(0.42, 0.26, W, leather, dx, dy, zc);
  box(0.44, 0.06, W + 0.02, dark, dx - 0.01, dy + 0.15, zc);
  box(0.02, 0.025, W - 0.1, trim, dx - 0.215, dy + 0.02, zc);
  for (const z of [zc - hw + 0.18, zc - 0.12, zc + 0.12, zc + hw - 0.18]) { box(0.02, 0.07, 0.12, dark, dx - 0.22, dy + 0.06, z); for (const k of [-0.02, 0, 0.02]) box(0.022, 0.006, 0.11, trim, dx - 0.222, dy + 0.06 + k, z); }
  // Instrumente hinter dem Lenkrad: Haube und zwei Rundinstrumente mit Nadeln
  box(0.13, 0.025, 0.36, dark, dx - 0.27, dy + 0.228, ez);
  const gauges = [];
  for (const [k, max, label] of [[-1, 260, 'km/h'], [1, 8, 'U/min']]) {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.058, 28), new THREE.MeshBasicMaterial({ map: gaugeTex(max, label), toneMapped: false }));
    disc.position.set(dx - 0.232, dy + 0.105, ez + k * 0.068); disc.rotation.y = -Math.PI / 2; cab.add(disc);
    const piv = new THREE.Group(); piv.position.copy(disc.position).x -= 0.004; piv.rotation.y = -Math.PI / 2; cab.add(piv);
    const needle = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.005, 0.002), new THREE.MeshBasicMaterial({ color: 0xf97316, toneMapped: false })); needle.position.x = 0.02; piv.add(needle);
    gauges.push(piv);
  }
  // Bildschirm in der Mitte, leicht zum Fahrer gedreht
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), new THREE.MeshBasicMaterial({ map: screenMap(), toneMapped: false }));
  scr.position.set(dx - 0.24, dy + 0.12, zc - Math.sign(ez - zc || -1) * 0.02); scr.rotation.y = -Math.PI / 2 + (ez > zc ? 0.25 : -0.25); cab.add(scr);
  box(0.02, 0.17, 0.32, dark, dx - 0.232, dy + 0.12, scr.position.z).rotation.y = scr.rotation.y + Math.PI / 2;
  // Mittelkonsole mit Schalthebel
  box(0.75, 0.16, 0.26, leather, ex + 0.25, ey - 0.72, zc);
  box(0.6, 0.012, 0.18, trim, ex + 0.25, ey - 0.635, zc);
  const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 8), trim); lever.position.set(ex + 0.3, ey - 0.58, zc); cab.add(lever);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), leather); knob.position.set(ex + 0.3, ey - 0.52, zc); cab.add(knob);
  // Innenspiegel oben in der Mitte (zeigt Himmel und Strasse hinten, nur gemalt)
  const mc = document.createElement('canvas'); mc.width = 128; mc.height = 32; const mg = mc.getContext('2d');
  const mgr = mg.createLinearGradient(0, 0, 0, 32); mgr.addColorStop(0, '#bfdbfe'); mgr.addColorStop(0.55, '#e0f2fe'); mgr.addColorStop(0.56, '#6b7280'); mgr.addColorStop(1, '#374151'); mg.fillStyle = mgr; mg.fillRect(0, 0, 128, 32);
  const mTex = new THREE.CanvasTexture(mc); mTex.colorSpace = THREE.SRGBColorSpace;
  const mirror = new THREE.Group(); mirror.position.set(ex + 0.8, ey + 0.15, zc); mirror.rotation.y = (ez < zc ? -0.18 : 0.18); cab.add(mirror);
  box(0.035, 0.07, 0.24, dark, 0, 0, 0, mirror);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.055), new THREE.MeshBasicMaterial({ map: mTex, toneMapped: false })); glass.position.x = -0.019; glass.rotation.y = -Math.PI / 2; mirror.add(glass);
  box(0.02, 0.1, 0.02, dark, 0.02, 0.07, 0, mirror);
  // Türverkleidungen links und rechts mit Armlehne, Griff und Ziernaht
  for (const s of [-1, 1]) {
    const z = zc + s * (hw - 0.02);
    box(1.3, 0.5, 0.04, leather, ex + 0.05, ey - 0.62, z);
    box(1.0, 0.05, 0.1, accent, ex + 0.0, ey - 0.45, z - s * 0.06);
    box(0.12, 0.025, 0.03, trim, ex + 0.35, ey - 0.4, z - s * 0.03);
    box(1.28, 0.01, 0.042, trim, ex + 0.05, ey - 0.37, z);
  }
  // Lenkrad: schräg zum Fahrer, dreht beim Lenken
  const wheelBase = new THREE.Group(); wheelBase.position.set(ex + 0.6, ey - 0.4, ez);
  // Lenkrad-Ebene: x = rechts vom Fahrer (+z im Auto), z = zum Fahrer hin (schräg nach oben)
  const ca = Math.cos(0.42), sa = Math.sin(0.42);
  wheelBase.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(sa, ca, 0), new THREE.Vector3(-ca, sa, 0))); cab.add(wheelBase);
  const spin = new THREE.Group(); wheelBase.add(spin);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.022, 10, 36), leather); spin.add(rim);
  for (const a of [Math.PI / 2 * 3, Math.PI * 0.08, Math.PI * 0.92]) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.03, 0.02), dark); sp.position.set(Math.cos(a) * 0.09, Math.sin(a) * 0.09, 0); sp.rotation.z = a; spin.add(sp); }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.04, 20).rotateX(Math.PI / 2), dark); spin.add(hub);
  const logo = new THREE.Mesh(new THREE.CircleGeometry(0.022, 16), trim); logo.position.z = 0.021; spin.add(logo);
  box(0.06, 0.06, 0.25, dark, -0.0, 0, -0.12, wheelBase).rotation.y = 0; // Lenksäule
  // Arme mit Händen (lenken mit): Schulter → Ellbogen → Hand am Lenkrad (9 und 3 Uhr)
  const sk = skinCols(), sleeve = M({ color: sk.sleeve, roughness: 0.8 }), fore = M({ color: sk.fore, roughness: 0.75 }), skin = M({ color: sk.hand, roughness: 0.6 }), cyl = new THREE.CylinderGeometry(1, 1, 1, 10);
  const arms = [-1, 1].map(s => {
    const upper = new THREE.Mesh(cyl, sleeve), lower = new THREE.Mesh(cyl, fore), hand = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 10), skin);
    hand.scale.set(1, 0.8, 1.25); cab.add(upper, lower, hand);
    let watch = null; if (sk.watch && s < 0) { watch = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.012, 6, 14), M({ color: 0xfacc15, metalness: 0.9, roughness: 0.25 })); cab.add(watch); }
    return { s, upper, lower, hand, watch, shoulder: new THREE.Vector3(ex - 0.25, ey - 0.4, ez + s * 0.21) };
  });
  cab.traverse(o => { o.castShadow = false; o.receiveShadow = false; o.userData.noWarp = true; });
  mesh.add(cab);
  return { cab, spin, gauges, arms, ez };
}
function updateCabin(C, info) {
  const steer = info.steer || 0;
  C.spin.rotation.z = -steer * 1.5; // Lenkrad dreht (rechts lenken = im Uhrzeigersinn)
  C.gauges[0].rotation.z = -(Math.PI * 0.75 + Math.min(1, Math.abs(info.kmh || 0) / 260) * Math.PI * 1.5); // km/h
  const kmh = Math.abs(info.kmh || 0), g = 48, rpm = info.rpm ?? (kmh < 3 ? 0.11 : 0.2 + 0.72 * ((kmh % g) / g) * Math.min(1, kmh / 20)); // sonst gespielte Gänge
  C.gauges[1].rotation.z = -(Math.PI * 0.75 + Math.min(1, Math.max(0.1, rpm)) * Math.PI * 1.5); // Drehzahl
  C.cab.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(C.cab.matrixWorld).invert();
  for (const A of C.arms) {
    const a = -steer * 0.85 + (A.s < 0 ? Math.PI - 0.5 : 0.5); // 10 bzw. 2 Uhr, rutschen beim Lenken etwas am Lenkrad mit
    _a.set(Math.cos(a) * 0.19, Math.sin(a) * 0.19, 0.02); C.spin.parent.localToWorld(_a); _a.applyMatrix4(inv); // Hand im Innenraum
    A.hand.position.copy(_a);
    _b.addVectors(A.shoulder, _a).multiplyScalar(0.5); _b.y -= 0.13; _b.z += A.s * 0.1; // Ellbogen: unten, etwas nach aussen
    placeLimb(A.upper, A.shoulder, _b, 0.042); placeLimb(A.lower, _b, _a, 0.033);
    if (A.watch) { A.watch.position.lerpVectors(_b, _a, 0.82); A.watch.quaternion.copy(A.lower.quaternion); A.watch.rotateX(Math.PI / 2); }
  }
}
// Modelle mit aufgemalten Scheiben (keine durchsichtigen Teile, Material beidseitig, z. B. Jeep Renegade): von innen sähe man nur die
// Innenwand. Im Fahrersitz-Bild bekommt das eigene Auto darum einseitige Kopien der Materialien (von innen durchsichtig).
function seeThrough(mesh, on) {
  const u = mesh.userData;
  if (u.seeThru === undefined) { let glass = false; mesh.traverse(o => { if (o.isMesh && o.name.startsWith('part:') && o.material.transparent) glass = true; }); u.seeThru = !glass; }
  if (!u.seeThru || u.seeOn === on) return;
  u.seeOn = on;
  mesh.traverse(o => {
    if (!o.isMesh || !o.name.startsWith('part:') || Array.isArray(o.material)) return;
    const d = o.userData;
    if (on && o.material.side === THREE.DoubleSide) { d.seeOrig = o.material; d.seeFront ??= Object.assign(o.material.clone(), { side: THREE.FrontSide }); o.material = d.seeFront; }
    else if (!on && d.seeOrig && o.material === d.seeFront) o.material = d.seeOrig;
  });
}
// Fahrersitz-Kamera: info = { steer, kmh, rpm, yaw, pitch } (Lenkrad, Instrumente, Umschauen)
export function cockpit(mesh, cam, on, info = {}) {
  const u = mesh.userData;
  if (u.driver) u.driver.visible = !on;
  if (cam.userData.near === undefined) cam.userData.near = cam.near;
  const near = on ? 0.06 : cam.userData.near; // Lenkrad und Armaturenbrett sind ganz nah
  if (cam.near !== near) { cam.near = near; cam.updateProjectionMatrix(); }
  if (u.cabin) u.cabin.cab.visible = !!(on && u.eye);
  if (u.eye && (on || u.seeOn)) seeThrough(mesh, !!on);
  if (!on || !u.eye) return false;
  if (!u.cabin) u.cabin = buildCabin(mesh);
  u.cabin.cab.visible = true;
  mesh.updateMatrixWorld(true);
  const [x, y, z] = u.eye, yaw = info.yaw || 0, pitch = info.pitch || 0;
  cam.position.copy(eyeV.set(x, y, z).applyMatrix4(mesh.matrixWorld));
  cam.lookAt(lookV.set(x + 10 * Math.cos(yaw), y - 1.5 + pitch * 10, z + 10 * Math.sin(yaw)).applyMatrix4(mesh.matrixWorld));
  updateCabin(u.cabin, info);
  return true;
}

// Fliegen (Fahrzeuge mit fly in KINDS, z.B. LIONEL X; Stadt und Stuntpark): ✈️ oder F hebt ab und landet, ▲ ▼ oder E Q = höher, tiefer.
// Der Modus prüft Hindernisse selbst; hier steckt nur, was überall gleich ist. me: fly, landing, flyWant, flyVy, flyRoll, flyPitch
export const FLY_HTML = `<button class="flybtn" title="Fliegen (F)" hidden>✈️</button>
    <div class="flyctl" hidden><button class="ctl" data-k="up" style="left:16px; bottom:120px">▲</button>
    <button class="ctl" data-k="down" style="left:124px; bottom:120px">▼</button></div>`;
export const flyCss = id => `#${id} .flybtn { position: absolute; right: 228px; bottom: 21px; width: 84px; height: 84px; border-radius: 50%;
  border: 3px solid #7dd3fc; background: rgba(0,0,0,.35); color: #fff; font-size: 34px; touch-action: none; }
#${id} .flybtn[hidden], #${id} .flyctl[hidden] { display: none; }
`;
export const FLY_KEYS = { KeyE: 'up', KeyQ: 'down' };
export const flyHelp = () => '✈️ Abheben! ' + ('ontouchstart' in window ? '▲ ▼' : 'E / Q') + ' = höher / tiefer';
// Abheben, landen oder das Landen abbrechen; y: jetzige Höhe
export function flyToggle(me, y) {
  if (!me.fly) Object.assign(me, { fly: true, landing: false, flyWant: y + 14, flyVy: 0, flyRoll: 0, flyPitch: 0 });
  else if (me.landing) { me.landing = false; me.flyWant = y; }
  else me.landing = true;
}
// Ein Schritt in der Höhe: gibt die neue Höhe zurück; floor = tiefste erlaubte Höhe an dieser Stelle
export function flyStep(me, input, dt, y, floor, max) {
  if (!me.landing) me.flyWant = Math.max(floor + 1, Math.min(max, me.flyWant + ((input.up ? 1 : 0) - (input.down ? 1 : 0)) * 16 * dt));
  let v = Math.max(-16, Math.min(16, ((me.landing ? floor : me.flyWant) - y) * 2.5));
  if (me.landing) v = Math.min(-1.5, Math.max(-9, v)); // am Boden nicht ewig schweben
  me.flyVy += (v - me.flyVy) * Math.min(1, dt * 5);
  me.flyRoll += (me.steer * 0.4 - me.flyRoll) * Math.min(1, dt * 5); // in die Kurve legen
  me.flyPitch += (Math.max(-0.3, Math.min(0.3, me.flyVy * 0.03)) - me.flyPitch) * Math.min(1, dt * 5);
  return Math.max(floor, y + me.flyVy * dt);
}
