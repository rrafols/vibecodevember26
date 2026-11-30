import { go, THREE, U, R, TAU, raymarch } from '../lib/stage.js'

// 30 — konstruct: an Apollonian sphere packing, raymarched: spheres nested into every gap between spheres, at every scale (sphere
// inversion folded into a repeating lattice, with a slight twist at each fold). One layer of it, cut under a long low dome,
// stands in black water as a lace arcade: legs flaring into arches, the spandrels pierced by rings within rings, each arch
// closed into a full circle by its reflection. You stand in its open heart, turning slowly. 2400 fireflies murmur through it
// in ten streams (boids, each drawn along a route found through the open air with the same distance field, so none passes
// through a sphere), each a hair-thin trail with a glowing head, and 1400 more drift slowly in fourteen loose streams of
// their own, from hollow to hollow. The fast streams light the lace as sixteen moving cluster lights, shadows crisp or soft
// with how tight each cluster is; a cold key light from far above throws long hard shadows. A moon is just rising over
// the water, its path across it broken by the ripples.
// click: fire a firefly from where you stand; hold and drag to fire a stream along the pointer's path. Each flies straight
// out, then the nearest stream takes it in. Past 2550 in the streams the oldest fade out
go('konstruct', ({ scene, camera }) => {
  const IT = 11, IS = 7, TW = 0.1, S0 = 1.18, RX = 7.6, RH = 3.4, RV = 2.1, OY = 0.9, FL = 0.03, NS = 16, LOOP = 40, f = x => x.toFixed(5)
  const hyp = (a, b, c) => Math.sqrt(a * a + b * b + c * c)   // Math.hypot is slow in the hot loops
  const u = { ...U, vp: { value: new THREE.Matrix4() }, lp: { value: Array.from({ length: NS }, () => new THREE.Vector3(0, -9, 0)) }, lc: { value: Array.from({ length: NS }, () => new THREE.Vector3()) }, li: { value: new Array(NS).fill(0) }, ls: { value: new Array(NS).fill(0.1) } }
  // the water: a still, black pool, ruffled by a light breeze: a few wave trains crossing at angles, the small ones fading out
  // with distance so the far surface doesn't sparkle into noise. Its slope bends every reflection
  const waves = `uniform float time;
    vec2 slope(vec2 p, float far, int n){
      vec2 g = vec2(0.); float a = .0055, w = 2.3;
      for (int i = 0; i < 7; i++) {
        if (i >= n) break;
        float an = float(i) * 2.399 + .7, k = clamp(1.3 - w * far * .012, 0., 1.);
        vec2 d = vec2(cos(an), sin(an)); float ph = dot(d, p) * w + time * sqrt(w) * 1.1 + float(i) * 1.7;
        g += d * a * w * cos(ph) * k;
        g += vec2(-d.y, d.x) * a * .5 * w * cos(dot(vec2(-d.y, d.x), p) * w * 1.31 - time * sqrt(w) * .8) * k;
        w *= 1.55, a *= .7;
      }
      return g;
    }`
  const quad = raymarch(waves + `
    uniform mat4 vp; uniform vec3 ink, accent, lp[${NS}], lc[${NS}]; uniform float li[${NS}], ls[${NS}]; varying vec3 vRay;
    vec4 orb;
    float frac(vec3 p, int n){
      float sc = 1.; orb = vec4(1000.); p.y += ${f(OY)};
      const float c = ${f(Math.cos(TW))}, sn = ${f(Math.sin(TW))};
      for (int i = 0; i < ${IT}; i++) {
        if (i >= n) break;
        p = -1. + 2. * fract(.5 * p + .5);                                      // fold into a cell
        float r2 = dot(p, p); orb = min(orb, vec4(abs(p), r2));
        float k = ${f(S0)} / r2; p *= k; sc *= k;                               // invert in the sphere
        p.xz = vec2(c * p.x - sn * p.z, sn * p.x + c * p.z);                    // and twist a little
      }
      return .25 * (length(p) - .5) / sc;                                     // spheres, at every scale
    }
    const vec3 RAD = vec3(${f(RX)}, ${f(RV)}, ${f(RH)});
    const vec3 MD = normalize(vec3(-.25, .032, -.97));                     // where the moon is rising
    float dome(vec3 p){ return (length(p / RAD) - 1.) * ${f(RV)}; }
    float map(vec3 p){ return max(max(frac(p, ${IT}), dome(p)), ${f(FL)} - p.y); }
    float mapS(vec3 p){ return max(max(frac(p, ${IS}), dome(p)), ${f(FL)} - p.y); }   // coarser: for shadows and the mirror, where the finest spheres don't show
    vec3 nrm(vec3 p, float e){ const vec2 k = vec2(1., -1.); return normalize(k.xyy * map(p + k.xyy * e) + k.yyx * map(p + k.yyx * e) + k.yxy * map(p + k.yxy * e) + k.xxx * map(p + k.xxx * e)); }
    float march(vec3 ro, vec3 rd, int n, bool fine, out float st){
      st = 0.;
      vec3 o = ro / RAD, d = rd / RAD; float a = dot(d, d), b = dot(o, d), cc = dot(o, o) - 1.03, disc = b * b - a * cc;   // only inside the dome
      if (disc < 0.) return -1.;
      float t = max((-b - sqrt(disc)) / a, .002), tx = (-b + sqrt(disc)) / a;
      for (int i = 0; i < 150; i++) { if (i >= n) break; float h = fine ? map(ro + rd * t) : mapS(ro + rd * t); if (h < .0004 * t) return t; t += h; st += 1.; if (t > tx) break; }
      return -1.;
    }
    float shadow(vec3 p, vec3 L, float dist, float hard){                       // crisp near the occluder, softening with distance
      float res = 1., t = .008;
      for (int i = 0; i < 16; i++) { float h = mapS(p + L * t); res = min(res, hard * h / t); t += clamp(h, .01, .2); if (h < .0003 || t > dist) break; }
      return smoothstep(0., 1., clamp(res, 0., 1.));
    }
    // a cluster of fireflies as one light: inverse square, softened by the cluster's size, with a window so far ones cost nothing
    float fall(int i, vec3 p, out vec3 L, out float d){ vec3 v = lp[i] - p; float d2 = dot(v, v); d = sqrt(d2); L = v / d; return li[i] * .5 / (d2 + .02 + ls[i] * ls[i]) * smoothstep(4., .3, d2); }
    float hard(int i){ return 16. / (1. + ls[i] * 10.); }   // a tight knot throws crisp shadows, a spread-out cloud soft ones
    vec3 shade(vec3 p, vec3 rd, vec3 n, float steps, bool full){
      vec4 o = orb;
      // the fractal's own orbit tints it: cool slate in the depths, bone on the big spheres, amber and crimson on the small
      vec3 slate = vec3(.15, .19, .23), amber = vec3(.6, .4, .2), bone = ink * .62, crim = accent * vec3(.75, .26, .2);
      vec3 alb = mix(slate, bone, smoothstep(.15, .7, o.y));
      alb = mix(alb, amber, smoothstep(.3, .9, o.z) * .5);
      alb = mix(alb, crim, smoothstep(.5, 1., o.x) * .4);
      float ao = clamp(1. - steps / 140., 0., 1.) * clamp(.3 + .55 * log(1. + o.w * 30.) / log(31.), 0., 1.);
      vec3 c = alb * (vec3(.155, .16, .19) + vec3(.065, .046, .032) * max(n.y, 0.)) * ao;      // a soft ambient: cool from all round, warmer from above
      vec3 kd = normalize(vec3(-.32, .8, .5));                               // a cold key light from far above: hard, long shadows
      float kdif = max(dot(n, kd), 0.);
      if (kdif > 0.) c += vec3(.36, .4, .52) * (alb * kdif + pow(max(dot(reflect(rd, n), kd), 0.), 40.) * .2) * (full ? shadow(p + n * .002, kd, 4., 60.) : .6) * ao * .95;
      // the moon, low over the water: a faint silver on whatever faces it, long soft shadows running away from it
      float mdif = max(dot(n, MD), 0.);
      if (mdif > 0.) c += vec3(.62, .6, .56) * (alb * mdif + pow(max(dot(reflect(rd, n), MD), 0.), 30.) * .25) * (full ? shadow(p + n * .002, MD, 4., 10.) : .4) * ao * .22;
      for (int i = 0; i < ${NS}; i++) {
        if (li[i] <= 0.) continue;
        vec3 L; float d, fa = fall(i, p, L, d); if (fa < .002) continue;
        float dif = max(dot(n, L), 0.); if (dif <= 0.) continue;
        c += lc[i] * (alb * dif * 1.7 + pow(max(dot(reflect(rd, n), L), 0.), 50.) * .5) * min(fa, 1.5) * (full && fa > .05 ? shadow(p + n * .002, L, d, hard(i)) : .8) * ao;
      }
      c += accent * pow(1. - max(dot(-rd, n), 0.), 4.) * .04 * ao;                // a warm rim on the sphere edges
      c += accent * smoothstep(.025, .0, o.w) * .1 * ao;                          // embers deep in the crevices
      return c;
    }
    // the fireflies light the air round them; whatever stands in front hides that glow
    vec3 air(vec3 ro, vec3 rd, float t0, float t1, float flip){
      vec3 c = vec3(0.);
      for (int i = 0; i < ${NS}; i++) {
        if (li[i] <= 0.) continue;
        vec3 q = lp[i]; q.y = mix(q.y, ${f(2 * FL)} - q.y, flip);
        vec3 w = q - ro; float tc = dot(w, rd), h = max(length(w - rd * tc), max(ls[i] * .6, .03));
        c += lc[i] * li[i] * (atan((t1 - tc) / h) - atan((t0 - tc) / h)) / h * .00015;
      }
      return c;
    }
    // the night: a faint glow low on the horizon, so the far arches stand out as layered silhouettes; the air thickens with distance
    // and a moon, just risen: its lower edge still behind the water's rim, the haze round it lit pale
    vec3 skyc(vec3 d){ float h = abs(d.y); return vec3(.004, .004, .005) + mix(vec3(.03, .028, .034), accent * .05, .25) * exp(-h * 7.) + vec3(.85, .82, .78) * pow(max(dot(d, MD), 0.), 60.) * .03; }
    vec3 moon(vec3 d){
      float a = acos(clamp(dot(d, MD), -1., 1.)), R = .042, hor = smoothstep(0., .004, d.y);
      if (a > .6) return vec3(0.);
      vec3 e1 = normalize(cross(MD, vec3(0., 1., 0.))), e2 = cross(e1, MD); vec2 q = vec2(dot(d, e1), dot(d, e2)) / R;
      float mu = sqrt(max(0., 1. - dot(q, q))), m = 1.;                       // limb-darkened, with grey seas across its face
      m -= .28 * smoothstep(.42, .1, length(q - vec2(-.22, .28))) + .22 * smoothstep(.34, .05, length(q - vec2(.2, .05))) + .18 * smoothstep(.3, .0, length(q - vec2(-.05, -.35))) + .12 * smoothstep(.22, .0, length(q - vec2(.42, .4)));
      m *= .9 + .1 * sin(q.x * 9. + 1.3) * sin(q.y * 8. + .7);
      vec3 col = vec3(1., .94, .84);
      return (col * smoothstep(R, R * .95, a) * (.45 + .55 * mu) * m * m * .2 + col * (exp(-a * 60.) * .022 + exp(-a * 14.) * .008)) * hor;
    }
    vec3 haze(vec3 c, vec3 d, float t){ return mix(c, skyc(d) * .9, 1. - exp(-t * .075)); }
    float depth(vec3 p){ vec4 cl = vp * vec4(p, 1.); return cl.z / cl.w * .5 + .5; }
    void main(){
      vec3 ro = cameraPosition, rd = normalize(vRay), sky = skyc(rd) + moon(rd), c = sky;
      float st, t = march(ro, rd, 150, true, st), tf = rd.y < 0. ? (${f(FL)} - ro.y) / rd.y : 1e9;
      gl_FragDepth = 1.;
      if (t > 0. && t < tf) {
        vec3 p = ro + rd * t, n = nrm(p, .0003 * t); frac(p, ${IT});
        c = haze(shade(p, rd, n, st, true), rd, t) + air(ro, rd, 0., t, 0.);
        gl_FragDepth = depth(p);                                                  // real depth: fireflies tuck behind the spheres
      } else if (tf < 80.) {
        // the water: what it reflects, bent by the ripples, the fireflies' light glinting on it
        vec3 fp = ro + rd * tf; vec2 sl = slope(fp.xz, tf, 7);
        vec3 wn = normalize(vec3(-sl.x, 1., -sl.y)), r = reflect(rd, wn); r.y = max(r.y, .004);
        float fres = .02 + .98 * pow(1. - max(dot(-rd, wn), 0.), 5.), st2, t2 = march(fp + r * .004, r, 90, false, st2), tr = t2 > 0. ? t2 : 40.;
        vec3 rc = skyc(r) + moon(r);                                            // the moon's path across the water, broken by the ripples
        if (t2 > 0.) { vec3 p2 = fp + r * t2, n2 = nrm(p2, .0006 * (tf + t2)); frac(p2, ${IS}); rc = haze(shade(p2, r, n2, st2, false), r, tf + t2); gl_FragDepth = depth(ro + rd * (tf + t2)); }
        // water: the fireflies come back as glints broken up by the ripples, and the structure wavers in it
        vec3 gl = vec3(0.);
        for (int i = 0; i < ${NS}; i++) {
          if (li[i] <= 0.) continue;
          vec3 L; float d, fa = fall(i, fp, L, d); if (fa < .002) continue;
          float sp = pow(max(dot(r, L), 0.), 300.) * 1.4 + pow(max(dot(r, L), 0.), 24.) * .08;
          gl += lc[i] * min(fa, 1.5) * (sp * (.4 + fres) + L.y * .004) * (fa > .05 ? shadow(fp + vec3(0., .002, 0.), L, d, hard(i)) : .8);
        }
        vec3 ar = air(ro, rd, 0., tf, 0.);
        c = vec3(.004, .007, .009) * (1. + 60. * ar) + (rc + air(fp, r, 0., tr, 0.) * .5) * (.72 + .28 * fres) + gl + ar;   // dark water, a little light down in it
      } else c += air(ro, rd, 0., 60., 0.);
      gl_FragColor = vec4(c, 1.);
    }`, u)
  Object.assign(quad.material, { transparent: false, depthWrite: true, depthTest: true }), (quad.renderOrder = -1), scene.add(quad)

  // ── the same distance field in JavaScript, to route the fireflies through the holes and never through a sphere ──
  const fr = x => x - Math.floor(x), C = Math.cos(TW), S = Math.sin(TW)
  const dome = (x, y, z) => (hyp(x / RX, y / RV, z / RH) - 1) * RV
  const dist = (x, y, z) => {
    const dm = Math.max(dome(x, y, z), FL - y)
    if (dm > 0.3) return dm
    let sc = 1, px = x, py = y + OY, pz = z
    for (let i = 0; i < IT; i++) {
      px = -1 + 2 * fr(0.5 * px + 0.5), (py = -1 + 2 * fr(0.5 * py + 0.5)), (pz = -1 + 2 * fr(0.5 * pz + 0.5))
      const k = S0 / (px * px + py * py + pz * pz); px *= k, (py *= k), (pz *= k), (sc *= k)
      const nx = C * px - S * pz; pz = S * px + C * pz, (px = nx)
    }
    return Math.max((0.25 * (hyp(px, py, pz) - 0.5)) / sc, dm)
  }

  // a grid over the scene; free cells keep a margin from every surface. Routes are shortest paths through it (paying to hug walls)
  const H = 0.135, X0 = -RX - 1.1, Z0 = -RH - 1.1, Y0 = FL + 0.1, NX = Math.ceil((2 * RX + 2.2) / H), NY = 19, NZ = Math.ceil((2 * RH + 2.2) / H), NG = NX * NY * NZ, M = 0.075
  const cl = new Float32Array(NG), gp = i => [X0 + (i % NX) * H, Y0 + (Math.floor(i / NX) % NY) * H, Z0 + Math.floor(i / (NX * NY)) * H]
  const room = (x, y, z) => Math.min(dist(x, y, z), (y - FL) * 0.4)   // the mirror is a wall too
  for (let i = 0; i < NG; i++) { const [x, y, z] = gp(i); cl[i] = room(x, y, z) }
  const nb = []; for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy || dz) nb.push([dx, dy, dz, hyp(dx, dy, dz) * H])
  const NBO = nb.map(([dx, dy, dz]) => dx + dy * NX + dz * NX * NY), HC = NG * 8, hk = new Float32Array(HC), hv = new Int32Array(HC)
  const dijkstra = src => {   // a binary heap in typed arrays: a whole-grid search in tens of milliseconds
    const D = new Float32Array(NG).fill(Infinity), P = new Int32Array(NG).fill(-1); let n = 0
    const push = (d, i) => { if (n >= HC) return; let k = n++; while (k) { const q = (k - 1) >> 1; if (hk[q] <= d) break; hk[k] = hk[q], (hv[k] = hv[q]), (k = q) } hk[k] = d, (hv[k] = i) }
    D[src] = 0, push(0, src)
    while (n) {
      const d = hk[0], i = hv[0], ld = hk[--n], li = hv[n]; let k = 0
      for (;;) { let c = k * 2 + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= ld) break; hk[k] = hk[c], (hv[k] = hv[c]), (k = c) }
      hk[k] = ld, (hv[k] = li)
      if (d > D[i]) continue
      const ix = i % NX, iy = Math.floor(i / NX) % NY, iz = Math.floor(i / (NX * NY)), ci = cl[i]
      if (ix < 1 || iy < 1 || iz < 1 || ix >= NX - 1 || iy >= NY - 1 || iz >= NZ - 1) continue   // the border is a wall
      for (let e = 0; e < 26; e++) {
        const j = i + NBO[e], cj = cl[j], c = ci < cj ? ci : cj, l = nb[e][3]; if (c < M || ci + cj < l * 1.05) continue
        const nd = Math.fround(d + l * (1 + 0.05 / c)); if (nd < D[j])   // rounded as stored, or equal costs re-relax forever
        (D[j] = nd), (P[j] = i), push(nd, j)
      }
    }
    return { D, P }
  }
  const cell = (x, y, z) => { let best = -1, bd = 1e9; const ix = Math.round((x - X0) / H), iy = Math.round((y - Y0) / H), iz = Math.round((z - Z0) / H)
    for (let r = 0; r < 4 && best < 0; r++) for (let dz = -r; dz <= r; dz++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const a = ix + dx, b = iy + dy, c = iz + dz; if (a < 0 || b < 0 || c < 0 || a >= NX || b >= NY || c >= NZ) continue; const j = a + b * NX + c * NX * NY; if (cl[j] < M * 1.5) continue; const [px, py, pz] = gp(j), d = hyp(px - x, py - y, pz - z); if (d < bd) (bd = d), (best = j) }
    return best }

  // waypoints: a ring of open air round the dome, and the hollows inside it that the air can reach (the holes the routes thread)
  const outs = Array.from({ length: 14 }, (_, k) => { const a = (k / 14) * TAU + R(-0.1, 0.1), r = R(1.06, 1.14); return cell(Math.cos(a) * r * RX, R(0.5, 2.1), Math.sin(a) * r * RH) })
  const reach = dijkstra(outs[0]).D
  const cand = []; for (let i = 0; i < NG; i++) { const [x, y, z] = gp(i); if (reach[i] < Infinity && cl[i] > 0.12 && dome(x, y, z) < -0.35) cand.push(i) }
  cand.sort((a, b) => cl[b] * (0.6 + gp(b)[1] * 0.4) - cl[a] * (0.6 + gp(a)[1] * 0.4))   // roomy, and higher up rather than skimming the floor
  const cavs = []; for (const i of cand) { const p = gp(i); if (cavs.every(j => { const q = gp(j); return hyp(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1.1 })) cavs.push(i); if (cavs.length >= 12) break }
  // the eye: in the open heart of the structure, the roomiest hollow near the middle, a little above the water
  const eye = new THREE.Vector3(); let eb = -1e9, ei = -1
  for (let i = 0; i < NG; i++) { const [x, y, z] = gp(i); if (reach[i] === Infinity || y < 0.35 || y > 1.2) continue; const sc = cl[i] * 3 - Math.hypot(x, z) * 0.35 - Math.abs(y - 0.65) * 0.3; if (sc > eb) (eb = sc), (ei = i), eye.set(x, y, z) }
  const trees = new Map(), tree = i => (trees.has(i) || trees.set(i, dijkstra(i)), trees.get(i))
  const leg = (a, b) => { const { P } = tree(b), out = []; for (let j = a, n = 0; j >= 0 && n < NG; j = P[j], n++) out.push(new THREE.Vector3(...gp(j))); return out }   // a → b

  const dirOK = v => room(v.x, v.y, v.z) > M * 0.9
  const route = seq => {
    let L = []; for (let k = 0; k < seq.length; k++) { const l = leg(seq[k], seq[(k + 1) % seq.length]); l.pop(), (L = L.concat(l)) }
    const resample = (L, step) => { const len = [0]; for (let j = 1; j <= L.length; j++) len.push(len[j - 1] + L[j % L.length].distanceTo(L[j - 1])); const n = Math.max(8, Math.round(len[L.length] / step)), E = []; for (let j = 0, k = 0; j < n; j++) { const d = (j / n) * len[L.length]; while (len[k + 1] < d) k++; E.push(L[k].clone().lerp(L[(k + 1) % L.length], (d - len[k]) / (len[k + 1] - len[k] || 1))) } return E }
    // relax the grid path into a smooth curve, a move at a time, never into a wall
    L = resample(L, 0.045)
    const q = new THREE.Vector3()
    for (let it = 0; it < 90; it++) {
      for (let j = 0; j < L.length; j++) { const a = L[(j - 1 + L.length) % L.length], b = L[(j + 1) % L.length]; q.copy(a).add(b).multiplyScalar(0.5).lerp(L[j], 0.4); if (dirOK(q)) L[j].copy(q) }
      if (it % 30 === 29) L = resample(L, 0.045)
    }
    L = resample(L, 0.02)
    let len = 0; for (let j = 0; j < L.length; j++) len += L[j].distanceTo(L[(j + 1) % L.length])
    return { L, len }
  }
  const NR = 10
  const pick = a => a[Math.floor(R(a.length))]
  const routes = Array.from({ length: NR }, (_, r) => {
    const o = [...outs].sort(() => R() - 0.5), c = cavs.length ? [...cavs].sort(() => R() - 0.5) : o.slice(5)
    return route(r % 2 ? [o[0], c[0], o[1], c[1], o[2], c[2 % c.length]] : [o[0], c[0], o[1], ei, o[2], c[1]])   // half the streams sweep through the hollow where you stand
  })
  // and slower, thinner streams, looping from hollow to hollow and out round the dome
  const NR2 = 14
  for (let r = 0; r < NR2; r++) {
    const c = cavs.length >= 3 ? [...cavs].sort(() => R() - 0.5) : [...outs].sort(() => R() - 0.5), o = [...outs].sort(() => R() - 0.5)
    routes.push(route(r % 2 ? [o[0], c[0], c[1], o[1]] : [c[0], o[0], c[1], c[2], o[1]]))
  }
  const at = (rt, s, out) => { const L = rt.L, x = (((s % 1) + 1) % 1) * L.length, j = Math.floor(x); return out.copy(L[j % L.length]).lerp(L[(j + 1) % L.length], x - j) }

  // ── the fireflies: a boid system, a murmuration in ten streams. Each firefly steers by its neighbours (keep apart, match
  //    heading, close up: the nearest dozen, as starlings do) and is drawn along one of the routes, a little behind that stream's
  //    lead; the distance field turns it from every surface, and no step is ever longer than the open air round it, so none can
  //    pass through a sphere. A fired one flies in from the viewer and joins the nearest stream ──
  const NB = 2400, NW = 1400, NCAP = NB + 150, NMAX = NB + NW + 300, GM = NR, G = routes.length, TS = 40, DTS = 0.055
  const OX = new Float32Array(NMAX), OYb = new Float32Array(NMAX), P = new Float32Array(NMAX * 3), V = new Float32Array(NMAX * 3), grp = new Uint8Array(NMAX), lag = new Float32Array(NMAX), born = new Float32Array(NMAX).fill(-1e9), die = new Float32Array(NMAX).fill(Infinity), live = new Uint8Array(NMAX), ph = new Float32Array(NMAX), fq = new Uint8Array(NMAX)
  const Hs = new Float32Array(NMAX * TS * 3); let hi = 0, nextS = 0
  const goff = Array.from({ length: G }, () => R()), gv = routes.map((rt, g) => (g < GM ? R(0.5, 0.62) : R(0.34, 0.44)) / rt.len)   // an unhurried pace (the recording crossfades its ends, so laps needn't close)
  const q0 = new THREE.Vector3(), q1 = new THREE.Vector3()
  const nn = new THREE.Vector3(), bb = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0)
  const target = (i, t, out, tan) => {   // a place in a broad sheet round the route, the sheet slowly turning as it goes: a billowing stream
    const g = grp[i], s = goff[g] + t * gv[g] - lag[i]; at(routes[g], s, out); at(routes[g], s + 0.001, tan).sub(out).multiplyScalar(gv[g] / 0.001)
    nn.crossVectors(tan, UP).normalize(), bb.crossVectors(nn, tan).normalize()
    const th = t * (g < GM ? 0.5 : 0.1) + lag[i] * 60 + g, w = 0.75 + 0.25 * Math.sin(t * 0.9 + lag[i] * 90), x = OX[i] * w, y = OYb[i] * w
    return out.addScaledVector(nn, x * Math.cos(th) - y * Math.sin(th)).addScaledVector(bb, x * Math.sin(th) + y * Math.cos(th))
  }
  const ink = U.ink.value, ac = U.accent.value
  const tints = [ink.clone().multiplyScalar(1.1), ink.clone().lerp(ac, 0.45).multiplyScalar(1.15), ac.clone().multiplyScalar(1.2), ink.clone().lerp(ac, 0.2)]
  const seedHist = i => { for (let k = 0; k < TS; k++) Hs.set(P.subarray(i * 3, i * 3 + 3), (i * TS + k) * 3) }
  for (let i = 0; i < NB + NW; i++) {
    const dr = i >= NB, w = dr ? 0.75 : 1                                         // the drifting streams: thinner ribbons, strung out round their whole loops
    grp[i] = dr ? GM + ((i - NB) % NR2) : i % GM, (lag[i] = dr ? R() : Math.abs(R() + R() + R() - 1.5) * 0.06), (OX[i] = (R() + R() - 1) * 0.42 * w), (OYb[i] = (R() + R() - 1) * 0.12 * w * 1.4), (ph[i] = R(TAU)), (fq[i] = 2 + Math.floor(R(5))), (live[i] = 1), (born[i] = -1e9 + i)
    target(i, 0, q0, q1); if (room(q0.x, q0.y, q0.z) < M) at(routes[grp[i]], goff[grp[i]] - lag[i], q0); const j = [R(-1, 1) * 0.04, R(-1, 1) * 0.04, R(-1, 1) * 0.04]
    if (room(q0.x + j[0], q0.y + j[1], q0.z + j[2]) > M) q0.x += j[0], (q0.y += j[1]), (q0.z += j[2])
    P.set([q0.x, q0.y, q0.z], i * 3), V.set([q1.x, q1.y, q1.z], i * 3), seedHist(i)
  }
  const fire = (ndcX, ndcY, now) => {
    const D = new THREE.Vector3(ndcX + R(-1, 1) * 0.012, ndcY + R(-1, 1) * 0.012, 0.5).unproject(camera).sub(camera.position).normalize(), P0 = camera.position.clone()
    for (let k = 0.9; k >= 0.1; k -= 0.1) { P0.copy(camera.position).addScaledVector(D, k); if (Math.min(dist(P0.x, P0.y, P0.z), P0.y - FL) > M) break }   // launched just past arm's length, or nearer if the lace is in the way
    let alive = 0, oldest = -1, slot = -1
    for (let i = 0; i < NMAX; i++) { if (!live[i]) { if (slot < 0) slot = i; continue } if (die[i] === Infinity && grp[i] < GM) { alive++; if (oldest < 0 || born[i] < born[oldest]) oldest = i } }
    if (alive >= NCAP && oldest >= 0) die[oldest] = now                           // past the cap the oldest fades out
    if (slot < 0) { let e = -1; for (let i = 0; i < NMAX; i++) if (die[i] < Infinity && grp[i] < GM && (e < 0 || die[i] < die[e])) e = i; slot = e < 0 ? oldest : e }
    let bg = 0, bs = 1e9                                                          // join the stream nearest the line of fire
    for (let g = 0; g < GM; g++) { at(routes[g], goff[g] + now * gv[g] - 0.02, q0); const w = q0.sub(P0), al = w.dot(D), sc = w.addScaledVector(D, -al).length() + Math.abs(al) * 0.05; if (sc < bs) (bs = sc), (bg = g) }
    const i = slot
    grp[i] = bg, (lag[i] = R(0.005, 0.05)), (OX[i] = (R() + R() - 1) * 0.42), (OYb[i] = (R() + R() - 1) * 0.12), (ph[i] = R(TAU)), (fq[i] = 2 + Math.floor(R(5))), (live[i] = 1), (born[i] = now), (die[i] = Infinity)
    // straight out along the line of fire would sit still on screen, so it is flung the way the pointer is moving (and lofted a little)
    const mv = performance.now() - aim.tm < 90 ? 1 : 0, Dv = new THREE.Vector3(ndcX + aim.vx * 0.2 * mv, ndcY + aim.vy * 0.2 * mv, 0.5).unproject(camera).sub(camera.position).normalize().sub(D).multiplyScalar(5)
    if (Dv.length() > 2.2) Dv.setLength(2.2)
    const sp = R(0.9, 1.3); P.set([P0.x, P0.y, P0.z], i * 3), V.set([D.x * sp + Dv.x * 0.6, D.y * sp + Dv.y * 0.6 + R(0.1, 0.25), D.z * sp + Dv.z * 0.6], i * 3), seedHist(i)
  }
  let clock = 0
  // press to fire; hold and drag to keep firing: a steady stream while held, and more laid along the pointer's path as it moves
  const aim = { x: 0, y: 0, lx: 0, ly: 0, vx: 0, vy: 0, tm: 0, held: false, next: 0 }, at2 = e => ((aim.x = (e.clientX / innerWidth) * 2 - 1), (aim.y = -(e.clientY / innerHeight) * 2 + 1))
  document.body.style.touchAction = 'none', (document.body.style.userSelect = 'none')
  addEventListener('pointerdown', e => { e.preventDefault(), at2(e), (aim.vx = aim.vy = 0), (aim.lx = aim.x), (aim.ly = aim.y), (aim.held = true), (aim.next = clock + 0.06), fire(aim.x, aim.y, clock) })
  addEventListener('pointermove', e => {
    if (!aim.held) return
    const x0 = aim.x, y0 = aim.y, now = performance.now(), dt = Math.max(8, now - aim.tm) / 1000; at2(e)
    const k = now - aim.tm > 120 ? 1 : 0.35; aim.vx += ((aim.x - x0) / dt - aim.vx) * k, (aim.vy += ((aim.y - y0) / dt - aim.vy) * k), (aim.tm = now)
  })
  addEventListener('dragstart', e => e.preventDefault())
  for (const ev of ['pointerup', 'pointercancel', 'blur']) addEventListener(ev, () => (aim.held = false))
  const shoot = t => {
    if (!aim.held) return
    const dx = aim.x - aim.lx, dy = aim.y - aim.ly, n = Math.min(6, Math.floor(Math.hypot(dx, dy * camera.aspect ** -1) / 0.035))
    for (let k = 1; k <= n; k++) fire(aim.lx + (dx * k) / n, aim.ly + (dy * k) / n, t)
    if (n) (aim.lx = aim.x), (aim.ly = aim.y), (aim.next = t + 0.06)
    else if (t >= aim.next) (aim.next = t + 0.06), fire(aim.x, aim.y, t)
  }

  // neighbours through a spatial hash
  const CS = 0.2, TB = 8192, head = new Int32Array(TB), next = new Int32Array(NMAX), hsh = (x, y, z) => ((Math.floor(x / CS) * 73856093) ^ (Math.floor(y / CS) * 19349663) ^ (Math.floor(z / CS) * 83492791)) & (TB - 1)
  const fly = (x, y, z) => Math.min(dist(x, y, z), y - FL), gr = [0, 0, 0], grad = (x, y, z) => { const e = 0.006, gx = fly(x + e, y, z) - fly(x - e, y, z), gy = fly(x, y + e, z) - fly(x, y - e, z), gz = fly(x, y, z + e) - fly(x, y, z - e), l = hyp(gx, gy, gz) || 1; gr[0] = gx / l, (gr[1] = gy / l), (gr[2] = gz / l); return gr }
  const step = (t, dt) => {
    head.fill(-1)
    for (let i = 0; i < NMAX; i++) if (live[i]) { const h = hsh(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); next[i] = head[h], (head[h] = i) }
    for (let i = 0; i < NMAX; i++) {
      if (!live[i]) continue
      const o = i * 3, x = P[o], y = P[o + 1], z = P[o + 2]
      let vx = V[o], vy = V[o + 1], vz = V[o + 2]
      // neighbours: the nearest dozen within reach
      let sx = 0, sy = 0, sz = 0, ax = 0, ay = 0, az = 0, cx = 0, cy = 0, cz = 0, n = 0
      const wi = grp[i] >= GM, coh = wi ? 0.12 : 0.5, bx = Math.floor(x / CS), by = Math.floor(y / CS), bz = Math.floor(z / CS)
      search: for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        for (let j = head[(((bx + dx) * 73856093) ^ ((by + dy) * 19349663) ^ ((bz + dz) * 83492791)) & (TB - 1)]; j >= 0; j = next[j]) {
          if (j === i) continue
          const ex = x - P[j * 3], ey = y - P[j * 3 + 1], ez = z - P[j * 3 + 2], d2 = ex * ex + ey * ey + ez * ez
          if (d2 > CS * CS) continue
          if (d2 < 0.01) { const k = 1 / (d2 + 0.0006); sx += ex * k, (sy += ey * k), (sz += ez * k) }
          if ((grp[j] >= GM) !== wi) continue                                   // the two kinds of stream only keep apart; neither drags the other along
          ax += V[j * 3], (ay += V[j * 3 + 1]), (az += V[j * 3 + 2]), (cx += P[j * 3]), (cy += P[j * 3 + 1]), (cz += P[j * 3 + 2])
          if (++n >= 12) break search
        }
      }
      // the stream: where its route says to be, and how fast it is going there. A fired one flies straight out first, then
      // the flock takes it in over a second or two
      const age = t - born[i], wf = age > 2.4 ? 1 : Math.max(0, Math.min(1, (age - 0.9) / 1.5)) ** 2
      target(i, t, q0, q1)
      const kg = wi ? 2 : 1.1, wa = wi ? 0.3 : 1                                     // the drifting streams hold their line closer: smooth ribbons
      let fx = (q1.x + (q0.x - x) * kg - vx) * kg, fy = (q1.y + (q0.y - y) * kg - vy) * kg, fz = (q1.z + (q0.z - z) * kg - vz) * kg
      if (n) { fx += sx * 0.02 + (ax / n - vx) * 1.2 + (cx / n - x) * coh, (fy += sy * 0.02 + (ay / n - vy) * 1.2 + (cy / n - y) * coh), (fz += sz * 0.02 + (az / n - vz) * 1.2 + (cz / n - z) * coh) }
      fx += Math.sin(t * 1.3 + ph[i]) * 0.25 * wa, (fy += Math.sin(t * 1.7 + ph[i] * 2) * 0.2 * wa), (fz += Math.cos(t * 1.1 + ph[i] * 3) * 0.25 * wa)   // a little wander
      if (wf < 1) (fx *= wf), (fy *= wf), (fz *= wf)
      { const ex = x - eye.x, ey = y - eye.y, ez = z - eye.z, e2 = ex * ex + ey * ey + ez * ez; if (e2 < 0.16) { const k = (0.4 - Math.sqrt(e2)) * 12 / Math.sqrt(e2 + 1e-4); fx += ex * k, (fy += ey * k), (fz += ez * k) } }   // they part round the viewer
      // the walls: turned away as it nears one
      const c = Math.min(dist(x, y, z), y - FL)
      if (c < 0.13) { const g = grad(x, y, z), k = (0.13 - c) * 90, vn = vx * g[0] + vy * g[1] + vz * g[2]; fx += g[0] * k, (fy += g[1] * k), (fz += g[2] * k); if (vn < 0) { const dmp = 1 - c / 0.13; vx -= g[0] * vn * dmp, (vy -= g[1] * vn * dmp), (vz -= g[2] * vn * dmp) } }
      const fm = hyp(fx, fy, fz), FM = 4; if (fm > FM) (fx *= FM / fm), (fy *= FM / fm), (fz *= FM / fm)
      vx += fx * dt, (vy += fy * dt), (vz += fz * dt)
      const vmax = wi ? 0.7 : 1 + 1.6 * (1 - wf), sp = hyp(vx, vy, vz)   // a fired one goes out fast
      if (sp > vmax) (vx *= vmax / sp), (vy *= vmax / sp), (vz *= vmax / sp)
      // never a step longer than the open air round it: it cannot pass through anything
      let mx = vx * dt, my = vy * dt, mz = vz * dt; const ml = hyp(mx, my, mz), lim = Math.max(0, c - M * 0.4) * 0.9
      if (ml > lim) { const k = lim / ml; mx *= k, (my *= k), (mz *= k) }
      P[o] = x + mx, (P[o + 1] = y + my), (P[o + 2] = z + mz), (V[o] = vx), (V[o + 1] = vy), (V[o + 2] = vz)
    }
  }

  // trails: one-pixel lines (as on day 27) with a small glowing head; depth-tested against the fractal, and mirrored in the floor
  const tg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(NMAX * TS * 6), 3)).setAttribute('color', new THREE.BufferAttribute(new Float32Array(NMAX * TS * 6), 3))
  const hg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(NMAX * 3), 3)).setAttribute('color', new THREE.BufferAttribute(new Float32Array(NMAX * 3), 3))
  // in the water, each point wavers by the slope beneath it, more the deeper its reflection lies
  const wav = (mir) => mir ? waves + `vec4 wpos(){ vec4 w = modelMatrix * vec4(position, 1.); w.xz += slope(w.xz, 3., 3) * (${f(FL)} - w.y) * 2.; return viewMatrix * w; }` : `vec4 wpos(){ return modelViewMatrix * vec4(position, 1.); }`
  const trailMat = (k, mir) => new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
    vertexShader: wav(mir) + `varying vec3 vC; void main(){ vC = color * ${f(k)}; gl_Position = projectionMatrix * wpos(); }`,
    fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }` })
  const headMat = (k, mir) => new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
    vertexShader: wav(mir) + `uniform vec2 res; varying vec3 vC; void main(){ vC = color * ${f(k)}; vec4 mv = wpos(); gl_PointSize = clamp(26. / -mv.z, 2., 14.) * res.y / 1080.; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; void main(){ vec2 d = gl_PointCoord - .5; float r = dot(d, d); gl_FragColor = vec4(vC * (exp(-r * 60.) * 1.7 + exp(-r * 9.) * .45), 1.); }` })
  const world = new THREE.Group(), mirror = new THREE.Group()
  world.add(new THREE.LineSegments(tg, trailMat(1, false)), new THREE.Points(hg, headMat(1, false)))
  mirror.add(new THREE.LineSegments(tg, trailMat(0.3, true)), new THREE.Points(hg, headMat(0.5, true)))
  mirror.scale.y = -1, (mirror.position.y = 2 * FL)
  for (const g of [world, mirror]) g.children.forEach(o => ((o.frustumCulled = false), (o.renderOrder = 2))), scene.add(g)

  // the light: the swarm gathered into sixteen clusters (k-means, each frame starting from the last, so they drift smoothly);
  // each cluster is one light at its centre, as bright as its fireflies together and as soft as it is spread out
  const cc = Array.from({ length: NS }, (_, k) => { const i = Math.floor((k / NS) * NB); return new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]) })
  const cs = new Float32Array(NS * 8), asg = new Uint8Array(NMAX), bri = new Float32Array(NMAX)
  const cluster = () => {
    cs.fill(0)
    for (let i = 0; i < NMAX; i++) {
      if (!live[i] || bri[i] <= 0 || grp[i] >= GM) continue                     // the drifting streams are too faint to light the lace
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let best = 0, bd = 1e9
      for (let k = 0; k < NS; k++) { const d = (x - cc[k].x) ** 2 + (y - cc[k].y) ** 2 + (z - cc[k].z) ** 2; if (d < bd) (bd = d), (best = k) }
      const o = best * 8, b = bri[i], c = tints[i % 4]; asg[i] = best
      cs[o] += x, (cs[o + 1] += y), (cs[o + 2] += z), (cs[o + 3] += 1), (cs[o + 4] += b), (cs[o + 5] += c.r * b), (cs[o + 6] += c.g * b), (cs[o + 7] += c.b * b)
    }
    for (let k = 0; k < NS; k++) {
      const o = k * 8, n = cs[o + 3]
      if (!n) { for (let tries = 0; tries < 20; tries++) { const i = Math.floor(R(NMAX)); if (live[i] && grp[i] < GM) { cc[k].set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); break } } u.li.value[k] *= 0.9; continue }
      cc[k].set(cs[o] / n, cs[o + 1] / n, cs[o + 2] / n)
    }
    const sp = new Float32Array(NS)
    for (let i = 0; i < NMAX; i++) if (live[i] && bri[i] > 0 && grp[i] < GM) { const k = asg[i]; sp[k] += (P[i * 3] - cc[k].x) ** 2 + (P[i * 3 + 1] - cc[k].y) ** 2 + (P[i * 3 + 2] - cc[k].z) ** 2 }
    for (let k = 0; k < NS; k++) {
      const o = k * 8, n = cs[o + 3]; if (!n) continue
      const b = cs[o + 4] || 1e-6
      u.lp.value[k].lerp(cc[k], 0.3), u.lc.value[k].lerp(q0.set(cs[o + 5] / b, cs[o + 6] / b, cs[o + 7] / b), 0.2)
      u.li.value[k] += (cs[o + 4] / (110 * (NB / 1200) ** 0.8) - u.li.value[k]) * 0.2, (u.ls.value[k] += (Math.sqrt(sp[k] / n) - u.ls.value[k]) * 0.2)
    }
  }

  const TB0 = 0.14 * (1200 / NB) ** 0.6                                        // each trail a little fainter in a bigger swarm
  const tp = tg.attributes.position.array, tc = tg.attributes.color.array, hp = hg.attributes.position.array, hc = hg.attributes.color.array
  camera.fov = 62, (camera.near = 0.12), camera.updateProjectionMatrix()
  const look = new THREE.Vector3()
  const fw = new THREE.Vector3()
  const near = (x, y, z) => { const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z, d2 = dx * dx + dy * dy + dz * dz; return d2 > 0.49 ? 1 : Math.max(0, (Math.sqrt(d2) - 0.2) / 0.5) }
  let last = 0
  return (t, p) => {
    clock = t
    const a = p * TAU, dt = Math.min(Math.max(t - last, 0), 1 / 30); last = t
    // the spectator: standing in the middle of it, turning slowly round once a loop
    const yaw = a, pitch = 0.1 + 0.06 * Math.sin(a * 2)
    camera.position.copy(eye), look.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).add(eye), camera.lookAt(look), camera.updateMatrixWorld()
    u.vp.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    camera.getWorldDirection(fw)
    shoot(t)                                                                  // fire from where the camera now stands
    if (dt > 0) step(t, dt)
    for (let i = 0; i < NMAX; i++) if (live[i] && t > die[i] + 2.5) live[i] = 0
    if (t >= nextS || t < nextS - 1) { hi = (hi + 1) % TS, (nextS = t + DTS); for (let i = 0; i < NMAX; i++) if (live[i]) Hs.set(P.subarray(i * 3, i * 3 + 3), (i * TS + hi) * 3) }
    for (let i = 0; i < NMAX; i++) {
      const o3 = i * 3
      if (!live[i]) { bri[i] = 0, hc.fill(0, o3, o3 + 3), tc.fill(0, i * TS * 6, (i + 1) * TS * 6); continue }
      const w = Math.min(1, Math.max(0, (t - born[i]) / 0.4)) * (1 - Math.min(1, Math.max(0, (t - die[i]) / 2.5)))   // fade in; fade out slowly
      const b = w * (0.7 + 0.3 * Math.sin(a * fq[i] * 9 + ph[i])) * (1 + 2.5 * Math.exp(-Math.max(0, t - born[i] - 1) / 1.5)) * (grp[i] >= GM ? 1.5 : 1), c = tints[i % 4], nh = near(P[o3], P[o3 + 1], P[o3 + 2]) * 0.3
      bri[i] = b
      hp[o3] = P[o3], (hp[o3 + 1] = P[o3 + 1]), (hp[o3 + 2] = P[o3 + 2]), (hc[o3] = c.r * b * nh), (hc[o3 + 1] = c.g * b * nh), (hc[o3 + 2] = c.b * b * nh)
      let px = P[o3], py = P[o3 + 1], pz = P[o3 + 2], e0 = b * TB0
      for (let k = 0; k < TS; k++) {
        const h = (i * TS + ((hi - k + TS) % TS)) * 3, o = (i * TS + k) * 6, e1 = (1 - (k + 1) / TS) ** 1.5 * b * TB0
        tp[o] = px, (tp[o + 1] = py), (tp[o + 2] = pz), (tp[o + 3] = px = Hs[h]), (tp[o + 4] = py = Hs[h + 1]), (tp[o + 5] = pz = Hs[h + 2])
        const n0 = near(tp[o], tp[o + 1], tp[o + 2]), n1 = near(px, py, pz)   // fading out right at the lens, so none streaks across the view
        if (Math.min((tp[o] - eye.x) * fw.x + (tp[o + 1] - eye.y) * fw.y + (tp[o + 2] - eye.z) * fw.z, (px - eye.x) * fw.x + (py - eye.y) * fw.y + (pz - eye.z) * fw.z) < 0.25) (tp[o + 3] = tp[o]), (tp[o + 4] = tp[o + 1]), (tp[o + 5] = tp[o + 2])   // a segment beside or behind the lens: dropped (the GPU smears those across the screen)
        tc[o] = c.r * e0 * n0, (tc[o + 1] = c.g * e0 * n0), (tc[o + 2] = c.b * e0 * n0), (tc[o + 3] = c.r * e1 * n1), (tc[o + 4] = c.g * e1 * n1), (tc[o + 5] = c.b * e1 * n1), (e0 = e1)
      }
    }
    cluster()
    for (const g of [tg, hg]) g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true
  }
}, { loop: 40, blend: 3, eye: [0, 1.5, 9], drift: 0, parallax: 0, bloom: 1.25, fog: 0, dpr: 1 })
