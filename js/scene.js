/* SmartBox EDU web: the 3D stand (three.js r128). Geometry comes from the CAD export (js/model.js).
 * Live parts: OLED shows what the Uno draws, gate and doors move on CMD:OPEN_*, card taps, IR beam,
 * 433 MHz waves, the Uno TX LED, the panel password sticker. Renders only when something changes. */
'use strict';
(function () {
  const API = { ready: false };
  window.SBX3D = API;
  if (!window.THREE) return;
  const T = window.THREE;

  let renderer, scene, camera, root, cv, dirty = true;
  const items = [], byName = {};
  const wireGroup = new T.Group();
  const fx = [];                 // running effects: {update(dt) -> bool alive}
  const st = { explode: 0, wires: true, ghost: true, wire: false, spin: false, panMode: false,
    gate: { t: 0, goal: 0 }, door1: { t: 0, goal: 0 }, door2: { t: 0, goal: 0 } };
  const target = new T.Vector3(176, 92, 18);
  let theta = -2.05, phi = 0.95, dist = 560;
  let camAnim = null, userZoomed = false, reserveR = 0, reserveL = 0, reserveT = 0, viewH = 0;
  let onPick = () => { }, onFrame = () => { }, onHover = () => { };
  const HOT = {
    remote433: [69, 118, 34], rc522: [186, 84, 74], pn532: [317, 84, 52], ir: [227, 92, 27], oled: [227, 92, 63],
    air: [25, 90, 54], terminal: [30, 22, 40], sticker: [70, 42, 38], uno: [150, 128, 32],
    gate: [55, 160, 62], rc522face: [186, 86, 44], pn532face: [317, 86, 34], irface: [227, 95, 21],
  };

  function b64(s, Ty) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Ty(u.buffer); }

  // ------------------------------------------------------------------ canvas textures
  function oledCanvas() { const c = document.createElement('canvas'); c.width = 256; c.height = 128; return c; }
  const oled = { canvas: null, tex: null, lines: ['SmartBox EDU', '', ''] };
  function drawOled(lines) {
    oled.lines = lines;
    const c = oled.canvas, g = c.getContext('2d');
    g.fillStyle = '#02060a'; g.fillRect(0, 0, 256, 128);
    g.font = 'bold 19px ui-monospace, Consolas, "Courier New", monospace';
    g.textBaseline = 'alphabetic';
    for (let i = 0; i < 3; i++) {
      const y = 24 + i * 28;                 // firmware: drawStr(0, 12 + i*14) on 128x64
      g.fillStyle = y <= 32 ? '#ffe14d' : '#5fd4ff';   // yellow band on top, like the real two-colour SSD1306
      g.fillText(lines[i] || '', 2, y);
    }
    if (oled.tex) oled.tex.needsUpdate = true;
    dirty = true;
  }
  const sticker = { canvas: null, tex: null };
  function drawSticker(pw) {
    const c = sticker.canvas, g = c.getContext('2d');
    g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, 512, 256);
    g.strokeStyle = '#c8c2b0'; g.lineWidth = 6; g.strokeRect(6, 6, 500, 244);
    g.fillStyle = '#1b2430';
    g.font = 'bold 40px system-ui, Segoe UI, sans-serif'; g.fillText('SmartBox EDU', 28, 62);
    g.font = '28px system-ui, Segoe UI, sans-serif';
    g.fillText('Панель: http://smartbox.lab', 28, 112);
    g.fillText('Wi-Fi: SmartBox-LAB', 28, 152);
    g.font = 'bold 32px ui-monospace, Consolas, monospace'; g.fillStyle = '#b3261e';
    g.fillText('Пароль: ' + pw, 28, 204);
    if (sticker.tex) sticker.tex.needsUpdate = true;
    dirty = true;
  }

  // ------------------------------------------------------------------ init
  API.init = function (canvas, cb) {
    cv = canvas;
    onPick = cb.onPick || onPick; onFrame = cb.onFrame || onFrame; onHover = cb.onHover || onHover;
    try {
      renderer = new T.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
    } catch (e) { return false; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(35, 1, 5, 6000);
    camera.up.set(0, 0, 1);
    scene.add(new T.HemisphereLight(0xffffff, 0x5a6472, 0.9));
    const dl = new T.DirectionalLight(0xffffff, 0.75); dl.position.set(-300, -520, 700); scene.add(dl);
    const dl2 = new T.DirectionalLight(0xffffff, 0.3); dl2.position.set(520, 380, 260); scene.add(dl2);
    root = new T.Group(); scene.add(root);

    // table under the stand
    const table = new T.Mesh(new T.PlaneGeometry(1400, 900), new T.MeshStandardMaterial({ color: 0x2a313b, roughness: 0.95 }));
    table.position.set(176, 85, -0.2); table.receiveShadow = false; scene.add(table);
    const grid = new T.GridHelper(1400, 70, 0x3a4350, 0x323a45); grid.rotation.x = Math.PI / 2; grid.position.set(176, 85, -0.1); scene.add(grid);

    window.SBX_MODEL.parts.forEach(p => {
      let g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(b64(p.v, Float32Array), 3));
      g.setIndex(new T.BufferAttribute(b64(p.f, Uint32Array), 1));
      g = g.toNonIndexed(); g.computeVertexNormals();
      const mat = new T.MeshStandardMaterial({ color: p.color, roughness: 0.6, metalness: 0.05, side: T.DoubleSide });
      const m = new T.Mesh(g, mat);
      const eg = new T.LineSegments(new T.EdgesGeometry(g, 35), new T.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.2 }));
      m.add(eg); m.matrixAutoUpdate = false; m.name = p.name;
      m.userData = { p, edges: eg, ex: new T.Vector3(...p.explode), base: new T.Color(p.color) };
      root.add(m); items.push(m); byName[p.name] = m;
    });
    root.add(wireGroup);
    window.SBX_MODEL.wires.forEach(w => {
      const mat = new T.MeshStandardMaterial({ color: w.color, roughness: 0.5 });
      const r = w.name === 'usb' ? 1.6 : 0.9;
      for (let i = 0; i < w.pts.length - 1; i++) {
        const a = new T.Vector3(...w.pts[i]), b = new T.Vector3(...w.pts[i + 1]);
        const d = b.clone().sub(a), L = d.length(); if (L < 0.01) continue;
        const c = new T.Mesh(new T.CylinderGeometry(r, r, L, 8), mat);
        c.position.copy(a).add(b).multiplyScalar(0.5);
        c.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
        wireGroup.add(c);
        const s = new T.Mesh(new T.SphereGeometry(r, 8, 6), mat); s.position.copy(b); wireGroup.add(s);
      }
    });

    // live OLED screen on the front of the OLED module
    oled.canvas = oledCanvas(); oled.tex = new T.CanvasTexture(oled.canvas); oled.tex.anisotropy = 4;
    const scr = new T.Mesh(new T.PlaneGeometry(24, 12), new T.MeshBasicMaterial({ map: oled.tex }));
    scr.geometry.rotateX(Math.PI / 2);
    scr.position.set(227, 94.8, 46); scr.name = 'ghost_oled'; scr.userData = { p: { name: 'ghost_oled', group: 'electronics' }, screen: true };
    root.add(scr); API.screen = scr;
    drawOled(oled.lines);

    // panel password sticker on the Pi lid (Lab 4)
    sticker.canvas = document.createElement('canvas'); sticker.canvas.width = 512; sticker.canvas.height = 256;
    sticker.tex = new T.CanvasTexture(sticker.canvas); sticker.tex.anisotropy = 4;
    const stk = new T.Mesh(new T.PlaneGeometry(46, 23), new T.MeshStandardMaterial({ map: sticker.tex, roughness: 0.8 }));
    stk.position.set(62, 40, 35.25); stk.name = 'sticker'; stk.userData = { p: { name: 'sticker', group: 'shells' } };
    root.add(stk); API.stickerMesh = stk;
    drawSticker('lab-0000');

    // Uno TX LED
    const led = new T.Mesh(new T.SphereGeometry(1.4, 12, 8), new T.MeshStandardMaterial({ color: 0x553300, emissive: 0x000000 }));
    led.position.set(170, 112, 27.5); root.add(led); API.led = led;

    // input: left drag rotates (or moves in "hand" mode), right/middle drag or Shift/Ctrl+drag moves,
    // wheel zooms to the point under the cursor, one finger rotates, two fingers move and pinch-zoom
    cv.addEventListener('contextmenu', e => e.preventDefault());
    let drag = null, moved = 0, two = null; const pts = new Map();
    const twoOf = () => { const a = [...pts.values()]; return { d: Math.max(1, Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y)), x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 }; };
    cv.addEventListener('pointerdown', e => {
      if (e.button === 1) e.preventDefault();          // no auto-scroll on the middle button
      try { cv.setPointerCapture(e.pointerId); } catch (er) { }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      camAnim = null;
      if (pts.size === 1) {
        moved = 0;
        drag = { x: e.clientX, y: e.clientY, btn: e.button, pan: e.button === 2 || e.button === 1 || e.shiftKey || e.ctrlKey || e.altKey || st.panMode };
        cv.style.cursor = drag.pan ? 'move' : 'grabbing';
      } else if (pts.size === 2) { two = twoOf(); moved = 99; }
    });
    cv.addEventListener('pointermove', e => {
      const prev = pts.get(e.pointerId);
      if (!prev) { hover(e); return; }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size >= 2) {
        if (!two) two = twoOf();
        const n = twoOf();
        zoomAt(two.d / n.d, n.x, n.y);
        panBy(n.x - two.x, n.y - two.y);
        two = n; return;
      }
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      if (drag.pan) panBy(dx, dy);
      else { theta -= dx * 0.006; phi = Math.min(1.52, Math.max(0.02, phi - dy * 0.006)); dirty = true; }
    });
    function release(e, cancel) {
      if (!pts.has(e.pointerId)) return false;     // the press started elsewhere (a card dragged from the table)
      pts.delete(e.pointerId); two = null;
      if (pts.size === 1) {                          // one finger left after a pinch: keep going from where it is, no jump
        const p = [...pts.values()][0]; drag = { x: p.x, y: p.y, btn: 0, pan: st.panMode }; moved = 99;
      }
      if (!pts.size) { const d = drag; drag = null; cv.style.cursor = st.panMode ? 'move' : 'grab'; return !cancel && d && d.btn === 0 && moved < 6; }
      return false;
    }
    cv.addEventListener('pointerup', e => { if (release(e, false)) pick(e); });
    cv.addEventListener('pointercancel', e => { release(e, true); });
    cv.addEventListener('lostpointercapture', e => { if (pts.has(e.pointerId)) release(e, true); });
    cv.addEventListener('wheel', e => {
      e.preventDefault(); camAnim = null;
      const dy = e.deltaMode === 1 ? e.deltaY * 33 : (e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY);
      zoomAt(Math.exp(Math.max(-300, Math.min(300, dy)) * 0.0012), e.clientX, e.clientY);
    }, { passive: false });
    window.addEventListener('resize', () => { resize(); });
    resize(); apply();
    dist = fit(440);
    API.ready = true;
    let last = performance.now();
    (function loop(now) {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      tick(dt);
      requestAnimationFrame(loop);
    })(last);
    return true;
  };

  // ------------------------------------------------------------------ placement and animation
  const M = new T.Matrix4(), A = new T.Matrix4(), B = new T.Matrix4(), C = new T.Matrix4();
  function place(m) {
    const an = m.userData.p.anim, ex = m.userData.ex;
    M.makeTranslation(ex.x * st.explode, ex.y * st.explode, ex.z * st.explode);
    if (an) {
      if (an.type === 'door') {
        const t = (m.name === 'door2' ? st.door2 : st.door1).t;
        A.makeTranslation(an.x, an.y, 0); B.makeRotationZ(-Math.PI / 2 * t); C.makeTranslation(-an.x, -an.y, 0);
      } else { A.makeTranslation(an.x, 0, an.z); B.makeRotationY(-Math.PI / 2 * st.gate.t); C.makeTranslation(-an.x, 0, -an.z); }
      M.multiply(A).multiply(B).multiply(C);
    }
    m.matrix.copy(M); m.matrixWorldNeedsUpdate = true;
  }
  function apply() {
    items.forEach(m => {
      const p = m.userData.p;
      m.visible = !m.userData.hidden && (!p.ghost || st.ghost);
      place(m);
      m.material.wireframe = st.wire; m.userData.edges.visible = !st.wire;
    });
    wireGroup.visible = st.wires && st.explode < 0.02;
    if (API.screen) API.screen.visible = st.ghost && st.explode < 0.02;
    if (API.led) API.led.visible = st.ghost && st.explode < 0.02;
    if (API.stickerMesh) { const lid = byName.pi_lid; API.stickerMesh.position.set(62 + lid.userData.ex.x * st.explode, 40 + lid.userData.ex.y * st.explode, 35.25 + lid.userData.ex.z * st.explode); }
    dirty = true;
  }
  function tick(dt) {
    let anim = false;
    ['gate', 'door1', 'door2'].forEach(k => {
      const a = st[k];
      if (a.t !== a.goal) { const step = dt * 1.6; if (Math.abs(a.goal - a.t) <= step) a.t = a.goal; else a.t += Math.sign(a.goal - a.t) * step; anim = true; }
    });
    if (anim) items.forEach(m => { if (m.userData.p.anim) place(m); });
    if (st.spin) { theta += dt * 0.25; dirty = true; }
    if (camAnim) {
      camAnim.k = Math.min(1, camAnim.k + dt * 1.8);
      const e = 1 - Math.pow(1 - camAnim.k, 3);
      target.lerpVectors(camAnim.t0, camAnim.t1, e);
      dist = camAnim.d0 + (camAnim.d1 - camAnim.d0) * e;
      theta = camAnim.th0 + (camAnim.th1 - camAnim.th0) * e;
      phi = camAnim.ph0 + (camAnim.ph1 - camAnim.ph0) * e;
      if (camAnim.k >= 1) camAnim = null;
      dirty = true;
    }
    for (let i = fx.length - 1; i >= 0; i--) { if (!fx[i](dt)) { fx.splice(i, 1); dirty = true; } }
    if (fx.length) dirty = true;
    if (anim) dirty = true;
    if (!dirty) return;
    const sp = Math.sin(phi), cp = Math.cos(phi);
    camera.position.set(target.x + dist * sp * Math.cos(theta), target.y + dist * sp * Math.sin(theta), target.z + dist * cp);
    camera.lookAt(target);
    renderer.render(scene, camera);
    dirty = false;
    onFrame(project);
  }
  function project(id) {
    const p = HOT[id]; if (!p) return null;
    const v = new T.Vector3(p[0], p[1], p[2]);
    if (id === 'sticker' || id === 'terminal') { const lid = byName.pi_lid; v.add(lid.userData.ex.clone().multiplyScalar(st.explode)); }
    v.project(camera);
    if (v.z > 1) return null;
    const r = cv.getBoundingClientRect();
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
  }
  function resize() {
    const w = cv.clientWidth || window.innerWidth, h = cv.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    // panels over the canvas (the tour box on the right, a remote in hand on the left): frame the stand in the free part
    let L = reserveL, R = reserveR, Tp = reserveT;
    if (w - L - R < 300) R = 0;
    if (w - L - R < 300) L = 0;
    if (h - Tp < 200) Tp = 0;
    const fw = w - L - R, fh = h - Tp;
    camera.aspect = fw / fh; viewH = fh;
    if (!userZoomed && !camAnim && API.ready) dist = fit(440);
    const offY = Math.round(fh * 0.09);     // lift the stand a little: the table with objects covers the bottom
    camera.setViewOffset(fw, fh, -L, offY - Tp, w, h);
    camera.updateProjectionMatrix();
    dirty = true;
  }
  API.resize = resize;
  API.reserve = (left, right, top) => {
    const l = Math.max(0, Math.round(left || 0)), r = Math.max(0, Math.round(right || 0)), t = Math.max(0, Math.round(top || 0));
    if (l === reserveL && r === reserveR && t === reserveT) return;
    reserveL = l; reserveR = r; reserveT = t; if (camera) resize();
  };

  // ------------------------------------------------------------------ picking
  const ray = new T.Raycaster(), mp = new T.Vector2();
  function hitAt(e) {
    const r = cv.getBoundingClientRect();
    mp.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mp, camera);
    const list = items.filter(m => m.visible).concat([API.screen, API.stickerMesh].filter(m => m && m.visible));
    const h = ray.intersectObjects(list, false);
    return h.length ? h[0].object : null;
  }
  let hovered = null;
  function hover(e) {
    const o = hitAt(e);
    if (o === hovered) return;
    hovered = o;
    cv.style.cursor = o ? 'pointer' : (st.panMode ? 'move' : 'grab');
    onHover(o ? o.name : null, e);
  }
  let selected = null;
  function pick(e) {
    const o = hitAt(e);
    API.select(o ? o.name : null);
    onPick(o ? o.name : null, e);
  }
  API.select = function (name) {
    if (selected && selected.material && selected.material.emissive) selected.material.emissive.setHex(0);
    selected = name ? (byName[name] || (name === 'ghost_oled' ? null : null)) : null;
    if (selected && selected.material.emissive) selected.material.emissive.setHex(0x1d3a6b);
    dirty = true;
  };

  // ------------------------------------------------------------------ public controls
  API.setOled = lines => drawOled(lines);
  API.setSticker = pw => drawSticker(pw);
  API.setActuator = (name, open) => { if (st[name]) { st[name].goal = open ? 1 : 0; dirty = true; } };
  API.setExplode = v => { st.explode = v; apply(); };
  API.setWires = v => { st.wires = v; apply(); };
  API.setGhost = v => { st.ghost = v; apply(); };
  API.setWire = v => { st.wire = v; apply(); };
  API.setSpin = v => { st.spin = v; dirty = true; };
  API.setHidden = (names, hidden) => { names.forEach(n => { if (byName[n]) byName[n].userData.hidden = hidden; }); apply(); };
  API.parts = () => items.map(m => m.userData.p);
  API.redraw = () => { dirty = true; };
  function fit(base) {           // keep the whole 352 mm stand inside a narrow canvas too
    const vf = T.MathUtils.degToRad(camera.fov), hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
    return Math.max(base, (camera.aspect < 0.8 ? 400 : 470) / (2 * Math.tan(hf / 2)), 300 / (2 * Math.tan(vf / 2)));
  }
  API.fit = fit;

  // move the stand in the screen plane by (dx, dy) pixels: what is under the cursor stays under the cursor
  const vR = new T.Vector3(), vU = new T.Vector3(), vN = new T.Vector3(), vP = new T.Vector3(), plane = new T.Plane();
  function clampTarget() {
    target.x = Math.min(560, Math.max(-210, target.x));
    target.y = Math.min(340, Math.max(-160, target.y));
    target.z = Math.min(220, Math.max(-40, target.z));
  }
  function syncCamera() {         // camera pose from target/dist/theta/phi right now, not at the next frame
    const sp = Math.sin(phi), cp = Math.cos(phi);
    camera.position.set(target.x + dist * sp * Math.cos(theta), target.y + dist * sp * Math.sin(theta), target.z + dist * cp);
    camera.lookAt(target); camera.updateMatrixWorld();
  }
  function panBy(dx, dy) {
    if (!camera || (!dx && !dy)) return;
    syncCamera();
    const h = viewH || cv.clientHeight || window.innerHeight;     // the field of view spans the framed height
    const wpp = 2 * dist * Math.tan(T.MathUtils.degToRad(camera.fov) / 2) / h;
    const e = camera.matrixWorld.elements;
    vR.set(e[0], e[1], e[2]); vU.set(e[4], e[5], e[6]);
    target.addScaledVector(vR, -dx * wpp).addScaledVector(vU, dy * wpp);
    clampTarget(); camAnim = null; userZoomed = true; dirty = true;
  }
  function zoomAt(f, cx, cy) {     // f < 1: closer. Zooms toward the point under (cx, cy) if given
    if (!camera || !isFinite(f) || f <= 0) return;
    const nd = Math.min(2600, Math.max(90, dist * f));
    if (nd === dist) return;
    if (cx !== undefined) {
      syncCamera();
      const r = cv.getBoundingClientRect();
      mp.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(mp, camera);
      camera.getWorldDirection(vN);
      plane.setFromNormalAndCoplanarPoint(vN, target);
      if (ray.ray.intersectPlane(plane, vP)) target.addScaledVector(vP.sub(target), 1 - nd / dist);
      clampTarget();
    }
    dist = nd; camAnim = null; userZoomed = true; dirty = true;
  }
  API.panBy = panBy;
  API.rotateBy = a => { theta += a; camAnim = null; dirty = true; };
  API.zoomBy = f => { const r = cv.getBoundingClientRect(); zoomAt(f, r.left + r.width / 2, r.top + r.height / 2); };
  API.setPanMode = v => { st.panMode = !!v; cv.style.cursor = v ? 'move' : 'grab'; };
  API.panMode = () => st.panMode;
  function flyTo(t1, d1, th1, ph1) { camAnim = { k: 0, t0: target.clone(), t1: new T.Vector3(...t1), d0: dist, d1, th0: theta, th1: th1 === undefined ? theta : th1, ph0: phi, ph1: ph1 === undefined ? phi : ph1 }; dirty = true; }
  API.view = function (n) {
    if (n === 'iso') userZoomed = false;
    if (n === 'iso') flyTo([176, 92, 18], fit(440), -2.05, 0.95);
    if (n === 'top') flyTo([176, 88, 10], fit(600), -Math.PI / 2, 0.03);
    if (n === 'front') flyTo([176, 90, 30], fit(520), -Math.PI / 2, 1.32);
    if (n === 'gate') flyTo([60, 130, 30], 260, -2.3, 0.9);
    if (n === 'doors') flyTo([230, 92, 40], 330, -Math.PI / 2, 1.2);
  };
  API.focus = function (name) {
    const m = byName[name] || (name === 'sticker' ? API.stickerMesh : null) || (name === 'ghost_oled' ? API.screen : null);
    if (!m) return;
    const box = new T.Box3().setFromObject(m), c = box.getCenter(new T.Vector3()), s = box.getSize(new T.Vector3()).length();
    const th = Math.abs(Math.sin(theta)) < 0.3 ? -Math.PI / 2 : theta;
    flyTo([c.x, c.y, c.z], Math.max(110, s * 3.2), th, Math.min(phi, 1.25));
  };
  API.focusHot = function (id) {
    const p = HOT[id]; if (!p) return;
    const ph = id === 'sticker' || id === 'terminal' ? 0.5 : 1.2;
    const far = { remote433: 420, air: 420, rc522: 340, pn532: 340, uno: 340, ir: 300, oled: 200, sticker: 260, terminal: 340 };
    flyTo(p, far[id] || 260, -Math.PI / 2 + (id === 'remote433' || id === 'air' ? -0.45 : 0), ph);
  };
  API.hotIds = () => Object.keys(HOT);
  API.projectHot = id => (camera ? project(id) : null);
  API.glow = function (reader, on) {      // a reader lights up while a card is dragged over it
    const names = reader === 'pn532' ? ['ghost_pn532', 'pn532_holder'] : reader === 'ir' ? ['ghost_ir'] : ['ghost_rc522', 'rc522_holder'];
    names.forEach(n => { const m = byName[n]; if (m && m.material.emissive) m.material.emissive.setHex(on ? 0x2a6cff : (m === selected ? 0x1d3a6b : 0)); });
    dirty = true;
  };

  // ------------------------------------------------------------------ effects
  function fade(mesh, life, upd) {
    let t = 0; root.add(mesh);
    fx.push(dt => { t += dt; const k = t / life; if (k >= 1) { root.remove(mesh); mesh.geometry.dispose(); return false; } upd(mesh, k); return true; });
  }
  API.ledBlink = function () {
    if (!API.led) return;
    API.led.material.emissive.setHex(0xff8a00); dirty = true;
    clearTimeout(API.ledT); API.ledT = setTimeout(() => { API.led.material.emissive.setHex(0); dirty = true; }, 90);
  };
  API.tap = function (reader, ok) {      // a card flies to the reader and back
    const pos = reader === 'pn532' ? [317, 0, 34] : [186, 0, 44];
    const faceY = 84;
    const cardMat = new T.MeshStandardMaterial({ color: ok === false ? 0xffffff : 0xffffff, roughness: 0.4, metalness: 0.1, emissive: 0x111111 });
    const card = new T.Mesh(new T.BoxGeometry(27, 0.8, 43), cardMat);
    const stripe = new T.Mesh(new T.BoxGeometry(27, 0.9, 6), new T.MeshStandardMaterial({ color: 0x1f6feb }));
    stripe.position.set(0, 0, 14); card.add(stripe);
    fade(card, 1.6, (m, k) => {
      const go = k < 0.35 ? k / 0.35 : (k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3);
      const e = go * go * (3 - 2 * go);
      m.position.set(pos[0], faceY - 6 - (1 - e) * 70, pos[2] + (1 - e) * 20);
      m.rotation.z = (1 - e) * 0.5;
    });
  };
  API.flashReader = function (reader, ok) {
    const m = byName[reader === 'pn532' ? 'ghost_pn532' : 'ghost_rc522']; if (!m) return;
    const col = ok ? 0x1f9d55 : 0xc62828;
    let t = 0;
    fx.push(dt => { t += dt; const on = t < 1.0 && Math.floor(t * 6) % 2 === 0; m.material.emissive.setHex(on ? col : (m === selected ? 0x1d3a6b : 0)); return t < 1.0; });
  };
  API.irBeam = function () {
    const remote = new T.Mesh(new T.BoxGeometry(14, 3, 32), new T.MeshStandardMaterial({ color: 0x1a1a1a }));
    const tipM = new T.Mesh(new T.SphereGeometry(1.2, 10, 8), new T.MeshStandardMaterial({ color: 0x330000, emissive: 0xff2222 }));
    tipM.position.set(0, 2, 15); remote.add(tipM);
    remote.rotation.x = -0.25;
    fade(remote, 1.4, (m, k) => { m.position.set(227, 22 + Math.min(1, k * 4) * 10, 14); tipM.material.emissive.setHex(Math.floor(k * 18) % 2 ? 0xff2222 : 0x220000); });
    const pts = [new T.Vector3(227, 33, 16), new T.Vector3(227, 96, 21)];
    const line = new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineDashedMaterial({ color: 0xff4d4d, dashSize: 3, gapSize: 2, transparent: true }));
    line.computeLineDistances();
    fade(line, 1.2, (m, k) => { m.material.opacity = k < 0.15 ? 0 : 1 - k; m.material.dashOffset = -k * 40; });
  };
  API.rfWave = function (from) {
    const src = from === 'owner' ? [69, 125, 30] : [-6, 40, 26];
    for (let i = 0; i < 3; i++) {
      const ring = new T.Mesh(new T.RingGeometry(4, 5.5, 48), new T.MeshBasicMaterial({ color: from === 'owner' ? 0x4dd0e1 : 0xffb74d, transparent: true, side: T.DoubleSide, depthWrite: false }));
      ring.position.set(src[0], src[1], src[2]);
      ring.lookAt(25, 93, 40);
      const delay = i * 0.18;
      fade(ring, 1.4 + delay, (m, k) => {
        const kk = Math.max(0, (k * (1.4 + delay) - delay) / 1.4);
        m.scale.setScalar(1 + kk * 12); m.material.opacity = kk <= 0 ? 0 : (1 - kk) * 0.9;
      });
    }
    if (from !== 'owner') {
      const tx = new T.Mesh(new T.BoxGeometry(16, 10, 22), new T.MeshStandardMaterial({ color: 0x3b3f46 }));
      const ant = new T.Mesh(new T.CylinderGeometry(0.8, 0.8, 30, 6), new T.MeshStandardMaterial({ color: 0x111111 }));
      ant.rotation.x = Math.PI / 2; ant.position.set(5, 0, 24); tx.add(ant);
      fade(tx, 1.6, (m, k) => { m.position.set(-6, 40, 11); m.visible = true; });
    }
    const cc = byName.ghost_cc1101;
    if (cc) { let t = 0; fx.push(dt => { t += dt; cc.material.emissive.setHex(t < 0.9 && Math.floor(t * 8) % 2 === 0 ? 0x00bfa5 : 0); return t < 0.9; }); }
  };
})();
