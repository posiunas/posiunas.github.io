// Fun mode: a hand-drawn 3D work room. Every object links to a part of the site.
// Loaded on demand by the toggle in partials/room.html.
import * as THREE from '/js/three-0.170.0.module.min.js';

THREE.ColorManagement.enabled = false;

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const C = {
    ink: '#2a2420', accent: '#2f6670', paper: '#f3ecdf',
    floor: '#d6b78c', wallBack: '#efe6d5', wallLeft: '#e4d8c2', trim: '#cdbb9c',
    wood: '#b98a5a', woodDark: '#8a5f3c', teal: '#2f6670', tealLight: '#7fb0b5',
    mustard: '#e0b14a', red: '#c8553d', green: '#7a9a5a', greenDark: '#5a7a44',
    cream: '#fbf6ea', grey: '#c9c4ba', dark: '#3a3838', beige: '#ddd3bb', terracotta: '#c46a45',
};

/* ---------- shaders ---------- */

const G = {
    uStep: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uPx: { value: 1 }, uScale: { value: 1 },
    uNight: { value: 0 }, uLamp: { value: new THREE.Vector3(1.05, 1.32, -2.45) },
    uInk: { value: new THREE.Color(C.ink) }, uAccent: { value: new THREE.Color(C.accent) },
};

const FILL_VS = /* glsl */`
varying vec3 vN; varying vec3 vW; varying vec2 vUv;
void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FILL_FS = /* glsl */`
uniform vec3 uColor; uniform sampler2D uMap; uniform float uHasMap; uniform float uUnlit; uniform float uGlow;
uniform float uNight; uniform vec3 uLamp; uniform float uHi; uniform float uStep; uniform float uPx;
varying vec3 vN; varying vec3 vW; varying vec2 vUv;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hatchAt(vec2 p, float ang, float sp, float wob) {
    float c = cos(ang), s = sin(ang);
    vec2 q = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
    float v = q.y / sp + sin(q.x * 0.045 + wob) * 0.2;
    float d = abs(fract(v) - 0.5) * 2.0;
    return smoothstep(0.6, 0.8, d);
}
void main() {
    vec3 base = uHasMap > 0.5 ? texture2D(uMap, vUv).rgb : uColor;
    if (uUnlit > 1.5) { gl_FragColor = vec4(base, 1.0); return; }
    if (uUnlit > 0.5) {
        gl_FragColor = vec4(base * mix(1.0, 1.08, uNight) + uHi * 0.06, 1.0);
        return;
    }
    vec3 N = normalize(vN);
    float day = dot(N, normalize(vec3(0.12, 1.0, 0.8))) * 0.5 + 0.5;
    vec3 toL = uLamp - vW; float dist = length(toL);
    float lamp = (max(dot(N, toL / dist), 0.0) * 0.6 + 0.4) / (1.0 + dist * dist * 0.45);
    vec3 nightLight = vec3(0.32, 0.35, 0.5) + vec3(1.2, 0.88, 0.52) * lamp * 2.3;
    vec3 light = mix(vec3(mix(0.8, 1.04, day)), nightLight, uNight);
    float tone = mix(day, clamp(dot(nightLight, vec3(0.3)), 0.0, 1.0), uNight);
    vec2 p = gl_FragCoord.xy / uPx;
    float wob = uStep * 1.7;
    float hatch = hatchAt(p, 0.785, 6.0, wob) * smoothstep(0.6, 0.45, tone) * 0.6;
    hatch = max(hatch, hatchAt(p, -0.785, 6.0, wob + 1.3) * smoothstep(0.42, 0.32, tone));
    hatch = max(hatch, hatchAt(p, 0.0, 4.5, wob + 2.1) * smoothstep(0.26, 0.16, tone));
    vec3 col = base * light;
    col = mix(col, vec3(0.17, 0.15, 0.14), hatch * 0.42 * (1.0 - uGlow * uNight) * (1.0 - uHasMap * 0.6));
    col *= 0.975 + h2(floor(gl_FragCoord.xy / (1.5 * uPx)) + uStep) * 0.04;
    col += uHi * vec3(0.05, 0.09, 0.1);
    col = mix(col, vec3(1.0, 0.92, 0.7), uGlow * uNight);
    gl_FragColor = vec4(col, 1.0);
}`;

// Each edge becomes a screen-space quad. Endpoints jitter by a hash that changes
// a few times a second, so the lines "boil" like a hand-drawn animation.
const STROKE_VS = /* glsl */`
uniform vec2 uRes; uniform float uStep; uniform float uPx; uniform float uScale; uniform float uW; uniform float uHi;
attribute vec3 aA; attribute vec3 aB; attribute vec4 aC;
varying float vSide; varying float vT; varying float vPass;
vec3 h3(vec3 p, float k) {
    return fract(sin(vec3(dot(p, vec3(12.9898, 78.233, 37.719)), dot(p, vec3(39.346, 11.135, 83.155)),
        dot(p, vec3(73.156, 52.235, 9.151))) + k) * 43758.5453) - 0.5;
}
void main() {
    float k = aC.w * 7.31 + uStep * 1.37;
    float jit = 0.012 + aC.w * 0.012;
    vec4 va = modelViewMatrix * vec4(aA + h3(aA, k) * jit, 1.0);
    vec4 vb = modelViewMatrix * vec4(aB + h3(aB, k) * jit, 1.0);
    // pull lines 2cm toward the camera so they win against their own faces
    va.xyz *= 1.0 - 0.02 / length(va.xyz);
    vb.xyz *= 1.0 - 0.02 / length(vb.xyz);
    vec4 ca = projectionMatrix * va;
    vec4 cb = projectionMatrix * vb;
    vec2 sa = ca.xy / ca.w * uRes * 0.5;
    vec2 sb = cb.xy / cb.w * uRes * 0.5;
    vec2 dir = sb - sa; float len = length(dir);
    dir = len > 0.0001 ? dir / len : vec2(1.0, 0.0);
    vec2 nrm = vec2(-dir.y, dir.x);
    bool atB = aC.y > 0.5;
    vec4 c = atB ? cb : ca; vec2 s = atB ? sb : sa;
    float w = uW * uPx * uScale * (aC.w > 0.5 ? 0.7 : 1.0) * (1.0 + uHi * 0.5);
    s += nrm * aC.x * w * 0.5 + dir * (atB ? 1.0 : -1.0) * aC.z * uPx * uScale;
    gl_Position = vec4(s / (uRes * 0.5) * c.w, c.z, c.w);
    vSide = aC.x; vT = aC.y; vPass = aC.w;
}`;

const STROKE_FS = /* glsl */`
uniform vec3 uInk; uniform vec3 uAccent; uniform float uHi; uniform float uAlpha;
varying float vSide; varying float vT; varying float vPass;
void main() {
    float edge = 1.0 - smoothstep(0.4, 1.0, abs(vSide));
    float taper = mix(0.5, 1.0, smoothstep(0.0, 0.15, vT) * smoothstep(1.0, 0.85, vT));
    gl_FragColor = vec4(mix(uInk, uAccent, uHi), edge * taper * (vPass > 0.5 ? 0.5 : 0.92) * uAlpha);
}`;

// Outline for round shapes, whose silhouettes have no hard edges.
const HULL_VS = /* glsl */`
uniform vec2 uRes; uniform float uPx; uniform float uScale; uniform float uHi; uniform float uStep;
void main() {
    vec4 c = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    vec2 d = (normalMatrix * normal).xy; float l = length(d);
    d = l > 0.0001 ? d / l : vec2(0.0);
    float w = uPx * uScale * (1.0 + uHi * 0.5) * (1.1 + 0.5 * fract(sin(dot(position, vec3(12.9, 78.2, 37.7)) + uStep) * 43758.5));
    c.xy += d * w / uRes * 2.0 * c.w;
    gl_Position = c;
}`;

const HULL_FS = /* glsl */`
uniform vec3 uInk; uniform vec3 uAccent; uniform float uHi;
void main() { gl_FragColor = vec4(mix(uInk, uAccent, uHi), 1.0); }`;

/* ---------- scene building helpers ---------- */

function mulberry32(a) {
    return () => {
        a |= 0; a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const rnd = mulberry32(1998);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

let scene, cur;
const groups = [];

function group(item, x, y, z, ry = 0, lift) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    const hi = { value: 0 };
    g.userData = {
        item, hi, base: g.position.clone(), lift: lift || new THREE.Vector3(0, 0.06, 0), t: 0,
        line: strokeMat(hi), faint: strokeMat(hi, 0.35, 0.8),
        hull: new THREE.ShaderMaterial({ uniforms: { ...G, uHi: hi }, vertexShader: HULL_VS, fragmentShader: HULL_FS, side: THREE.BackSide }),
    };
    scene.add(g);
    if (item) groups.push(g);
    cur = g;
    return g;
}

function strokeMat(hi, alpha = 1, w = 2.1) {
    return new THREE.ShaderMaterial({
        uniforms: { ...G, uHi: hi, uAlpha: { value: alpha }, uW: { value: w } },
        vertexShader: STROKE_VS, fragmentShader: STROKE_FS, transparent: true, depthWrite: false,
    });
}

function fillMat(color, o = {}) {
    return new THREE.ShaderMaterial({
        uniforms: {
            ...G, uHi: cur.userData.hi, uColor: { value: new THREE.Color(color) },
            uMap: { value: o.map || null }, uHasMap: { value: o.map ? 1 : 0 },
            uUnlit: { value: o.exact ? 2 : o.unlit ? 1 : 0 }, uGlow: o.glow || { value: 0 },
        },
        vertexShader: FILL_VS, fragmentShader: FILL_FS,
        polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    });
}

// segs: flat array of [ax, ay, az, bx, by, bz] per segment, in the parent's local space
function strokes(parent, segs, mat) {
    const n = segs.length / 6, quads = n * 2;
    const A = new Float32Array(quads * 12), B = new Float32Array(quads * 12), Cc = new Float32Array(quads * 16);
    const idx = new Uint32Array(quads * 6);
    let q = 0;
    for (let s = 0; s < n; s++) {
        const a = segs.slice(s * 6, s * 6 + 3), b = segs.slice(s * 6 + 3, s * 6 + 6);
        for (let pass = 0; pass < 2; pass++) {
            const o1 = rnd() * 4 + 0.5, o2 = rnd() * 4 + 0.5;
            const corners = [[-1, 0, o1], [1, 0, o1], [-1, 1, o2], [1, 1, o2]];
            for (let v = 0; v < 4; v++) {
                A.set(a, (q * 4 + v) * 3);
                B.set(b, (q * 4 + v) * 3);
                Cc.set([...corners[v], pass], (q * 4 + v) * 4);
            }
            // counter-clockwise on screen, or back-face culling drops the stroke
            idx.set([q * 4, q * 4 + 2, q * 4 + 1, q * 4 + 2, q * 4 + 3, q * 4 + 1], q * 6);
            q++;
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(A, 3));
    geo.setAttribute('aA', new THREE.BufferAttribute(A, 3));
    geo.setAttribute('aB', new THREE.BufferAttribute(B, 3));
    geo.setAttribute('aC', new THREE.BufferAttribute(Cc, 4));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.Mesh(geo, mat || cur.userData.line);
    m.frustumCulled = false;
    m.raycast = () => {};
    parent.add(m);
    return m;
}

function mesh(geo, color, x, y, z, o = {}) {
    const m = new THREE.Mesh(geo, fillMat(color, o));
    m.position.set(x, y, z);
    m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
    if (o.s) m.scale.set(...o.s);
    (o.parent || cur).add(m);
    if (!o.noLines) strokes(m, Array.from(new THREE.EdgesGeometry(geo, 20).attributes.position.array), o.faint ? cur.userData.faint : null);
    if (o.round) {
        const h = new THREE.Mesh(geo, cur.userData.hull);
        h.raycast = () => {};
        m.add(h);
    }
    return m;
}

// boxes and cylinders sit on y (bottom-anchored); spheres and planes are centred
const box = (w, h, d, color, x, y, z, o) => mesh(new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, o);
const cyl = (rt, rb, h, color, x, y, z, o = {}) =>
    mesh(new THREE.CylinderGeometry(rt, rb, h, o.seg || 22), color, x, y + h / 2, z, { round: true, ...o });
const sph = (r, color, x, y, z, o = {}) => mesh(new THREE.SphereGeometry(r, 18, 12), color, x, y, z, { round: true, noLines: true, ...o });
const plane = (w, h, x, y, z, o = {}) => mesh(new THREE.PlaneGeometry(w, h), o.color || '#ffffff', x, y, z, o);

function ring(parent, r, y, n = 40, sx = 1, sz = 1) {
    const segs = [];
    for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
        segs.push(Math.cos(a0) * r * sx, y, Math.sin(a0) * r * sz, Math.cos(a1) * r * sx, y, Math.sin(a1) * r * sz);
    }
    strokes(parent, segs, cur.userData.faint);
}

/* ---------- hand-drawn textures ---------- */

const SCREEN_W = 0.92, SCREEN_H = 0.54;
const HAND = 'Caveat, "Comic Sans MS", cursive';

function tex(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d');
    x.lineCap = 'round'; x.lineJoin = 'round';
    draw(x, w, h);
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    return t;
}

function scribble(x, pts, { close = false, width = 3, color = C.ink, fill } = {}) {
    if (fill) {
        x.beginPath();
        pts.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py)));
        x.closePath();
        x.fillStyle = fill;
        x.fill();
    }
    for (let pass = 0; pass < 2; pass++) {
        const j = () => (rnd() - 0.5) * width * 1.4;
        x.beginPath();
        pts.forEach(([px, py], i) => (i ? x.lineTo(px + j(), py + j()) : x.moveTo(px + j(), py + j())));
        if (close) x.lineTo(pts[0][0] + j(), pts[0][1] + j());
        x.strokeStyle = color;
        x.lineWidth = pass ? width * 0.6 : width;
        x.globalAlpha = pass ? 0.6 : 1;
        x.stroke();
    }
    x.globalAlpha = 1;
}

function circlePts(cx, cy, r, n = 24) {
    return Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * Math.PI * 2) * r, cy + Math.sin((i / n) * Math.PI * 2) * r]);
}

function write(x, text, { size, cx, cy, maxW, color = C.ink, weight = 700, lh = 0.95, align = 'center' }) {
    x.font = `${weight} ${size}px ${HAND}`;
    x.fillStyle = color;
    x.textAlign = align;
    x.textBaseline = 'middle';
    const lines = [];
    let line = '';
    for (const word of String(text).split(/\s+/)) {
        const t = line ? `${line} ${word}` : word;
        if (maxW && x.measureText(t).width > maxW && line) { lines.push(line); line = word; } else line = t;
    }
    lines.push(line);
    const top = cy - ((lines.length - 1) * size * lh) / 2;
    lines.forEach((l, i) => x.fillText(l, cx, top + i * size * lh));
}

/* ---------- the room ---------- */

function buildRoom(D) {
    const post = (slug) => D.posts[slug];
    const link = (name) => D.links[name];
    const item = (label, sub, href, extra = {}) => (href || extra.action ? { label, sub, href, ...extra } : null);
    const LEFT = new THREE.Vector3(0.06, 0, 0), BACK = new THREE.Vector3(0, 0, 0.06);

    // shell: floor slab and two walls, cut away like a diorama
    group(null, 0, 0, 0);
    box(6.3, 0.3, 6.3, C.floor, -0.15, -0.3, -0.15);
    box(6.3, 3.2, 0.3, C.wallBack, -0.15, 0, -3.15);
    box(0.3, 3.2, 6, C.wallLeft, -3.15, 0, 0);
    box(6, 0.12, 0.03, C.trim, 0, 0, -2.985);
    box(0.03, 0.12, 6, C.trim, -2.985, 0, 0);
    const planks = [];
    for (let z = -2.55; z < 3; z += 0.45) planks.push(-3, 0.002, z, 3, 0.002, z);
    for (let i = 0; i < 26; i++) {
        const z = -2.55 + Math.floor(rnd() * 12) * 0.45, x = -2.8 + rnd() * 5.6;
        planks.push(x, 0.002, z, x, 0.002, z + 0.45);
    }
    strokes(cur, planks, cur.userData.faint);

    // rug
    const rug = cyl(1.55, 1.55, 0.045, C.tealLight, 0.6, 0, 0.5, { s: [1, 1, 0.7], round: false, seg: 48 });
    ring(rug, 1.3, 0.024, 48);
    ring(rug, 1.0, 0.024, 40);

    // desk
    group(null, 0.3, 0, -2.5);
    box(2.4, 0.06, 0.9, C.wood, 0, 0.72, 0);
    for (const [lx, lz] of [[-1.15, -0.4], [-1.15, 0.4], [1.15, -0.4], [1.15, 0.4]]) box(0.06, 0.72, 0.06, C.woodDark, lx, 0, lz);
    box(0.55, 0.55, 0.82, C.wood, 0.8, 0.17, 0);
    box(0.5, 0.012, 0.02, C.woodDark, 0.8, 0.44, 0.415);
    box(0.5, 0.012, 0.02, C.woodDark, 0.8, 0.27, 0.415);
    box(0.55, 0.03, 0.18, C.grey, -0.1, 0.78, 0.18);
    box(0.07, 0.03, 0.11, C.grey, 0.32, 0.78, 0.2, { ry: -0.2 });

    // monitor: shows the website itself; clicking it zooms back into it
    group(item('monitor', 'zoom back into the website', null, { action: 'exit' }), 0.2, 0.78, -2.72);
    box(0.3, 0.02, 0.2, C.dark, 0, 0, 0);
    box(0.05, 0.3, 0.04, C.dark, 0, 0.02, -0.03);
    box(1.0, 0.62, 0.05, C.dark, 0, 0.26, 0);
    const screen = plane(SCREEN_W, SCREEN_H, 0, 0.57, 0.026, { exact: true, noLines: true });

    // desk lamp: lights on and off
    const glow = { value: 0 };
    group(item('desk lamp', 'turn the lights off', null, { action: 'night' }), 1.2, 0.78, -2.75);
    cyl(0.12, 0.14, 0.04, C.teal, 0, 0, 0);
    box(0.03, 0.5, 0.03, C.teal, 0.02, 0.02, 0.06, { rz: 0.25, rx: 0.3 });
    box(0.03, 0.38, 0.03, C.teal, -0.07, 0.44, 0.17, { rz: -0.9 });
    cyl(0.04, 0.15, 0.2, C.teal, -0.17, 0.42, 0.2, { rz: 0.7, rx: -0.3 });
    sph(0.06, C.cream, -0.2, 0.47, 0.26, { glow });
    G.uLamp.value.set(1.0, 1.22, -2.48);

    // mug, notebook, phone
    group(null, -0.75, 0.78, -2.55);
    cyl(0.065, 0.06, 0.13, C.mustard, 0, 0, 0);
    mesh(new THREE.TorusGeometry(0.04, 0.012, 8, 16), C.mustard, 0.075, 0.07, 0, { round: true, noLines: true });
    cyl(0.055, 0.055, 0.005, C.woodDark, 0, 0.115, 0, { round: false });

    group(item('notebook', post('i-am-starting-to-write-in-public')?.title, post('i-am-starting-to-write-in-public')?.url), -0.35, 0.78, -2.28, 0.25);
    box(0.32, 0.025, 0.42, C.teal, 0, 0, 0);
    plane(0.3, 0.4, 0, 0.027, 0, {
        rx: -Math.PI / 2, noLines: true,
        map: tex(240, 320, (x, w, h) => {
            x.fillStyle = C.teal; x.fillRect(0, 0, w, h);
            scribble(x, [[30, 40], [210, 40], [210, 130], [30, 130]], { close: true, color: C.paper, width: 3, fill: C.cream });
            write(x, 'ideas', { size: 54, cx: w / 2, cy: 86 });
            write(x, 'write in public!', { size: 30, cx: w / 2, cy: 220, color: C.paper, maxW: 200 });
        }),
    });
    cyl(0.008, 0.008, 0.3, C.red, 0.21, 0.035, 0.02, { rx: Math.PI / 2, rz: 0.4 });

    group(item('phone', 'say hi on WhatsApp', link('whatsapp'), { external: true }), 0.95, 0.78, -2.25, -0.35);
    box(0.1, 0.014, 0.19, C.dark, 0, 0, 0);
    plane(0.085, 0.17, 0, 0.0145, 0, {
        rx: -Math.PI / 2, unlit: true, noLines: true,
        map: tex(100, 200, (x, w, h) => {
            x.fillStyle = '#e8f1ec'; x.fillRect(0, 0, w, h);
            x.fillStyle = '#25d366'; x.fillRect(0, 0, w, 26);
            x.fillStyle = '#fff'; x.fillRect(10, 50, 60, 26); x.fillStyle = '#d4f5c4'; x.fillRect(30, 95, 60, 26);
            write(x, 'hi!', { size: 26, cx: 40, cy: 63 });
        }),
    });

    // chair
    group(null, 0.25, 0, -1.6, 0.3);
    for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        box(0.32, 0.04, 0.05, C.dark, Math.cos(a) * 0.16, 0.05, Math.sin(a) * 0.16, { ry: -a });
        sph(0.035, C.dark, Math.cos(a) * 0.31, 0.035, Math.sin(a) * 0.31);
    }
    cyl(0.03, 0.03, 0.38, C.grey, 0, 0.08, 0);
    box(0.5, 0.08, 0.48, C.red, 0, 0.46, 0);
    box(0.04, 0.3, 0.04, C.grey, 0, 0.5, 0.22);
    box(0.46, 0.42, 0.06, C.red, 0, 0.72, 0.24, { rx: -0.08 });

    // window and the bird on its sill
    group(null, 1.9, 0, -2.99);
    const sky = { day: skyTex(false), night: skyTex(true) };
    const skyPlane = plane(1.12, 1.02, 0, 1.75, 0.005, { unlit: true, noLines: true, map: sky.day });
    box(1.24, 0.06, 0.08, C.cream, 0, 2.24, 0.04);
    box(1.24, 0.06, 0.08, C.cream, 0, 1.2, 0.04);
    box(0.06, 1.0, 0.08, C.cream, -0.59, 1.26, 0.04);
    box(0.06, 1.0, 0.08, C.cream, 0.59, 1.26, 0.04);
    box(0.03, 1.0, 0.04, C.cream, 0, 1.26, 0.03);
    box(1.12, 0.03, 0.04, C.cream, 0, 1.72, 0.03);
    box(1.4, 0.05, 0.22, C.cream, 0, 1.15, 0.11);

    group(item('a bird called X', 'it tweets, sometimes', link('x'), { external: true }), 2.3, 1.2, -2.86, -0.5);
    sph(0.07, C.dark, 0, 0.07, 0, { s: [1.35, 1, 1] });
    sph(0.045, C.dark, 0.08, 0.14, 0);
    mesh(new THREE.ConeGeometry(0.015, 0.05, 8), C.mustard, 0.135, 0.14, 0, { rz: -Math.PI / 2, round: true, noLines: true });
    sph(0.01, C.cream, 0.1, 0.155, 0.03, { round: false });
    box(0.08, 0.015, 0.05, C.dark, -0.11, 0.08, 0, { rz: 0.4 });

    // supercar poster
    const supercar = post('supercar-rabbit-hole');
    group(item('poster', supercar?.title, supercar?.url, {}), -0.4, 0, -2.985, 0, BACK);
    plane(0.78, 1.04, 0, 2.05, 0.002, {
        map: tex(360, 480, (x, w, h) => {
            x.fillStyle = '#f6e7c8'; x.fillRect(0, 0, w, h);
            write(x, 'AUGUST', { size: 72, cx: w / 2, cy: 70, color: C.red });
            for (let i = 0; i < 4; i++) scribble(x, [[24, 230 + i * 18], [80 - i * 8, 230 + i * 18]], { width: 3 });
            scribble(x, [[70, 290], [100, 238], [170, 205], [250, 212], [310, 250], [320, 290]], { fill: C.red, width: 4 });
            scribble(x, [[140, 238], [175, 216], [235, 220], [262, 244]], { width: 3, fill: '#bcd9e6' });
            for (const cx of [120, 270]) scribble(x, circlePts(cx, 292, 28), { close: true, width: 4, fill: C.ink });
            write(x, 'supercar season', { size: 46, cx: w / 2, cy: 390 });
            write(x, 'Monterey Car Week', { size: 30, cx: w / 2, cy: 436, color: '#8a6a4a' });
        }),
    });
    plane(0.16, 0.05, -0.33, 2.55, 0.006, { color: '#efe2b0', rz: 0.5, noLines: true });
    plane(0.16, 0.05, 0.33, 2.55, 0.006, { color: '#efe2b0', rz: -0.5, noLines: true });

    // door: back to the normal site, swings open on hover
    const door = group(item('door', 'back to the normal site', null, { action: 'exit' }), -1.9, 0, -3, 0, new THREE.Vector3());
    plane(0.84, 2.05, 0, 1.025, 0.004, { unlit: true, noLines: true, color: '#ffffff' });
    box(0.08, 2.13, 0.1, C.cream, -0.46, 0, 0.05);
    box(0.08, 2.13, 0.1, C.cream, 0.46, 0, 0.05);
    box(1.0, 0.08, 0.1, C.cream, 0, 2.09, 0.05);
    const hinge = new THREE.Group();
    hinge.position.set(-0.42, 0, 0.035);
    door.add(hinge);
    box(0.84, 2.04, 0.05, C.teal, 0.42, 0.005, 0, { parent: hinge });
    box(0.6, 0.7, 0.012, '#3d7a84', 0.42, 1.15, 0.03, { parent: hinge });
    box(0.6, 0.7, 0.012, '#3d7a84', 0.42, 0.2, 0.03, { parent: hinge });
    sph(0.035, C.mustard, 0.76, 1.0, 0.05, { parent: hinge });
    plane(0.46, 0.27, 0.42, 1.55, 0.04, {
        parent: hinge, rz: 0.06,
        map: tex(220, 130, (x, w, h) => {
            x.fillStyle = C.cream; x.fillRect(0, 0, w, h);
            write(x, 'normal site', { size: 44, cx: w / 2, cy: 50 });
            write(x, 'this way →', { size: 34, cx: w / 2, cy: 96, color: C.red });
        }),
    });
    door.userData.anim = (t) => { hinge.rotation.y = -t * 0.55; };

    // bookshelf on the left wall
    const books = post('essential-engineering-management-books');
    const shelfAt = [-2.8, 0, -1.7];
    group(item('bookshelf', books?.title, books?.url), ...shelfAt, Math.PI / 2, LEFT);
    box(1.5, 0.04, 0.38, C.wood, 0, 2.06, 0);
    for (const y of [0, 0.5, 1.0, 1.5]) box(1.5, 0.04, 0.38, C.wood, 0, y, 0);
    box(0.04, 2.1, 0.38, C.woodDark, -0.75, 0, 0);
    box(0.04, 2.1, 0.38, C.woodDark, 0.75, 0, 0);
    const spines = [C.teal, C.red, C.mustard, C.green, C.cream, C.dark, C.tealLight, C.terracotta];
    for (const y of [0.04, 0.54, 1.04, 1.54]) {
        let bx = -0.7;
        while (bx < 0.62) {
            const bw = 0.05 + rnd() * 0.06, bh = 0.26 + rnd() * 0.16;
            if (rnd() < 0.08 && bx < 0.45) { bx += 0.12; continue; }
            box(bw, bh, 0.26 + rnd() * 0.06, pick(spines), bx + bw / 2, y, 0.02, { rz: rnd() < 0.1 ? -0.12 : 0 });
            bx += bw + 0.005;
        }
    }

    // small stack on top of the shelf: what I'm reading
    group(item("what I'm reading", 'Goodreads', link('goodreads'), { external: true }), ...shelfAt, Math.PI / 2, LEFT);
    box(0.36, 0.06, 0.26, C.mustard, -0.35, 2.1, 0, { ry: 0.1 });
    box(0.32, 0.05, 0.24, C.teal, -0.36, 2.16, 0, { ry: -0.15 });
    box(0.34, 0.06, 0.25, C.red, -0.33, 2.21, 0, { ry: 0.05 });

    // cork board with notes
    group(null, -2.98, 0, 0.15, Math.PI / 2);
    box(1.3, 0.85, 0.04, '#c49a6c', 0, 1.4, 0);
    const noteDefs = [
        ['linkedin', 'LinkedIn', 'where I work', '#f6e27a', -0.38, 1.98, -0.08],
        ['github', 'GitHub', 'code & side quests', '#a8d5c8', 0.05, 1.86, 0.06],
        ['tyku8', 'tyku8', 'the thing I make', '#f4b6a6', 0.41, 2.0, -0.05],
    ];
    for (const [key, label, sub, color, nx, ny, rz] of noteDefs) {
        group(item(label, sub, link(key), { external: true }), -2.955, 0, 0.15, Math.PI / 2, LEFT);
        plane(0.3, 0.3, nx, ny, 0, {
            rz,
            map: tex(200, 200, (x, w, h) => {
                x.fillStyle = color; x.fillRect(0, 0, w, h);
                write(x, label, { size: label.length > 6 ? 50 : 60, cx: w / 2, cy: h / 2 - 8 });
                scribble(x, [[40, 140], [160, 136]], { width: 3, color: C.accent });
            }),
        });
        sph(0.02, C.red, nx, ny + 0.12, 0.01);
    }

    // retro CRT on a cabinet
    const win = post('windows-98-snow-leopard-to-omarchy');
    group(item('old computer', win?.title, win?.url), -2.68, 0, 1.75, Math.PI / 2, LEFT);
    box(1.0, 0.62, 0.6, C.wood, 0, 0, 0);
    box(0.9, 0.012, 0.02, C.woodDark, 0, 0.45, 0.301);
    box(0.6, 0.5, 0.46, C.beige, -0.1, 0.62, -0.04);
    box(0.44, 0.38, 0.2, C.beige, -0.1, 0.68, -0.33);
    plane(0.46, 0.36, -0.1, 0.88, 0.193, {
        unlit: true,
        map: tex(256, 200, (x, w, h) => {
            x.fillStyle = '#108080'; x.fillRect(0, 0, w, h);
            for (let i = 0; i < 3; i++) { x.fillStyle = '#fff'; x.fillRect(16, 16 + i * 46, 24, 22); }
            write(x, 'My Computer', { size: 18, cx: 50, cy: 28, color: '#fff', align: 'left', weight: 500 });
            write(x, 'Winamp', { size: 18, cx: 50, cy: 74, color: '#fff', align: 'left', weight: 500 });
            write(x, 'C:\\>_', { size: 40, cx: 180, cy: 90, color: '#fff' });
            x.fillStyle = '#c0c0c0'; x.fillRect(0, h - 26, w, 26);
            x.fillStyle = '#fff'; x.fillRect(4, h - 22, 56, 18);
            write(x, 'Start', { size: 20, cx: 32, cy: h - 13, weight: 700 });
        }),
    });
    box(0.5, 0.03, 0.16, C.beige, -0.08, 0.62, 0.38);

    // turntable: Spotify
    group(item('record player', "what's playing on Spotify", link('spotify'), { external: true }), -1.45, 0, 2.25, 0.2);
    box(0.62, 0.42, 0.5, C.wood, 0, 0, 0);
    for (let i = 0; i < 2; i++) box(0.62, 0.012, 0.01, C.woodDark, 0, 0.13 + i * 0.14, 0.252);
    box(0.58, 0.08, 0.46, C.cream, 0, 0.42, 0);
    const platter = new THREE.Group();
    platter.position.set(-0.06, 0.5, 0);
    cur.add(platter);
    cyl(0.19, 0.19, 0.015, C.dark, 0, 0, 0, { parent: platter, seg: 32 });
    cyl(0.065, 0.065, 0.004, C.red, 0, 0.015, 0, {
        parent: platter, seg: 32,
        map: tex(64, 64, (x) => { x.fillStyle = C.red; x.fillRect(0, 0, 64, 64); x.fillStyle = C.mustard; x.fillRect(0, 0, 32, 64); }),
    });
    box(0.025, 0.02, 0.28, C.grey, 0.2, 0.5, 0.02, { ry: 0.35 });

    // stacked crates: full stack
    const fs = post('full-stack-development');
    group(item('a full stack', fs?.title, fs?.url), 2.35, 0, -1.0, 0.12);
    ['database', 'backend', 'frontend'].forEach((word, i) => {
        const ry = (rnd() - 0.5) * 0.25, y = i * 0.5;
        box(0.62, 0.48, 0.5, C.wood, 0, y, 0, { ry });
        plane(0.5, 0.3, Math.sin(ry) * 0.252, y + 0.24, Math.cos(ry) * 0.252, {
            ry, noLines: true,
            map: tex(250, 150, (x, w, h) => {
                x.fillStyle = C.wood; x.fillRect(0, 0, w, h);
                write(x, word, { size: 58, cx: w / 2, cy: h / 2, color: '#4a3220' });
            }),
        });
    });

    // sim rig: poshi.racing. Aluminium profile cockpit in the style of a Sim-Lab GT1 or Trak Racer TR160:
    // base rails, wheel uprights with a direct-drive deck, angled pedal plate, bucket seat on side
    // brackets, H-shifter mount and a rig-mounted ultrawide. Built facing -z, turned to face -x.
    const PROF = '#2e2e33', FABRIC = '#2b2a2e', METAL = '#b9b5ad';
    group(item('sim rig', 'poshi.racing', link('poshi.racing'), { external: true }), 2.2, 0, 2.05, Math.PI / 2);
    for (const sx of [-1, 1]) {
        box(0.04, 0.16, 1.45, PROF, sx * 0.29, 0.02, 0);
        box(0.006, 0.02, 1.4, C.red, sx * 0.312, 0.09, 0, { noLines: true });
        for (const fz of [-0.66, 0.66]) box(0.07, 0.02, 0.07, '#555559', sx * 0.29, 0, fz);
        // wheel uprights with corner brackets
        box(0.04, 0.5, 0.16, PROF, sx * 0.29, 0.18, -0.25);
        box(0.035, 0.12, 0.12, '#45454b', sx * 0.29, 0.17, -0.12, { rx: 0.785 });
        // seat slider and side bracket
        box(0.03, 0.02, 0.42, METAL, sx * 0.27, 0.18, 0.36);
        box(0.02, 0.2, 0.26, PROF, sx * 0.25, 0.2, 0.36);
    }
    box(0.54, 0.08, 0.04, PROF, 0, 0.02, -0.7);
    box(0.54, 0.08, 0.04, PROF, 0, 0.02, 0.7);
    box(0.54, 0.04, 0.04, PROF, 0, 0.14, -0.25);

    // wheel deck, direct-drive base and GT wheel
    box(0.62, 0.025, 0.3, PROF, 0, 0.68, -0.25);
    cyl(0.075, 0.075, 0.26, '#1c1c1f', 0, 0.705, -0.22, { rx: Math.PI / 2, seg: 18 });
    box(0.17, 0.05, 0.2, '#1c1c1f', 0, 0.705, -0.25);
    cyl(0.03, 0.03, 0.06, METAL, 0, 0.78, -0.06, { rx: Math.PI / 2, seg: 14 });
    const wheel = new THREE.Group();
    wheel.position.set(0, 0.78, -0.02);
    wheel.rotation.x = -0.22;
    cur.add(wheel);
    mesh(new THREE.TorusGeometry(0.14, 0.018, 10, 30), '#1c1c1f', 0, 0, 0, { parent: wheel, round: true, noLines: true });
    box(0.22, 0.1, 0.03, '#26262a', 0, -0.06, 0, { parent: wheel });
    box(0.03, 0.08, 0.02, '#26262a', 0, -0.13, 0, { parent: wheel });
    for (const [bx, by, bc] of [[-0.07, 0.0, C.red], [0.07, 0.0, C.mustard], [-0.07, -0.035, C.tealLight], [0.07, -0.035, C.red]]) {
        box(0.02, 0.012, 0.008, bc, bx, by - 0.006, 0.016, { parent: wheel, noLines: true });
    }
    plane(0.07, 0.035, 0, -0.025, 0.016, { parent: wheel, unlit: true, noLines: true, color: '#7fe0a0' });
    for (const px of [-0.08, 0.08]) box(0.035, 0.07, 0.008, METAL, px, -0.02, -0.025, { parent: wheel });
    sph(0.012, C.mustard, 0, 0.14, 0, { parent: wheel });

    // pedal plate, angled towards the driver, with heel rest
    for (const sx of [-1, 1]) box(0.04, 0.12, 0.04, PROF, sx * 0.2, 0.18, -0.6);
    const pedals = new THREE.Group();
    pedals.position.set(0, 0.3, -0.56);
    pedals.rotation.x = 0.9;
    cur.add(pedals);
    box(0.46, 0.015, 0.3, '#3a3a40', 0, -0.0075, 0, { parent: pedals });
    for (const [px, pw, pc] of [[-0.12, 0.05, METAL], [0, 0.07, C.red], [0.12, 0.05, METAL]]) {
        box(0.018, 0.05, 0.02, '#1c1c1f', px, 0, -0.05, { parent: pedals });
        box(pw, 0.012, 0.16, pc, px, 0.05, 0.02, { parent: pedals });
    }
    box(0.4, 0.06, 0.12, '#1c1c1f', 0, 0.18, -0.48);

    // bucket seat: low pan, bolsters, reclined shell with integrated headrest and harness slots
    const seat = new THREE.Group();
    seat.position.set(0, 0.28, 0.32);
    cur.add(seat);
    box(0.44, 0.07, 0.44, FABRIC, 0, 0, 0, { parent: seat, rx: -0.1 });
    for (const sx of [-1, 1]) box(0.07, 0.1, 0.42, FABRIC, sx * 0.2, 0.03, -0.01, { parent: seat });
    const back = new THREE.Group();
    back.position.set(0, 0.03, 0.22);
    back.rotation.x = 0.32;
    seat.add(back);
    box(0.48, 0.6, 0.07, FABRIC, 0, 0, 0, { parent: back });
    box(0.34, 0.26, 0.07, FABRIC, 0, 0.6, 0, { parent: back });
    for (const sx of [-1, 1]) {
        box(0.08, 0.5, 0.16, FABRIC, sx * 0.22, 0.04, -0.07, { parent: back });
        box(0.07, 0.16, 0.12, FABRIC, sx * 0.2, 0.54, -0.04, { parent: back });
        plane(0.05, 0.03, sx * 0.07, 0.56, -0.036, { parent: back, ry: Math.PI, color: '#111', noLines: true });
    }
    box(0.06, 0.72, 0.006, C.red, 0, 0.08, 0.036, { parent: back, noLines: true });

    // H-shifter on the driver's right
    box(0.08, 0.04, 0.04, PROF, 0.34, 0.12, 0.08);
    box(0.04, 0.42, 0.04, PROF, 0.38, 0.02, 0.08);
    box(0.13, 0.015, 0.13, '#3a3a40', 0.38, 0.44, 0.08);
    box(0.07, 0.05, 0.07, '#1c1c1f', 0.38, 0.455, 0.08);
    cyl(0.007, 0.007, 0.13, METAL, 0.38, 0.5, 0.08, { seg: 8 });
    sph(0.022, C.cream, 0.38, 0.64, 0.08);

    // single ultrawide on a rig-mounted stand: two uprights off the base rails, crossbar and VESA arm
    for (const sx of [-1, 1]) {
        box(0.04, 0.8, 0.04, PROF, sx * 0.29, 0.18, -0.5);
        box(0.035, 0.1, 0.1, '#45454b', sx * 0.29, 0.19, -0.42, { rx: 0.785 });
    }
    box(0.62, 0.04, 0.04, PROF, 0, 0.94, -0.5);
    box(0.1, 0.1, 0.06, '#1c1c1f', 0, 0.96, -0.5);
    box(0.86, 0.37, 0.04, '#1c1c1f', 0, 0.9, -0.46);
    plane(0.82, 0.33, 0, 1.085, -0.439, {
        unlit: true, noLines: true,
        map: tex(640, 270, (x, w, h) => {
            const g = x.createLinearGradient(0, 0, 0, h);
            g.addColorStop(0, '#8cc3cb'); g.addColorStop(0.45, '#d8ecec'); g.addColorStop(0.46, '#7a9a5a'); g.addColorStop(1, '#5a7a44');
            x.fillStyle = g; x.fillRect(0, 0, w, h);
            x.translate(64, 0);
            scribble(x, [[150, h], [235, 120], [250, 110], [262, 110], [277, 120], [362, h]], { fill: '#55524e', color: C.ink, width: 3 });
            for (let i = 0; i < 7; i++) {
                const y = 114 + i * 22, l = 246 - i * 15, r = 266 + i * 15;
                x.fillStyle = i % 2 ? '#fff' : C.red;
                x.fillRect(l - 8, y, 8, 20); x.fillRect(r, y, 8, 20);
            }
            x.setTransform(1, 0, 0, 1, 0, 0);
            x.fillStyle = '#1c1c1f'; x.fillRect(0, h - 56, w, 56);
            write(x, 'poshi.racing', { size: 46, cx: 20, cy: 40, color: C.ink, align: 'left' });
            write(x, 'P1  1:42.318', { size: 30, cx: w / 2, cy: h - 28, color: '#7fe0a0' });
        }),
    });

    cur.userData.anim = (t) => { wheel.rotation.z = t * 0.6; };

    // toolbox: /uses/
    group(item('toolbox', 'the tools I use', D.uses), 0.35, 0, 2.45, -0.35);
    box(0.62, 0.28, 0.32, C.red, 0, 0, 0);
    box(0.64, 0.06, 0.34, '#a8432f', 0, 0.28, 0);
    box(0.04, 0.12, 0.04, C.dark, -0.15, 0.34, 0);
    box(0.04, 0.12, 0.04, C.dark, 0.15, 0.34, 0);
    box(0.34, 0.035, 0.04, C.dark, 0, 0.46, 0);
    plane(0.22, 0.12, 0, 0.15, 0.161, {
        noLines: true,
        map: tex(160, 88, (x, w, h) => { x.fillStyle = C.cream; x.fillRect(0, 0, w, h); write(x, 'uses', { size: 54, cx: w / 2, cy: h / 2 }); }),
    });

    // filing cabinet: all writing
    group(item('filing cabinet', 'all writing, filed by year', D.writing), -1.2, 0, -2.68);
    box(0.46, 0.7, 0.55, C.tealLight, 0, 0, 0);
    for (const y of [0.06, 0.38]) {
        box(0.4, 0.28, 0.02, '#8dbcc0', 0, y, 0.28);
        box(0.12, 0.025, 0.03, '#b9b5ad', 0, y + 0.2, 0.3);
    }
    plane(0.14, 0.06, 0, 0.53, 0.291, {
        noLines: true,
        map: tex(140, 60, (x, w, h) => { x.fillStyle = C.cream; x.fillRect(0, 0, w, h); write(x, 'writing', { size: 40, cx: w / 2, cy: h / 2 }); }),
    });
    for (const [px, rz] of [[-0.1, 0.06], [0.04, -0.04], [0.12, 0.1]]) box(0.2, 0.004, 0.26, C.cream, px, 0.7 + (px + 0.1) * 0.02, -0.02, { rz, ry: px });

    // plant in the corner
    group(null, 2.5, 0, -2.5);
    cyl(0.22, 0.17, 0.4, C.terracotta, 0, 0, 0);
    for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + rnd() * 0.4, tilt = 0.35 + rnd() * 0.4, h = 0.5 + rnd() * 0.35;
        const m = mesh(new THREE.ConeGeometry(0.06, h, 6), i % 2 ? C.green : C.greenDark, 0, 0.4, 0, { round: true });
        m.rotation.set(Math.sin(a) * tilt, 0, -Math.cos(a) * tilt);
        m.position.set(Math.cos(a) * h * 0.4 * tilt, 0.4 + h * 0.45, Math.sin(a) * h * 0.4 * tilt);
    }

    return { skyPlane, sky, glow, platter, screen };
}

function skyTex(night) {
    return tex(256, 256, (x, w, h) => {
        const g = x.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, night ? '#172040' : '#a9d1e2');
        g.addColorStop(1, night ? '#2c3560' : '#e9f3ef');
        x.fillStyle = g; x.fillRect(0, 0, w, h);
        if (night) {
            for (let i = 0; i < 30; i++) { x.fillStyle = '#f3ecdf'; x.fillRect(rnd() * w, rnd() * h * 0.8, 2, 2); }
            scribble(x, circlePts(180, 70, 26), { close: true, color: '#f6e7a8', fill: '#f6e7a8', width: 2 });
            x.fillStyle = '#172040'; x.beginPath(); x.arc(168, 62, 24, 0, Math.PI * 2); x.fill();
        } else {
            for (const [cx, cy, s] of [[70, 80, 1], [190, 140, 0.8]]) {
                const pts = [];
                for (let i = 0; i <= 12; i++) {
                    const a = Math.PI + (i / 12) * Math.PI;
                    pts.push([cx + Math.cos(a) * 50 * s, cy + Math.sin(a) * (22 + (i % 3) * 6) * s]);
                }
                scribble(x, pts, { close: true, fill: '#ffffff', color: '#7a98a6', width: 2 });
            }
        }
    });
}

/* ---------- runtime ---------- */

let renderer, camera, root, canvas, tag, refs, dirty = true, running = false, raf = 0;
let hovered = null, armed = null;
const view = { yaw: 0.72, pitch: 0.5, r: 1, zoom: 1, vy: 0, vp: 0 };
const target = new THREE.Vector3(-0.1, 0.95, -0.1);
const ray = new THREE.Raycaster();
const ptr = new THREE.Vector2();
let opts = {};

export function requestRender() { dirty = true; }

/* ---------- the website on the monitor ---------- */

// Paints what the page shows right now into the monitor's screen: boxes, borders, images,
// icons and every visible word at its on-screen position, so the zoom starts from the real page.
async function snapshot(roots) {
    const w = root.clientWidth, h = root.clientHeight, aspect = SCREEN_W / SCREEN_H;
    const fitW = w / h > aspect ? w : h * aspect;
    const s = Math.min(2, Math.max(devicePixelRatio || 1, 1.5), 2048 / fitW);
    const c = document.createElement('canvas');
    c.width = Math.round(fitW * s);
    c.height = Math.round((fitW / aspect) * s);
    const x = c.getContext('2d');
    x.fillStyle = getComputedStyle(document.body).backgroundColor;
    x.fillRect(0, 0, c.width, c.height);
    x.setTransform(s, 0, 0, s, (c.width - w * s) / 2, (c.height - h * s) / 2);

    const ops = [];
    const seen = (r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < h && r.right > 0 && r.left < w;
    const clear = (col) => !col || col === 'transparent' || /,\s*0\)$/.test(col);
    const shape = (r, rad) => { x.beginPath(); x.roundRect(r.left, r.top, r.width, r.height, Math.min(rad, r.width / 2, r.height / 2)); };
    const clipped = (clip, draw) => () => {
        x.save();
        if (clip) { shape(clip.r, clip.rad); x.clip(); }
        draw();
        x.restore();
    };

    function text(node, cs, clip) {
        if (!node.data.trim()) return;
        const range = document.createRange();
        const words = [];
        for (const m of node.data.matchAll(/\S+/g)) {
            range.setStart(node, m.index);
            range.setEnd(node, m.index + m[0].length);
            const r = range.getClientRects()[0];
            if (!r || !seen(r)) continue;
            const t = cs.textTransform === 'uppercase' ? m[0].toUpperCase() : cs.textTransform === 'lowercase' ? m[0].toLowerCase() : m[0];
            words.push([t, r]);
        }
        if (!words.length) return;
        range.selectNodeContents(node);
        const lines = cs.textDecorationLine.includes('underline') ? [...range.getClientRects()] : [];
        ops.push(clipped(clip, () => {
            x.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
            x.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
            x.textBaseline = 'alphabetic';
            x.fillStyle = cs.color;
            const ascent = x.measureText('Hg').fontBoundingBoxAscent;
            for (const [t, r] of words) x.fillText(t, r.left, r.top + ascent);
            x.fillStyle = cs.textDecorationColor;
            const off = parseFloat(cs.textUnderlineOffset) || 2, th = parseFloat(cs.textDecorationThickness) || 1;
            for (const r of lines) x.fillRect(r.left, r.top + ascent + off, r.width, th);
        }));
    }

    function image(el, r, cs, clip) {
        const iw = el.naturalWidth, ih = el.naturalHeight;
        const k = cs.objectFit === 'cover' ? Math.max(r.width / iw, r.height / ih) : cs.objectFit === 'contain' ? Math.min(r.width / iw, r.height / ih) : 0;
        const dw = k ? iw * k : r.width, dh = k ? ih * k : r.height;
        const [px, py] = cs.objectPosition.split(' ').map((v) => (parseFloat(v) || 0) / 100);
        ops.push(clipped(clip, () => x.drawImage(el, r.left + (r.width - dw) * px, r.top + (r.height - dh) * py, dw, dh)));
    }

    function icon(el, r, cs, clip) {
        const svg = el.cloneNode(true);
        svg.setAttribute('width', r.width);
        svg.setAttribute('height', r.height);
        svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        const src = new XMLSerializer().serializeToString(svg).replaceAll('currentColor', cs.color);
        ops.push(new Promise((done) => {
            const img = new Image();
            img.onload = () => done(clipped(clip, () => x.drawImage(img, r.left, r.top, r.width, r.height)));
            img.onerror = () => done(null);
            img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);
        }));
    }

    function walk(el, clip) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0' || cs.clipPath !== 'none') return;
        const r = el.getBoundingClientRect();
        if (!seen(r)) return;
        const rad = parseFloat(cs.borderTopLeftRadius) || 0;
        if (!clear(cs.backgroundColor)) ops.push(clipped(clip, () => { x.fillStyle = cs.backgroundColor; shape(r, rad); x.fill(); }));
        const sides = ['Top', 'Right', 'Bottom', 'Left'].map((sd) => [cs[`border${sd}Style`] === 'none' ? 0 : parseFloat(cs[`border${sd}Width`]), cs[`border${sd}Color`]]);
        if (sides.every(([bw, col]) => bw > 0 && bw === sides[0][0] && col === sides[0][1])) {
            const bw = sides[0][0];
            ops.push(clipped(clip, () => {
                x.strokeStyle = sides[0][1];
                x.lineWidth = bw;
                shape({ left: r.left + bw / 2, top: r.top + bw / 2, width: r.width - bw, height: r.height - bw }, rad - bw / 2);
                x.stroke();
            }));
        } else {
            const [[t, tc], [rw, rc], [b, bc], [l, lc]] = sides;
            ops.push(clipped(clip, () => {
                if (t) { x.fillStyle = tc; x.fillRect(r.left, r.top, r.width, t); }
                if (rw) { x.fillStyle = rc; x.fillRect(r.right - rw, r.top, rw, r.height); }
                if (b) { x.fillStyle = bc; x.fillRect(r.left, r.bottom - b, r.width, b); }
                if (l) { x.fillStyle = lc; x.fillRect(r.left, r.top, l, r.height); }
            }));
        }
        if (el.tagName === 'IMG') { if (el.complete && el.naturalWidth) image(el, r, cs, clip); return; }
        if (el.tagName.toLowerCase() === 'svg') { icon(el, r, cs, clip); return; }
        const inner = cs.overflow !== 'visible' ? { r, rad } : clip;
        for (const n of el.childNodes) {
            if (n.nodeType === Node.TEXT_NODE) text(n, cs, inner);
            else if (n.nodeType === Node.ELEMENT_NODE) walk(n, inner);
        }
    }

    for (const el of roots) walk(el, null);
    for (const op of await Promise.all(ops)) op?.();

    const u = refs.screen.material.uniforms;
    u.uMap.value?.dispose();
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    u.uMap.value = t;
    u.uHasMap.value = 1;
    dirty = true;
}

// zoomE runs from 0 (the monitor's screen fills the viewport) to 1 (the whole room)
const zoom = { from: 1, to: 1, start: 0, dur: 1600, done: null };
let zoomE = 1;
const closePos = new THREE.Vector3(), closeLook = new THREE.Vector3(), roomPos = new THREE.Vector3(), look = new THREE.Vector3();

function zoomTo(to, delay = 0) {
    return new Promise((done) => {
        if (reduceMotion) { zoom.done = null; zoomE = to; dirty = true; done(); return; }
        Object.assign(zoom, { from: zoomE, to, start: performance.now() + delay, done });
        dirty = true;
    });
}

const interactive = () => zoomE === 1 && !zoom.done;

function fit() {
    const w = root.clientWidth, h = root.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    G.uRes.value.set(w * dpr, h * dpr);
    G.uPx.value = dpr;
    G.uScale.value = THREE.MathUtils.clamp(Math.min(w, h) / 760, 0.55, 1);
    camera.aspect = w / h;
    // the room seen corner-on is wider than it is tall
    const fv = THREE.MathUtils.degToRad(camera.fov);
    const fh = 2 * Math.atan(Math.tan(fv / 2) * camera.aspect);
    view.r = Math.max(4.1 / Math.sin(fv / 2), 5.8 / Math.sin(fh / 2)) * 0.82;
    camera.updateProjectionMatrix();
    dirty = true;
}

function place() {
    const r = view.r * view.zoom, cp = Math.cos(view.pitch);
    roomPos.set(target.x + r * cp * Math.sin(view.yaw), target.y + r * Math.sin(view.pitch), target.z + r * cp * Math.cos(view.yaw));
    // close up: straight in front of the screen, at the distance where the page fills the viewport
    refs.screen.updateWorldMatrix(true, false);
    refs.screen.getWorldPosition(closeLook);
    const aspect = SCREEN_W / SCREEN_H;
    const rectH = camera.aspect < aspect ? SCREEN_H : SCREEN_W / camera.aspect;
    closePos.copy(closeLook).add(new THREE.Vector3(0, 0, rectH / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))));
    camera.position.lerpVectors(closePos, roomPos, zoomE);
    look.lerpVectors(closeLook, target, zoomE);
    camera.lookAt(look);
    const near = THREE.MathUtils.clamp(camera.position.distanceTo(look) * 0.4, 0.05, 2);
    if (near !== camera.near) { camera.near = near; camera.updateProjectionMatrix(); }
}

function setHover(g, how) {
    if (hovered === g) return;
    if (hovered) hovered.userData.hi.value = 0;
    hovered = g;
    canvas.style.cursor = g ? 'pointer' : 'grab';
    if (g) {
        g.userData.hi.value = 1;
        const it = g.userData.item;
        const sub = it.action === 'night' ? (nightTo > 0.5 ? 'turn the lights back on' : 'turn the lights off') : it.sub;
        tag.innerHTML = '';
        const b = document.createElement('strong');
        b.textContent = it.label;
        tag.append(b);
        if (sub) { const s = document.createElement('span'); s.textContent = sub; tag.append(s); }
        if (how === 'touch') { const s = document.createElement('em'); s.textContent = 'tap again to open'; tag.append(s); }
        tag.hidden = false;
    } else tag.hidden = true;
    dirty = true;
}

function positionTag() {
    if (!hovered || tag.hidden) return;
    const box = new THREE.Box3().setFromObject(hovered);
    const p = new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2).project(camera);
    const x = (p.x * 0.5 + 0.5) * root.clientWidth, y = (-p.y * 0.5 + 0.5) * root.clientHeight;
    tag.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}

function hit(e) {
    const r = canvas.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    let g = ray.intersectObjects(scene.children, true)[0]?.object;
    while (g && !g.userData?.hi) g = g.parent;
    if (g?.userData.item) return g;
    // a hovered object lifts, so thin parts can slide out from under the pointer
    if (hovered && ray.ray.intersectsBox(new THREE.Box3().setFromObject(hovered))) return hovered;
    return null;
}

function activate(g) {
    const it = g.userData.item;
    if (it.action === 'night') {
        toggleNight();
        setHover(null);
        setHover(g);
    } else if (it.action === 'exit') {
        opts.onExit?.();
    } else if (it.external) {
        window.open(it.href, '_blank', 'noopener');
    } else {
        location.href = it.href;
    }
}

let nightTo = 0;
function toggleNight(force) {
    nightTo = force ?? (nightTo > 0.5 ? 0 : 1);
    dirty = true;
}

function bindInput() {
    const pts = new Map();
    let down = null, pinch = 0;
    canvas.addEventListener('pointerdown', (e) => {
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        down = { x: e.clientX, y: e.clientY, moved: false };
        try { canvas.setPointerCapture(e.pointerId); } catch {}
        if (pts.size === 2) {
            const [a, b] = [...pts.values()];
            pinch = Math.hypot(a.x - b.x, a.y - b.y);
        }
        view.vy = view.vp = 0;
    });
    canvas.addEventListener('pointermove', (e) => {
        const prev = pts.get(e.pointerId);
        if (!interactive()) return;
        if (!prev) {
            if (e.pointerType === 'mouse') setHover(hit(e), 'mouse');
            return;
        }
        const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) down.moved = true;
        if (pts.size === 2) {
            const [a, b] = [...pts.values()];
            const d = Math.hypot(a.x - b.x, a.y - b.y);
            if (pinch) view.zoom = THREE.MathUtils.clamp(view.zoom * (pinch / d), 0.55, 1.35);
            pinch = d;
        } else if (down?.moved) {
            view.vy = -dx * 0.005;
            view.vp = dy * 0.004;
            spin(view.vy, view.vp);
            canvas.style.cursor = 'grabbing';
        }
        dirty = true;
    });
    const up = (e) => {
        pts.delete(e.pointerId);
        if (pts.size < 2) pinch = 0;
        if (down && !down.moved && e.type === 'pointerup' && interactive()) {
            const g = hit(e);
            if (e.pointerType === 'mouse') { if (g) activate(g); } else if (g && armed === g) {
                activate(g);
            } else {
                armed = g;
                setHover(null);
                setHover(g, 'touch');
            }
        }
        down = null;
        canvas.style.cursor = hovered ? 'pointer' : 'grab';
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !pts.size) setHover(null); });
    canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        if (!interactive()) return;
        view.zoom = THREE.MathUtils.clamp(view.zoom * Math.exp(e.deltaY * 0.001), 0.55, 1.35);
        dirty = true;
    }, { passive: false });
}

function spin(dy, dp) {
    view.yaw = THREE.MathUtils.clamp(view.yaw + dy, 0.12, 1.45);
    view.pitch = THREE.MathUtils.clamp(view.pitch + dp, 0.18, 0.95);
}

let lastStep = -1, lastT = 0;
function loop(t) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min((t - lastT) / 1000, 0.05);
    lastT = t;
    const step = reduceMotion ? 0 : Math.floor(t / 1000 * 7);
    if (step !== lastStep) { lastStep = step; G.uStep.value = step % 97; dirty = true; }

    if (zoom.done) {
        const k = THREE.MathUtils.clamp((t - zoom.start) / zoom.dur, 0, 1);
        const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        zoomE = THREE.MathUtils.lerp(zoom.from, zoom.to, e);
        dirty = true;
        if (k === 1) { const done = zoom.done; zoom.done = null; done(); }
    }
    if (Math.abs(view.vy) + Math.abs(view.vp) > 0.0002) {
        view.vy *= 0.9; view.vp *= 0.9;
        spin(view.vy, view.vp);
        dirty = true;
    }
    if (Math.abs(G.uNight.value - nightTo) > 0.001) {
        G.uNight.value += (nightTo - G.uNight.value) * Math.min(dt * 5, 1);
        refs.glow.value = G.uNight.value;
        refs.skyPlane.material.uniforms.uMap.value = G.uNight.value > 0.5 ? refs.sky.night : refs.sky.day;
        root.classList.toggle('room-night', nightTo > 0.5);
        dirty = true;
    }
    for (const g of groups) {
        const goal = g === hovered ? 1 : 0;
        if (Math.abs(g.userData.t - goal) > 0.001) {
            g.userData.t += (goal - g.userData.t) * Math.min(dt * 12, 1);
            g.position.copy(g.userData.base).addScaledVector(g.userData.lift, g.userData.t);
            g.userData.anim?.(g.userData.t);
            dirty = true;
        }
    }
    if (!reduceMotion) { refs.platter.rotation.y -= dt * 3.4; dirty = true; }

    if (!dirty) return;
    dirty = false;
    place();
    renderer.render(scene, camera);
    positionTag();
}

function buildNav(container) {
    const nav = container.querySelector('.room-nav');
    nav.innerHTML = '';
    for (const g of groups) {
        const it = g.userData.item;
        const li = document.createElement('li');
        const el = document.createElement(it.href ? 'a' : 'button');
        if (it.href) { el.href = it.href; if (it.external) { el.target = '_blank'; el.rel = 'noopener'; } } else el.type = 'button';
        el.textContent = it.sub ? `${it.label}: ${it.sub}` : it.label;
        el.addEventListener('focus', () => setHover(g, 'key'));
        el.addEventListener('blur', () => setHover(null));
        if (!it.href) el.addEventListener('click', () => activate(g));
        li.append(el);
        nav.append(li);
    }
}

export async function open(container, data, options = {}) {
    opts = options;
    if (!renderer) {
        root = container;
        canvas = container.querySelector('canvas');
        tag = container.querySelector('.room-tag');
        try {
            renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
        } catch {
            throw new Error('webgl');
        }
        renderer.setClearColor(new THREE.Color(C.paper), 0);
        renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
        scene = new THREE.Scene();
        camera = new THREE.PerspectiveCamera(30, 1, 2, 60);
        await Promise.race([document.fonts.load(`700 40px Caveat`), new Promise((r) => setTimeout(r, 2500))]);
        refs = buildRoom(data);
        buildNav(container);
        bindInput();
        new ResizeObserver(fit).observe(container);
        addEventListener('keydown', (e) => {
            if (!running) return;
            if (e.key === 'Escape') opts.onExit?.();
            const k = { ArrowLeft: [-0.08, 0], ArrowRight: [0.08, 0], ArrowUp: [0, 0.06], ArrowDown: [0, -0.06] }[e.key];
            if (k && interactive() && !/input|textarea/i.test(document.activeElement?.tagName)) { spin(...k); dirty = true; }
        });
        if (matchMedia('(prefers-color-scheme: dark)').matches) {
            nightTo = 1; G.uNight.value = 1; refs.glow.value = 1;
            refs.skyPlane.material.uniforms.uMap.value = refs.sky.night;
            root.classList.add('room-night');
        }
    }
    Object.assign(view, { yaw: 0.72, pitch: 0.5, zoom: 1, vy: 0, vp: 0 });
    fit();
    await snapshot(opts.page);
    zoom.done = null;
    zoomE = 0;
    running = true;
    place();
    renderer.render(scene, camera);
    dirty = false;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
}

// call once the room is visible: the camera pulls back from the monitor
export async function zoomOut() {
    await zoomTo(1, 200);
    root.classList.add('room-open');
}

// the camera flies back into the monitor; resolves when the screen fills the viewport again
export async function close() {
    setHover(null);
    armed = null;
    root.classList.remove('room-open');
    await snapshot(opts.page);
    await zoomTo(0);
    running = false;
    cancelAnimationFrame(raf);
}
