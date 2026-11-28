import { go, THREE, U, R, TAU, pointer } from '../lib/stage.js'
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js'

// 29 — merger: two spiral galaxies and a dwarf companion fall together. 590k stars on the GPU, each orbiting under the pull
// of all three cores (the restricted N-body method Toomre & Toomre used to explain the Antennae); dynamical friction drags the
// cores together until they merge. Tidal tails, a bridge and a shredded stream of the dwarf; gas lit up in a starburst.
// Stars go supernova: a flash that lights the gas around it, a blast wave (Sedov–Taylor, R ∝ t^⅖) that shoves and heats the
// stars it passes, and clumpy ejecta streaking out and ploughing to a stop. Here and there a star carries its own planets, on faint orbit rings.
// click: the star nearest the pointer goes supernova
go('merger', ({ scene, renderer, camera }) => {
  const W = 768, H = 768, N = W * H, LOOP = 32, TS = 1.3, EPS = 0.1, NSN = 6
  const gpu = new GPUComputationRenderer(W, H, renderer)
  const sim = { dt: { value: 0 }, T: { value: 0 }, c1: { value: new THREE.Vector3() }, c2: { value: new THREE.Vector3() }, c3: { value: new THREE.Vector3() }, m: { value: new THREE.Vector3(1, 1, 0.2) },
    sn: { value: Array.from({ length: NSN }, () => new THREE.Vector4(0, 0, 0, -99)) } }
  const grav = `uniform float dt, T; uniform vec3 c1, c2, c3, m; uniform vec4 sn[${NSN}];
    vec3 g(vec3 p, vec3 c, float M){ vec3 d = c - p; float r2 = dot(d, d) + ${EPS * EPS}; return d * M / (r2 * sqrt(r2)); }
    vec3 acc(vec3 p){ return g(p, c1, m.x) + g(p, c2, m.y) + g(p, c3, m.z); }
    float shellR(float a){ return .5 * pow(max(a, 0.) * 1.3, .4); }
`                                                    // Sedov–Taylor: the blast slows as it sweeps up gas
  const P0 = gpu.createTexture(), V0 = gpu.createTexture()
  const vVel = gpu.addVariable('tVel', grav + `void main(){
      vec2 uv = gl_FragCoord.xy / resolution.xy; vec4 v = texture2D(tVel, uv); vec3 p = texture2D(tPos, uv).xyz;
      v.xyz += acc(p) * dt;
      for (int i = 0; i < ${NSN}; i++) {                                                  // blast waves shove the stars they pass outward
        float a = T - sn[i].w; if (a < 0. || a > 6.) continue;
        vec3 d = p - sn[i].xyz; float r = length(d) + 1e-4, x = (r - shellR(a)) / .07;
        v.xyz += d / r * 1.8 * exp(-a * .8) * exp(-x * x) * dt;
      }
      gl_FragColor = v;
    }`, V0)
  const vPos = gpu.addVariable('tPos', grav + `void main(){ vec2 uv = gl_FragCoord.xy / resolution.xy; vec4 p = texture2D(tPos, uv); vec3 v = texture2D(tVel, uv).xyz + acc(p.xyz) * dt; p.xyz += v * dt; gl_FragColor = p; }`, P0)
  gpu.setVariableDependencies(vVel, [vPos, vVel]), gpu.setVariableDependencies(vPos, [vPos, vVel])
  for (const v of [vVel, vPos]) Object.assign(v.material.uniforms, sim)
  const err = gpu.init(); if (err) throw new Error(err)

  // ── the encounter: two big cores on a near-parabolic orbit, starting close; a dwarf on a loose orbit round the first ──
  const cores = { p: [0, 1, 2].map(() => new THREE.Vector3()), v: [0, 1, 2].map(() => new THREE.Vector3()), m: [1, 0.85, 0.18] }
  const start = () => {
    const [M1, M2] = cores.m, Mt = M1 + M2, d0 = 4.6, q = 1.45, sp = Math.sqrt((2 * Mt) / d0), L = Math.sqrt(2 * Mt * q), vt = L / d0, vr = -Math.sqrt(sp * sp - vt * vt)
    sim.m.value.set(...cores.m)
    const rel = new THREE.Vector3(d0 * 0.8, 0, d0 * 0.6), rv = new THREE.Vector3(0.8 * vr + 0.6 * vt, 0, 0.6 * vr - 0.8 * vt)
    cores.p[0].copy(rel).multiplyScalar(-M2 / Mt), cores.p[1].copy(rel).multiplyScalar(M1 / Mt), cores.v[0].copy(rv).multiplyScalar(-M2 / Mt), cores.v[1].copy(rv).multiplyScalar(M1 / Mt)
    const dr = new THREE.Vector3(-1.2, 0.9, 2.1), dv = Math.sqrt(M1 / dr.length()) * 0.85 // the dwarf: above the first disk, falling in sideways
    cores.p[2].copy(cores.p[0]).add(dr), cores.v[2].copy(cores.v[0]).add(new THREE.Vector3(0.75, 0.25, 0.3).normalize().multiplyScalar(dv))
    const pd = P0.image.data, vd = V0.image.data
    const disk = (k, from, to, M, n, size, bulgeF) => {
      const e1 = new THREE.Vector3().crossVectors(n, Math.abs(n.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1)).normalize(), e2 = new THREE.Vector3().crossVectors(n, e1)
      const C = cores.p[k], Vc = cores.v[k], ga = () => (R() + R() + R() - 1.5) * 1.15
      for (let i = from; i < to; i++) {
        const bulge = R() < bulgeF, s = R()
        let r = bulge ? Math.abs(ga()) * 0.12 * size + 0.02 : (0.15 + 1.25 * Math.sqrt(R()) ** 1.1) * size, th = R(TAU)
        if (!bulge && R() < 0.7) th = Math.floor(R(2)) * Math.PI + Math.log(r) * 2.6 + ga() * 0.28 // two arms, already wound
        if (!bulge && R() < 0.08) { const bar = R(-1, 1) * 0.45 * size; r = Math.abs(bar) + 0.02, (th = (bar < 0 ? Math.PI : 0) + ga() * 0.12) } // a bar through the centre
        const vc = Math.sqrt((M * r * r) / (r * r + EPS * EPS) ** 1.5), h = bulge ? ga() * 0.07 * size : ga() * 0.012
        const c = Math.cos(th) * r, sn = Math.sin(th) * r
        pd.set([C.x + e1.x * c + e2.x * sn + n.x * h, C.y + e1.y * c + e2.y * sn + n.y * h, C.z + e1.z * c + e2.z * sn + n.z * h, s], i * 4)
        const tx = -e1.x * Math.sin(th) + e2.x * Math.cos(th), ty = -e1.y * Math.sin(th) + e2.y * Math.cos(th), tz = -e1.z * Math.sin(th) + e2.z * Math.cos(th)
        vd.set([Vc.x + tx * vc, Vc.y + ty * vc, Vc.z + tz * vc, k + (bulge ? 0.5 : 0)], i * 4)
      }
    }
    const a = Math.floor(N * 0.5), b = Math.floor(N * 0.92)
    disk(0, 0, a, M1, new THREE.Vector3(Math.sin(0.3), Math.cos(0.3), 0), 1, 0.09)
    disk(1, a, b, M2, new THREE.Vector3(0, Math.cos(1.1), Math.sin(1.1)), 0.9, 0.09)
    disk(2, b, N, cores.m[2], new THREE.Vector3(0.6, 0.3, 0.75).normalize(), 0.42, 0.35)
    P0.needsUpdate = V0.needsUpdate = true
    for (const [v, t] of [[vPos, P0], [vVel, V0]]) for (const rt of v.renderTargets) gpu.renderTexture(t, rt)
    for (const s of sim.sn.value) s.w = -99
  }
  const stepCores = dt => { // softened gravity between the three cores, and dynamical friction once halos overlap
    const acc = [0, 1, 2].map(() => new THREE.Vector3())
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
      const d = new THREE.Vector3().subVectors(cores.p[j], cores.p[i]), r2 = d.lengthSq() + 0.09, f = 1 / (r2 * Math.sqrt(r2)), rv = new THREE.Vector3().subVectors(cores.v[j], cores.v[i]), fr = 0.11 * Math.exp(-r2 / 3)
      acc[i].addScaledVector(d, cores.m[j] * f).addScaledVector(rv, fr * 0.5), acc[j].addScaledVector(d, -cores.m[i] * f).addScaledVector(rv, -fr * 0.5)
    }
    for (let i = 0; i < 3; i++) cores.v[i].addScaledVector(acc[i], dt), cores.p[i].addScaledVector(cores.v[i], dt)
  }

  // ── stars (tiny; heated where a blast wave passes) and gas glow (one in two, lit by the starburst and the supernovae) ──
  const sb = { value: 0 }
  const draw = (stride, size, k, haze) => {
    const g = new THREE.BufferGeometry(), n = Math.floor(N / stride), r = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const j = i * stride; r.set([((j % W) + 0.5) / W, (Math.floor(j / W) + 0.5) / H], i * 2) }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)).setAttribute('ref', new THREE.BufferAttribute(r, 2))
    const pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...U, ...sim, sb, tPos: { value: null }, tVel: { value: null } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: grav + `uniform sampler2D tPos, tVel; uniform vec2 res; uniform vec3 ink, accent; uniform float sb; attribute vec2 ref; varying vec3 vC;
        void main(){
          vec4 p = texture2D(tPos, ref), v = texture2D(tVel, ref); float s = p.w, bulge = step(.4, fract(v.w)), dwarf = step(1.9, v.w), z = 1., heat = 0., lit = 0.;
          for (int i = 0; i < ${NSN}; i++) {
            float a = T - sn[i].w; if (a < 0. || a > 6.) continue;
            float r = length(p.xyz - sn[i].xyz), x = (r - shellR(a)) / .05;
            heat += exp(-x * x) * exp(-a * .7);                                                   // the shock front heats what it sweeps
            lit += exp(-r * r / (.08 + a * .1)) * (exp(-a * 2.5) * 3. + exp(-a * .6) * .4);        // the flash lights the gas round it
          }
          vec3 c;
          ${haze ? `
          c = bulge > .5 ? mix(ink, accent, .3) * 1.4 : accent * (.7 + .3 * s) * (1. + sb * 3.);
          c += mix(ink, accent, .4) * lit * 6.;` : `
          float young = step(.93, s), knot = step(.988 - sb * .02, s);
          c = bulge > .5 ? mix(ink, accent, .22) * .55 : mix(mix(ink, accent, .45), accent, s * .8) * (.35 + .4 * s);
          c = mix(c, ink * .7, dwarf * .6);
          c = mix(c, ink * 1.3, young * (1. - bulge)); c = mix(c, mix(accent, ink, .35) * 2.2 * (1. + sb * 2.), knot * (1. - bulge));
          c += mix(accent, ink, .5) * heat * 9. + ink * lit * .8;
          z = 1. + knot * .3 + heat;`}
          vC = c * ${k.toFixed(4)};
          vec4 mv = modelViewMatrix * vec4(p.xyz, 1.);
          gl_PointSize = ${size.toFixed(2)} * z * res.y / 1080. * 13. / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying vec3 vC; void main(){ vec2 d = gl_PointCoord - .5; gl_FragColor = vec4(vC * exp(-dot(d, d) * ${haze ? '8.' : '18.'}), 1.); }` }))
    pts.frustumCulled = false, scene.add(pts); return pts.material.uniforms
  }
  const mats = [draw(1, 1.5, 0.055, false), draw(2, 6, 0.0012, true)]

  // ── supernovae: a flash, and ejecta in clumpy fingers that streak out and slow as they sweep up gas ──
  const slots = Array.from({ length: NSN }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), t0: -99 })), buf = new Float32Array(4)
  const NE = 9600, ep = new Float32Array(NE * 3), ev = new Float32Array(NE * 3), ea = new Float32Array(NE).fill(99), eh = new Float32Array(NE), eb = new Float32Array(NE * 3)
  const eg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(NE * 6), 3)).setAttribute('color', new THREE.BufferAttribute(new Float32Array(NE * 6), 3))
  const ejecta = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
  ejecta.frustumCulled = false, scene.add(ejecta)
  const fg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(NSN * 3), 3)).setAttribute('age', new THREE.BufferAttribute(new Float32Array(NSN).fill(99), 1))
  const flashes = new THREE.Points(fg, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec2 res; uniform vec3 ink, accent; attribute float age; varying vec3 vC;
      void main(){ float f = age < 0. ? 0. : exp(-age * 2.8) * 5. + exp(-age * .5) * .35; vC = mix(ink * 1.2, accent, smoothstep(.1, 2., age)) * f; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_PointSize = min((30. + 120. * exp(-age * 1.5)) * 13. / -mv.z, 150.) * res.y / 1080. * step(age, 8.); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; void main(){ vec2 d = gl_PointCoord - .5; float r = dot(d, d); gl_FragColor = vec4(vC * (exp(-r * 90.) * 2. + exp(-r * 14.) * .5 + exp(-r * 4.) * .12), 1.); }` }))
  flashes.frustumCulled = false, scene.add(flashes)
  let si = 0, ei = 0
  const explode = (x, y) => { // read one star back from the GPU, and blow it up
    renderer.readRenderTargetPixels(gpu.getCurrentRenderTarget(vPos), x, y, 1, 1, buf); const p = new THREE.Vector3(buf[0], buf[1], buf[2])
    renderer.readRenderTargetPixels(gpu.getCurrentRenderTarget(vVel), x, y, 1, 1, buf); const v = new THREE.Vector3(buf[0], buf[1], buf[2])
    const s = slots[si]; s.p.copy(p), s.v.copy(v), (s.t0 = sim.T.value), sim.sn.value[si].set(p.x, p.y, p.z, sim.T.value), (si = (si + 1) % NSN)
    const lobes = Array.from({ length: 7 }, () => new THREE.Vector3(R(-1, 1), R(-1, 1), R(-1, 1)).normalize()), d = new THREE.Vector3()
    for (let k = 0; k < 1600; k++) {
      d.set(R(-1, 1), R(-1, 1), R(-1, 1)).normalize(); let f = 0; for (const l of lobes) f += Math.exp((d.dot(l) - 1) * 6) // Rayleigh–Taylor fingers: faster in a few lobes
      const sp = (0.25 + 0.9 * Math.min(f, 1.2)) * R(0.7, 1.15) * 1.1, i = ei; ei = (ei + 1) % NE
      ep.set([p.x, p.y, p.z], i * 3), ev.set([d.x * sp, d.y * sp, d.z * sp], i * 3), eb.set([v.x, v.y, v.z], i * 3), (ea[i] = 0), (eh[i] = R(0.5, 1))
    }
  }
  const randomStar = () => { for (let k = 0; k < 12; k++) { const x = Math.floor(R(W)), y = Math.floor(R(H * 0.92)); renderer.readRenderTargetPixels(gpu.getCurrentRenderTarget(vVel), x, y, 1, 1, buf); if (fract(buf[3]) < 0.4) return [x, y] } return [7, 7] }
  const fract = x => x - Math.floor(x)
  const stepEjecta = dt => {
    const pa = eg.attributes.position.array, ca = eg.attributes.color.array, ink = U.ink.value, ac = U.accent.value
    for (let i = 0; i < NE; i++) {
      const o = i * 3; if (ea[i] > 5) { ca.fill(0, i * 6, i * 6 + 6); continue }
      ea[i] += dt; const drag = Math.exp(-dt * 0.9)
      for (let k = 0; k < 3; k++) (ev[o + k] *= drag), (ep[o + k] += (ev[o + k] + eb[o + k]) * dt)   // the shell expands about the star, which keeps its orbit
      const a = ea[i], b = Math.max(0, 1 - a / 5) ** 2 * eh[i] * 1.3, w = Math.exp(-a * 1.8), x = ep[o], y = ep[o + 1], z = ep[o + 2], tl = 0.09
      pa.set([x, y, z, x - ev[o] * tl, y - ev[o + 1] * tl, z - ev[o + 2] * tl], i * 6)
      const r = ac.r + (ink.r - ac.r) * w, g = ac.g + (ink.g - ac.g) * w, bl = ac.b + (ink.b - ac.b) * w
      ca.set([r * b, g * b, bl * b, 0, 0, 0], i * 6)
    }
    eg.attributes.position.needsUpdate = eg.attributes.color.needsUpdate = true
    const fp = fg.attributes.position.array, fa = fg.attributes.age.array; let best = 99
    slots.forEach((s, i) => { const a = sim.T.value - s.t0; fp.set([s.p.x + s.v.x * a, s.p.y + s.v.y * a, s.p.z + s.v.z * a], i * 3), (fa[i] = a) })
    fg.attributes.position.needsUpdate = fg.attributes.age.needsUpdate = true
  }

  // ── planetary systems inside the galaxies: 80 stars, each with a few planets on faint orbit rings, carried along by their sun ──
  start()
  const NHOST = 80, NP = 3, SEG = 48, hosts = []
  while (hosts.length < NHOST) { const x = Math.floor(R(W)), y = Math.floor(R(H * 0.92)), k = y * W + x; if (V0.image.data[k * 4 + 3] % 1 < 0.4) hosts.push([(x + 0.5) / W, (y + 0.5) / H]) }
  const sys = `uniform sampler2D tPos; uniform float T; attribute vec2 ref; attribute vec4 orb;      // orb: radius, phase, the system's seed, angle along the ring
    vec3 orbit(float ang){
      vec3 c = texture2D(tPos, ref).xyz; float s = orb.z;
      vec3 n = normalize(vec3(sin(s * 12.3), 1.6 + cos(s * 7.1), cos(s * 5.7))), e1 = normalize(cross(n, vec3(.3, .1, 1.))), e2 = cross(n, e1);
      return c + (e1 * cos(ang) + e2 * sin(ang)) * orb.x;
    }`
  const ringAttr = [], ringRef = [], planAttr = [], planRef = []
  hosts.forEach(([u, v], h) => { const seed = R(10); for (let k = 0; k < NP; k++) {
    const r = 0.035 + 0.032 * k + R(0.008), ph = R(TAU)
    for (let j = 0; j < SEG; j++) for (const a of [j, j + 1]) ringAttr.push(r, ph, seed, (a / SEG) * TAU), ringRef.push(u, v)
    planAttr.push(r, ph, seed, 0), planRef.push(u, v)
  } })
  const mk = (attr, ref) => new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(ref.length * 1.5), 3)).setAttribute('orb', new THREE.BufferAttribute(new Float32Array(attr), 4)).setAttribute('ref', new THREE.BufferAttribute(new Float32Array(ref), 2))
  const sysU = { ...U, ...sim, tPos: { value: null }, tVel: { value: null } }
  const rings = new THREE.LineSegments(mk(ringAttr, ringRef), new THREE.ShaderMaterial({ uniforms: sysU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: sys + `uniform vec3 ink; varying vec3 vC; void main(){ vec3 p = orbit(orb.w); vec4 mv = modelViewMatrix * vec4(p, 1.); vC = ink * .14 * smoothstep(16., 6., -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }` }))
  const worlds = new THREE.Points(mk(planAttr, planRef), new THREE.ShaderMaterial({ uniforms: sysU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: sys + `uniform vec2 res; uniform vec3 ink, accent; varying vec3 vC;
      void main(){
        float w = .9 * pow(.035 / orb.x, 1.5);                                             // Kepler: the inner ones run fastest
        vec3 p = orbit(orb.y + T * w); vec4 mv = modelViewMatrix * vec4(p, 1.);
        vC = mix(ink, accent, fract(orb.z * 3.7 + orb.x * 20.) * .7) * 1.6 * smoothstep(16., 6., -mv.z);
        gl_PointSize = 45. / -mv.z * res.y / 1080.; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec3 vC; void main(){ vec2 d = gl_PointCoord - .5; gl_FragColor = vec4(vC * exp(-dot(d, d) * 26.), 1.); }` }))
  for (const o of [rings, worlds]) (o.frustumCulled = false), scene.add(o)
  mats.push(sysU)

  // far behind: a field of stars
  const bg = new Float32Array(5000 * 3); for (let i = 0; i < 5000; i++) { const v = new THREE.Vector3(R(-1, 1), R(-1, 1), R(-1, 1)).normalize().multiplyScalar(90); bg.set([v.x, v.y, v.z], i * 3) }
  scene.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(bg, 3)), new THREE.PointsMaterial({ size: 1.3, sizeAttenuation: false, color: U.ink.value.clone().multiplyScalar(0.35), fog: false })))

  let last = 0, loopAt = 0, clicked = false
  const sub = 2, look = new THREE.Vector3(), probe = new Float32Array(32 * 32 * 4), sv = new THREE.Vector3()
  addEventListener('pointerdown', () => (clicked = true))
  return (t, p) => {
    const k = Math.floor(t / LOOP); if (k !== loopAt) (loopAt = k), start()
    const dt = (Math.min(Math.max(t - last, 0), 1 / 30) * TS) / sub, rdt = Math.min(Math.max(t - last, 0), 1 / 30); last = t
    sim.T.value = t
    for (let s = 0; s < sub; s++) sim.c1.value.copy(cores.p[0]), sim.c2.value.copy(cores.p[1]), sim.c3.value.copy(cores.p[2]), (sim.dt.value = dt), gpu.compute(), stepCores(dt)
    const sep = cores.p[0].distanceTo(cores.p[1]); sb.value += (Math.exp(-sep * sep / 3) * 1.2 - sb.value) * 0.02
    // supernovae: one every 2.4 s (more often in the starburst), or where you click
    const every = 2.4 - sb.value * 0.9; if (Math.floor(t / every) !== Math.floor((t - rdt) / every) && t > 1) explode(...randomStar())
    if (clicked) { // the star nearest the pointer among a patch of a thousand read back from the GPU
      clicked = false; const x0 = Math.floor(R(W - 32)), y0 = Math.floor(R(H * 0.9 - 32)); renderer.readRenderTargetPixels(gpu.getCurrentRenderTarget(vPos), x0, y0, 32, 32, probe)
      let best = 0, bd = 1e9; for (let i = 0; i < 1024; i++) { sv.set(probe[i * 4], probe[i * 4 + 1], probe[i * 4 + 2]).project(camera); const d = (sv.x - pointer.x) ** 2 + (sv.y - pointer.y) ** 2; if (d < bd) (bd = d), (best = i) }
      explode(x0 + (best % 32), y0 + Math.floor(best / 32))
    }
    stepEjecta(rdt)
    for (const u of mats) (u.tPos.value = gpu.getCurrentRenderTarget(vPos).texture), (u.tVel.value = gpu.getCurrentRenderTarget(vVel).texture)
    // the camera: a slow orbit round the pair, easing out as they part
    const az = 0.6 + Math.sin(p * TAU) * 0.45 + pointer.x * 0.2, el = 0.55 + Math.sin(p * TAU * 2) * 0.08 - pointer.y * 0.1, dist = 9.5 + Math.min(sep, 6) * 0.45
    look.lerp(new THREE.Vector3().addVectors(cores.p[0], cores.p[1]).multiplyScalar(0.25), 0.05)
    camera.position.set(Math.sin(az) * Math.cos(el) * dist, Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist).add(look), camera.lookAt(look)
  }
}, { loop: 32, blend: 3, eye: [0, 9, 15], bloom: 0.9, fog: 0 })
