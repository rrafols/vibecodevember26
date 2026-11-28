import { go, THREE, U, R, TAU, noise, pointer } from '../lib/stage.js'

// 28 — thin ice: black ice on a frozen lake at night, polished enough to mirror the stars and a red aurora. Something
// strikes it and it fractures the way ice does: radial cracks race out from the impact, fork, slow down, then concentric
// cracks join them into rings. Each crack is a plane down through the ice, so you see it at depth, lit from within, and light
// runs along the fractures. Shards of ice are thrown up, bounce and skitter away across the surface, mirrored in it.
// The ice slowly heals over.
// hover: a cold torch on the ice · click the ice: strike it
go('thin ice', ({ scene, camera }) => {
  const u = { ...U, T: { value: 0 }, lamp: { value: new THREE.Vector3(0, 0, 0) }, hits: { value: Array.from({ length: 6 }, () => new THREE.Vector3(0, 0, -99)) } }

  // ── the ice: a mirror for the sky, bubbles frozen in at depth, frost in patches; under-ice glow where it was struck ──
  const ice = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.ShaderMaterial({ uniforms: u,
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: noise + `uniform float T; uniform vec3 ink, accent, hits[6], lamp; varying vec3 vW;
      float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      vec3 sky(vec3 d){
        float y = max(d.y, 0.);
        vec3 c = vec3(.004, .004, .006) + accent * .05 * exp(-pow((d.z + .55 + .12 * sin(d.x * 3. + T * .1)) / .18, 2.)) * smoothstep(.05, .35, y) * (.6 + .4 * snoise(vec3(d.x * 4., T * .05, 1.)));   // the aurora, far off
        vec3 g = d * 260., id = floor(g), f = fract(g) - .5; float h = h3(id);
        if (h < .035) { vec3 o = (vec3(h3(id + 7.1), h3(id + 3.7), h3(id + 9.3)) - .5) * .7; float dd = length((f - o) - d * dot(f - o, d)); c += vec3(.9, .9, 1.) * (pow(h3(id + 1.3), 10.) * 1.5 + .04) * exp(-dd * dd / .04); }
        return c;
      }
      void main(){
        vec3 v = normalize(vW - cameraPosition); vec2 q = vW.xz;
        vec3 n = normalize(vec3(snoise(vec3(q * .5, 1.)) * .012, 1., snoise(vec3(q * .5, 5.)) * .012));
        float F = .03 + .97 * pow(1. - max(-v.y, 0.), 5.);
        vec3 tv = refract(v, vec3(0., 1., 0.), 1. / 1.31), body = vec3(.003, .0045, .007);
        vec2 ld = q - lamp.xy; float torch = exp(-dot(ld, ld) * .6) * lamp.z;                      // your torch: it shows what is frozen inside
        for (int k = 0; k < 3; k++) {                                         // bubbles caught at three depths, seen through the surface
          float d = .07 + .11 * float(k); vec2 b = q + tv.xz / -tv.y * d;
          float bub = smoothstep(.78, .86, snoise(vec3(b * 7., float(k) * 4.)) * .7 + snoise(vec3(b * 21., float(k) * 4. + 2.)) * .3);
          body += vec3(.045, .05, .06) * bub / (1. + float(k)) * (1. + torch * 10.);
        }
        for (int i = 0; i < 6; i++) {                                         // light under the ice where it was struck, fading
          float a = T - hits[i].z; if (a < 0. || a > 20.) continue;
          vec2 d = q - hits[i].xy; body += accent * exp(-dot(d, d) * .8) * (exp(-a * 1.5) * .18 + .015 * smoothstep(20., 8., a));
        }
        body += vec3(.05, .06, .08) * torch;
        vec3 c = mix(body, sky(reflect(v, n)), F) + vec3(.5, .55, .65) * pow(max(dot(reflect(v, n), normalize(vec3(-ld.x, 1.6, -ld.y))), 0.), 60.) * torch * .8;
        float frost = smoothstep(.35, .75, snoise(vec3(q * .22, 9.)) * .55 + snoise(vec3(q * 1.1, 2.)) * .3 + snoise(vec3(q * 5., 3.)) * .15 + .3);
        c = mix(c, vec3(.03, .032, .038) * (.7 + .6 * h3(floor(vW * 300.))), frost * .7);
        c = mix(c, vec3(.0018, .0018, .0025), 1. - exp(-length(vW - cameraPosition) * .035));
        gl_FragColor = vec4(c, 1.);
      }` }))
  ice.rotation.x = -Math.PI / 2, scene.add(ice)

  // ── cracks: each one a hairline on the surface and a sheet down through the ice beneath it, glowing, fading with depth ──
  //    one shared ring buffer: (x, z, birth time) + (distance from the impact, strength, depth 0 top / 1 bottom)
  const MAX = 50000, lp = new Float32Array(MAX * 6), lb = new Float32Array(MAX * 6), sp = new Float32Array(MAX * 18), sb = new Float32Array(MAX * 18)
  lp.fill(1e6), sp.fill(1e6)
  const lgeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(lp, 3)).setAttribute('b', new THREE.BufferAttribute(lb, 3))
  const sgeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(sp, 3)).setAttribute('b', new THREE.BufferAttribute(sb, 3))
  const crackMat = (k, D) => new THREE.ShaderMaterial({ uniforms: { ...u, k: { value: k } }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `uniform float T, k; uniform vec3 ink, accent; attribute vec3 b; varying vec3 vC; varying float vD;
      void main(){
        float age = T - position.z, on = step(0., age) * smoothstep(19., 13., age);
        float x = clamp(.5 + .5 * sin(b.x * 7. - T * 4.5 + position.z * 3.), 0., 1.); x *= x; x *= x;
        vC = mix(ink, accent, .2 + b.z * .7) * (.16 + exp(-age * 3.) * 1.1 + x * .45) * b.y * on * k; vD = b.z;
        gl_Position = projectionMatrix * viewMatrix * vec4(position.x, -b.z * ${D}, position.y, 1.);
      }`,
    fragmentShader: `varying vec3 vC; varying float vD; void main(){ gl_FragColor = vec4(vC * exp(-vD * 3.5), 1.); }` })
  // the hairline, and the fracture plane below it (its depth as refraction shows it); light runs out along both
  for (const o of [new THREE.LineSegments(lgeo, crackMat(1, 0.17)), new THREE.Mesh(sgeo, crackMat(0.22, 0.17))]) (o.frustumCulled = false), (o.renderOrder = 2), scene.add(o)

  let w = 0
  const seg = (x0, z0, x1, z1, t0, t1, d0, d1, s) => {
    const i = w; w = (w + 1) % MAX
    lp.set([x0, z0, t0, x1, z1, t1], i * 6), lb.set([d0, s, 0, d1, s, 0], i * 6)
    const A = [x0, z0, t0], B = [x1, z1, t1], a0 = [d0, s, 0], a1 = [d0, s, 1], b0 = [d1, s, 0], b1 = [d1, s, 1]
    sp.set([...A, ...B, ...A, ...B, ...B, ...A], i * 18), sb.set([...a0, ...b0, ...a1, ...b0, ...b1, ...a1], i * 18)
  }
  // a fracture pattern around (0,0): returned as segments relative to the impact, with birth times relative to it
  const pattern = () => {
    const out = [], when = d => d / 3.2 + d * d * 0.06                           // fast at first, slowing as it runs out
    const walk = (x, z, a, len, d, s, lvl, pts) => {
      for (let L = 0; L < len;) {
        const st = R(0.035, 0.1); a += R(-0.3, 0.3)
        const nx = x + Math.cos(a) * st, nz = z + Math.sin(a) * st
        out.push([x, z, nx, nz, when(d), when(d + st), d, d + st, s]), pts && pts.push([nx, nz, d + st])
        if (lvl < 2 && R() < 0.06) walk(nx, nz, a + (R() < 0.5 ? -1 : 1) * R(0.35, 0.9), (len - L) * R(0.25, 0.6), d + st, s * 0.65, lvl + 1)
        x = nx, (z = nz), (d += st), (L += st)
      }
    }
    const n = 7 + Math.floor(R(5)), rays = []
    for (let i = 0; i < n; i++) { const pts = [[0, 0, 0]]; walk(0, 0, (i / n) * TAU + R(-0.3, 0.3), R(0.9, 2.8), 0, 1, 0, pts); rays.push(pts) }
    for (let i = 0; i < 40; i++) walk(R(-0.08, 0.08), R(-0.08, 0.08), R(TAU), R(0.05, 0.3), 0, 0.7, 2) // crazing round the point of impact
    for (const rr of [0.3, 0.75, 1.4]) for (let i = 0; i < n; i++) { // rings, where two neighbouring radials reached that far
      if (R() > 0.5) continue
      const A = rays[i], B = rays[(i + 1) % n], pa = A.find(p => p[2] >= rr), pb = B.find(p => p[2] >= rr * R(0.85, 1.15)); if (!pa || !pb) continue
      const a0 = Math.atan2(pa[1], pa[0]); let a1 = Math.atan2(pb[1], pb[0]); while (a1 < a0) a1 += TAU
      const r0 = Math.hypot(pa[0], pa[1]), r1 = Math.hypot(pb[0], pb[1]), m = Math.max(3, Math.ceil(((a1 - a0) * rr) / 0.07)), t0 = when(rr) + 0.12
      let px = pa[0], pz = pa[1]
      for (let j = 1; j <= m; j++) {
        const f = j / m, a = a0 + (a1 - a0) * f, r = (r0 + (r1 - r0) * f) * (j < m ? 1 + R(-0.05, 0.05) : 1), x = Math.cos(a) * r, z = Math.sin(a) * r
        out.push([px, pz, x, z, t0 + (f - 1 / m) * 0.5, t0 + f * 0.5, rr + f, rr + f, 0.6]), (px = x), (pz = z)
      }
    }
    return out
  }
  const strike = (x, z, t, pat = pattern()) => { for (const s of pat) seg(x + s[0], z + s[1], x + s[2], z + s[3], t + s[4], t + s[5], s[6], s[7], s[8]); u.hits.value.push(u.hits.value.shift().set(x, z, t)); for (const g of [lgeo, sgeo]) g.attributes.position.needsUpdate = g.attributes.b.needsUpdate = true }

  // ── shards: chips of ice thrown up by a strike; they arc, bounce, and slide out on the ice, their reflections beneath them ──
  const NS = 700, sp3 = new Float32Array(NS * 3), sv3 = new Float32Array(NS * 3), sl = new Float32Array(NS), sk = new Float32Array(NS)
  const shg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(NS * 12), 3)).setAttribute('color', new THREE.BufferAttribute(new Float32Array(NS * 12), 3))
  const shards = new THREE.LineSegments(shg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }))
  shards.frustumCulled = false, (shards.renderOrder = 3), scene.add(shards)
  let si = 0
  const throwShards = (x, z) => {
    for (let j = 0; j < 90; j++) {
      const i = si; si = (si + 1) % NS
      const a = R(TAU), h = R(0.4, 3.2) * R(0.3, 1), up = R(1, 3.6)
      sp3.set([x, 0.01, z], i * 3), sv3.set([Math.cos(a) * h, up, Math.sin(a) * h], i * 3), (sl[i] = R(2.5, 5)), (sk[i] = R(0.4, 1))
    }
  }
  const stepShards = dt => {
    const pa = shg.attributes.position.array, ca = shg.attributes.color.array, ink = U.ink.value
    for (let i = 0; i < NS; i++) {
      const o = i * 3
      if (sl[i] > 0) {
        sl[i] -= dt, (sv3[o + 1] -= 9.8 * dt)
        for (let k = 0; k < 3; k++) sp3[o + k] += sv3[o + k] * dt
        if (sp3[o + 1] < 0) { sp3[o + 1] = 0; if (sv3[o + 1] < -0.4) (sv3[o + 1] *= -0.35), (sv3[o] *= 0.7), (sv3[o + 2] *= 0.7); else sv3[o + 1] = 0 } // bounce, then slide
        if (sp3[o + 1] === 0) { const f = Math.exp(-dt * 1.2); sv3[o] *= f, (sv3[o + 2] *= f) }                                                   // ice is slippery: they skate a long way
      }
      const b = Math.max(0, Math.min(1, sl[i])) * sk[i] * 1.6, x = sp3[o], y = sp3[o + 1], z = sp3[o + 2], tl = 0.06
      const tx = x - sv3[o] * tl, ty = Math.max(0, y - sv3[o + 1] * tl), tz = z - sv3[o + 2] * tl
      pa.set([x, y, z, tx, ty, tz, x, -y, z, tx, -ty, tz], i * 12)                                                                                     // the chip, and its reflection
      ca.set([ink.r * b, ink.g * b, ink.b * b, 0, 0, 0, ink.r * b * 0.3, ink.g * b * 0.3, ink.b * b * 0.35, 0, 0, 0], i * 12)
    }
    shg.attributes.position.needsUpdate = shg.attributes.color.needsUpdate = true
  }

  // the video: the same three strikes every loop, so it loops exactly; the previous loop's are still healing at the start
  const autos = [[-1.6, -0.8, 0.6], [2, -2.6, 6.8], [-0.2, 1.2, 13.2]].map(([x, z, t]) => [x, z, t, pattern()])
  let loopAt = -2
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3()
  let now = 0
  addEventListener('pointerdown', () => { ray.setFromCamera(pointer, camera); if (ray.ray.intersectPlane(plane, hit)) strike(hit.x, hit.z, now), throwShards(hit.x, hit.z) })
  let last = 0
  return t => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30)
    for (const [x, z, at] of autos) { const e = Math.floor(t / 20) * 20 + at; if (last < e && t >= e) throwShards(x, z) }   // the shards fly when it strikes
    last = t, (now = t), (u.T.value = t)
    stepShards(dt)
    if (pointer.active && (ray.setFromCamera(pointer, camera), ray.ray.intersectPlane(plane, hit))) u.lamp.value.set(hit.x, hit.z, Math.min(1, u.lamp.value.z + 0.05))
    else u.lamp.value.z *= 0.95
    const k = Math.floor(t / 20)
    if (k !== loopAt) { for (let j = loopAt < -1 ? k - 1 : k; j <= k; j++) for (const [x, z, at, pat] of autos) strike(x, z, j * 20 + at, pat); loopAt = k }
  }
}, { loop: 20, eye: [0, 3.4, 7.5], drift: 0.3, parallax: 0.5, bloom: 0.8, fog: 0 })
