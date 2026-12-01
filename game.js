// PORTAL BREACH — version WebXR (Three.js). Tout le jeu tient dans ce fichier.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// ============================================================ CONSTANTES
// Numéro de version affiché sur la page d'accueil, dans le casque et sur PC/téléphone
const VERSION = 'v27';
const CHANGES = [
  ['v27', 'Téléphone : boutons réorganisés (gros bouton TIR rond en bas à droite), arme plus proche en paysage'],
  ['v26', 'Jeu aux mains par gestes : poing = tir, taper dans les mains = arme suivante, main libre fermée = grenade (garder = viser), ferme-ouvre-ferme = fumigène, main ouverte = bouclier, pouce levé = portail · mains lissées · optimisations'],
  ['v25', 'Calibrage du corps (taille, bras, couleur des chaussures) · vrai suivi des pieds si le casque donne la caméra ou la profondeur · frapper la grenade du pied (foot !) · optimisations · meubles : lueur orange plus forte, petit trait vert = présent, rouge = retiré · anti-triche moins sévère'],
  ['v24', 'Ton propre bouclier est visible : couleur selon l\'énergie (bleu → rouge), clignote quand il est presque vide, flash quand il bloque une balle'],
  ['v23', 'Tuto dans une salle d\'entraînement à part, puis vraie partie · main sur la manette réglable (MAIN SUR MANETTE) · doigts qui bougent avec gâchette, grip, boutons et joystick'],
  ['v22', 'Bouton ← MENU : au poignet en casque (viser ou toucher + gâchette), en haut à gauche sur PC/téléphone, et dans les menus de la pièce'],
  ['v21', 'Tutoriel (manettes puis mains, étapes à passer) · coup de pied dans les grenades · coudes qui suivent le poignet · nouveaux pas des pieds · main autour de la manette'],
  ['v20', 'Corps entier : bras, jambes, pieds (réels sur Meta si dispo, estimés sinon) · mains visibles même avec les manettes · point devant la manette supprimé'],
  ['v19', 'Manettes prioritaires : les mains se coupent dès qu\'une manette est active · réglage (position + rotation) des mains'],
  ['v18', 'Main entière affichée (doigts) · position = paume, direction = poignet : ouvrir/fermer la main ne bouge plus la visée'],
  ['v17', 'Diagnostic complet des mains · position par articulations / grip · option « forcer le suivi des mains » et mode VR'],
  ['v16', 'Mains suivies dans l\'espace (comme les manettes) · laser et lueur sur chaque main'],
  ['v15', 'Mains : prise en charge du pincement « select » du casque · diagnostic des entrées'],
  ['v14', 'Numéro de version visible partout'],
  ['v13', 'Meubles qui réapparaissent · lueur orange · DÉPLACER TOUT · ENREGISTRER · jeu avec les mains'],
  ['v12', 'Point orange de fermeture plus petit'],
  ['v11', 'PC et téléphone · barre de visée des grenades'],
  ['v10', 'Déplacer et tourner un meuble'],
];
const PW = 2.2, PH = 2.3, RX = PW / 2, RY = PH / 2;       // portail elliptique, base au sol
const MAXHP = 100, PREP = 25, COMBAT = 100, ROUNDEND = 6, WIN_ROUNDS = 4;
const NADE_DT = 1 / 240;
const SEAL_TIME = 6, SURGE_AT = 50, SURGE_TIME = 5;
const SIDE_SIGN = s => (s === 0 ? -1 : 1);                 // côté 0 (hôte) : z<0 · côté 1 : z>0
const COL = { a: 0x3fe0ff, b: 0xff3d9a, amb: 0xffc23d, danger: 0xff4455 };
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const now = () => performance.now() / 1000;
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const insideAperture = (x, y, shrink = 0) => { const dx = x / (RX - shrink), dy = (y - RY) / (RY - shrink); return dx * dx + dy * dy <= 1; };

const WEAPONS = {
  pistol:  { name: 'Pistolet VX-9', dmg: 22, head: 2, rate: 5, auto: false, pellets: 1, spread: 0.8, range: 60, mag: 12, reserve: 5, shells: false, pump: false, recoil: 6, hap: [0.5, 40], color: 0x66ccff, sfx: 'pistol' },
  rifle:   { name: 'AR-Nova', dmg: 16, head: 2, rate: 10, auto: true, pellets: 1, spread: 1.4, range: 60, mag: 30, reserve: 4, shells: false, pump: false, recoil: 2.5, hap: [0.35, 30], color: 0xffb040, sfx: 'rifle' },
  sniper:  { name: 'Lancet', dmg: 75, head: 2.5, rate: 0.9, auto: false, pellets: 1, spread: 0.05, range: 120, mag: 5, reserve: 3, shells: false, pump: false, recoil: 12, hap: [1, 110], color: 0x40ffa0, sfx: 'sniper' },
  shotgun: { name: 'Breacher', dmg: 11, head: 2, rate: 1.4, auto: false, pellets: 8, spread: 5.5, range: 25, mag: 6, reserve: 18, shells: true, pump: true, recoil: 14, hap: [1, 90], color: 0xff6040, sfx: 'shotgun' },
};
const GADGETS = ['frag', 'smoke', 'medkit', 'barricade'];

// ============================================================ ÉTAT GLOBAL
const UI = {
  landing: document.getElementById('landing'), overlay: document.getElementById('overlay'),
  ovT: document.getElementById('ovT'), ovP: document.getElementById('ovP'), ovB: document.getElementById('ovB'),
};
const prefs = {
  get(k, d) { try { const v = localStorage.getItem('pb_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('pb_' + k, JSON.stringify(v)); } catch { } },
};
let difficulty = prefs.get('diff', 1);
const G = {
  mode: null, isHost: true, side: 0, xr: false, ar: false, desktop: false,
  phase: 'setup', layouts: [null, null], players: [null, null], round: 0, scores: [0, 0],
  phaseEnd: 0, portalOpen: false, reopenAt: 0, surgeDone: false, sealUsed: [false, false],
  lastWinner: -1, lastReason: '', grenades: [], barricades: [], nextId: 1, net: null, bot: null,
};

// ============================================================ AUDIO SYNTHÉTISÉ
const Audio = (() => {
  let ctx = null, master = null;
  const buffers = {};
  function init() {
    if (ctx) return; ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.8; master.connect(ctx.destination);
    const R = ctx.sampleRate;
    const make = (len, f) => { const b = ctx.createBuffer(1, Math.ceil(len * R), R); const d = b.getChannelData(0); let st = { lp: 0 }; for (let i = 0; i < d.length; i++) d[i] = clamp(f(i / R, st), -1, 1); return b; };
    const N = () => Math.random() * 2 - 1;
    const shot = (len, dec, lp, hz, g) => make(len, (t, s) => { s.lp += (N() - s.lp) * lp; return (s.lp * Math.exp(-t * dec) * 1.4 + Math.sin(2 * Math.PI * hz * t * (1 - t * 2)) * Math.exp(-t * dec * 0.6) * 0.8 + (t < 0.004 ? N() * 0.6 : 0)) * g; });
    const click = (f, len) => make(len, t => (Math.sin(2 * Math.PI * f * t) * 0.5 + N() * 0.5) * Math.exp(-t * 90) * 0.8);
    const tone = (f0, f1, len, v = 0.4) => make(len, t => { const k = t / len, f = lerp(f0, f1, k); return (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t)) * Math.min(1, t * 80) * (1 - k) * v; });
    Object.assign(buffers, {
      pistol: shot(0.35, 22, 0.55, 140, 0.9), rifle: shot(0.4, 18, 0.6, 110, 1), sniper: shot(1.1, 6, 0.7, 70, 1), shotgun: shot(0.7, 9, 0.35, 60, 1),
      empty: click(2200, 0.08), magout: click(900, 0.15), magin: click(1300, 0.12), rack: click(700, 0.2), pump: click(450, 0.25), shell: click(1600, 0.1),
      boom: make(2, (t, s) => { s.lp += (N() - s.lp) * 0.08; return s.lp * 3 * Math.exp(-t * 2.2) + Math.sin(2 * Math.PI * 45 * t) * Math.exp(-t * 3) * 0.7; }),
      smoke: make(2.2, (t, s) => { s.lp += (N() - s.lp) * 0.3; return s.lp * 0.4 * Math.min(1, t * 10) * Math.exp(-t * 1.2); }),
      open: tone(80, 520, 1.3, 0.5), close: tone(520, 60, 1.1, 0.5), hover: tone(1400, 1600, 0.05, 0.12), click: tone(900, 1800, 0.09, 0.3),
      hit: tone(2400, 1900, 0.07, 0.35), hurt: tone(220, 90, 0.3, 0.5), heal: tone(400, 900, 0.6, 0.3), shield: tone(300, 300, 0.2, 0.2),
      place: tone(200, 700, 0.25, 0.4), round: tone(440, 880, 0.6, 0.4), win: tone(520, 1040, 1.2, 0.4), lose: tone(400, 150, 1.2, 0.4), warn: tone(880, 880, 0.15, 0.3),
    });
  }
  function play(name, pos, vol = 1) {
    if (!ctx || !buffers[name]) return;
    const src = ctx.createBufferSource(); src.buffer = buffers[name]; src.playbackRate.value = 1 + (Math.random() - 0.5) * 0.08;
    const g = ctx.createGain(); let v = vol;
    if (pos && World.head) { const d = pos.distanceTo(World.head); v *= clamp(1.2 / (0.6 + d * 0.35), 0.05, 1); }
    g.gain.value = v; src.connect(g); g.connect(master); src.start();
  }
  return { init, play, resume: () => ctx && ctx.resume() };
})();

// ============================================================ GÉOMÉTRIE 2D
const Geo = {
  bounds(p) { let a = [Infinity, Infinity], b = [-Infinity, -Infinity]; for (const [x, z] of p) { a[0] = Math.min(a[0], x); a[1] = Math.min(a[1], z); b[0] = Math.max(b[0], x); b[1] = Math.max(b[1], z); } return { x0: a[0], z0: a[1], x1: b[0], z1: b[1], cx: (a[0] + b[0]) / 2, cz: (a[1] + b[1]) / 2, w: b[0] - a[0], d: b[1] - a[1] }; },
  inside(pt, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > pt[1]) !== (zj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - zi) / (zj - zi) + xi) c = !c; } return c; },
  sdist(pt, poly) { if (poly.length < 3) return -99; let best = Infinity; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; const abx = b[0] - a[0], abz = b[1] - a[1]; const t = clamp(((pt[0] - a[0]) * abx + (pt[1] - a[1]) * abz) / Math.max(1e-6, abx * abx + abz * abz), 0, 1); best = Math.min(best, Math.hypot(pt[0] - a[0] - abx * t, pt[1] - a[1] - abz * t)); } return Geo.inside(pt, poly) ? best : -best; },
  clipZ(poly, sign) { // garde z*sign >= 0
    const out = []; const ix = (a, b) => { const t = a[1] / (a[1] - b[1]); return [lerp(a[0], b[0], t), 0]; };
    for (let i = 0; i < poly.length; i++) { const c = poly[i], p = poly[(i + poly.length - 1) % poly.length]; const ci = c[1] * sign >= 0, pi = p[1] * sign >= 0; if (ci) { if (!pi) out.push(ix(p, c)); out.push(c); } else if (pi) out.push(ix(p, c)); }
    return out;
  },
  walls(poly, h) { const w = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; if (Math.abs(a[1]) < 0.6 && Math.abs(b[1]) < 0.6 && Math.abs(a[1] - b[1]) < 0.3) continue; if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.1) w.push([a[0], a[1], b[0], b[1], h]); } return w; },
};

// Arène IA générée (déterministe), dans l'espace arène, côté 1
function genArena(seed) {
  const R = rng(seed), r = (a, b) => a + R() * (b - a);
  const W = 7, D = 7.5, hw = W / 2;
  const L = { floor: [[-hw, 0], [-hw, D], [hw, D], [hw, 0]], ceiling: 3.2, stylized: true, obs: [] };
  L.walls = Geo.walls(L.floor, L.ceiling);
  const shapes = ['box', 'tri', 'col', 'hex', 'bar', 'box', 'hex', 'bar'];
  for (const rowZ of [1.8, 3.3, 4.8, 6.2]) {
    const n = 2 + Math.floor(R() * 2);
    for (let i = 0; i < n; i++) for (let k = 0; k < 12; k++) {
      const shape = shapes[Math.floor(R() * shapes.length)]; let w, h, d, yaw = r(-0.4, 0.4);
      if (shape === 'box') { w = r(0.7, 1.2); h = r(0.9, 1.3); d = r(0.7, 1); }
      else if (shape === 'tri') { w = d = r(1, 1.4); h = r(1, 1.4); }
      else if (shape === 'col') { w = d = r(0.45, 0.65); h = 3.2; }
      else if (shape === 'hex') { w = d = r(0.9, 1.3); h = r(1, 1.5); }
      else { w = r(1.4, 2); h = r(1, 1.2); d = 0.25; yaw = r(-0.15, 0.15); }
      const o = { shape, x: r(-hw + 0.8, hw - 0.8), z: rowZ + r(-0.4, 0.4), w, h, d, yaw };
      if (L.obs.some(p => Math.hypot(p.x - o.x, p.z - o.z) < (Math.max(p.w, p.d) + Math.max(o.w, o.d)) / 2 + 0.9)) continue;
      L.obs.push(o); break;
    }
  }
  for (const s of [-1, 1]) L.obs.push({ shape: 'plat', x: s * (hw - 1.3), z: D - 0.9, w: r(1.6, 2.4), h: 0.3, d: r(1, 1.4), yaw: 0 });
  return L;
}

// Conversion pièce (espace local de session) → espace arène pour un côté donné
function portalTransform(portal, side) {
  // portal : {x, z, dx, dz} position au sol + direction vers l'intérieur de la pièce
  const a = Math.atan2(portal.dx, portal.dz), b = SIDE_SIGN(side) > 0 ? 0 : Math.PI;
  return { theta: b - a, px: portal.x, pz: portal.z };
}
const toArenaXZ = (T, x, z) => { const X = x - T.px, Z = z - T.pz, c = Math.cos(T.theta), s = Math.sin(T.theta); return [X * c + Z * s, -X * s + Z * c]; };
function layoutToArena(local, side) {
  const T = portalTransform(local.portal, side), sign = SIDE_SIGN(side);
  const floor = Geo.clipZ(local.floor.map(([x, z]) => toArenaXZ(T, x, z)), sign);
  const obs = local.obs.map(o => { const [x, z] = toArenaXZ(T, o.x, o.z); return o.pts ? { ...o, x, z, pts: o.pts.map(([a, b]) => toArenaXZ(T, a, b)) } : { ...o, x, z, yaw: o.yaw + T.theta }; }).filter(o => o.z * sign > 0.05 && !(Math.abs(o.z) - Math.max(o.w, o.d || o.w) / 2 < 0.4 && Math.abs(o.x) - Math.max(o.w, o.d || o.w) / 2 < RX));
  return { floor, walls: Geo.walls(floor, local.ceiling || 2.5), obs, ceiling: local.ceiling || 2.5, stylized: false };
}
// Stockage : relatif au portail (le joueur replace le portail à chaque session, les meubles suivent)
function toRelative(local) { const T = portalTransform(local.portal, 1); return { floor: local.floor.map(([x, z]) => toArenaXZ(T, x, z)), obs: local.obs.map(o => { const [x, z] = toArenaXZ(T, o.x, o.z); return o.pts ? { ...o, x, z, pts: o.pts.map(([a, b]) => toArenaXZ(T, a, b)) } : { ...o, x, z, yaw: o.yaw + T.theta }; }), ceiling: local.ceiling }; }
function fromRelative(rel, portal) {
  const T = portalTransform(portal, 1), c = Math.cos(-T.theta), s = Math.sin(-T.theta);
  const back = (x, z) => [x * c + z * s + T.px, -x * s + z * c + T.pz];
  return { floor: rel.floor.map(([x, z]) => back(x, z)), obs: rel.obs.map(o => { const [x, z] = back(o.x, o.z); return o.pts ? { ...o, x, z, pts: o.pts.map(([a, b]) => back(a, b)) } : { ...o, x, z, yaw: o.yaw - T.theta }; }), ceiling: rel.ceiling || 2.5, portal };
}

// ============================================================ RENDU
const World = {};
{
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: true });
  r.setPixelRatio(Math.min(2, devicePixelRatio)); r.setSize(innerWidth, innerHeight);
  r.xr.enabled = true; r.outputColorSpace = THREE.SRGBColorSpace;
  r.domElement.id = 'desk'; r.domElement.style.display = 'none'; document.body.appendChild(r.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.03, 100);
  camera.position.set(0, 1.65, 0);
  const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0x9fbfff, 0x201828, 0.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.2); sun.position.set(2, 4, 1); scene.add(sun);
  const arena = new THREE.Group(); arena.matrixAutoUpdate = true; scene.add(arena);
  Object.assign(World, { renderer: r, scene, camera, arena, head: V3(0, 1.65, 0), headQ: new THREE.Quaternion(), floorY: 0 });
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); r.setSize(innerWidth, innerHeight); });
}

// Matériaux : le côté "distant" n'est dessiné que dans l'ouverture du portail (stencil = 1)
function remote(m, on = true) {
  if (m._remote === on) return m; m._remote = on;
  m.stencilWrite = on; m.stencilRef = 1; m.stencilFunc = on ? THREE.EqualStencilFunc : THREE.AlwaysStencilFunc;
  m.stencilFail = m.stencilZFail = m.stencilZPass = THREE.KeepStencilOp; m.needsUpdate = true; return m;
}
const M = {
  metal: (c = 0x6b7486) => new THREE.MeshStandardMaterial({ color: c, metalness: 0.9, roughness: 0.32 }),
  dark: () => new THREE.MeshStandardMaterial({ color: 0x1a1d26, metalness: 0.7, roughness: 0.45 }),
  glow: c => new THREE.MeshBasicMaterial({ color: c }),
  add: (c, o = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  occluder: () => new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true }),
  holo: c => new THREE.ShaderMaterial({
    uniforms: { c: { value: new THREE.Color(c) }, t: World.time },
    vertexShader: `varying vec2 vUv; varying vec3 vW; varying vec3 vN; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 c; uniform float t; varying vec2 vUv; varying vec3 vW; varying vec3 vN;
      void main(){ vec2 e=min(vUv,1.-vUv); float edge=1.-smoothstep(0.,0.03,min(e.x,e.y)); vec3 v=normalize(cameraPosition-vW);
      float fr=pow(1.-abs(dot(v,vN)),2.); float scan=.85+.15*sin(vW.y*90.-t*6.);
      gl_FragColor=vec4(c*(.25*scan+edge*1.6+fr*.6), clamp(.28*scan+edge+fr*.3,0.,1.)); }`,
    transparent: true, depthWrite: true,
  }),
};
World.time = { value: 0 };

function mesh(geo, mat, parent, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (parent) parent.add(m); return m; }
function prismGeo(sides, r, h, rot = 0) { const g = new THREE.CylinderGeometry(r, r, h, sides, 1); g.rotateY(rot); g.translate(0, h / 2, 0); return g; }
function markRemote(obj, on = true) { obj.traverse(o => { if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => remote(m, on)); o.renderOrder = on ? 2 : 0; } }); }

// ---------- Portail
function buildPortal(side, tint) {
  const g = new THREE.Group(); if (side === 1) g.rotation.y = Math.PI; // la face avant regarde vers le joueur local
  const c = new THREE.Group(); c.position.y = RY; g.add(c);
  const ring = (rx, ry, tube, mat, z = 0) => { const m = mesh(new THREE.TorusGeometry(1, tube, 12, 96), mat, c, 0, 0, z); m.scale.set(rx, ry, 1); return m; };
  ring(RX + 0.08, RY + 0.08, 0.075, M.metal(0x7d879c));
  ring(RX + 0.2, RY + 0.2, 0.03, M.dark(), 0.02);
  const energyMat = new THREE.ShaderMaterial({
    uniforms: { t: World.time, open: { value: 0 }, ca: { value: new THREE.Color(0x3a7dff) }, cb: { value: new THREE.Color(0xd040ff) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float t,open; uniform vec3 ca,cb; varying vec2 vUv;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
      void main(){ float a=vUv.x*80.-t*4.; float k=n(vec2(a,vUv.y*6.+t)); float arc=pow(max(0.,n(vec2(vUv.x*200.+t*12.,t*3.))*1.6-.6),3.)*3.;
        gl_FragColor=vec4(mix(ca,cb,k)*(.6+k+arc)*(.5+.8*open),1.); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  ring(RX - 0.02, RY - 0.02, 0.045, energyMat, -0.05);
  // Plaques blindées et lumières
  for (let i = 0; i < 10; i++) {
    const a = (i + 0.5) / 10 * Math.PI * 2, x = Math.cos(a) * (RX + 0.24), y = Math.sin(a) * (RY + 0.24); if (y < -RY + 0.3) continue;
    const p = mesh(new THREE.BoxGeometry(0.42, 0.16, 0.26), M.metal(0x5d6678), c, x, y, -0.02); p.rotation.z = Math.atan2(y / (RY * RY), x / (RX * RX)) + Math.PI / 2;
    mesh(new THREE.BoxGeometry(0.28, 0.025, 0.02), M.glow(tint), p, 0, 0, -0.14);
  }
  mesh(new THREE.BoxGeometry(0.7, 0.22, 0.34), M.dark(), c, 0, RY + 0.32, 0);
  mesh(new THREE.BoxGeometry(0.5, 0.06, 0.02), M.glow(COL.amb), c, 0, RY + 0.32, -0.18);
  // Masque stencil : marque l'ouverture
  const disc = new THREE.CircleGeometry(1, 72);
  const mask = mesh(disc, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp }), c);
  mask.scale.set(RX, RY, 1); mask.renderOrder = -5;
  // Membrane tourbillonnante + volet hexagonal
  const memMat = new THREE.ShaderMaterial({
    uniforms: { t: World.time, open: energyMat.uniforms.open },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float t,open; varying vec2 vUv;
      void main(){ vec2 c=vUv*2.-1.; float r=length(c), a=atan(c.y,c.x);
        float sw=.5+.5*sin(a*3.+r*10.-t*2.); float rim=smoothstep(.55,1.,r);
        vec2 p=c*6.; vec2 q=vec2(p.x*1.1547,p.y+p.x*.57735); vec2 f=fract(q); float hx=min(min(f.x,f.y),min(1.-f.x,1.-f.y));
        float closed=step(r,(1.-open)*1.05);
        vec3 col=mix(vec3(.25,.45,1.),vec3(.9,.3,1.),sw);
        float al=(rim*.8+sw*.08)*open;
        vec3 shut=vec3(.04,.05,.1)+vec3(.3,.5,1.)*smoothstep(.06,0.,hx)*.7;
        if(closed>.5){ gl_FragColor=vec4(shut,1.); } else { gl_FragColor=vec4(col*al*1.5,al); } }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const mem = mesh(disc, memMat, c, 0, 0, -0.01); mem.scale.set(RX, RY, 1); mem.renderOrder = 10;
  // Univers derrière le portail (visible seulement à travers)
  const bd = mesh(new THREE.SphereGeometry(40, 32, 16), new THREE.ShaderMaterial({
    uniforms: {}, side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 d; void main(){ vec3 c=mix(vec3(.08,.02,.12),vec3(.02,.03,.09),d.y*.5+.5); vec2 s=vec2(atan(d.x,d.z),asin(d.y))*12.; vec2 g=abs(fract(s)-.5); c+=vec3(.2,.5,1.)*smoothstep(.46,.5,max(g.x,g.y))*.25*(1.-abs(d.y)); gl_FragColor=vec4(c,1.); }`,
  }), g); remote(bd.material); bd.renderOrder = 5;
  // Zone de danger au sol
  const hz = mesh(new THREE.PlaneGeometry(PW + 0.4, 0.8), M.add(COL.danger, 0.22), g, 0, 0.005, -0.4); hz.rotation.x = -Math.PI / 2;
  g.userData = { energyMat, closed: 1 };
  return g;
}

// ---------- Pièces
function obstacleGeo(o) {
  if (o.pts) { const sh = new THREE.Shape(o.pts.map(([x, z]) => new THREE.Vector2(x - o.x, -(z - o.z)))); const g = new THREE.ExtrudeGeometry(sh, { depth: o.h, bevelEnabled: false }); g.rotateX(-Math.PI / 2); return g; }
  if (o.shape === 'col') return prismGeo(16, o.w / 2, o.h);
  if (o.shape === 'tri') return prismGeo(3, o.w / 2, o.h, Math.PI / 2);
  if (o.shape === 'hex') return prismGeo(6, o.w / 2, o.h, Math.PI / 6);
  const g = new THREE.BoxGeometry(o.w, o.h, o.d); g.translate(0, o.h / 2, 0); return g;
}
function buildRoom(L, side, isLocal, arAvailable, gone = []) {
  const g = new THREE.Group(), tint = side === 0 ? COL.a : COL.b, b = Geo.bounds(L.floor);
  const vis = !isLocal || !arAvailable || L.tuto; // en VR (sans passthrough) on dessine aussi sa propre pièce
  if (vis) {
    const f = mesh(new THREE.PlaneGeometry(b.w, b.d), L.stylized ? M.dark() : M.holo(tint), g, b.cx, 0.003, b.cz); f.rotation.x = -Math.PI / 2;
    if (L.stylized) { const grid = new THREE.GridHelper(Math.max(b.w, b.d), Math.round(Math.max(b.w, b.d)), 0x3a2a70, 0x241a48); grid.position.set(b.cx, 0.006, b.cz); g.add(grid); }
    for (const [ax, az, bx, bz, h] of L.walls) {
      const len = Math.hypot(bx - ax, bz - az);
      const w = mesh(L.stylized ? new THREE.BoxGeometry(len, h, 0.1) : new THREE.PlaneGeometry(len, h), L.stylized ? M.metal(0x3b4152) : M.holo(tint), g, (ax + bx) / 2, h / 2, (az + bz) / 2);
      w.rotation.y = Math.atan2(-(bz - az), bx - ax);
      if (!L.stylized) w.material.side = THREE.DoubleSide, w.material.uniforms.c.value.multiplyScalar(0.35);
    }
  }
  for (const o of L.obs) {
    const geo = obstacleGeo(o); let m;
    if (isLocal && arAvailable && !L.tuto) { m = mesh(geo, M.occluder(), g); m.renderOrder = -10; furnGlow(m, geo, o, 0xff8a20, 0x40ff80); }
    else if (L.stylized) {
      m = mesh(geo, o.shape === 'plat' ? M.dark() : M.metal(), g);
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: tint })); m.add(e);
    } else m = mesh(geo, M.holo(tint), g);
    m.position.set(o.x, 0, o.z); m.rotation.y = o.yaw;
  }
  // meubles retirés (traversés ou en trop) : contour rouge, plus de masque → on voit à travers
  if (isLocal) for (const o of gone) { const geo = obstacleGeo(o), m = new THREE.Group(); g.add(m); m.position.set(o.x, 0, o.z); m.rotation.y = o.yaw || 0; furnGlow(m, geo, o, 0xff3040, 0xff3040, true); }
  if (L.stylized) for (const [x, c] of [[b.x0 + b.w * 0.25, 0x33bbff], [b.x1 - b.w * 0.25, 0xff40cc]]) { const l = new THREE.PointLight(c, 6, 8); l.position.set(x, L.ceiling - 0.3, b.cz); g.add(l); }
  if (!isLocal) markRemote(g);
  return g;
}

// Lueur des meubles réels : arêtes orange bien visibles, voile orange léger, trait vert au sol (rouge si le meuble est retiré)
function furnGlow(m, geo, o, edge, foot, gone = false) {
  const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: edge, transparent: true, opacity: gone ? 0.55 : 0.85, depthWrite: false })); e.renderOrder = 3; m.add(e);
  const veil = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: edge, transparent: true, opacity: gone ? 0.05 : 0.09, blending: THREE.AdditiveBlending, depthWrite: false })); veil.renderOrder = 3; m.add(veil);
  // contour au sol (légèrement plus grand que le meuble)
  const pts = o.pts ? o.pts.map(([x, z]) => { const dx = x - o.x, dz = z - o.z, c = Math.cos(-(o.yaw || 0)), s = Math.sin(-(o.yaw || 0)); return [dx * c + dz * s, -dx * s + dz * c]; })
    : o.shape === 'col' ? [...Array(24)].map((_, i) => [Math.cos(i / 24 * 6.283) * o.w / 2, Math.sin(i / 24 * 6.283) * o.w / 2]) : [[-o.w / 2, -(o.d || o.w) / 2], [o.w / 2, -(o.d || o.w) / 2], [o.w / 2, (o.d || o.w) / 2], [-o.w / 2, (o.d || o.w) / 2]];
  const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts.map(([x, z]) => V3(x * 1.04, 0.012, z * 1.04))), new THREE.LineBasicMaterial({ color: foot, transparent: true, opacity: 0.7, depthWrite: false }));
  ring.renderOrder = 3; m.add(ring);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), new THREE.MeshBasicMaterial({ color: foot, transparent: true, opacity: 0.9, depthWrite: false })); dot.position.y = o.h + 0.03; dot.renderOrder = 3; m.add(dot);
  if (o.pts) dot.position.x = 0;
}

// ---------- Armes et équipements (modèles procéduraux, canon vers -Z comme les manettes WebXR)
function buildItem(id, tint = 0x3fe0ff) {
  const g = new THREE.Group(), body = M.metal(), dark = M.dark(), glow = M.glow(tint), P = {};
  const box = (w, h, d, x, y, z, m = body) => mesh(new THREE.BoxGeometry(w, h, d), m, g, x, y, -z);
  const tube = (r, len, x, y, z, m = dark, s = 12) => { const t = mesh(new THREE.CylinderGeometry(r, r, len, s), m, g, x, y, -z); t.rotation.x = Math.PI / 2; return t; };
  const pt = (n, x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, -z); g.add(o); P[n] = o; };
  if (id === 'pistol') { box(0.034, 0.038, 0.19, 0, 0.03, 0.06); box(0.03, 0.11, 0.045, 0, -0.045, -0.01, dark).rotation.x = 0.26; box(0.036, 0.006, 0.12, 0, 0.03, 0.07, glow); P.mag = box(0.024, 0.09, 0.035, 0, -0.05, -0.012, dark); pt('muzzle', 0, 0.03, 0.16); pt('well', 0, -0.1, -0.02); pt('rack', 0, 0.04, -0.03); }
  else if (id === 'rifle') { box(0.045, 0.07, 0.34, 0, 0.02, 0.1); tube(0.028, 0.2, 0, 0.02, 0.37, dark, 6); tube(0.01, 0.12, 0, 0.02, 0.53); box(0.04, 0.08, 0.2, 0, -0.005, -0.15, dark); box(0.047, 0.008, 0.22, 0, 0.035, 0.1, glow); box(0.03, 0.03, 0.06, 0, 0.075, 0.05, dark); P.mag = box(0.028, 0.13, 0.05, 0, -0.07, 0.09, dark); pt('muzzle', 0, 0.02, 0.6); pt('well', 0, -0.06, 0.08); pt('rack', 0.03, 0.04, 0); }
  else if (id === 'sniper') { box(0.045, 0.065, 0.36, 0, 0.02, 0.08); tube(0.013, 0.5, 0, 0.025, 0.51); tube(0.022, 0.24, 0, 0.085, 0.08); mesh(new THREE.CircleGeometry(0.02, 16), glow, g, 0, 0.085, -0.2); box(0.04, 0.09, 0.26, 0, -0.01, -0.2, dark); P.mag = box(0.03, 0.07, 0.06, 0, -0.035, 0.07, dark); pt('muzzle', 0, 0.025, 0.8); pt('well', 0, -0.05, 0.07); pt('rack', 0.04, 0.04, -0.02); }
  else if (id === 'shotgun') { box(0.05, 0.075, 0.28, 0, 0.02, 0.06); tube(0.016, 0.4, 0, 0.035, 0.4); tube(0.014, 0.36, 0, 0, 0.38); box(0.045, 0.09, 0.22, 0, -0.005, -0.17, dark); P.pump = tube(0.026, 0.13, 0, 0, 0.3, body, 6); box(0.054, 0.006, 0.1, 0, 0.03, 0.3, glow); pt('muzzle', 0, 0.035, 0.6); pt('well', 0, -0.03, 0.08); pt('rack', 0, 0, 0.3); }
  else if (id === 'frag' || id === 'smoke') { mesh(prismGeo(6, 0.035, 0.09), body, g, 0, -0.045, -0.04); mesh(prismGeo(12, 0.037, 0.015), M.glow(id === 'frag' ? 0xff8030 : 0x60c0ff), g, 0, 0, -0.04); }
  else if (id === 'medkit') { box(0.12, 0.08, 0.05, 0, 0, 0.05); box(0.06, 0.016, 0.052, 0, 0, 0.05, M.glow(0x40ff90)); box(0.016, 0.06, 0.052, 0, 0, 0.05, M.glow(0x40ff90)); }
  else if (id === 'barricade') { tube(0.03, 0.12, 0, 0, 0.06, body, 6); mesh(new THREE.CircleGeometry(0.02, 6), glow, g, 0, 0, -0.125); }
  if (!P.muzzle) pt('muzzle', 0, 0.03, 0.3); if (!P.well) pt('well', 0, -0.08, 0); if (!P.rack) pt('rack', 0, 0.04, -0.03);
  g.userData.P = P; return g;
}

// ---------- Avatar adverse
function buildAvatar(side, isBot) {
  const tint = isBot ? 0xffaa20 : side === 0 ? COL.a : COL.b, g = new THREE.Group();
  const head = new THREE.Group(), torso = new THREE.Group(), lh = new THREE.Group(), rh = new THREE.Group();
  g.add(head, torso, lh, rh);
  mesh(new THREE.SphereGeometry(0.12, 16, 10), M.dark(), head);
  const visor = mesh(new THREE.BoxGeometry(0.2, 0.06, 0.05), M.glow(tint), head, 0, 0, -0.1);
  mesh(prismGeo(6, 0.2, 0.5), M.metal(), torso, 0, -0.55, 0);
  mesh(new THREE.BoxGeometry(0.12, 0.12, 0.02), M.glow(tint), torso, 0, -0.2, -0.19);
  mesh(prismGeo(6, 0.18, 0.15), M.dark(), torso, 0, -0.75, 0);
  for (const h of [lh, rh]) mesh(new THREE.BoxGeometry(0.08, 0.05, 0.11), M.dark(), h, 0, -0.02, 0.03);
  const shield = mesh(new THREE.CircleGeometry(0.38, 6), M.add(0x40a0ff, 0.35), lh, 0, 0.05, -0.12); shield.visible = false;
  markRemote(g);
  g.userData = { head, torso, lh, rh, shield, visor, item: null };
  return g;
}

// ---------- Panneaux de texte (canvas → texture)
class Panel {
  constructor(w, h, px = 512) {
    this.c = document.createElement('canvas'); this.c.width = px; this.c.height = Math.round(px * h / w);
    this.x = this.c.getContext('2d'); this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, depthTest: false }));
    this.mesh.renderOrder = 50; this.w = w; this.h = h; this.key = '';
  }
  frame(edge = '#3fe0ff', fill = 'rgba(8,14,30,0.82)') {
    const x = this.x, W = this.c.width, H = this.c.height, c = Math.min(W, H) * 0.12;
    x.clearRect(0, 0, W, H); x.beginPath(); x.moveTo(c, 2); x.lineTo(W - c, 2); x.lineTo(W - 2, c); x.lineTo(W - 2, H - c); x.lineTo(W - c, H - 2); x.lineTo(c, H - 2); x.lineTo(2, H - c); x.lineTo(2, c); x.closePath();
    x.fillStyle = fill; x.fill(); x.shadowColor = edge; x.shadowBlur = 14; x.strokeStyle = edge; x.lineWidth = 4; x.stroke(); x.shadowBlur = 0;
  }
  text(t, px, py, size, color = '#e6f6ff', align = 'center', weight = 700) { const x = this.x; x.font = `${weight} ${size}px "Chakra Petch", sans-serif`; x.fillStyle = color; x.textAlign = align; x.textBaseline = 'middle'; x.fillText(t, px * this.c.width, py * this.c.height); }
  bar(px, py, w, h, v, color, segs = 10) { const x = this.x, W = this.c.width, H = this.c.height, sw = (w * W - (segs - 1) * 4) / segs; for (let i = 0; i < segs; i++) { x.fillStyle = (i + 0.5) / segs <= v ? color : 'rgba(255,255,255,0.08)'; x.fillRect(px * W + i * (sw + 4), py * H, sw, h * H); } }
  commit() { this.tex.needsUpdate = true; }
}

// ============================================================ COLLISIONS (espace arène)
const Phys = {
  boxes: [], // {x,y,z,hx,hy,hz,c,s, kind:'room'|'bar', ref}
  rebuild() {
    this.boxes = [];
    for (const L of G.layouts) if (L) {
      for (const o of L.obs) if (o.pts) this.addPoly(o); else this.add(o.x, o.h / 2, o.z, o.w / 2, o.h / 2, (o.shape === 'col' || o.shape === 'tri' || o.shape === 'hex' ? o.w : o.d) / 2 * (o.shape === 'tri' ? 0.8 : 1), o.yaw, 'room');
      for (const [ax, az, bx, bz, h] of L.walls) { const len = Math.hypot(bx - ax, bz - az); this.add((ax + bx) / 2, h / 2, (az + bz) / 2, len / 2, h / 2, 0.06, Math.atan2(-(bz - az), bx - ax), 'wall'); }
      const b = Geo.bounds(L.floor); this.add(b.cx, L.ceiling + 0.1, b.cz, b.w / 2 + 0.3, 0.1, b.d / 2 + 0.3, 0, 'wall');
    }
    for (const bar of G.barricades) this.add(bar.x, 0.575, bar.z, 0.65, 0.575, 0.08, bar.yaw, 'bar', bar);
  },
  addPoly(o) {
    const b = Geo.bounds(o.pts), step = 0.1;
    for (let z = b.z0 + step / 2; z < b.z1; z += step) {
      const xs = []; for (let i = 0; i < o.pts.length; i++) { const [ax, az] = o.pts[i], [bx, bz] = o.pts[(i + 1) % o.pts.length]; if ((az > z) !== (bz > z)) xs.push(ax + (z - az) / (bz - az) * (bx - ax)); }
      xs.sort((a, c) => a - c);
      for (let i = 0; i + 1 < xs.length; i += 2) this.add((xs[i] + xs[i + 1]) / 2, o.h / 2, z, (xs[i + 1] - xs[i]) / 2, o.h / 2, step / 2, 0, 'room');
    }
  },
  add(x, y, z, hx, hy, hz, yaw, kind, ref) { this.boxes.push({ x, y, z, hx, hy, hz, c: Math.cos(yaw), s: Math.sin(yaw), kind, ref }); },
  // local de la boîte : inverse de la rotation Y (three : x'=cx+sz, z'=-sx+cz)
  toLocal(b, px, py, pz) { const X = px - b.x, Z = pz - b.z; return [X * b.c - Z * b.s, py - b.y, X * b.s + Z * b.c]; },
  rayBox(b, o, d, max) {
    const [ox, oy, oz] = this.toLocal(b, o.x, o.y, o.z);
    const dx = d.x * b.c - d.z * b.s, dy = d.y, dz = d.x * b.s + d.z * b.c;
    let t0 = 0, t1 = max; const sl = (p, v, h) => { if (Math.abs(v) < 1e-9) return Math.abs(p) <= h; let a = (-h - p) / v, c = (h - p) / v; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); return t0 <= t1; };
    return sl(ox, dx, b.hx) && sl(oy, dy, b.hy) && sl(oz, dz, b.hz) ? t0 : -1;
  },
  raySphere(c, r, o, d, max) { const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z; const b = ox * d.x + oy * d.y + oz * d.z, q = ox * ox + oy * oy + oz * oz - r * r, h = b * b - q; if (h < 0) return -1; const t = -b - Math.sqrt(h); return t >= 0 && t <= max ? t : (q < 0 ? 0 : -1); },
  // Rayon complet : monde, portail (plan z=0), barricades, boucliers, joueurs
  cast(o, d, max, ignoreSide = -1) {
    let best = { t: max, kind: 'none' };
    for (const b of this.boxes) { if (b.kind === 'wall') continue; const t = this.rayBox(b, o, d, best.t); if (t >= 0 && t < best.t) best = { t, kind: b.kind, ref: b.ref }; }
    if (o.y + d.y * 0 > -1 && d.y < 0) { const t = -o.y / d.y; if (t < best.t) best = { t, kind: 'room' }; }
    if (Math.abs(d.z) > 1e-6) { const t = -o.z / d.z; if (t > 0.001 && t < best.t) { const x = o.x + d.x * t, y = o.y + d.y * t; if (!G.portalOpen || !insideAperture(x, y)) best = { t, kind: G.portalOpen ? 'room' : 'portal' }; } }
    for (let s = 0; s < 2; s++) {
      const p = G.players[s]; if (!p || !p.alive || s === ignoreSide) continue;
      if (p.shieldUp && p.shield > 0) { const t = this.raySphere(p.shieldPos, 0.32, o, d, best.t); if (t >= 0 && t < best.t) best = { t, kind: 'shield', side: s }; }
      const th = this.raySphere(p.head, 0.13, o, d, best.t); if (th >= 0 && th < best.t) best = { t: th, kind: 'head', side: s };
      const tb = this.raySphere(V3(p.head.x, p.head.y - 0.5, p.head.z), 0.24, o, d, best.t); if (tb >= 0 && tb < best.t) best = { t: tb, kind: 'body', side: s };
    }
    best.point = o.clone().addScaledVector(d, best.t);
    return best;
  },
  segment(a, b) { // fraction [0,1] du premier contact sur [a,b], ou -1
    const d = b.clone().sub(a), len = d.length(); if (len < 1e-6) return -1; d.divideScalar(len); let best = Infinity;
    for (const bx of this.boxes) { const t = this.rayBox(bx, a, d, len); if (t >= 0 && t < best) best = t; }
    if (b.y < 0.045) { const t = (a.y - 0.045) / (a.y - b.y) * len; if (t >= 0 && t < best) best = t; }
    if (Math.sign(a.z) !== Math.sign(b.z) && a.z !== 0) { const t = a.z / (a.z - b.z); const x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t); if (!G.portalOpen || !insideAperture(x, y, 0.05)) best = Math.min(best, t * len); }
    return best <= len ? best / len : -1;
  },
  sight(a, b) { const d = b.clone().sub(a); const len = d.length(); d.normalize(); const h = this.cast(a, d, len, -2); return h.kind === 'none' || h.kind === 'head' || h.kind === 'body'; },
};

// ============================================================ ENTRÉES
const Input = {
  hands: { left: null, right: null }, evt: new WeakMap(),
  bindSession(session) {
    const set = (e, k, v) => { const o = this.evt.get(e.inputSource) || {}; o[k] = v; this.evt.set(e.inputSource, o); };
    session.addEventListener('selectstart', e => set(e, 'sel', true)); session.addEventListener('selectend', e => set(e, 'sel', false));
    session.addEventListener('squeezestart', e => set(e, 'sq', true)); session.addEventListener('squeezeend', e => set(e, 'sq', false));
  },
  diagnose(frame) {
    const s = World.renderer.xr.getSession(), ref = World.renderer.xr.getReferenceSpace(); if (!s) return ['Pas de session XR (PC / téléphone)'];
    const L = [], f = s.enabledFeatures ? [...s.enabledFeatures] : null;
    L.push(`Session : ${G.ar ? 'réalité mixte' : 'VR'} · fonctions accordées : ${f ? f.join(', ') : 'inconnues (non exposé)'}`);
    L.push(`Suivi des mains : ${f ? (f.includes('hand-tracking') ? 'ACCORDÉ' : 'NON accordé par le navigateur') : '?'} · sources d'entrée : ${s.inputSources.length}`);
    [...s.inputSources].forEach((x, i) => {
      let jc = 0; if (x.hand && frame && ref) for (const j of x.hand.values()) if (frame.getJointPose(j, ref)) jc++;
      const P = sp => { const p = sp && frame && ref ? frame.getPose(sp, ref) : null; return p ? `(${p.transform.position.x.toFixed(2)}, ${p.transform.position.y.toFixed(2)}, ${p.transform.position.z.toFixed(2)})` : '—'; };
      const hd = this.hands.left?.src === x ? this.hands.left : this.hands.right?.src === x ? this.hands.right : null;
      L.push(`#${i} côté ${x.handedness} · mode ${x.targetRayMode} · profils ${(x.profiles || []).slice(0, 2).join('/') || '—'}`);
      L.push(`   main articulée : ${x.hand ? jc + '/25 articulations' : 'non'} · manette : ${x.gamepad ? x.gamepad.buttons.length + ' boutons' : 'non'} · rayon ${P(x.targetRaySpace)} · grip ${P(x.gripSpace)} · utilisé : ${hd ? hd.via : '—'}`);
    });
    if (!s.inputSources.length) L.push('Aucune source : posez les manettes et montrez vos mains devant le casque.');
    return L;
  },
  describe() {
    const s = World.renderer.xr.getSession(); if (!s) return 'PC / téléphone';
    const src = [...s.inputSources]; if (!src.length) return 'Aucune entrée détectée (ni manette ni main)';
    return src.map(x => `${x.handedness === 'left' ? 'G' : x.handedness === 'right' ? 'D' : '?'}: ${x.hand ? 'main' : x.gamepad ? 'manette' : 'pointeur'}`).join(' · ') + (s.enabledFeatures ? ' · suivi des mains ' + (s.enabledFeatures.includes('hand-tracking') ? 'activé' : 'NON accordé') : '');
  }, mainRight: true, desk: { keys: {}, yaw: 0, pitch: 0, mx: 0, my: 0, look: false, fire: false },
  init() {
    const r = World.renderer;
    for (let i = 0; i < 2; i++) {
      const ctrl = r.xr.getController(i); World.scene.add(ctrl);
      ctrl.addEventListener('connected', e => { const h = e.data.handedness; if (h === 'left' || h === 'right') { this.hands[h] = { obj: ctrl, src: e.data, prev: [], btn: [], pos: V3(), q: new THREE.Quaternion(), vel: V3(), hist: [] }; } });
      ctrl.addEventListener('disconnected', e => { for (const k of ['left', 'right']) if (this.hands[k] && this.hands[k].obj === ctrl) this.hands[k] = null; });
    }
    addEventListener('keydown', e => { this.desk.keys[e.code] = true; if (e.code === 'Escape' && G.desktop && !HUDX.menuOpen && !document.pointerLockElement) Flat.pause(); if (e.code === 'Backspace' && G.desktop && Match.started) quitToMenu(); });
    addEventListener('keyup', e => { this.desk.keys[e.code] = false; });
    const cv = World.renderer.domElement;
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('mousedown', e => { if (e.button === 2) this.desk.look = true; if (e.button === 0) this.desk.fire = true; });
    addEventListener('mouseup', e => { if (e.button === 2) this.desk.look = false; if (e.button === 0) this.desk.fire = false; });
    addEventListener('mousemove', e => { if (this.desk.look) { this.desk.yaw -= e.movementX * 0.004; this.desk.pitch = clamp(this.desk.pitch - e.movementY * 0.004, -1.3, 1.3); } });
  },
  // boutons : 0 gâchette, 1 grip, 3 joystick clic, 4 A/X, 5 B/Y
  update(dt, frame) {
    const k = this.desk.keys;
    if (G.desktop) {
      const cam = World.camera, d = this.desk, sp = 1.6 * dt;
      const f = V3(-Math.sin(d.yaw), 0, -Math.cos(d.yaw)), rgt = V3(Math.cos(d.yaw), 0, -Math.sin(d.yaw));
      let mf = (k.KeyW || k.KeyZ ? 1 : 0) - (k.KeyS ? 1 : 0) + (d.move ? -d.move.y : 0), mr = (k.KeyD ? 1 : 0) - (k.KeyA || k.KeyQ ? 1 : 0) + (d.move ? d.move.x : 0);
      const ml = Math.hypot(mf, mr); if (ml > 1) { mf /= ml; mr /= ml; }
      const step = f.clone().multiplyScalar(mf * sp).addScaledVector(rgt, mr * sp);
      const stuck = flatBlocked(cam.position);
      for (const axis of ['x', 'z']) { const c = cam.position.clone(); c[axis] += step[axis]; if (stuck || !flatBlocked(c)) cam.position.copy(c); }
      cam.position.y = k.ControlLeft ? 1.05 : 1.65;
      cam.rotation.set(d.pitch, d.yaw, 0, 'YXZ');
      const mk = (off, btns) => { const p = cam.localToWorld(off.clone()); return { pos: p, q: cam.quaternion.clone(), btn: btns, prev: this._prev?.[btns.id] || [], vel: f.clone().multiplyScalar(6).add(V3(0, 2, 0)) }; };
      const land = IS_MOBILE && innerWidth > innerHeight; // téléphone en paysage : arme plus proche et plus visible
      const R = mk(land ? V3(0.1, -0.11, -0.26) : V3(0.2, -0.2, -0.38), [d.fire, k.KeyE, 0, 0, k.Digit1 || k.KeyQnext, k.KeyR]); R.btn.id = 'r';
      const L = mk(V3(-0.18, -0.25, -0.35), [k.KeyG, k.KeyT, 0, k.KeyF, k.KeyC, k.KeyX]); L.btn.id = 'l';
      this._prev = { r: this.state?.main?.btn.slice() || [], l: this.state?.off?.btn.slice() || [] };
      R.prev = this._prev.r; L.prev = this._prev.l;
      this.state = { main: R, off: L };
      if (d.release) { for (const k of d.release) { if (k === 'fire') d.fire = false; else d.keys[k] = false; } d.release = null; }
      return;
    }
    this.fid = (this.fid || 0) + 1;
    // Lecture directe des sources d'entrée du casque (manettes, mains, pointeurs « sans côté »)
    const session = World.renderer.xr.getSession(), ref = World.renderer.xr.getReferenceSpace();
    if (session && frame && ref) {
      let srcs = [...session.inputSources]; const pads = srcs.filter(x => !x.hand && x.gamepad && x.gamepad.buttons.length > 1);
      this.usingPads = pads.length > 0; if (this.usingPads) srcs = pads; // dès qu'une manette est là, on ignore les mains
      const pick = { left: null, right: null };
      for (const x of srcs) if (x.handedness === 'left' || x.handedness === 'right') pick[x.handedness] = pick[x.handedness] || x;
      for (const x of srcs) if (x.handedness !== 'left' && x.handedness !== 'right') { if (!pick.right) pick.right = x; else if (!pick.left) pick.left = x; }
      for (const side of ['left', 'right']) {
        const x = pick[side]; if (!x) { if (this.hands[side] && now() - (this.hands[side].seen || 0) > 0.5) this.hands[side] = null; continue; }
        let h = this.hands[side]; if (!h || h.src !== x) { h = this.hands[side] = { src: x, prev: [], btn: [], pos: h?.pos || V3(), q: h?.q || new THREE.Quaternion(), vel: V3(), hist: [] }; }
        // pose : rayon de visée ; à défaut, articulation de l'index ou du poignet
        let pose = null, via = 'aucune';
        // 1) main articulée : position du poignet/index, direction poignet → bout du majeur
        if (x.hand && x.hand.get) {
          const J = this.readHand(x, frame, ref);
          if (J && J.wrist) { const a = J.wrist.clone().add(V3(0, 0, -0.06).applyQuaternion(J.wq)); pose = { transform: { position: a, orientation: J.wq } }; via = 'articulations (paume)'; }
        }
        // 2) rayon de visée suivi (manette ou main) ; un rayon « regard » ne donne que la tête → ignoré
        if (!pose && x.targetRaySpace && x.targetRayMode !== 'gaze' && x.targetRayMode !== 'screen') { pose = frame.getPose(x.targetRaySpace, ref); if (pose) via = 'rayon'; }
        if (!pose && x.gripSpace) { pose = frame.getPose(x.gripSpace, ref); if (pose) via = 'grip'; }
        h.via = via; h.mode = x.targetRayMode;
        h.gpos = null; if (!x.hand && x.gripSpace) { const gp = frame.getPose(x.gripSpace, ref); if (gp) { h.gpos = V3(gp.transform.position.x, gp.transform.position.y, gp.transform.position.z); const o = gp.transform.orientation; h.gq = (h.gq || new THREE.Quaternion()).set(o.x, o.y, o.z, o.w); } }
        if (pose) {
          const p = pose.transform.position, o = pose.transform.orientation;
          if (x.hand) { // main : lissage adapté à la vitesse (stable à l'arrêt, réactif en mouvement)
            const np = V3(p.x, p.y, p.z), nq = new THREE.Quaternion(o.x, o.y, o.z, o.w); this.applyCal(np, nq);
            const fresh = !h.seen || now() - h.seen > 0.3, sp = fresh ? 99 : np.distanceTo(h.pos) / Math.max(dt, 1e-3), k = fresh ? 1 : 1 - Math.exp(-dt * (14 + 70 * Math.min(sp, 2)));
            h.pos.lerp(np, k); h.q.slerp(nq, fresh ? 1 : 1 - Math.exp(-dt * (16 + 60 * Math.min(sp, 2))));
          } else { h.pos.set(p.x, p.y, p.z); h.q.set(o.x, o.y, o.z, o.w); }
          h.seen = now(); h.tracked = true;
        } else h.tracked = false;
      }
    }
    // Mains visibles en permanence (même manette en main), quel que soit l'appareil utilisé pour jouer
    this.handPos = {};
    if (session && frame && ref) {
      const seen = new Set();
      for (const x of session.inputSources) if (x.hand && x.hand.get) {
        const side = x.handedness === 'left' ? 'left' : 'right'; if (seen.has(side)) continue; seen.add(side);
        const sk = (this.skel = this.skel || {})[side] || (this.skel[side] = {}); this.skeleton(sk, { src: x }, frame, ref); if (sk.wrist && sk.fresh) this.handPos[side] = { palm: sk.palm, wrist: sk.wrist, q: sk.wq };
      }
      for (const side of ['left', 'right']) {
        const real = seen.has(side) && this.handPos[side], h = this.hands[side];
        const sk = (this.skel = this.skel || {})[side] || (this.skel[side] = {});
        if (!real && h && h.gpos && h.gq && !h.src.hand) { this.fist(sk, h.gpos, h.gq, side, h.src); this.handPos[side] = null; h.padWrist = sk.padWrist; }
        else if (sk.sk && !real) sk.sk.joints.visible = sk.sk.bones.visible = false;
        else if (sk.sk) sk.sk.joints.visible = sk.sk.bones.visible = true;
      }
    }
    const st = {};
    for (const side of ['left', 'right']) {
      const h = this.hands[side]; if (!h) continue;
      if (!session) { h.obj?.updateMatrixWorld(); h.obj?.getWorldPosition(h.pos); h.obj?.getWorldQuaternion(h.q); }
      this.viz(side, h);
      h.hist.push([now(), h.pos.clone()]); while (h.hist.length > 2 && now() - h.hist[0][0] > 0.12) h.hist.shift();
      if (h.hist.length > 1) { const [t0, p0] = h.hist[0]; h.vel.copy(h.pos).sub(p0).divideScalar(Math.max(0.016, now() - t0)); }
      h.prev = h.btn; const gp = h.src.gamepad;
      const ev = this.evt.get(h.src) || {};
      if (h.src.hand && frame && h.src.hand.get && h.src.hand.get('thumb-tip')) { h.btn = this.gestures(h, side, frame); if (ev.sel) h.btn[0] = true; if (ev.sq) h.btn[1] = true; }
      else if (gp && gp.buttons.length) { h.btn = gp.buttons.map(b => b.pressed); if (ev.sel) h.btn[0] = true; if (ev.sq) h.btn[1] = true; }
      else h.btn = [!!ev.sel, !!ev.sq, false, false, false, false];
      h.axes = gp ? gp.axes : [];
      st[side] = h;
    }
    this.clapCheck(frame);
    const mainR = this.mainRight;
    this.state = { main: st[mainR ? 'right' : 'left'], off: st[mainR ? 'left' : 'right'] };
  },
  // Lecture groupée des 25 articulations d'une main (une seule fois par image, fillPoses si disponible)
  readHand(x, frame, ref) {
    const c = (this.jc = this.jc || new WeakMap()).get(x); if (c && c.f === this.fid) return c.J;
    const hand = x.hand, ents = [...hand.entries()], J = {}; let ok = false;
    if (frame.fillPoses) { const buf = this.jbuf || (this.jbuf = new Float32Array(16 * 25)); try { ok = frame.fillPoses(ents.map(e => e[1]), ref, buf); } catch (e) { ok = false; }
      if (ok) { const m = new THREE.Matrix4(); ents.forEach(([n], i) => { J[n] = V3(buf[i * 16 + 12], buf[i * 16 + 13], buf[i * 16 + 14]); if (n === 'wrist') { m.fromArray(buf, i * 16); J.wq = new THREE.Quaternion().setFromRotationMatrix(m); } }); } }
    if (!ok) for (const [n, j] of ents) { const p = frame.getJointPose(j, ref); if (!p) continue; const t = p.transform.position; J[n] = V3(t.x, t.y, t.z); if (n === 'wrist') { const o = p.transform.orientation; J.wq = new THREE.Quaternion(o.x, o.y, o.z, o.w); } }
    if (!J.wrist || !J.wq) { this.jc.set(x, { f: this.fid, J: null }); return null; }
    this.jc.set(x, { f: this.fid, J }); return J;
  },
  // ---------- Jeu aux mains par GESTES
  //  main de tir : poing fermé = tirer (ou pincer pouce + index pour les menus) · taper dans les mains = changer d'arme
  //  main libre : fermer = grenade (garder fermée = viser, ouvrir = lancer) · fermer-ouvrir puis refermer en gardant = fumigène
  //               main ouverte doigts en l'air devant soi = bouclier · pouce levé ½ s = fermer le portail
  shape(J) {
    const W = J.wrist, F = ['index', 'middle', 'ring', 'pinky'].map(f => { const tip = J[f + '-finger-tip'], pr = J[f + '-finger-phalanx-proximal']; return tip && pr ? tip.distanceTo(W) / Math.max(0.02, pr.distanceTo(W)) : 2; });
    const tt = J['thumb-tip'], ip = J['index-finger-phalanx-proximal'], tm = J['thumb-metacarpal'], mt = J['middle-finger-tip'], it = J['index-finger-tip'];
    return { F, thumbOut: !!(tt && ip && tt.distanceTo(ip) > 0.055), thumbUp: !!(tt && tm && tt.clone().sub(tm).normalize().y > 0.6), up: mt ? mt.clone().sub(W).normalize().y : 0, pinch: !!(tt && it && tt.distanceTo(it) < 0.02), palm: W.clone().lerp(J['middle-finger-metacarpal'] || W, 0.6) };
  },
  gestures(h, side, frame) {
    if (Setup.active) return this.pinches(h, frame); // configuration de la pièce : pincements (pinceau, gomme, annuler…)
    const J = this.readHand(h.src, frame, World.renderer.xr.getReferenceSpace()); h.isHand = true; if (!J) return [false, false, false, false, false, false];
    const S = this.shape(J), g = h.g || (h.g = { fist: false, closed: false, t0: 0, lastTap: -9, mode: null, tap: false, fire: 0, up: 0 }), t = now();
    // poing : au moins 3 doigts repliés (avec hystérésis pour éviter les clignotements)
    const curled = S.F.filter(r => r < (g.fist ? 1.5 : 1.3)).length; g.fist = curled >= 3; h.palm = S.palm;
    const isMain = (side === 'right') === this.mainRight, b = [false, false, false, false, false, false];
    if (isMain) { b[0] = g.fist || (S.pinch && S.F[1] > 1.5); if (this.clap) b[4] = true; return b; }
    // main libre
    const thumbsUp = g.fist && S.thumbOut && S.thumbUp, open = S.F.every(r => r > 1.55);
    b[0] = open && S.up > 0.55 && Math.hypot(h.pos.x - World.head.x, h.pos.z - World.head.z) > 0.2 && h.pos.y > World.head.y - 0.5; // bouclier
    g.up = thumbsUp ? g.up + 1 / 72 : 0; b[3] = g.up > 0.5;
    const fist = g.fist && !thumbsUp;
    if (fist && !g.closed) { g.closed = true; g.t0 = t; g.mode = g.tap && t - g.lastTap < 0.5 ? 'smoke' : 'frag'; g.tap = false; }
    if (!fist && g.closed) { g.closed = false; if (g.mode === 'frag' && t - g.t0 < 0.3) { g.tap = true; g.lastTap = t; } }
    if (g.tap && t - g.lastTap > 0.5) { g.tap = false; g.fire = 1; } // une seule fermeture rapide : la grenade part tout droit
    if (g.closed) { if (g.mode === 'smoke') b[5] = true; else if (t - g.t0 >= 0.3) b[4] = true; }
    if (g.fire) { b[4] = true; g.fire = 0; }
    return b;
  },
  // taper dans les mains : les deux paumes se rapprochent vite et se touchent
  clapCheck() {
    this.clap = false; const L = this.hands.left, R = this.hands.right;
    if (!L || !R || !L.palm || !R.palm || !L.isHand || !R.isHand || L.tracked === false || R.tracked === false) { this.clapD = null; return; }
    const d = L.palm.distanceTo(R.palm), v = this.clapD != null ? (this.clapD - d) * 72 : 0; this.clapD = d;
    if (d < 0.1 && v > 0.5 && now() > (this.clapCd || 0)) { this.clap = true; this.clapCd = now() + 0.7; Audio.play('click'); }
  },
  // Jouer avec les mains : chaque pincement du pouce correspond à un bouton
  //  index → gâchette · majeur → grip · annulaire → A/X · auriculaire → B/Y · index + majeur → clic joystick
  pinches(h, frame) {
    const ref = World.renderer.xr.getReferenceSpace(), hand = h.src.hand, P = n => { const j = hand.get(n); const p = j && frame.getJointPose(j, ref); return p ? V3(p.transform.position.x, p.transform.position.y, p.transform.position.z) : null; };
    const thumb = P('thumb-tip'); if (!thumb) return h.btn || [];
    const tips = ['index-finger-tip', 'middle-finger-tip', 'ring-finger-tip', 'pinky-finger-tip'].map(P), was = h.pinch || [false, false, false, false];
    h.pinch = tips.map((t, i) => !!t && (t.distanceTo(thumb) < (was[i] ? 0.035 : 0.018)));
    // une seule action à la fois (le pincement le plus net), sauf index + majeur
    const [ix, md, rg, pk] = h.pinch;
    const b = [ix && !md, md && !ix, false, ix && md, rg && !ix && !md, pk && !ix && !md && !rg];
    h.isHand = true; return b;
  },
  cal: prefs.get('handCal', { f: 0, u: 0, s: 0, pitch: 0, yaw: 0 }),
  calOffset() { const e = new THREE.Euler().setFromQuaternion(World.headQ, 'YXZ'), yaw = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, e.y, 0)); return V3(this.cal.s, this.cal.u, -this.cal.f).applyQuaternion(yaw); },
  applyCal(pos, q) { pos.add(this.calOffset()); if (q) q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(this.cal.pitch, this.cal.yaw, 0, 'YXZ'))); },
  // Main entière : articulations + os de chaque doigt
  skeleton(h, hand, frame, ref) {
    const F = ['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];
    const chain = f => f === 'thumb' ? ['wrist', 'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'] : ['wrist', f + '-metacarpal', f + '-phalanx-proximal', f + '-phalanx-intermediate', f + '-phalanx-distal', f + '-tip'];
    if (!h.sk) {
      const joints = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.85, depthTest: false }), 26); joints.frustumCulled = false; joints.renderOrder = 45;
      const bones = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 2 * 3), 3)), new THREE.LineBasicMaterial({ color: 0x3fe0ff, transparent: true, opacity: 0.9, depthTest: false })); bones.frustumCulled = false; bones.renderOrder = 44;
      World.scene.add(joints, bones); h.sk = { joints, bones };
    }
    const pos = {}, mtx = new THREE.Matrix4(), q = new THREE.Quaternion(); let i = 0; h.fresh = false;
    const J = frame && hand.src ? this.readHand(hand.src, frame, ref) : null;
    if (J) { h.wq = (h.wq || new THREE.Quaternion()).copy(J.wq); this.applyCal(V3(), h.wq); h.fresh = true;
      for (const name in J) { if (name === 'wq') continue; const v = J[name].clone(); this.applyCal(v); pos[name] = v; const r = /tip/.test(name) ? 0.005 : 0.007; mtx.compose(v, q, V3(r, r, r)); if (i < 26) h.sk.joints.setMatrixAt(i++, mtx); } }
    h.sk.joints.count = i; h.sk.joints.instanceMatrix.needsUpdate = true;
    const a = h.sk.bones.geometry.attributes.position; let n = 0;
    for (const f of F) { const c = chain(f); for (let k = 0; k + 1 < c.length; k++) { const p0 = pos[c[k]], p1 = pos[c[k + 1]]; if (p0 && p1 && n < 48) { a.array.set(p0.toArray(), n * 3); a.array.set(p1.toArray(), n * 3 + 3); n += 2; } } }
    a.needsUpdate = true; h.sk.bones.geometry.setDrawRange(0, n);
    if (pos.wrist) { const k = pos['middle-finger-phalanx-proximal'] || pos.wrist; h.palm = pos.wrist.clone().lerp(k, 0.5); h.wrist = pos.wrist.clone(); }
    const pinch = pos['thumb-tip'] && pos['index-finger-tip'] && pos['thumb-tip'].distanceTo(pos['index-finger-tip']) < 0.02; h.sk.joints.material.color.setHex(pinch ? 0x80ffb0 : 0x9fe8ff);
  },
  // Main refermée autour de la manette (quand le casque ne suit plus la vraie main) — repère de la poignée WebXR
  // Main sur la manette : décalage réglable (menu « MAIN SUR MANETTE »), doigts animés selon les boutons
  padCal: prefs.get('padHand', { f: -0.03, u: 0, s: 0, pitch: 0, yaw: 0, roll: 0 }),
  padPose(gpos, gq, side) {
    const c = this.padCal, m = side === 'left' ? -1 : 1;
    const q = gq.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(c.pitch, c.yaw * m, c.roll * m, 'YXZ')));
    return { p: gpos.clone().add(V3(c.s * m, c.u, -c.f).applyQuaternion(gq)), q };
  },
  fist(h, gpos, gq, side, pad) {
    if (!h.sk) this.skeleton(h, {}, null, null);
    const B0 = pad?.gamepad?.buttons || [], val = i => B0[i] ? (B0[i].value || (B0[i].pressed ? 1 : 0)) : 0, touch = i => !!(B0[i] && (B0[i].touched || B0[i].pressed));
    const trig = val(0), grip = val(1), ax = pad?.gamepad?.axes || [], sx = ax[2] || 0, sy = ax[3] || 0;
    const thumbDown = [3, 4, 5].some(i => B0[i]?.pressed), thumbTouch = [3, 4, 5].some(touch);
    const m = side === 'left' ? -1 : 1, P = [], B = [], a = (x, y, z) => (P.push(V3(x * m, y, z)), P.length - 1);
    const wrist = a(0.035, -0.01, 0.085), ring = (r, th, z) => a(r * Math.cos(th), r * Math.sin(th), z);
    // 4 doigts autour de la poignée (axe Z) ; index = gâchette, les 3 autres = grip. Plus on appuie, plus le doigt se referme.
    for (let f = 0; f < 4; f++) {
      const c = f === 0 ? trig : grip, curl = 0.35 + 0.65 * c, open = 1 - c, z = 0.02 - f * 0.021 - (f === 0 ? open * 0.01 : 0), r = (0.032 - f * 0.002) * (1 + open * (f === 0 ? 0.45 : 0.3));
      let prev = ring(r + 0.008, 1.0, z + 0.015); B.push([wrist, prev]);
      for (const d of [0.7, 1.6, 2.5, 3.3]) { const k = ring(r, 1.0 - d * curl, z); B.push([prev, k]); prev = k; }
    }
    // pouce : posé sur le dessus ; il descend quand on appuie sur A/B/X/Y ou le joystick, et suit le joystick
    const tr = thumbDown ? 0.026 : thumbTouch ? 0.031 : 0.036;
    let t = ring(0.04, 1.2, 0.05); B.push([wrist, t]);
    [[1.7, 0.03], [2.2, 0.012], [2.6, -0.002]].forEach(([th, z], k) => { const w = (k + 1) / 3, id = ring(k === 2 ? tr : 0.034, th + sx * 0.25 * w, z - sy * 0.012 * w); B.push([t, id]); t = id; });
    const L = this.padPose(gpos, gq, side), W = P.map(p => p.applyQuaternion(L.q).add(L.p)), mtx = new THREE.Matrix4(), q = new THREE.Quaternion();
    W.forEach((v, i) => { const r = i === 0 ? 0.012 : (i === W.length - 1 && thumbDown) || (i <= 5 && i > 0 && trig > 0.5) ? 0.009 : 0.007; mtx.compose(v, q, V3(r, r, r)); if (i < 26) h.sk.joints.setMatrixAt(i, mtx); });
    h.sk.joints.count = Math.min(26, W.length); h.sk.joints.instanceMatrix.needsUpdate = true;
    const at = h.sk.bones.geometry.attributes.position; let n = 0;
    for (const [i, j] of B) if (n < 48) { at.array.set(W[i].toArray(), n * 3); at.array.set(W[j].toArray(), n * 3 + 3); n += 2; }
    at.needsUpdate = true; h.sk.bones.geometry.setDrawRange(0, n);
    h.sk.joints.material.color.setHex(trig > 0.5 || grip > 0.5 || thumbDown ? 0x80ffb0 : 0x9fe8ff); h.sk.joints.visible = h.sk.bones.visible = true;
    h.padWrist = W[0];
  },
  // Lueur autour de chaque main + laser (la « tige ») pour voir où l'on vise
  viz(side, h) {
    const V = (this.vz = this.vz || {})[side] || (this.vz[side] = (() => {
      const glow = mesh(new THREE.SphereGeometry(0.022, 16, 10), M.add(0x3fe0ff, 0.3), World.scene);
      const ray = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V3(), V3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0x66ddff, transparent: true, opacity: 0.8 }));
      World.scene.add(ray); return { glow, ray };
    })());
    const pressed = h.btn && (h.btn[0] || h.btn[1]);
    const ok = h.tracked !== false; V.glow.position.copy(h.gpos || h.pos); V.glow.material.color.setHex(pressed ? 0x50ffa0 : 0x3fe0ff); V.glow.scale.setScalar(pressed ? 0.8 : 1); V.glow.visible = ok;
    const isMain = (side === 'right') === this.mainRight, long = Setup.active || HUDX.menuOpen;
    V.ray.visible = ok && (isMain || long);
    V.ray.position.copy(h.pos); V.ray.quaternion.copy(h.q); V.ray.scale.set(1, 1, long ? 4 : 0.6);
    V.ray.material.color.setHex(pressed ? 0x50ffa0 : 0x66ddff);
  },
  down(h, i) { return h && h.btn[i] && !h.prev[i]; }, up(h, i) { return h && !h.btn[i] && h.prev[i]; }, held(h, i) { return h && !!h.btn[i]; },
  pulse(which, a, ms) { const h = this.state?.[which]; const act = h?.src?.gamepad?.hapticActuators?.[0]; try { act?.pulse(a, ms); } catch { } },
};

// ============================================================ CONVERSIONS local ↔ arène
const toArena = v => World.arena.worldToLocal(v.clone());
const qToArena = q => World.arena.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q);

// ============================================================ JOUEUR LOCAL (armes, rechargement manuel, gadgets)
const Local = {
  stats: { fire: 0, frag: 0, smoke: 0, med: 0, seal: 0, kicks: 0, reloads: 0, cycles: 0, shieldT: 0 },
  items: [], idx: 0, cur: null, model: null, ammo: {}, nextFire: 0, recoil: 0, held: null, rack: null, shieldUp: false,
  mount: new THREE.Group(), offMount: new THREE.Group(), ghost: null, laser: null,
  init() {
    World.scene.add(this.mount, this.offMount);
    const prim = prefs.get('prim', 'rifle');
    this.items = [prim, 'pistol', 'frag', 'smoke', 'medkit', 'barricade'];
    this.resetAmmo(); this.equip(0);
    this.laser = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V3(), V3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0x66ddff, transparent: true, opacity: 0.6 }));
    this.mount.add(this.laser); this.laser.visible = false;
    this.ghost = mesh(new THREE.BoxGeometry(1.3, 1.15, 0.12), M.add(0x3fa0ff, 0.25), World.arena); this.ghost.visible = false;
  },
  resetAmmo() { for (const [k, w] of Object.entries(WEAPONS)) this.ammo[k] = { mag: w.mag - 1, chambered: true, reserve: w.reserve, inserted: true }; this.dropHeld(); },
  equip(i) {
    this.idx = i; this.cur = this.items[i]; this.reloadAt = 0;
    if (this.model) this.mount.remove(this.model);
    this.model = buildItem(this.cur, G.side === 0 ? COL.a : COL.b); this.mount.add(this.model);
    Audio.play('rack', null, 0.3); Input.pulse('main', 0.2, 30);
  },
  cycle() {
    for (let k = 1; k <= this.items.length; k++) {
      const i = (this.idx + k) % this.items.length, id = this.items[i];
      if (id === 'barricade' && G.phase !== 'prep') continue;
      this.equip(i); return;
    }
  },
  dropHeld() { if (this.held) { this.offMount.remove(this.held); this.held = null; } },
  get me() { return G.players[G.side]; },
  ammoText() {
    const p = this.me; if (!p) return '';
    if (!WEAPONS[this.cur]) return { frag: `GRENADES ×${p.frag}`, smoke: `FUMIGÈNES ×${p.smoke}`, medkit: `SOINS ×${p.med}`, barricade: `BARRICADES ×${p.bar}` }[this.cur];
    const a = this.ammo[this.cur]; const n = (a.inserted ? a.mag : 0) + (a.chambered ? 1 : 0);
    if (this.reloadAt) return `${WEAPONS[this.cur].name}  RECHARGEMENT…`;
    return `${WEAPONS[this.cur].name}  ${n} / ${a.reserve}${!a.chambered ? (a.inserted && a.mag > 0 ? '  ARMER' : '  RECHARGER') : ''}`;
  },
  update(dt) {
    const S = Input.state; if (!S || !S.main) return;
    const main = S.main, off = S.off, me = this.me; if (!me) return;
    this.mount.position.copy(main.pos); this.mount.quaternion.copy(main.q); if (G.desktop) this.mount.scale.setScalar(0.75);
    if (off) { this.offMount.position.copy(off.pos); this.offMount.quaternion.copy(off.q); }
    this.recoil = Math.max(0, this.recoil - dt * 60);
    this.model.rotation.x = this.recoil * Math.PI / 180; this.model.position.z = this.recoil * 0.002;
    this.mount.visible = me.alive && !Setup.active;
    this.myShield(dt);
    if (!me.alive || Setup.active || HUDX.menuOpen || Tuto.block) { this.shieldUp = false; if (Tuto.block) this.hideArc(); return; }
    if (Input.down(main, 4) || (main.axes && Math.abs(main.axes[2] || 0) > 0.7 && !this.stickLatch)) { this.cycle(); this.stickLatch = true; this.stats.cycles++; }
    if (main.axes && Math.abs(main.axes[2] || 0) < 0.3) this.stickLatch = false;
    const W = WEAPONS[this.cur];
    if (W) this.gun(W, main, off); else this.gadget(main);
    this.shieldUp = !!(off && Input.held(off, 0) && me.shield > 1 && !this.held);
    if (off && Input.down(off, 0) && this.shieldUp) Audio.play('shield', null, 0.4);
    if (this.shieldUp) this.stats.shieldT += dt;
    if (off && Input.down(off, 3)) Net.act({ t: 'seal' });
    // Lancer rapide sans changer d'arme : X/A main libre = grenade, Y/B main libre = fumigène
    // X / Y maintenu = barre de visée, relâché = lancer sur la trajectoire affichée
    const quick = off && Input.held(off, 4) ? 'frag' : off && Input.held(off, 5) ? 'smoke' : null;
    const aimer = off && off.isHand ? off : main; // aux mains : on vise avec la main libre (celle qui tient la grenade)
    if (quick) this.showArc(aimer, quick);
    else if (off && Input.up(off, 4)) this.throwNade('frag', aimer);
    else if (off && Input.up(off, 5)) this.throwNade('smoke', aimer);
    else if (this.cur !== 'frag' && this.cur !== 'smoke') this.hideArc();
  },
  // Mon bouclier : visible devant ma main libre (même forme et même place que celui que voit l'adversaire)
  myShield(dt) {
    if (!this.shMesh) {
      const g = new THREE.Group(); g.position.set(0, 0.05, -0.12);
      const fill = mesh(new THREE.CircleGeometry(0.38, 6), M.add(0x40a0ff, 0.22), g); fill.material.side = THREE.DoubleSide; fill.material.depthWrite = false;
      const edge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([...Array(6)].map((_, i) => V3(Math.cos(i * Math.PI / 3) * 0.38, Math.sin(i * Math.PI / 3) * 0.38, 0))), new THREE.LineBasicMaterial({ color: 0x80d0ff, transparent: true, opacity: 0.9 }));
      const inner = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([...Array(6)].map((_, i) => V3(Math.cos(i * Math.PI / 3) * 0.2, Math.sin(i * Math.PI / 3) * 0.2, 0))), new THREE.LineBasicMaterial({ color: 0x80d0ff, transparent: true, opacity: 0.4 }));
      g.add(edge, inner); this.offMount.add(g); this.shMesh = { g, fill, edge, inner, a: 0, hit: 0 };
    }
    const S = this.shMesh, me = this.me, e = me ? me.shield / 100 : 0;
    S.a = lerp(S.a, this.shieldUp ? 1 : 0, 1 - Math.exp(-dt * 14)); S.hit = Math.max(0, S.hit - dt * 4);
    S.g.visible = S.a > 0.02; if (!S.g.visible) return;
    const c = new THREE.Color().setHSL(lerp(0.0, 0.58, e), 1, 0.6 + S.hit * 0.3), flick = e < 0.2 ? 0.6 + 0.4 * Math.sin(now() * 40) : 1;
    S.g.scale.setScalar(0.85 + 0.15 * S.a);
    S.fill.material.color.copy(c); if (S.fill.material.uniforms?.c) S.fill.material.uniforms.c.value.copy(c);
    S.fill.material.opacity = (0.12 + 0.2 * e + S.hit * 0.4) * S.a * flick;
    S.edge.material.color.copy(c); S.edge.material.opacity = 0.9 * S.a * flick; S.inner.material.color.copy(c); S.inner.material.opacity = 0.4 * S.a * flick;
  },
  // Vitesse de lancer visée : direction de la main de tir, ~10 m/s, avec un peu d'élévation
  aimVel(h) { const d = V3(0, 0, -1).applyQuaternion(h.q); return d.multiplyScalar(10).add(V3(0, 2.2, 0)); },
  // Départ et vitesse en espace arène : utilisés À L'IDENTIQUE par la barre et par le lancer
  launch(h) {
    const from = toArena(h.pos.clone().add(V3(0, 0, -0.12).applyQuaternion(h.q)));
    const v = this.aimVel(h), speed = Math.min(16, v.length());
    return { from, v: v.clone().transformDirection(World.arena.matrixWorld.clone().invert()).multiplyScalar(speed) };
  },
  throwNade(type, h) {
    const me = this.me; if (!me || (type === 'frag' ? me.frag : me.smoke) <= 0) { Audio.play('empty'); return; }
    const L = this.launch(h);
    Net.act({ t: 'nade', type, p: L.from.toArray(), v: L.v.toArray() });
    Audio.play('rack', null, 0.5); Input.pulse('main', 0.5, 60); this.hideArc();
  },
  // Barre de visée : part de la main et retombe avec la gravité, comme la grenade
  showArc(h, type) {
    if (!this.arc) {
      this.arc = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(90 * 3), 3)), new THREE.LineBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.95, depthTest: false }));
      this.arc.frustumCulled = false; this.arc.renderOrder = 40;
      this.arcEnd = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.17, 32), new THREE.MeshBasicMaterial({ color: 0xffa040, side: THREE.DoubleSide, depthTest: false, transparent: true }));
      this.arcEnd.renderOrder = 41; World.arena.add(this.arc, this.arcEnd);
      this.arcDots = new THREE.Points(this.arc.geometry, new THREE.PointsMaterial({ color: 0xffa040, size: 0.05, depthTest: false, transparent: true })); this.arcDots.renderOrder = 40; this.arcDots.frustumCulled = false; World.arena.add(this.arcDots);
    }
    const col = type === 'smoke' ? 0x7fd0ff : 0xffa040; this.arc.material.color.setHex(col); this.arcEnd.material.color.setHex(col); this.arcDots.material.color.setHex(col); this.arcDots.visible = true;
    const L = this.launch(h), a = this.arc.geometry.attributes.position, dt = NADE_DT * 8; let p = L.from.clone(), v = L.v.clone(), n = 0, hit = null;
    a.array.set(p.toArray(), 0); n = 1;
    for (let i = 1; i < 90; i++) {
      let q = p.clone(); for (let k = 0; k < 8; k++) { v.y -= 9.81 * NADE_DT; q.addScaledVector(v, NADE_DT); }
      const f = Phys.segment(p, q); if (f >= 0) { hit = p.clone().lerp(q, f); a.array.set(hit.toArray(), n * 3); n++; break; }
      a.array.set(q.toArray(), n * 3); n++; p = q;
    }
    a.needsUpdate = true; this.arc.geometry.setDrawRange(0, n); this.arc.visible = true;
    this.arcEnd.visible = !!hit; if (hit) { this.arcEnd.position.copy(hit).add(V3(0, 0.02, 0)); this.arcEnd.rotation.set(-Math.PI / 2, 0, 0); }
  },
  hideArc() { if (this.arc) { this.arc.visible = false; this.arcEnd.visible = false; this.arcDots.visible = false; } },
  muzzle() { const P = this.model.userData.P; const o = P.muzzle.getWorldPosition(V3()); const q = P.muzzle.getWorldQuaternion(new THREE.Quaternion()); return { o, d: V3(0, 0, -1).applyQuaternion(q) }; },
  gun(W, main, off) {
    const a = this.ammo[this.cur], P = this.model.userData.P;
    const want = W.auto ? Input.held(main, 0) : Input.down(main, 0);
    if (want && now() >= this.nextFire) { if (a.chambered) this.fire(W, a); else if (Input.down(main, 0)) Audio.play('empty', null, 0.6); }
    if (this.reloadAt && now() >= this.reloadAt) { this.reloadAt = 0; this.autoReload(W, a); Input.pulse('main', 0.6, 60); }
    if ((Input.down(main, 5) || Input.down(main, 3) || (Input.down(main, 0) && !a.chambered)) && !this.reloadAt && a.reserve > 0 && (a.mag < W.mag || !a.chambered)) { this.reloadAt = now() + (W.shells ? 1.6 : 1.2); if (P.mag) P.mag.visible = false; Audio.play('magout'); Input.pulse('main', 0.3, 50); this.stats.reloads++; }
    if (this.reloadAt) return;
    if (!off) return;
    const offPos = off.pos, hip = this.hip();
    if (Input.down(off, 1) && !this.held && offPos.distanceTo(hip) < 0.3 && a.reserve > 0) {
      this.held = W.shells ? mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.07, 10), M.glow(0xff6040), null) : mesh(new THREE.BoxGeometry(0.028, 0.12, 0.05), M.dark(), null);
      this.held.position.set(0, -0.02, -0.05); this.offMount.add(this.held); Input.pulse('off', 0.3, 40);
    }
    if (this.held && Input.up(off, 1)) this.dropHeld();
    const well = P.well.getWorldPosition(V3());
    if (this.held && offPos.distanceTo(well) < 0.1) {
      if (!W.shells && !a.inserted) { a.inserted = true; a.mag = W.mag; a.reserve--; if (P.mag) P.mag.visible = true; Audio.play('magin'); Input.pulse('main', 0.6, 60); Input.pulse('off', 0.6, 60); this.dropHeld(); }
      else if (W.shells && a.mag < W.mag) { a.mag++; a.reserve--; Audio.play('shell'); Input.pulse('off', 0.4, 40); this.dropHeld(); }
    }
    if (!a.chambered && a.inserted && a.mag > 0) {
      const rackPos = P.rack.getWorldPosition(V3()), fwd = V3(0, 0, -1).applyQuaternion(this.mount.quaternion);
      if (Input.down(off, 1) && offPos.distanceTo(rackPos) < (W.pump ? 0.13 : 0.1)) this.rack = { start: offPos.clone(), back: false };
      if (this.rack) {
        const pulled = this.rack.start.clone().sub(offPos).dot(fwd);
        if (W.pump && P.pump) P.pump.position.z = -0.3 + clamp(pulled, 0, 0.08);
        if (!W.pump && pulled > 0.05) { this.rack = null; a.chambered = true; a.mag--; Audio.play('rack'); Input.pulse('main', 0.7, 60); }
        else if (W.pump && !this.rack.back && pulled > 0.065) { this.rack.back = true; Audio.play('pump'); Input.pulse('off', 0.5, 50); }
        else if (W.pump && this.rack?.back && pulled < 0.015) { this.rack = null; a.chambered = true; a.mag--; Audio.play('pump', null, 0.8); Input.pulse('main', 0.6, 50); }
        if (this.rack && Input.up(off, 1)) this.rack = null;
      }
    }
  },
  autoReload(W, a) {
    if (a.reserve <= 0) return;
    if (!W.shells) { a.mag = W.mag - (a.chambered ? 0 : 0); a.reserve--; a.inserted = true; } else { const n = Math.min(W.mag - a.mag, a.reserve); a.mag += n; a.reserve -= n; }
    if (!a.chambered && a.mag > 0) { a.chambered = true; a.mag--; }
    if (this.model.userData.P.mag) this.model.userData.P.mag.visible = true; Audio.play('magin');
  },
  hip() { const h = World.head.clone(), f = V3(0, 0, -1).applyQuaternion(World.headQ); f.y = 0; f.normalize(); const r = V3().crossVectors(f, V3(0, 1, 0)); return h.add(V3(0, -0.6, 0)).addScaledVector(r, Input.mainRight ? -0.2 : 0.2).addScaledVector(f, 0.05); },
  fire(W, a) {
    this.nextFire = now() + 1 / W.rate; a.chambered = false;
    if (a.inserted && a.mag > 0) { a.mag--; a.chambered = true; }
    if (!a.chambered && a.reserve > 0) { this.reloadAt = now() + (W.shells ? 1.6 : 1.2); Audio.play('magout'); this.stats.reloads++; }
    let { o, d } = this.muzzle(); const seed = (Math.random() * 1e9) | 0;
    if (G.desktop) { o = World.head.clone(); d = V3(0, 0, -1).applyQuaternion(World.headQ); } // viseur au centre de l'écran
    const ao = toArena(o), ad = d.clone().transformDirection(World.arena.matrixWorld.clone().invert()).normalize();
    // effet local immédiat
    const res = resolveShot(G.side, this.cur, ao, ad, seed, false);
    FX.shot(W, ao, res.ends, res.kinds); Audio.play(W.sfx, null, 1);
    Net.act({ t: 'fire', w: this.cur, o: ao.toArray(), d: ad.toArray(), seed });
    this.recoil += W.recoil; Input.pulse('main', W.hap[0], W.hap[1]);
    if (W.pellets > 1 || W.recoil > 8) Input.pulse('off', W.hap[0] * 0.5, W.hap[1]);
  },
  gadget(main) {
    const me = this.me;
    if (this.cur === 'frag' || this.cur === 'smoke') {
      const n = this.cur === 'frag' ? me.frag : me.smoke; this.model.visible = n > 0;
      // la barre montre la trajectoire exacte : gâchette = la grenade suit la barre
      if (n > 0) this.showArc(main, this.cur); else this.hideArc();
      if (n > 0 && Input.down(main, 0)) this.throwNade(this.cur, main);
    } else if (this.cur === 'medkit') {
      if (Input.down(main, 0)) { if (G.desktop || main.pos.distanceTo(World.head) < 0.45) Net.act({ t: 'med' }); else Audio.play('empty'); }
    } else if (this.cur === 'barricade') {
      this.ghost.visible = false;
      if (G.phase !== 'prep' || me.bar <= 0) { this.cycle(); return; }
      const o = toArena(main.pos), d = V3(0, 0, -1).applyQuaternion(main.q).transformDirection(World.arena.matrixWorld.clone().invert());
      if (d.y < -0.05) {
        const t = -o.y / d.y, p = o.addScaledVector(d, t);
        if (t < 6 && Zone.contains(p, 0.3)) {
          const yaw = Math.atan2(-p.x, -p.z); this.ghost.visible = true; this.ghost.position.set(p.x, 0.575, p.z); this.ghost.rotation.y = yaw;
          if (Input.down(main, 0)) Net.act({ t: 'bar', x: p.x, z: p.z, yaw });
        }
      }
    }
  },
};

// ============================================================ RÉSOLUTION DES TIRS (déterministe, autorité hôte)
function spreadDir(d, deg, R) {
  if (deg < 0.001) return d.clone();
  const a = R() * Math.PI * 2, r = Math.sqrt(R()) * deg * Math.PI / 180;
  const up = Math.abs(d.y) > 0.99 ? V3(1, 0, 0) : V3(0, 1, 0), x = V3().crossVectors(d, up).normalize(), y = V3().crossVectors(x, d).normalize();
  return d.clone().addScaledVector(x, Math.cos(a) * Math.tan(r)).addScaledVector(y, Math.sin(a) * Math.tan(r)).normalize();
}
function resolveShot(side, wid, o, d, seed, apply) {
  const W = WEAPONS[wid], R = rng(seed), ends = [], kinds = [], dmg = [0, 0], head = [false, false];
  for (let i = 0; i < W.pellets; i++) {
    const h = Phys.cast(o, spreadDir(d, W.spread, R), W.range, side);
    ends.push(h.point.toArray()); kinds.push(h.kind);
    if (h.kind === 'head' || h.kind === 'body') { dmg[h.side] += W.dmg * (h.kind === 'head' ? W.head : 1); head[h.side] ||= h.kind === 'head'; }
    if (apply && h.kind === 'shield') G.players[h.side].shield = Math.max(0, G.players[h.side].shield - 6);
    if (apply && h.kind === 'bar') Host.damageBar(h.ref, W.dmg);
  }
  if (apply) for (let s = 0; s < 2; s++) if (dmg[s] > 0) Host.damage(s, dmg[s], o, side, head[s]);
  return { ends: ends.map(a => V3(...a)), kinds };
}

// ============================================================ EFFETS
const FX = {
  list: [], smokes: [],
  add(obj, life, upd) { World.arena.add(obj); this.list.push({ obj, life, t: 0, upd }); },
  sideAware(obj) { const remoteSide = (obj.position.z < 0 ? 0 : 1) !== G.side; markRemote(obj, remoteSide); },
  shot(W, o, ends, kinds) {
    for (let i = 0; i < ends.length; i++) {
      const geo = new THREE.BufferGeometry().setFromPoints([o.clone(), ends[i].clone()]);
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: W.color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending }));
      this.add(line, 0.09, (f, k) => { f.obj.material.opacity = 1 - k; });
      const k = kinds[i]; if (k !== 'none') this.burst(ends[i], k === 'head' || k === 'body' ? 0xff3030 : k === 'shield' || k === 'bar' ? 0x40b0ff : k === 'portal' ? 0xc050ff : 0xffc060, k === 'head' ? 14 : 8, 2.5, 0.3);
    }
    this.flash(o, W.color, 0.07);
  },
  flash(p, c, s) { const m = mesh(new THREE.SphereGeometry(1, 10, 8), M.add(c, 0.9), null); m.position.copy(p); m.scale.setScalar(s); this.sideAware(m); this.add(m, 0.12, (f, k) => { f.obj.scale.setScalar(s * (1 + k)); f.obj.material.opacity = 0.9 * (1 - k); }); },
  burst(p, c, n, speed, life) {
    const pos = new Float32Array(n * 3), vel = [];
    for (let i = 0; i < n; i++) { pos.set([p.x, p.y, p.z], i * 3); vel.push(V3(Math.random() - .5, Math.random() - .2, Math.random() - .5).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.6))); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: c, size: 0.025, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    markRemote(pts, (p.z < 0 ? 0 : 1) !== G.side);
    this.add(pts, life, (f, k, dt) => { const a = g.attributes.position; for (let i = 0; i < n; i++) { vel[i].y -= 6 * dt; a.array[i * 3] += vel[i].x * dt; a.array[i * 3 + 1] += vel[i].y * dt; a.array[i * 3 + 2] += vel[i].z * dt; } a.needsUpdate = true; f.obj.material.opacity = 1 - k; });
  },
  boom(p, type) {
    if (type === 'frag') {
      Audio.play('boom', p, 1); this.flash(p, 0xffa040, 0.9); this.burst(p, 0xffb040, 60, 7, 0.6); this.burst(p, 0xff6020, 30, 2.5, 1.1);
      const l = new THREE.PointLight(0xff9050, 8, 6); l.position.copy(p); this.add(l, 0.4, (f, k) => { f.obj.intensity = 8 * (1 - k); });
      const d = p.distanceTo(toArena(World.head)); if (d < 8) { Input.pulse('main', clamp(1 - d / 8, 0, 1), 300); Input.pulse('off', clamp(1 - d / 8, 0, 1), 300); }
    } else {
      Audio.play('smoke', p, 0.9);
      const g = new THREE.Group(); g.position.copy(p);
      for (let i = 0; i < 26; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x9aa6b8, transparent: true, opacity: 0, depthWrite: false })); s.position.set((Math.random() - .5) * 2.4, Math.random() * 1.8, (Math.random() - .5) * 2.4); s.scale.setScalar(1 + Math.random() * 0.8); g.add(s); }
      markRemote(g, (p.z < 0 ? 0 : 1) !== G.side);
      this.add(g, 14, (f, k) => { const o = k < 0.1 ? k / 0.1 : k > 0.75 ? (1 - k) / 0.25 : 1; f.obj.children.forEach(s => { s.material.opacity = 0.55 * o; }); });
      this.smokes.push({ p: p.clone().add(V3(0, 0.8, 0)), until: now() + 15 });
    }
  },
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i]; f.t += dt; const k = Math.min(1, f.t / f.life); f.upd?.(f, k, dt);
      if (k >= 1) { World.arena.remove(f.obj); f.obj.geometry?.dispose?.(); f.obj.material?.dispose?.(); this.list.splice(i, 1); }
    }
    this.smokes = this.smokes.filter(s => s.until > now());
  },
  smokeBlocks(a, b) { for (const s of this.smokes) { const ab = b.clone().sub(a), t = clamp(s.p.clone().sub(a).dot(ab) / Math.max(1e-4, ab.lengthSq()), 0, 1); if (a.clone().addScaledVector(ab, t).distanceTo(s.p) < 2.2) return true; } return false; },
};

// ============================================================ JOUEURS (données partagées)
function newPlayer(side, isBot = false) {
  return { side, isBot, head: V3(0, 1.65, SIDE_SIGN(side) * 2), hq: new THREE.Quaternion(), rh: V3(), rq: new THREE.Quaternion(), lh: V3(), lq: new THREE.Quaternion(), item: 'rifle',
    shieldUp: false, shieldPos: V3(), hp: MAXHP, alive: true, shield: 100, frag: 2, smoke: 1, med: 1, bar: 2, avatar: null };
}
function poseOf(p) { return [...p.head.toArray(), ...p.hq.toArray(), ...p.rh.toArray(), ...p.rq.toArray(), ...p.lh.toArray(), ...p.lq.toArray(), p.item, p.shieldUp ? 1 : 0]; }
function applyPose(p, a) { p.head.fromArray(a, 0); p.hq.fromArray(a, 3); p.rh.fromArray(a, 7); p.rq.fromArray(a, 10); p.lh.fromArray(a, 14); p.lq.fromArray(a, 17); p.item = a[21]; p.shieldUp = !!a[22]; updateShieldPos(p); }
function updateShieldPos(p) { p.shieldPos.copy(p.lh).add(V3(0, 0.05, -0.12).applyQuaternion(p.lq)); }

// ============================================================ HÔTE (autorité : manches, dégâts, grenades, IA)
const Host = {
  handle(side, m) {
    const p = G.players[side]; if (!p) return;
    if (G.tuto && (m.t === 'zone' || (side === 1 && (m.t === 'fire' || m.t === 'nade')))) return; // tuto : l'IA ne tire pas, pas de défaite
    if (m.t === 'pose') applyPose(p, m.p);
    else if (m.t === 'room') { if (!m.L.stylized) m.L.obs = sanitizeObstacles(m.L.obs, m.L.floor); G.layouts[side] = m.L; (G.baseObs = G.baseObs || [])[side] = m.L.obs.slice(); emit({ t: 'room', side, L: m.L }); }
    else if (m.t === 'ghost') { const L = G.layouts[side]; if (L) { const i = L.obs.findIndex(o => Math.hypot(o.x - m.x, o.z - m.z) < 0.05); if (i >= 0) { L.obs.splice(i, 1); G.layouts[side] = { ...L, obs: [...L.obs] }; emit({ t: 'room', side, L: G.layouts[side] }); } } }
    else if (m.t === 'fire') { if (G.phase === 'combat' && p.alive) { const o = V3(...m.o), d = V3(...m.d).normalize(); const r = resolveShot(side, m.w, o, d, m.seed, true); emit({ t: 'shot', s: side, w: m.w, o: m.o, e: r.ends.map(v => v.toArray()), k: r.kinds }); } }
    else if (m.t === 'nade') { const k = m.type === 'frag' ? 'frag' : 'smoke'; if (p[k] > 0 && p.alive && (G.phase === 'combat' || G.phase === 'prep')) { p[k]--; G.grenades.push({ id: G.nextId++, type: k, p: V3(...m.p), v: V3(...m.v).clampLength(0, 17), t: 0, fuse: k === 'frag' ? 2.8 : 1.6, src: side }); } }
    else if (m.t === 'bar') { if (G.phase === 'prep' && p.bar > 0 && Math.sign(m.z) === SIDE_SIGN(side) && Math.abs(m.z) > 0.4) { p.bar--; G.barricades.push({ id: G.nextId++, x: m.x, z: m.z, yaw: m.yaw, hp: 320, side }); Phys.rebuild(); emit({ t: 'bars', b: G.barricades.map(b => [b.id, b.x, b.z, b.yaw, b.hp]) }); } }
    else if (m.t === 'med') { if (p.med > 0 && p.alive && p.hp < MAXHP) { p.med--; p.hp = Math.min(MAXHP, p.hp + 45); emit({ t: 'heal', s: side }); } }
    else if (m.t === 'seal') { if (G.phase === 'combat' && G.portalOpen && !G.sealUsed[side]) { G.sealUsed[side] = true; this.closePortal(SEAL_TIME); } }
    else if (m.t === 'zone') { if (m.portal && (G.phase === 'combat' || G.phase === 'prep')) { p.hp = 0; p.alive = false; this.endRound(1 - side, 'Portail traversé'); } else if (!m.portal && G.phase === 'combat') this.endRound(1 - side, 'Sortie de zone'); }
    else if (m.t === 'kick') {
      const g = G.grenades.find(x => x.id === m.id);
      if (g && p.alive && g.p.y < 0.7 && Math.sign(g.p.z) === SIDE_SIGN(side) && Math.hypot(g.p.x - p.head.x, g.p.z - p.head.z) < 1.5 && !(g.kickT > now())) {
        g.v.set(...m.v).clampLength(0, 14); g.p.y = Math.max(g.p.y, 0.08); g.kickT = now() + 0.18; g.fuse = Math.max(g.t + 1.6, Math.min(g.fuse, g.t + 2.5)); g.src = side;
        emit({ t: 'kicked', p: g.p.toArray() });
      }
    }
    else if (m.t === 'prim') p.item = m.w;
    else if (m.t === 'rematch' && side === 0 && G.phase === 'over') { G.scores = [0, 0]; G.round = 0; this.startPrep(); }
  },
  damage(s, amount, from, src, head) {
    const p = G.players[s]; if (!p || !p.alive || G.phase !== 'combat') return;
    if (G.tuto) { if (s === G.side) return; p.hp = Math.max(0, p.hp - amount); emit({ t: 'hurt', s, from: from.toArray(), d: amount }); if (src !== s) emit({ t: 'hit', s: src, head }); if (p.hp <= 0) { p.hp = MAXHP; emit({ t: 'dead', s }); } return; }
    p.hp = Math.max(0, p.hp - amount); emit({ t: 'hurt', s, from: from.toArray(), d: amount });
    if (src !== s) emit({ t: 'hit', s: src, head });
    if (p.hp <= 0) { p.alive = false; emit({ t: 'dead', s }); this.endRound(1 - s, 'Élimination'); }
  },
  damageBar(b, d) { if (!b) return; b.hp -= d; if (b.hp <= 0) { G.barricades = G.barricades.filter(x => x !== b); Phys.rebuild(); emit({ t: 'boomfx', p: [b.x, 0.6, b.z] }); } emit({ t: 'bars', b: G.barricades.map(b => [b.id, b.x, b.z, b.yaw, b.hp]) }); },
  closePortal(sec) { G.portalOpen = false; G.reopenAt = now() + sec; },
  startPrep() {
    // les meubles retirés pendant la manche précédente réapparaissent
    for (let s = 0; s < 2; s++) { const L = G.layouts[s], base = G.baseObs?.[s]; if (L && base && base.length !== L.obs.length) { G.layouts[s] = { ...L, obs: base.map(o => ({ ...o, removed: undefined })) }; emit({ t: 'room', side: s, L: G.layouts[s] }); } }
    G.round++; G.surgeDone = false; G.sealUsed = [false, false]; G.portalOpen = false; G.grenades = []; G.barricades = []; Phys.rebuild();
    for (const p of G.players) if (p) Object.assign(p, { hp: MAXHP, alive: true, shield: 100, frag: 2, smoke: 1, med: 1, bar: 2 });
    G.phase = 'prep'; G.phaseEnd = now() + PREP; emit({ t: 'respawn' }); emit({ t: 'bars', b: [] });
    if (G.bot) G.bot.reset();
  },
  endRound(winner, reason) {
    if (G.tuto) return;
    if (G.phase !== 'combat' && G.phase !== 'prep') return;
    if (winner === 0 || winner === 1) G.scores[winner]++;
    G.lastWinner = winner; G.lastReason = reason; G.portalOpen = false; G.phase = 'end'; G.phaseEnd = now() + ROUNDEND;
  },
  tick(dt) {
    const t = now();
    if (G.tuto && G.phase !== 'wait') { // tuto : combat permanent, munitions et gadgets infinis
      if (G.phase !== 'combat') { G.phase = 'combat'; G.portalOpen = true; }
      G.phaseEnd = t + 600; G.sealUsed[G.side] = false;
      const me = G.players[G.side]; if (me) { me.frag = Math.max(me.frag, 1); me.smoke = Math.max(me.smoke, 1); me.med = Math.max(me.med, 1); }
      for (const a of Object.values(Local.ammo)) a.reserve = Math.max(a.reserve, 3);
    }
    if (G.phase === 'wait' && G.layouts[0] && G.layouts[1] && G.players[0] && G.players[1]) this.startPrep();
    else if (G.phase === 'prep' && t >= G.phaseEnd) { G.phase = 'combat'; G.phaseEnd = t + COMBAT; G.portalOpen = true; }
    else if (G.phase === 'combat') {
      if (!G.portalOpen && t >= G.reopenAt) G.portalOpen = true;
      const rem = G.phaseEnd - t;
      if (!G.surgeDone && rem <= SURGE_AT) { G.surgeDone = true; this.closePortal(SURGE_TIME); }
      if (rem <= 0) { const [a, b] = G.players; this.endRound(a.hp === b.hp ? 2 : a.hp > b.hp ? 0 : 1, 'Temps écoulé'); }
    } else if (G.phase === 'end' && t >= G.phaseEnd) { if (G.scores[0] >= WIN_ROUNDS || G.scores[1] >= WIN_ROUNDS) G.phase = 'over'; else this.startPrep(); }
    // Bouclier
    for (const p of G.players) if (p) p.shield = clamp(p.shield + (p.shieldUp && p.shield > 0 ? -6 : 12) * dt, 0, 100);
    // Grenades
    for (let i = G.grenades.length - 1; i >= 0; i--) {
      const g = G.grenades[i]; g.t += dt; this.stepNade(g, dt);
      if (g.t >= g.fuse) {
        G.grenades.splice(i, 1); emit({ t: 'boom', p: g.p.toArray(), type: g.type });
        if (g.type === 'frag') {
          for (const p of G.players) { if (!p || !p.alive) continue; const c = V3(p.head.x, p.head.y - 0.4, p.head.z), d = c.distanceTo(g.p); if (d < 4 && Phys.sight(g.p.clone().add(V3(0, 0.1, 0)), c)) this.damage(p.side, 95 * (1 - d / 4) + 8, g.p, g.src, false); }
          for (const b of [...G.barricades]) if (Math.hypot(b.x - g.p.x, b.z - g.p.z) < 4) this.damageBar(b, 140);
        }
      }
    }
    if (G.bot) { G.bot.update(dt); if (!G.tuto) this.botKick(); }
  },
  // l'IA renvoie parfois du pied les grenades qui arrivent à ses pieds
  botKick() {
    const b = G.bot, foe = G.players[0]; if (!b || !foe || !G.players[1]?.alive) return;
    for (const g of G.grenades) {
      if (g.botTry || g.p.z <= 0 || g.p.y > 0.3 || g.src === 1) continue;
      if (Math.hypot(g.p.x - b.pos[0], g.p.z - b.pos[1]) > 0.9) continue;
      g.botTry = true; if (Math.random() > 0.15 + b.pr.nade * 1.5) continue;
      g.v.copy(kickVel(g.p, V3(foe.head.x + (Math.random() - 0.5) * 1.2, 0, foe.head.z + (Math.random() - 0.5) * 1.2))); g.p.y = 0.08; g.src = 1; g.fuse = Math.max(g.t + 1.6, Math.min(g.fuse, g.t + 2.5));
      emit({ t: 'kicked', p: g.p.toArray() });
    }
  },
  stepNade(g, dt) { const n = Math.ceil(dt / NADE_DT); for (let i = 0; i < n; i++) this.stepNade1(g, dt / n); },
  stepNade1(g, dt) {
    const r = 0.045, prev = g.p.clone(), prevZ = prev.z; g.v.y -= 9.81 * dt; g.p.addScaledVector(g.v, dt);
    if (g.p.y < r) { g.p.y = r; g.v.y = Math.abs(g.v.y) * 0.4; g.v.x *= 0.7; g.v.z *= 0.7; }
    if (Math.sign(prevZ) !== Math.sign(g.p.z) && prevZ !== 0) { const t = prevZ / (prevZ - g.p.z); const x = lerp(prev.x, g.p.x, t), y = lerp(prev.y, g.p.y, t); if (!G.portalOpen || !insideAperture(x, y, 0.05)) { g.p.z = prevZ; g.v.z *= -0.4; } }
    for (const b of Phys.boxes) {
      const [lx, ly, lz] = Phys.toLocal(b, g.p.x, g.p.y, g.p.z), px = b.hx + r - Math.abs(lx), py = b.hy + r - Math.abs(ly), pz = b.hz + r - Math.abs(lz);
      if (px > 0 && py > 0 && pz > 0) {
        const vx = g.v.x * b.c - g.v.z * b.s, vz = g.v.x * b.s + g.v.z * b.c; let nvx = vx, nvz = vz, nlx = lx, nly = ly, nlz = lz;
        const floorBox = ly < 0 && b.y - b.hy < r + 0.01; // jamais repoussée sous le sol
        if ((px < py || floorBox) && px < pz) { nlx += Math.sign(lx) * px; nvx = -vx * 0.4; } else if (py < pz && !floorBox) { nly += Math.sign(ly) * py; g.v.y = -g.v.y * 0.4; } else { nlz += Math.sign(lz) * pz; nvz = -vz * 0.4; }
        g.p.set(b.x + nlx * b.c + nlz * b.s, b.y + nly, b.z - nlx * b.s + nlz * b.c);
        g.v.x = nvx * b.c + nvz * b.s; g.v.z = -nvx * b.s + nvz * b.c;
      }
    }
  },
  snapshot() {
    return { t: 'st', ph: G.phase, rem: Math.max(0, G.phaseEnd - now()), rd: G.round, sc: G.scores, op: G.portalOpen, su: G.sealUsed, w: G.lastWinner, why: G.lastReason,
      pl: G.players.map(p => p && [p.hp, p.alive ? 1 : 0, Math.round(p.shield), p.frag, p.smoke, p.med, p.bar, p.isBot ? 1 : 0, poseOf(p)]),
      n: G.grenades.map(g => [g.id, +g.p.x.toFixed(3), +g.p.y.toFixed(3), +g.p.z.toFixed(3), g.type]) };
  },
};

// Diffusion d'un événement : appliqué localement + envoyé à l'invité
function emit(ev) { Client.onEvent(ev); Net.send(ev); }

// ============================================================ CLIENT (affichage de l'état, événements)
const Client = {
  nades: new Map(), bars: new Map(), lastPhase: null,
  onEvent(ev) {
    switch (ev.t) {
      case 'room': { const B = Match.base || (Match.base = [null, null]); if (!B[ev.side] || ev.L.obs.length >= B[ev.side].length) B[ev.side] = ev.L.obs.slice(); }
        G.layouts[ev.side] = ev.L; if (ev.side === G.side) Zone.obs = ev.L.obs; Match.rebuildRooms(); break;
      case 'shot': if (ev.s !== G.side && ev.k && ev.k.includes('shield') && Local.shMesh && Local.shieldUp) { Local.shMesh.hit = 1; Input.pulse('off', 0.6, 60); }
      if (ev.s !== G.side) { const W = WEAPONS[ev.w]; Audio.play(W.sfx, V3(...ev.o), 1); FX.shot(W, V3(...ev.o), ev.e.map(a => V3(...a)), ev.k); } break;
      case 'hurt': if (ev.s === G.side) { HUDX.damage(ev.d); Audio.play('hurt', null, 0.7); Input.pulse('main', 0.8, 120); Input.pulse('off', 0.8, 120); } else G.players[ev.s]?.avatar?.userData && (G.players[ev.s].flash = 1); break;
      case 'hit': if (ev.s === G.side) { HUDX.hitMarker(ev.head); Audio.play('hit', null, ev.head ? 0.8 : 0.5); } break;
      case 'dead': { const p = G.players[ev.s]; if (p) FX.burst(p.head.clone(), 0x40c0ff, 70, 3, 1); break; }
      case 'boom': FX.boom(V3(...ev.p), ev.type); break;
      case 'boomfx': FX.boom(V3(...ev.p), 'frag'); break;
      case 'heal': Audio.play('heal', G.players[ev.s]?.head, 0.8); break;
      case 'respawn': Local.resetAmmo(); break;
      case 'bars': this.syncBars(ev.b); break;
      case 'kicked': Audio.play('shell', V3(...ev.p), 1); FX.burst(V3(...ev.p), 0xffa040, 14, 1.5, 0.3); break;
    }
  },
  applyState(st) { // invité uniquement
    G.phase = st.ph; G.phaseEnd = now() + st.rem; G.round = st.rd; G.scores = st.sc; G.portalOpen = st.op; G.sealUsed = st.su; G.lastWinner = st.w; G.lastReason = st.why;
    st.pl.forEach((a, s) => {
      if (!a) return; if (!G.players[s]) G.players[s] = newPlayer(s, !!a[7]);
      const p = G.players[s]; [p.hp, p.alive, p.shield, p.frag, p.smoke, p.med, p.bar] = [a[0], !!a[1], a[2], a[3], a[4], a[5], a[6]];
      if (s !== G.side) { p.target = a[8]; } 
    });
    const seen = new Set();
    for (const [id, x, y, z, type] of st.n) { seen.add(id); let g = this.nades.get(id); if (!g) { g = { obj: buildItem(type), p: V3(x, y, z) }; World.arena.add(g.obj); this.nades.set(id, g); } g.p.set(x, y, z); }
    for (const [id, g] of this.nades) if (!seen.has(id)) { World.arena.remove(g.obj); this.nades.delete(id); }
  },
  syncBars(list) {
    G.barricades = list.map(([id, x, z, yaw, hp]) => ({ id, x, z, yaw, hp, ref: null }));
    const ids = new Set(list.map(b => b[0]));
    for (const [id, o] of this.bars) if (!ids.has(id)) { World.arena.remove(o); this.bars.delete(id); }
    for (const b of G.barricades) {
      let o = this.bars.get(b.id);
      if (!o) { o = new THREE.Group(); mesh(new THREE.BoxGeometry(0.1, 1.2, 0.16), M.metal(), o, -0.65, 0.6, 0); mesh(new THREE.BoxGeometry(0.1, 1.2, 0.16), M.metal(), o, 0.65, 0.6, 0); mesh(new THREE.BoxGeometry(1.4, 0.12, 0.3), M.dark(), o, 0, 0.06, 0); o.userData.field = mesh(new THREE.PlaneGeometry(1.2, 1), M.add(0x40a0ff, 0.4), o, 0, 0.62, 0); o.position.set(b.x, 0, b.z); o.rotation.y = b.yaw; markRemote(o, (b.z < 0 ? 0 : 1) !== G.side); World.arena.add(o); this.bars.set(b.id, o); Audio.play('place', V3(b.x, 0.5, b.z)); }
      o.userData.field.material.color.setHSL(lerp(0, 0.55, b.hp / 320), 1, 0.55);
    }
    if (G.isHost) { const keep = G.barricades; G.barricades = keep.map(b => Object.assign(b, { side: Math.sign(b.z) < 0 ? 0 : 1 })); }
    Phys.rebuild();
  },
  update(dt) {
    // Grenades (affichage)
    if (G.isHost) {
      const seen = new Set();
      for (const g of G.grenades) { seen.add(g.id); let n = this.nades.get(g.id); if (!n) { n = { obj: buildItem(g.type), p: g.p }; World.arena.add(n.obj); this.nades.set(g.id, n); } n.p = g.p; }
      for (const [id, n] of this.nades) if (!seen.has(id)) { World.arena.remove(n.obj); this.nades.delete(id); }
    }
    for (const n of this.nades.values()) { n.obj.position.lerp(n.p, G.isHost ? 1 : 0.4); n.obj.rotation.x += dt * 8; const rs = (n.obj.position.z < 0 ? 0 : 1) !== G.side; if (n.rs !== rs) { n.rs = rs; markRemote(n.obj, rs); } }
    // Avatars adverses (interpolés)
    for (const p of G.players) {
      if (!p || p.side === G.side) continue;
      if (p.target) { const tmp = this.tmpP || (this.tmpP = newPlayer(p.side)); applyPose(tmp, p.target); const k = 1 - Math.exp(-dt * 18); p.head.lerp(tmp.head, k); p.hq.slerp(tmp.hq, k); p.rh.lerp(tmp.rh, k); p.rq.slerp(tmp.rq, k); p.lh.lerp(tmp.lh, k); p.lq.slerp(tmp.lq, k); p.item = tmp.item; p.shieldUp = tmp.shieldUp; updateShieldPos(p); }
      if (!p.avatar) { p.avatar = buildAvatar(p.side, p.isBot); World.arena.add(p.avatar); }
      const u = p.avatar.userData; p.avatar.visible = p.alive;
      u.head.position.copy(p.head); u.head.quaternion.copy(p.hq);
      const f = V3(0, 0, -1).applyQuaternion(p.hq); f.y = 0; if (f.lengthSq() > 1e-4) { u.torso.position.copy(p.head); u.torso.rotation.y = Math.atan2(-f.x, -f.z); }
      u.rh.position.copy(p.rh); u.rh.quaternion.copy(p.rq); u.lh.position.copy(p.lh); u.lh.quaternion.copy(p.lq);
      u.shield.visible = p.shieldUp && p.shield > 0;
      if (u.item !== p.item) { if (u.gun) u.rh.remove(u.gun); u.gun = buildItem(p.item, p.isBot ? 0xffaa20 : COL.b); markRemote(u.gun); u.rh.add(u.gun); u.item = p.item; }
      p.flash = Math.max(0, (p.flash || 0) - dt * 4); u.visor.material.color.setHex(p.flash > 0.1 ? 0xffffff : (p.isBot ? 0xffaa20 : p.side === 0 ? COL.a : COL.b));
    }
    if (this.lastPhase !== G.phase) { HUDX.onPhase(G.phase); this.lastPhase = G.phase; }
    if (Match.portal) { const u = Match.portal.userData; u.closed = lerp(u.closed, G.portalOpen ? 0 : 1, 1 - Math.exp(-dt * 3)); u.energyMat.uniforms.open.value = 1 - u.closed; if (G.portalOpen !== this.lastOpen) { Audio.play(G.portalOpen ? 'open' : 'close', null, 0.8); this.lastOpen = G.portalOpen; } }
  },
};

// ============================================================ RÉSEAU (PeerJS, pair-à-pair, gratuit)
const Net = {
  peer: null, conn: null, code: null, lastPose: 0, lastState: 0,
  send(m) { if (this.conn && this.conn.open) try { this.conn.send(m); } catch { } },
  act(m) { const S = Local.stats; if (S) { const k = m.t === 'nade' ? m.type : m.t; if (k in S) S[k]++; } if (G.isHost) Host.handle(G.side, m); else this.send(m); },
  makeCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c = ''; for (let i = 0; i < 6; i++) c += A[Math.floor(Math.random() * A.length)]; return c; },
  id: c => 'portalbreach-v1-' + c,
  hostAs(code) {
    return new Promise((res, rej) => {
      if (typeof Peer === 'undefined') return rej(new Error('PeerJS indisponible'));
      const peer = new Peer(this.id(code)); this.peer = peer; this.code = code;
      peer.on('open', () => res(code)); peer.on('error', e => rej(e));
      peer.on('connection', c => { if (this.conn && this.conn.open) { c.on('open', () => c.close()); return; } this.bind(c); });
    });
  },
  join(code) {
    return new Promise((res, rej) => {
      if (typeof Peer === 'undefined') return rej(new Error('PeerJS indisponible'));
      const peer = new Peer(); this.peer = peer; let done = false;
      const fail = e => { if (!done) { done = true; rej(e); } };
      peer.on('error', fail); setTimeout(() => fail(new Error('Délai dépassé')), 9000);
      peer.on('open', () => { const c = peer.connect(this.id(code), { reliable: true }); c.on('open', () => { if (done) return; done = true; this.bind(c); res(); }); c.on('error', fail); });
    });
  },
  async publicMatch() {
    for (let n = 1; n <= 4; n++) { try { await this.join('PUB' + n); return 'guest'; } catch { try { this.peer?.destroy(); } catch { } } }
    for (let n = 1; n <= 4; n++) { try { await this.hostAs('PUB' + n); return 'host'; } catch { try { this.peer?.destroy(); } catch { } } }
    throw new Error('Aucun salon public disponible');
  },
  bind(c) {
    this.conn = c;
    c.on('data', m => {
      if (G.isHost) { if (m.t === 'hello') { G.players[1] = newPlayer(1); G.players[1].item = m.prim; HUDX.msg('ADVERSAIRE CONNECTÉ', 'Synchronisation des pièces…', 3); for (let s = 0; s < 2; s++) if (G.layouts[s]) this.send({ t: 'room', side: s, L: G.layouts[s] }); this.send({ t: 'bars', b: [] }); } else Host.handle(1, m); }
      else { if (m.t === 'st') Client.applyState(m); else Client.onEvent(m); }
    });
    c.on('close', () => { HUDX.msg('CONNEXION PERDUE', "L'adversaire a quitté la partie", 5); if (G.isHost) { G.players[1] = null; G.layouts[1] = null; G.phase = 'wait'; Match.rebuildRooms(); } });
    if (!G.isHost) c.send({ t: 'hello', prim: prefs.get('prim', 'rifle') });
  },
  tick() {
    const t = now(), me = G.players[G.side]; if (!me) return;
    if (!G.isHost && t - this.lastPose > 0.05) { this.lastPose = t; this.send({ t: 'pose', p: poseOf(me) }); }
    if (G.isHost && this.conn && t - this.lastState > 0.066) { this.lastState = t; this.send(Host.snapshot()); }
  },
  close() { try { this.conn?.close(); } catch { } try { this.peer?.destroy(); } catch { } this.conn = this.peer = null; },
};

// ============================================================ IA (côté 1, exécutée par l'hôte)
const PROFILES = [
  { name: 'Recrue', react: 0.95, err: 7.5, speed: 1.0, peek: 1.6, cover: 2.6, nade: 0.05, shield: false },
  { name: 'Soldat', react: 0.6, err: 4.2, speed: 1.3, peek: 2.0, cover: 2.0, nade: 0.12, shield: false },
  { name: 'Vétéran', react: 0.38, err: 2.4, speed: 1.6, peek: 2.3, cover: 1.5, nade: 0.2, shield: true },
  { name: 'Élite', react: 0.22, err: 1.3, speed: 1.9, peek: 2.6, cover: 1.1, nade: 0.3, shield: true },
];
class Bot {
  constructor(L, diff) {
    this.L = L; this.pr = PROFILES[diff]; this.p = G.players[1];
    const b = Geo.bounds(L.floor), cell = 0.25; this.g = { b, cell, w: Math.ceil(b.w / cell), h: Math.ceil(b.d / cell) };
    this.walk = []; for (let x = 0; x < this.g.w; x++) for (let y = 0; y < this.g.h; y++) { const [px, pz] = this.cellPos(x, y); let ok = Geo.sdist([px, pz], L.floor) > 0.35 && pz > 0.9; if (ok) for (const o of L.obs) { if (o.pts) { if (Geo.sdist([px, pz], o.pts) > -0.35) { ok = false; break; } continue; } const X = px - o.x, Z = pz - o.z, c = Math.cos(o.yaw), s = Math.sin(o.yaw); const lx = X * c - Z * s, lz = X * s + Z * c; if (Math.abs(lx) < o.w / 2 + 0.35 && Math.abs(lz) < (o.d || o.w) / 2 + 0.35) { ok = false; break; } } this.walk[x * this.g.h + y] = ok; }
    this.reset();
  }
  cellPos(x, y) { return [this.g.b.x0 + (x + 0.5) * this.g.cell, this.g.b.z0 + (y + 0.5) * this.g.cell]; }
  cellOf(px, pz) { return [clamp(Math.floor((px - this.g.b.x0) / this.g.cell), 0, this.g.w - 1), clamp(Math.floor((pz - this.g.b.z0) / this.g.cell), 0, this.g.h - 1)]; }
  ok(px, pz) { if (px < this.g.b.x0 || px > this.g.b.x1 || pz < this.g.b.z0 || pz > this.g.b.z1) return false; const [x, y] = this.cellOf(px, pz); return this.walk[x * this.g.h + y]; }
  nearest(px, pz) { const [cx, cy] = this.cellOf(px, pz); for (let r = 0; r < 40; r++) for (let x = cx - r; x <= cx + r; x++) for (let y = cy - r; y <= cy + r; y++) if (x >= 0 && y >= 0 && x < this.g.w && y < this.g.h && this.walk[x * this.g.h + y]) return this.cellPos(x, y); return [px, pz]; }
  path(from, to) {
    const [sx, sy] = this.cellOf(...this.nearest(...from)), [tx, ty] = this.cellOf(...this.nearest(...to)), H = this.g.h, key = (x, y) => x * H + y;
    const open = [[sx, sy]], gs = new Map([[key(sx, sy), 0]]), came = new Map(), closed = new Set(); let guard = 0;
    while (open.length && guard++ < 3000) {
      let bi = 0, bf = Infinity; open.forEach(([x, y], i) => { const f = gs.get(key(x, y)) + Math.abs(x - tx) + Math.abs(y - ty); if (f < bf) { bf = f; bi = i; } });
      const [cx, cy] = open.splice(bi, 1)[0], ck = key(cx, cy);
      if (cx === tx && cy === ty) { const out = [to]; let k = ck; while (came.has(k)) { out.unshift(this.cellPos(Math.floor(k / H), k % H)); k = came.get(k); } return out; }
      closed.add(ck);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const nx = cx + dx, ny = cy + dy, nk = key(nx, ny); if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= this.g.w || ny >= H || !this.walk[nk] || closed.has(nk)) continue;
        if (dx && dy && (!this.walk[key(cx + dx, cy)] || !this.walk[key(cx, cy + dy)])) continue;
        const ng = gs.get(ck) + (dx && dy ? 1.414 : 1); if (gs.has(nk) && gs.get(nk) <= ng) continue;
        gs.set(nk, ng); came.set(nk, ck); if (!open.some(([x, y]) => x === nx && y === ny)) open.push([nx, ny]);
      }
    }
    return [to];
  }
  reset() {
    const opts = ['rifle', 'rifle', 'shotgun', 'sniper', 'pistol']; this.w = opts[Math.floor(Math.random() * opts.length)]; this.mag = WEAPONS[this.w].mag;
    const b = this.g.b; this.pos = this.nearest(b.cx, b.z1 - 0.9); this.h = 1.65; this.th = 1.65; this.state = 'idle'; this.timer = 1; this.route = []; this.see = 0; this.unseen = 0; this.next = 0; this.reload = 0; this.barDone = false; this.look = V3(0, 0, -1); this.shield = false;
    this.p.item = this.w;
  }
  head() { return V3(this.pos[0], this.h, this.pos[1]); }
  canSee(a, b) { return !FX.smokeBlocks(a, b) && Phys.sight(a, b); }
  cover(enemy, hide) {
    let best = null, bs = -Infinity;
    for (const o of this.L.obs) {
      if (o.h < 0.85) continue;
      const ax = o.x - enemy.x, az = o.z - enemy.z, al = Math.hypot(ax, az) || 1, ux = ax / al, uz = az / al, r = Math.max(o.w, o.d || o.w) / 2 + 0.45;
      for (const k of [-1, 0, 1]) {
        const cx = o.x + ux * r - uz * k * 0.35, cz = o.z + uz * r + ux * k * 0.35; if (!this.ok(cx, cz)) continue;
        if (this.canSee(V3(cx, 1.0, cz), enemy)) continue;
        let px = cx - uz * (k >= 0 ? 0.6 : -0.6), pz = cz + ux * (k >= 0 ? 0.6 : -0.6); if (!this.ok(px, pz)) { px = cx; pz = cz; }
        const peek = this.canSee(V3(px, 1.65, pz), enemy);
        let sc = (peek ? 3 : 0) - Math.hypot(cx - this.pos[0], cz - this.pos[1]) * 0.4 + Math.random() * 1.5 + (hide && !peek ? 2 : 0);
        if (Math.hypot(cx - this.pos[0], cz - this.pos[1]) < 0.3) sc -= 1.5;
        if (sc > bs) { bs = sc; best = { c: [cx, cz], p: [px, pz] }; }
      }
    }
    if (best) { this.cov = best; this.route = this.path(this.pos, best.c); }
  }
  follow(dt) {
    if (!this.route.length) return true; const [tx, tz] = this.route[0], sp = this.pr.speed * (this.h < 1.3 ? 0.6 : 1) * dt;
    const dx = tx - this.pos[0], dz = tz - this.pos[1], d = Math.hypot(dx, dz);
    if (d <= sp) { this.pos = [tx, tz]; this.route.shift(); } else this.pos = [this.pos[0] + dx / d * sp, this.pos[1] + dz / d * sp];
    return !this.route.length;
  }
  ballistic(from, to) {
    for (let T = 0.6; T <= 1.6; T += 0.1) {
      const v = to.clone().sub(from).sub(V3(0, -9.81 * 0.5 * T * T, 0)).divideScalar(T); if (v.length() > 17 || Math.abs(v.z) < 0.1) continue;
      const tc = -from.z / v.z; if (tc < 0 || tc > T) continue; const y = from.y + v.y * tc - 4.905 * tc * tc, x = from.x + v.x * tc;
      if (insideAperture(x, y, 0.25)) return v;
    }
    return null;
  }
  update(dt) {
    const p = this.p, E = G.players[0]; if (!p || !E) return;
    if (G.phase === 'prep') {
      if (!this.barDone && this.pr.react < 0.7 && p.bar > 0) { this.barDone = true; const b = this.g.b; const [x, z] = this.nearest(b.x0 + 1 + Math.random() * (b.w - 2), 1.4); Host.handle(1, { t: 'bar', x, z, yaw: Math.atan2(-x, -z) }); }
    } else if (G.phase === 'combat' && p.alive) {
      const eh = E.head.clone(), sees = E.alive && G.portalOpen && this.canSee(this.head(), eh);
      if (sees) { this.see += dt; this.unseen = 0; } else { this.see = 0; this.unseen += dt; }
      if (!G.portalOpen && this.state !== 'regroup') { this.state = 'regroup'; this.cover(eh, true); }
      this.timer -= dt;
      if (this.state === 'idle' || (this.state === 'regroup' && G.portalOpen)) { this.cover(eh, false); this.state = 'move'; }
      else if (this.state === 'regroup') { this.follow(dt); this.th = 1.0; if (p.hp < 55 && p.med > 0) Host.handle(1, { t: 'med' }); if (this.mag < WEAPONS[this.w].mag) { this.mag = WEAPONS[this.w].mag; this.reload = now() + 1.5; } }
      else if (this.state === 'move') { this.th = 1.45; this.shield = this.pr.shield && sees; if (this.follow(dt)) { this.state = 'cover'; this.timer = this.pr.cover * (0.7 + Math.random() * 0.6); } if (sees && this.see > this.pr.react) this.shoot(E, 1.8); }
      else if (this.state === 'cover') {
        this.th = 1.0; this.shield = false;
        if (this.timer <= 0 && this.cov) { this.state = 'peek'; this.timer = this.pr.peek; this.route = this.path(this.pos, this.cov.p); }
        if (this.unseen > 5 && p.frag > 0 && Math.random() < this.pr.nade * dt * 3) { const from = this.head().add(V3(0, 0.2, 0)), v = this.ballistic(from, eh.clone().add(V3(0, -1.3, 0))); if (v) Host.handle(1, { t: 'nade', type: 'frag', p: from.toArray(), v: v.toArray() }); }
        if (p.hp < 45 && p.smoke > 0 && Math.random() < 0.4 * dt) { const from = this.head(), v = this.ballistic(from, V3(this.pos[0] * 0.5, 0, 1.0)); if (v) Host.handle(1, { t: 'nade', type: 'smoke', p: from.toArray(), v: v.toArray() }); }
        if (p.hp < 50 && p.med > 0 && Math.random() < 0.5 * dt) Host.handle(1, { t: 'med' });
      }
      else if (this.state === 'peek') {
        this.th = 1.65; this.follow(dt); if (sees && this.see > this.pr.react) this.shoot(E, 1);
        if (this.timer <= 0) { if (Math.random() < 0.35) { this.cover(eh, false); this.state = 'move'; } else { this.state = 'cover'; this.timer = this.pr.cover; this.route = this.path(this.pos, this.cov.c); } }
      }
      if (sees) this.look.copy(eh).sub(this.head()).normalize();
    }
    this.h = lerp(this.h, this.th, 1 - Math.exp(-dt * 6));
    const hd = this.head(), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(V3(), this.look, V3(0, 1, 0)));
    p.head.copy(hd); p.hq.copy(q); p.rh.copy(hd).add(V3(0.18, -0.25, -0.4).applyQuaternion(q)); p.rq.copy(q);
    p.lh.copy(hd).add((this.shield ? V3(-0.1, -0.15, -0.45) : V3(-0.15, -0.3, -0.3)).applyQuaternion(q)); p.lq.copy(q); p.shieldUp = this.shield; p.item = this.w; updateShieldPos(p);
  }
  shoot(E, mul) {
    if (now() < this.next || now() < this.reload) return; const W = WEAPONS[this.w];
    if (this.mag <= 0) { this.mag = W.mag; this.reload = now() + 2.2; return; }
    const q = this.p.hq, muzzle = this.head().add(V3(0.18, -0.22, -0.5).applyQuaternion(q));
    const aim = E.head.clone().add(V3(0, Math.random() < 0.7 ? -0.45 : 0, 0)), d = aim.sub(muzzle).normalize(), err = this.pr.err * mul * (E.shieldUp ? 1.2 : 1) * Math.PI / 180;
    d.applyEuler(new THREE.Euler((Math.random() - .5) * 2 * err, (Math.random() - .5) * 2 * err, 0));
    const r = resolveShot(1, this.w, muzzle, d.normalize(), (Math.random() * 1e9) | 0, true);
    emit({ t: 'shot', s: 1, w: this.w, o: muzzle.toArray(), e: r.ends.map(v => v.toArray()), k: r.kinds });
    this.mag--; this.next = now() + (1 / W.rate) * (W.auto ? (Math.random() < 0.25 ? 4 : 1.2) : 1.2 + Math.random() * 0.8);
  }
}

// ============================================================ ZONE DE JEU (sécurité)
const Zone = {
  poly: [], side: 0, outT: 0, beepT: 0, warn: 0, armedCombat: false, armedPortal: false, ring: null,
  obs: [], ghostT: new Map(),
  setup(L, side) {
    this.poly = L.floor; this.side = side; this.obs = L.obs; if (this.ring) World.arena.remove(this.ring);
    this.ring = new THREE.Group();
    for (let i = 0; i < this.poly.length; i++) { const [ax, az] = this.poly[i], [bx, bz] = this.poly[(i + 1) % this.poly.length]; const len = Math.hypot(bx - ax, bz - az); if (len < 0.05) continue;
      const m = mesh(new THREE.PlaneGeometry(len, 2.4, Math.ceil(len * 5), 12), new THREE.MeshBasicMaterial({ color: 0xff3050, wireframe: true, transparent: true, opacity: 0, depthWrite: false }), this.ring, (ax + bx) / 2, 1.2, (az + bz) / 2); m.rotation.y = Math.atan2(-(bz - az), bx - ax); }
    World.arena.add(this.ring);
  },
  contains(p, m = 0.1) { return this.poly.length > 2 && Geo.sdist([p.x, p.z], this.poly) > m && p.z * SIDE_SIGN(this.side) > m; },
  update(dt) {
    if (this.poly.length < 3) return; const h = toArena(World.head);
    const d = Geo.sdist([h.x, h.z], this.poly), dp = h.z * SIDE_SIGN(this.side);
    this.warn = Math.max(clamp(1 - d / 0.45, 0, 1), clamp(1 - dp / 0.6, 0, 1));
    this.ring.children.forEach(m => m.material.opacity = this.warn * 0.6);
    if (this.warn > 0.01 && (this.beepT -= dt) <= 0) { this.beepT = lerp(0.8, 0.15, this.warn); Input.pulse('main', 0.2 + 0.5 * this.warn, 50); Input.pulse('off', 0.2 + 0.5 * this.warn, 50); if (this.warn > 0.5) Audio.play('warn', null, 0.4 * this.warn); }
    const inGame = G.phase === 'combat' || G.phase === 'prep';
    if (inGame && dp < -0.03 && insideAperture(h.x, h.y) && G.players[G.side]?.alive) { Net.act({ t: 'zone', portal: true }); HUDX.msg('PORTAIL TRAVERSÉ', 'Le portail ne se franchit jamais physiquement', 3, '#ff4455'); }
    if (G.phase === 'combat' && (d < -0.15 || dp < -0.03)) { this.outT += dt; if (this.outT > 0.75) { this.outT = -99; Net.act({ t: 'zone', portal: false }); HUDX.msg('SORTIE DE ZONE', 'Manche perdue', 3, '#ff4455'); } } else if (this.outT > 0) this.outT = 0;
    if (G.phase !== 'combat') this.outT = 0;
    if (G.desktop) return;
    // Anti-triche : un "meuble" que le corps traverse n'existe pas → il est retiré pour les deux joueurs
    const torso = V3(h.x, h.y - 0.75, h.z); // bassin
    for (const o of this.obs) {
      if (o.removed) continue;
      const X = torso.x - o.x, Z = torso.z - o.z, c = Math.cos(o.yaw), sn = Math.sin(o.yaw), lx = X * c - Z * sn, lz = X * sn + Z * c;
      const inside = torso.y < o.h - 0.1 && o.h > 0.3 && (o.pts ? Geo.sdist([torso.x, torso.z], o.pts) > 0.18 : o.shape === 'col' ? Math.hypot(X, Z) < o.w / 2 - 0.18 : Math.abs(lx) < o.w / 2 - 0.18 && Math.abs(lz) < (o.d || o.w) / 2 - 0.18);
      const t = inside ? (this.ghostT.get(o) || 0) + dt : 0; this.ghostT.set(o, t);
      if (t > 2.0) { o.removed = true; Net.act({ t: 'ghost', x: o.x, z: o.z }); HUDX.msg('MEUBLE FANTÔME', 'Traversé : retiré jusqu\'à la prochaine manche', 3, '#ffc23d'); }
    }
  },
};

// ============================================================ HUD & MENUS EN XR
const HUDX = {
  hover: -1, diagOn: false,
  toggleDiag() {
    this.diagOn = !this.diagOn;
    if (!this.diagP) { this.diagP = new Panel(1.0, 0.5, 1000); World.scene.add(this.diagP.mesh); }
    this.diagP.mesh.visible = this.diagOn;
  },
  updateDiag(frame) {
    if (!this.diagOn || !this.diagP) return; if ((this.diagT2 = (this.diagT2 || 0) - 1) > 0) return; this.diagT2 = 15;
    const P = this.diagP; P.frame('#ffc23d'); P.text('DIAGNOSTIC DES MAINS · ' + VERSION, 0.5, 0.08, 34, '#ffc23d');
    Input.diagnose(frame).slice(0, 11).forEach((l, i) => P.text(l.slice(0, 110), 0.03, 0.18 + i * 0.075, 19, '#e6f6ff', 'left', 500)); P.commit();
    this.place(P.mesh, 0.75, 0.15, -1.1, 2); P.mesh.rotateY(-0.5);
  },
  banner: null, wrist: null, center: null, menu: null, flash: null, marker: null, centerUntil: 0, dmg: 0, hm: 0, menuOpen: false, buttons: [], lazy: V3(), lazyQ: new THREE.Quaternion(),
  init() {
    this.banner = new Panel(0.62, 0.12, 620); this.wrist = new Panel(0.16, 0.1, 400); this.center = new Panel(0.8, 0.22, 800); this.menu = new Panel(0.9, 0.6, 900);
    for (const p of [this.banner, this.center, this.menu]) World.scene.add(p.mesh);
    Local.offMount.add(this.wrist.mesh); this.wrist.mesh.position.set(0, 0.04, 0.06); this.wrist.mesh.rotation.x = -1.0;
    this.center.mesh.visible = false; this.menu.mesh.visible = false;
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0, depthTest: false, depthWrite: false })); this.flash.renderOrder = 60; World.scene.add(this.flash);
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.008, 0.014, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false })); this.marker.renderOrder = 61; World.scene.add(this.marker);
  },
  place(obj, x, y, z, follow = 1) { obj.position.copy(World.head).add(V3(x, y, z).applyQuaternion(follow === 1 ? World.headQ : this.lazyQ)); obj.quaternion.copy(follow === 1 ? World.headQ : this.lazyQ); },
  msg(t, s = '', sec = 3, color = '#e6f6ff') { const P = this.center; P.frame(color); P.text(t, 0.5, 0.4, 70, color); P.text(s, 0.5, 0.75, 30, '#8ea6c0', 'center', 500); P.commit(); P.mesh.visible = true; this.centerUntil = now() + sec; },
  damage(d) { this.dmg = clamp(this.dmg + d / 40, 0, 1); },
  hitMarker(head) { this.hm = head ? 0.35 : 0.2; },
  onPhase(ph) {
    const me = G.players[G.side];
    if (ph === 'prep') { this.msg('MANCHE ' + G.round, 'Préparation : portail fermé · posez vos barricades', 4, '#3fe0ff'); Audio.play('round'); }
    else if (ph === 'combat') this.msg('COMBAT !', 'Le portail s\'ouvre', 2.5, '#ff4455');
    else if (ph === 'end') { const w = G.lastWinner, won = w === G.side, draw = w === 2; this.msg(draw ? 'ÉGALITÉ' : won ? 'MANCHE GAGNÉE' : 'MANCHE PERDUE', G.lastReason, 5, draw ? '#ffc23d' : won ? '#3fe0ff' : '#ff4455'); Audio.play(won ? 'win' : 'lose'); }
    else if (ph === 'over') { const mine = G.scores[G.side], th = G.scores[1 - G.side]; this.openMenu(mine > th ? 'VICTOIRE' : 'DÉFAITE', `Score final ${mine} – ${th}`, [...(G.isHost ? [{ label: 'REVANCHE', cb: () => { Net.act({ t: 'rematch' }); this.closeMenu(); } }] : []), { label: 'QUITTER', cb: quitToMenu }]); }
  },
  openMenu(title, sub, buttons, side = false) {
    if (G.desktop) { this.menuOpen = true; this.buttons = buttons; Flat.menu(title, sub, buttons); return; }
    this.menuSide = side; this.menuOpen = true; this.buttons = buttons; this.menuTitle = title; this.menuSub = sub; this.hover = -1; this.drawMenu();
    this.lazyQ.copy(World.headQ); const e = new THREE.Euler().setFromQuaternion(this.lazyQ, 'YXZ'); this.lazyQ.setFromEuler(new THREE.Euler(0, e.y, 0));
    if (side) { this.place(this.menu.mesh, -0.75, -0.35, -0.9, 2); this.menu.mesh.rotateY(0.6); this.menu.mesh.rotateX(-0.35); } else this.place(this.menu.mesh, 0, -0.05, -1.1, 2);
    this.menu.mesh.visible = true;
  },
  closeMenu() { this.menuOpen = false; this.menu.mesh.visible = false; if (G.desktop) Flat.closeMenu(); },
  drawMenu() {
    if (G.desktop) { Flat.setSub(this.menuSub); return; }
    const P = this.menu; P.frame('#3fe0ff'); P.text(this.menuTitle, 0.5, 0.12, 64); P.text(VERSION, 0.97, 0.05, 22, '#8ea6c0', 'right', 600); P.text(this.menuSub || '', 0.5, 0.24, 28, '#8ea6c0', 'center', 500);
    const n = this.buttons.length, cols = n > 4 ? 2 : 1;
    this.buttons.forEach((b, i) => {
      const c = i % cols, r = Math.floor(i / cols), w = cols === 2 ? 0.42 : 0.6, x = cols === 2 ? 0.06 + c * 0.46 : 0.2, rows = Math.ceil(n / cols), gap = Math.min(0.13, 0.64 / rows), bh = gap * 0.8, y = 0.3 + r * gap;
      b.rect = [x, y, w, bh]; const X = P.x, W = P.c.width, H = P.c.height;
      X.fillStyle = i === this.hover ? 'rgba(63,224,255,0.35)' : 'rgba(63,224,255,0.1)'; X.fillRect(x * W, y * H, w * W, bh * H);
      X.strokeStyle = b.color || '#3fe0ff'; X.lineWidth = 3; X.strokeRect(x * W, y * H, w * W, bh * H);
      P.text(b.label, x + w / 2, y + bh / 2, Math.min(30, Math.round(bh * 330)), '#e6f6ff');
    });
    P.commit();
  },
  onMenu(h) { // le rayon touche-t-il le panneau ?
    if (!this.menuOpen || !h) return false; const o = h.pos, d = V3(0, 0, -1).applyQuaternion(h.q), m = this.menu.mesh, n = V3(0, 0, 1).applyQuaternion(m.quaternion), den = d.dot(n);
    if (Math.abs(den) < 1e-4) return false; const t = m.position.clone().sub(o).dot(n) / den; if (t <= 0) return false;
    const q = m.worldToLocal(o.clone().addScaledVector(d, t)); return Math.abs(q.x) < this.menu.w / 2 + 0.03 && Math.abs(q.y) < this.menu.h / 2 + 0.03;
  },
  pointMenu() { // rayon de la main de tir sur le panneau
    const h = Input.state?.main; if (!h || !this.menuOpen) return;
    const o = h.pos, d = V3(0, 0, -1).applyQuaternion(h.q), m = this.menu.mesh, n = V3(0, 0, 1).applyQuaternion(m.quaternion);
    const den = d.dot(n); let hover = -1;
    if (Math.abs(den) > 1e-4) { const t = m.position.clone().sub(o).dot(n) / den; if (t > 0) { const p = m.worldToLocal(o.clone().addScaledVector(d, t)); const u = p.x / this.menu.w + 0.5, v = 0.5 - p.y / this.menu.h; let bd = 0.03; this.buttons.forEach((b, i) => { const [x, y, w, hh] = b.rect, dx = Math.max(x - u, 0, u - x - w), dy = Math.max(y - v, 0, v - y - hh), dd = Math.hypot(dx, dy); if (dd <= bd) { bd = dd; hover = i; } }); } }
    if (hover !== this.hover) { this.hover = hover; this.drawMenu(); if (hover >= 0) { Audio.play('hover', null, 0.3); Input.pulse('main', 0.1, 10); } }
    if (G.desktop && hover < 0) hover = this.hover;
    if (hover >= 0 && Input.down(h, 0)) { Audio.play('click'); const b = this.buttons[hover]; b.cb(); }
  },
  update(dt) {
    const me = G.players[G.side];
    // bandeau supérieur (suit le regard avec retard)
    const e = new THREE.Euler().setFromQuaternion(World.headQ, 'YXZ'), target = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, e.y, 0));
    if (this.lazyQ.angleTo(target) > 0.6 || !this.inited) { this.lazyQ.copy(target); this.inited = true; } else this.lazyQ.slerp(target, 1 - Math.exp(-dt * 1.5));
    this.place(this.banner.mesh, 0, 0.38, -1.4, 2); this.place(this.center.mesh, 0, 0.05, -1.3, 2);
    this.place(this.flash, 0, 0, -0.2); this.place(this.marker, 0, 0, -0.6);
    if (this.center.mesh.visible && now() > this.centerUntil) this.center.mesh.visible = false;
    this.dmg = Math.max(0, this.dmg - dt * 1.5); this.flash.material.opacity = this.dmg * 0.45;
    this.hm -= dt; this.marker.visible = this.hm > 0;
    if (this.menuOpen && !G.desktop) this.pointMenu();
    // contenu (redessiné 5×/s)
    if ((this.t = (this.t || 0) - dt) > 0) return; this.t = 0.2;
    const B = this.banner, rem = Math.ceil(Math.max(0, G.phaseEnd - now())), mm = String(Math.floor(rem / 60)).padStart(2, '0'), ss = String(rem % 60).padStart(2, '0');
    const open = G.portalOpen && G.phase === 'combat', bk = [rem, open, G.scores.join(), G.round, G.phase, G.phase === 'setup' ? this.diag : ''].join('|');
    if (bk !== this.bk) { this.bk = bk;
    B.frame(open ? '#ff4455' : '#3fe0ff');
    B.text(String(G.scores[G.side]), 0.1, 0.5, 64, G.side === 0 ? '#3fe0ff' : '#ff3d9a'); B.text(String(G.scores[1 - G.side]), 0.9, 0.5, 64, G.side === 0 ? '#ff3d9a' : '#3fe0ff');
    B.text('MANCHE ' + Math.max(1, G.round), 0.5, 0.22, 24, '#8ea6c0', 'center', 500); B.text(`${mm}:${ss}`, 0.5, 0.52, 52);
    const label = { setup: 'CONFIGURATION DE LA PIÈCE', wait: G.mode !== 'create' && G.mode !== 'join' && G.mode !== 'public' ? 'GÉNÉRATION DE L\'ARÈNE' : 'EN ATTENTE DE L\'ADVERSAIRE' + (Net.code && !Net.code.startsWith('PUB') ? ' · CODE ' + Net.code : ''), prep: 'PRÉPARATION · PORTAIL FERMÉ', combat: open ? 'COMBAT · PORTAIL OUVERT' : 'PORTAIL FERMÉ · RÉORGANISEZ-VOUS', end: 'FIN DE MANCHE', over: 'FIN DE PARTIE' }[G.phase] || '';
    B.text(G.phase === 'setup' && this.diag ? this.diag.slice(0, 60) : label, 0.5, 0.83, G.phase === 'setup' ? 17 : 22, '#ffc23d', 'center', 600); B.text(VERSION, 0.97, 0.12, 18, '#8ea6c0', 'right', 600); B.commit(); }
    if (!G.desktop && (this.diagT = (this.diagT || 0) - 0.2) <= 0) { this.diagT = 2; this.diag = Input.describe(); }
    const wk = me ? [me.hp | 0, me.shield | 0, Local.ammoText(), me.frag, me.smoke, me.med, me.bar, Zone.warn > 0.3, G.phase, G.sealUsed[G.side]].join('|') : '';
    if (me && wk !== this.wk) {
      this.wk = wk; const P = this.wrist; P.frame(Zone.warn > 0.3 ? '#ff4455' : '#3fe0ff');
      P.text('VIE', 0.06, 0.16, 20, '#8ea6c0', 'left', 600); P.bar(0.2, 0.09, 0.74, 0.13, me.hp / MAXHP, '#50ffa0');
      P.text('BOUCL.', 0.06, 0.36, 18, '#8ea6c0', 'left', 600); P.bar(0.2, 0.31, 0.74, 0.08, me.shield / 100, '#50b0ff');
      P.text(Local.ammoText() || '', 0.5, 0.55, 24); P.text(`G ${me.frag}  F ${me.smoke}  S ${me.med}  B ${me.bar}`, 0.5, 0.72, 20, '#8ea6c0', 'center', 500);
      P.text(Zone.warn > 0.3 ? 'LIMITE DE ZONE — RECULEZ' : (G.phase === 'combat' ? 'X grenade · Y fumigène' + (!G.sealUsed[G.side] ? ' · joystick portail' : '') : ''), 0.5, 0.88, 17, Zone.warn > 0.3 ? '#ff6070' : '#ffc23d', 'center', 600);
      P.commit();
    }
  },
};

// ============================================================ CONFIGURATION DE LA PIÈCE (en XR)
// Grille de hauteur : sert à détecter automatiquement les meubles dans la zone (capteur de profondeur ou balayage manette)
class HeightGrid {
  constructor(poly, cell = 0.08, margin = 1.5) { const b0 = Geo.bounds(poly), b = { x0: b0.x0 - margin, z0: b0.z0 - margin, x1: b0.x1 + margin, z1: b0.z1 + margin, w: b0.w + 2 * margin, d: b0.d + 2 * margin }; this.b = b; this.cell = cell; this.w = Math.ceil(b.w / cell) + 1; this.h = Math.ceil(b.d / cell) + 1; this.v = new Float32Array(this.w * this.h); this.n = new Uint16Array(this.w * this.h); this.poly = poly; }
  add(x, y, z, strict = false) {
    if (y < 0.1 || y > 2.3) return;
    const i = Math.floor((x - this.b.x0) / this.cell), j = Math.floor((z - this.b.z0) / this.cell); if (i < 0 || j < 0 || i >= this.w || j >= this.h) return;
    if (strict && Geo.sdist([x, z], this.poly) < 0.12) return; // capteur : ignore les murs
    const k = i * this.h + j; this.v[k] = Math.max(this.v[k], y); this.n[k] = Math.min(65000, this.n[k] + 1);
  }
  brush(x, y, z, r) { for (let dx = -r; dx <= r; dx += this.cell * 0.7) for (let dz = -r; dz <= r; dz += this.cell * 0.7) if (dx * dx + dz * dz <= r * r) { this.add(x + dx, y, z + dz); this.add(x + dx, y, z + dz); this.add(x + dx, y, z + dz); } }
  erase(x, z, r) { let n = 0; for (let i = 0; i < this.w; i++) for (let j = 0; j < this.h; j++) { const k = i * this.h + j; if (!this.v[k]) continue; const cx = this.b.x0 + (i + 0.5) * this.cell, cz = this.b.z0 + (j + 0.5) * this.cell; if ((cx - x) ** 2 + (cz - z) ** 2 <= r * r) { this.v[k] = 0; this.n[k] = 0; n++; } } return n; }
  count() { let c = 0; for (let k = 0; k < this.v.length; k++) if (this.v[k] > 0) c++; return c; }
  // Regroupe les cellules occupées en meubles (boîte orientée ou cylindre)
  objects(minHits, dilate) {
    const W = this.w, H = this.h, occ = new Uint8Array(W * H), ht = new Float32Array(W * H);
    for (let k = 0; k < occ.length; k++) if (this.v[k] > 0 && this.n[k] >= minHits) { occ[k] = 1; ht[k] = this.v[k]; }
    for (let it = 0; it < dilate; it++) { const o2 = occ.slice(), h2 = ht.slice(); for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) { const k = i * H + j; if (occ[k]) continue; let best = 0, c = 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < W && b < H && occ[a * H + b]) { c++; best = Math.max(best, ht[a * H + b]); } } if (c >= 2) { o2[k] = 1; h2[k] = best; } } occ.set(o2); ht.set(h2); }
    const seen = new Uint8Array(W * H), out = [];
    for (let s0 = 0; s0 < W * H; s0++) {
      if (!occ[s0] || seen[s0]) continue;
      const cells = [], st = [s0]; seen[s0] = 1;
      while (st.length) { const k = st.pop(), i = Math.floor(k / H), j = k % H; cells.push([this.b.x0 + (i + 0.5) * this.cell, this.b.z0 + (j + 0.5) * this.cell, ht[k]]); for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const a = i + di, b = j + dj, kk = a * H + b; if (a >= 0 && b >= 0 && a < W && b < H && occ[kk] && !seen[kk] && Math.abs(ht[kk] - ht[k]) < 0.35) { seen[kk] = 1; st.push(kk); } } }
      if (cells.length < 5) continue;
      // boîte de surface minimale (essai des orientations tous les 5°)
      let best = null;
      for (let deg = 0; deg < 90; deg += 5) { const yaw = deg * Math.PI / 180, c = Math.cos(yaw), sn = Math.sin(yaw); let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of cells) { const lx = x * c - z * sn, lz = x * sn + z * c; x0 = Math.min(x0, lx); x1 = Math.max(x1, lx); z0 = Math.min(z0, lz); z1 = Math.max(z1, lz); } const area = (x1 - x0 + this.cell) * (z1 - z0 + this.cell); if (!best || area < best.area) best = { area, yaw, x0, x1, z0, z1, c, sn }; }
      const w = best.x1 - best.x0 + this.cell, d = best.z1 - best.z0 + this.cell, lcx = (best.x0 + best.x1) / 2, lcz = (best.z0 + best.z1) / 2;
      const hs = cells.map(c => c[2]).sort((a, b) => a - b), h = hs[Math.floor(hs.length * 0.85)];
      let outside = 0; for (const [cx, cz] of cells) { const lx = cx * best.c - cz * best.sn - lcx, lz = cx * best.sn + cz * best.c - lcz; if ((lx / (w / 2)) ** 2 + (lz / (d / 2)) ** 2 > 1.15) outside++; }
      const round = Math.abs(w - d) < Math.max(w, d) * 0.25 && outside / cells.length < 0.1;
      const x = lcx * best.c + lcz * best.sn, z = -lcx * best.sn + lcz * best.c;
      out.push(round ? { shape: 'col', x, z, w: (w + d) / 2, d: (w + d) / 2, h, yaw: 0 } : { shape: 'box', x, z, w, d, h, yaw: best.yaw });
    }
    return out;
  }
}

// Règles anti-triche communes (client et hôte) : pas de meubles en masse, pas de murs de couverture fictifs
function sanitizeObstacles(obs, floor) {
  const area = Math.max(1, Geo.bounds(floor).w * Geo.bounds(floor).d); let used = 0; const out = [];
  for (const o of obs) {
    if (o.pts && (o.w > 3.6 || o.d > 3.6 || o.pts.length > 40)) continue;
    const w = o.pts ? o.w : clamp(o.w, 0.1, 2.6), d = o.pts ? o.d : clamp(o.d || o.w, 0.1, 2.6), h = clamp(o.h, 0.1, 2.2), a = w * d * (o.pts ? 0.75 : 1);
    if (out.length >= 24 || used + a > area * 0.55) continue;
    used += a; out.push({ ...o, w, d, h });
  }
  return out;
}

// ============================================================ CONFIGURATION DE LA PIÈCE (en XR)
const Setup = {
  active: false, stage: 'floor', local: null, tool: 'none', clicks: [], group: new THREE.Group(), laser: null, ghost: null, sensed: null, imported: false, info: '',
  minY: Infinity, floorMesh: null, grid: null, scanMode: null, scanPts: null, lastScanDraw: 0,
  start() {
    this.active = true; World.scene.add(this.group);
    this.laser = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V3(), V3(0, 0, -6)]), new THREE.LineBasicMaterial({ color: 0x66ddff })); World.scene.add(this.laser); this.laser.visible = !!G.desktop;
    this.ghost = mesh(new THREE.TorusGeometry(1, 0.03, 8, 64), M.add(0xc050ff, 0.8), World.scene); this.ghost.scale.set(RX, RY, 1); this.ghost.visible = false;
    this.floorMesh = new THREE.GridHelper(4, 20, 0x50ffa0, 0x2a8060); World.scene.add(this.floorMesh); this.floorMesh.visible = false;
    this.local = { floor: [], obs: [], ceiling: 2.5, portal: null };
    this.floorMenu();
  },
  // ---------- Étape 1 : trouver le sol avec la manette
  floorMenu() {
    this.stage = 'floor'; this.minY = Infinity;
    HUDX.openMenu('OÙ EST LE SOL ?', 'Posez une manette à plat sur le sol (ou pincez avec la main), puis validez. Entrées : ' + Input.describe(), [
      { label: 'VALIDER LE SOL', cb: () => this.confirmFloor(), color: '#50ffa0' },
      { label: 'RECOMMENCER', cb: () => { this.minY = Infinity; this.say('Reposez une manette au sol.'); } },
      { label: 'GARDER LE SOL DU CASQUE', cb: () => { World.floorY = 0; this.mainMenu(); } },
      { label: 'DIAGNOSTIC MAINS', cb: () => HUDX.toggleDiag(), color: '#ffc23d' },
      { label: 'RÉGLER LES MAINS', cb: () => this.calMenu(), color: '#ffc23d' },
      { label: 'MAIN SUR MANETTE', cb: () => this.padMenu(), color: '#ffc23d' },
      { label: 'CALIBRER LE CORPS', cb: () => BodyCal.start(() => this.floorMenu()), color: '#ffc23d' },
      { label: '← MENU PRINCIPAL', cb: quitToMenu, color: '#8ea6c0' },
    ]);
  },
  confirmFloor() {
    if (!isFinite(this.minY)) { this.say('Aucune manette détectée près du sol : posez-la par terre.'); return; }
    World.floorY = this.minY - 0.025; // l'origine du rayon est ~2,5 cm au-dessus du point de contact
    Audio.play('place'); Input.pulse('main', 0.6, 80); this.mainMenu();
  },
  // ---------- Réglage des mains : décaler et tourner le squelette / la visée pour qu'ils collent à la vraie main
  calMenu() {
    const c = Input.cal, st = 0.01, rt = 3 * Math.PI / 180, save = () => { prefs.set('handCal', c); this.calMenu(); };
    const txt = `Avant ${Math.round(c.f * 100)} cm · Haut ${Math.round(c.u * 100)} cm · Côté ${Math.round(c.s * 100)} cm · Visée ↕ ${Math.round(c.pitch * 180 / Math.PI)}° ↔ ${Math.round(c.yaw * 180 / Math.PI)}°`;
    HUDX.openMenu('RÉGLER LES MAINS', 'Regardez vos mains : décalez/tournez jusqu\'à ce que le squelette colle aux vraies mains. ' + txt, [
      { label: 'RECULER', cb: () => { c.f -= st; save(); } }, { label: 'AVANCER', cb: () => { c.f += st; save(); } },
      { label: 'DESCENDRE', cb: () => { c.u -= st; save(); } }, { label: 'MONTER', cb: () => { c.u += st; save(); } },
      { label: 'À GAUCHE', cb: () => { c.s -= st; save(); } }, { label: 'À DROITE', cb: () => { c.s += st; save(); } },
      { label: 'VISÉE ↓', cb: () => { c.pitch -= rt; save(); } }, { label: 'VISÉE ↑', cb: () => { c.pitch += rt; save(); } },
      { label: 'VISÉE ←', cb: () => { c.yaw += rt; save(); } }, { label: 'VISÉE →', cb: () => { c.yaw -= rt; save(); } },
      { label: 'RÉINITIALISER', cb: () => { Object.assign(c, { f: 0, u: 0, s: 0, pitch: 0, yaw: 0 }); save(); }, color: '#ff4455' },
      { label: 'TERMINÉ', cb: () => (this.stage === 'floor' ? this.floorMenu() : this.mainMenu()), color: '#50ffa0' },
    ]);
  },
  // ---------- Main sur la manette : placer la main dessinée sur la vraie manette
  padMenu() {
    const c = Input.padCal, st = 0.01, rt = 5 * Math.PI / 180, save = () => { prefs.set('padHand', c); this.padMenu(); };
    const txt = `Avant ${Math.round(c.f * 100)} cm · Haut ${Math.round(c.u * 100)} cm · Côté ${Math.round(c.s * 100)} cm · Inclinaison ${Math.round(c.pitch * 180 / Math.PI)}° · Rotation ${Math.round(c.yaw * 180 / Math.PI)}° · Roulis ${Math.round(c.roll * 180 / Math.PI)}°`;
    HUDX.openMenu('MAIN SUR MANETTE', 'Tenez la manette et regardez-la : déplacez la main dessinée jusqu\'à ce qu\'elle soit sur votre vraie main. Appuyez sur les boutons pour voir les doigts bouger. ' + txt, [
      { label: 'RECULER', cb: () => { c.f -= st; save(); } }, { label: 'AVANCER', cb: () => { c.f += st; save(); } },
      { label: 'DESCENDRE', cb: () => { c.u -= st; save(); } }, { label: 'MONTER', cb: () => { c.u += st; save(); } },
      { label: 'VERS L\'INTÉRIEUR', cb: () => { c.s -= st; save(); } }, { label: 'VERS L\'EXTÉRIEUR', cb: () => { c.s += st; save(); } },
      { label: 'INCLINER ↓', cb: () => { c.pitch -= rt; save(); } }, { label: 'INCLINER ↑', cb: () => { c.pitch += rt; save(); } },
      { label: 'TOURNER ←', cb: () => { c.yaw += rt; save(); } }, { label: 'TOURNER →', cb: () => { c.yaw -= rt; save(); } },
      { label: 'ROULIS ↺', cb: () => { c.roll += rt; save(); } }, { label: 'ROULIS ↻', cb: () => { c.roll -= rt; save(); } },
      { label: 'RÉINITIALISER', cb: () => { Object.assign(c, { f: -0.03, u: 0, s: 0, pitch: 0, yaw: 0, roll: 0 }); save(); }, color: '#ff4455' },
      { label: 'TERMINÉ', cb: () => (this.back ? this.back() : this.stage === 'floor' ? this.floorMenu() : this.mainMenu()), color: '#50ffa0' },
    ]);
  },
  // ---------- Étape 2 : pièce, meubles, portail
  mainMenu() {
    this.stage = 'room'; this.floorMesh.visible = true; this.floorMesh.position.y = World.floorY + 0.005;
    this.info = prefs.get('room', null) ? 'Sol calé. Placez le portail au même endroit qu\'avant : vos meubles seront replacés.' : 'Sol calé. Placez le portail (contre un mur dégagé), puis tracez la zone et scannez les meubles.';
    const b = (label, cb, color) => ({ label, cb, color });
    HUDX.openMenu('ZONE DE JEU', this.info, [
      b('PLACER LE PORTAIL', () => { this.tool = 'portal'; this.say('Visez le sol + gâchette.'); }, '#c050ff'),
      b('TRACER LA ZONE', () => { this.tool = 'zone'; this.clicks = []; this.say('Cliquez les coins de la zone au sol, puis recliquez le 1er point (orange) pour fermer · B = annuler le point.'); }),
      b('SCANNER LES MEUBLES', () => this.startScan(), '#ffc23d'),
      b('IMPORTER (CASQUE)', () => this.importSensors()),
      b('AJOUTER UN MEUBLE', () => { this.tool = 'poly'; this.clicks = []; this.say('Visez le sol et cliquez le contour du meuble (autant de points que voulu). Recliquez le 1er point pour fermer.'); }, '#ffc23d'),
      b('REFAIRE LE SOL', () => this.floorMenu()),
      b('DIAGNOSTIC MAINS', () => HUDX.toggleDiag(), '#ffc23d'),
      b('RÉGLER LES MAINS', () => this.calMenu(), '#ffc23d'),
      b('MAIN SUR MANETTE', () => this.padMenu(), '#ffc23d'),
      b('CALIBRER LE CORPS', () => BodyCal.start(() => this.mainMenu()), '#ffc23d'),
      b('CORPS : ' + (Body.on ? 'OUI' : 'NON') + ' · PIEDS : ' + Legs.src.toUpperCase(), () => { Body.on = !Body.on; prefs.set('body', Body.on); this.mainMenu(); }),
      b('ANNULER (B)', () => this.undo(), '#ffc23d'),
      b('DÉPLACER TOUT', () => { this.tool = 'moveAll'; this.say('Maintenez la gâchette : tous les meubles et la zone suivent le laser · joystick = tourner l\'ensemble · relâchez pour poser.'); }, '#50b0ff'),
      b('ENREGISTRER', () => { if (!this.local.portal) { this.say('Placez d\'abord le portail.'); return; } prefs.set('room', toRelative(this.local)); Audio.play('place'); this.say('Pièce enregistrée : elle sera reprise au prochain lancement.'); }, '#50ffa0'),
      b('DÉPLACER UN MEUBLE', () => { this.tool = 'move'; this.say('Visez un meuble, maintenez la gâchette et déplacez-le · joystick = tourner · relâchez pour le poser.'); }, '#50b0ff'),
      b('SUPPRIMER UN MEUBLE', () => { this.tool = 'delete'; this.say('Visez un meuble (bleu) + gâchette pour le supprimer.'); }, '#ff4455'),
      b('TOUT EFFACER', () => { this.local.obs = []; this.local.floor = []; this.cleared = true; prefs.set('room', null); this.preview(); this.say('Tout est effacé (y compris la pièce enregistrée).'); }, '#ff4455'),
      b('VALIDER', () => this.validate(), '#50ffa0'),
      b('← MENU PRINCIPAL', quitToMenu, '#8ea6c0'),
    ]);
  },
  say(t) { this.info = t; HUDX.menuSub = t; HUDX.drawMenu(); },
  // Annuler : dernier point posé, sinon dernier meuble ajouté
  undo() {
    if (this.tool === 'height') { this.pending = null; if (this.hMesh) this.group.remove(this.hMesh); this.hMesh = null; this.tool = 'poly'; this.say('Meuble annulé. Recliquez son contour.'); }
    else if (this.clicks.length) { this.clicks.pop(); this.say(`Point annulé (${this.clicks.length} restants).`); }
    else if (this.local.obs.length) { this.local.obs.pop(); this.say(`Dernier meuble annulé (${this.local.obs.length} restants).`); }
    else this.say('Rien à annuler.');
    Audio.play('click'); this.preview();
  },
  // Viser un meuble avec le laser (renvoie son index)
  aimedObstacle(h) {
    const ray = new THREE.Raycaster(h.pos.clone(), V3(0, 0, -1).applyQuaternion(h.q), 0, 10);
    const meshes = this.group.children.filter(c => c.userData.obs !== undefined);
    meshes.forEach(m => m.material.color.setHex(0x3fa0ff));
    const hit = ray.intersectObjects(meshes, false)[0]; return hit ? hit.object : null;
  },
  floorHit() { const h = Input.state?.main; if (!h) return null; const d = V3(0, 0, -1).applyQuaternion(h.q); if (d.y > -0.05) return null; const t = (World.floorY - h.pos.y) / d.y; return t > 0 && t < 8 ? h.pos.clone().addScaledVector(d, t) : null; },
  hy(p) { return p.y - World.floorY; },
  update(frame) {
    const S = Input.state, h = S?.main; if (!h) return;
    this.laser.position.copy(h.pos); this.laser.quaternion.copy(h.q);
    if (frame && (frame.detectedPlanes || frame.detectedMeshes)) this.sensed = frame;
    if (this.stage === 'floor') {
      for (const c of [S.main, S.off]) if (c) this.minY = Math.min(this.minY, c.pos.y);
      if (isFinite(this.minY)) { this.floorMesh.visible = true; this.floorMesh.position.y = this.minY - 0.02; }
      return;
    }
    if (this.tool === 'scan') { this.scanStep(frame); return; }
    if (Input.down(h, 5) && this.tool !== 'delete') {
      const target = !this.clicks.length && this.tool !== 'height' ? this.aimedObstacle(h) : null;
      if (target) { this.local.obs.splice(target.userData.obs, 1); Audio.play('click'); this.preview(); this.say('Meuble visé supprimé.'); } else this.undo();
      return;
    }
    if (this.tool === 'delete') { this.deleteStep(h); return; }
    if (this.tool === 'move') { this.moveStep(h); return; }
    if (this.tool === 'moveAll') { this.moveAllStep(h); return; }
    if (this.tool === 'height') { this.heightStep(h); return; }
    const p = this.floorHit(), overMenu = HUDX.hover >= 0 || HUDX.onMenu(h);
    if ((this.tool === 'poly' || this.tool === 'zone') && this.clicks.length >= 3 && Input.down(h, 0) && !overMenu) {
      const f = this.clicks[0].clone(); f.y = World.floorY + 0.02;
      const d = V3(0, 0, -1).applyQuaternion(h.q), toF = f.clone().sub(h.pos), along = toF.dot(d), rayDist = along > 0 ? toF.sub(d.clone().multiplyScalar(along)).length() : 99;
      if (rayDist < 0.08 || (p && Math.hypot(p.x - f.x, p.z - f.z) < 0.12)) { this.tool === 'poly' ? this.closePoly() : this.closeZone(); return; }
    }
    if (this.tool === 'zone' && Input.down(h, 4) && this.clicks.length >= 3) { this.closeZone(); return; }
    this.ghost.visible = this.tool === 'portal' && !!p;
    if (p && this.tool === 'portal') { const dir = World.head.clone().sub(p); dir.y = 0; dir.normalize(); this.ghost.position.set(p.x, World.floorY + RY, p.z); this.ghost.rotation.y = Math.atan2(dir.x, dir.z); }
    if (!p || overMenu || !Input.down(h, 0)) return;
    Audio.play('place', null, 0.5); Input.pulse('main', 0.4, 40);
    if (this.tool === 'portal') {
      const dir = World.head.clone().sub(p); dir.y = 0; dir.normalize();
      const portal = { x: p.x, z: p.z, dx: dir.x, dz: dir.z }, saved = prefs.get('room', null);
      if (saved && !this.imported && !this.cleared && !this.local.obs.length) { const r = fromRelative(saved, portal); this.local.floor = r.floor; this.local.obs = r.obs; this.local.ceiling = r.ceiling; }
      this.local.portal = portal; this.tool = 'none';
      if (this.local.floor.length < 3) this.local.floor = fromRelative({ floor: [[-1.75, 0], [-1.75, 4.2], [1.75, 4.2], [1.75, 0]], obs: [] }, portal).floor;
      this.say(saved ? 'Portail placé, meubles replacés. Vérifiez puis VALIDER.' : 'Portail placé. Zone par défaut 3,5 × 4 m : tracez-la si besoin, puis SCANNER LES MEUBLES.');
    } else if (this.tool === 'poly') {
      this.clicks.push(p); this.say(this.clicks.length < 3 ? `Point ${this.clicks.length} posé. Continuez le contour.` : `Point ${this.clicks.length} posé. Recliquez le 1er point (orange) pour fermer · B = annuler le point.`);
    } else { this.clicks.push(p); if (this.tool === 'zone') this.say(`Coin ${this.clicks.length} posé.` + (this.clicks.length >= 3 ? ' Recliquez le 1er point (orange) pour fermer.' : '')); }
    this.preview();
  },
  closeZone() {
    this.local.floor = this.clicks.map(c => [c.x, c.z]); this.clicks = []; this.tool = 'none'; this.grid = null;
    Audio.play('click'); Input.pulse('main', 0.5, 60); this.say('Zone tracée. Scannez maintenant les meubles.'); this.preview();
  },
  closePoly() {
    const pts = this.clicks.map(c => [c.x, c.z]), b = Geo.bounds(pts);
    this.pending = { shape: 'poly', pts, x: b.cx, z: b.cz, w: b.w, d: b.d, h: 0.5, yaw: 0 };
    this.clicks = []; this.tool = 'height'; Audio.play('click'); Input.pulse('main', 0.5, 60);
    this.say('Meuble fermé. Posez la manette SUR le dessus du meuble (montez, descendez), puis appuyez sur A pour valider la hauteur.');
    this.preview();
  },
  heightStep(h) {
    const o = this.pending; if (!o) { this.tool = 'none'; return; }
    o.h = clamp(this.hy(h.pos), 0.12, 2.3);
    if (!this.hMesh || this.hMesh.userData.h !== o.h.toFixed(2)) { if (this.hMesh) this.group.remove(this.hMesh); this.hMesh = mesh(obstacleGeo(o), M.add(0xffc23d, 0.35), this.group, o.x, 0, o.z); this.hMesh.userData.h = o.h.toFixed(2); }
    if (Input.down(h, 4)) {
      this.local.obs.push(o); this.pending = null; this.hMesh = null; this.tool = 'poly'; Audio.play('place'); Input.pulse('main', 0.7, 80);
      this.say(`Meuble ajouté (${o.h.toFixed(2)} m de haut, ${this.local.obs.length} au total). Cliquez le contour du suivant, ou choisissez un autre outil.`); this.preview();
    }
  },
  // Déplacer : on attrape le meuble visé, il suit le point visé au sol (en gardant le décalage), joystick pour tourner
  moveStep(h) {
    const hitFloor = () => this.floorHit();
    if (!this.grab) {
      const m = this.aimedObstacle(h); if (m) m.material.color.setHex(0x50ffa0);
      if (m && HUDX.hover < 0 && !HUDX.onMenu(h) && Input.down(h, 0)) {
        const o = this.local.obs[m.userData.obs], p = hitFloor() || V3(o.x, 0, o.z);
        this.grab = { o, mesh: m, dx: o.x - p.x, dz: o.z - p.z, x0: o.x, z0: o.z, yaw0: o.yaw || 0, pts0: o.pts ? o.pts.map(q => q.slice()) : null, rot: 0 };
        Input.pulse('main', 0.4, 40); Audio.play('click');
      }
      return;
    }
    const g = this.grab, o = g.o, p = hitFloor();
    if (p) { o.x = p.x + g.dx; o.z = p.z + g.dz; }
    const ax = h.axes ? (h.axes[2] || 0) : 0; if (Math.abs(ax) > 0.3) g.rot -= ax * 1.6 * 0.016;
    if (o.pts) { const c = Math.cos(g.rot), sn = Math.sin(g.rot); o.pts = g.pts0.map(([x, z]) => { const X = x - g.x0, Z = z - g.z0; return [o.x + X * c + Z * sn, o.z - X * sn + Z * c]; }); }
    else o.yaw = g.yaw0 + g.rot;
    g.mesh.position.set(o.x, 0, o.z); g.mesh.rotation.y = o.pts ? g.rot : o.yaw; if (o.pts) g.mesh.position.set(g.x0 + (o.x - g.x0), 0, g.z0 + (o.z - g.z0));
    if (Input.up(h, 0)) { this.grab = null; Audio.play('place'); Input.pulse('main', 0.5, 50); this.preview(); this.say('Meuble posé. Attrapez-en un autre ou choisissez un outil.'); }
  },
  moveAllStep(h) {
    const p = this.floorHit();
    if (!this.grabAll) {
      if (p && HUDX.hover < 0 && !HUDX.onMenu(h) && Input.down(h, 0)) {
        const L = this.local, pts = [...L.floor, ...L.obs.map(o => [o.x, o.z])]; if (!pts.length) return;
        const b = Geo.bounds(pts);
        this.grabAll = { cx: b.cx, cz: b.cz, sx: p.x, sz: p.z, rot: 0, floor: L.floor.map(q => q.slice()), obs: L.obs.map(o => ({ ...o, pts: o.pts ? o.pts.map(q => q.slice()) : undefined })) };
        Audio.play('click'); Input.pulse('main', 0.4, 40);
      }
      return;
    }
    const g = this.grabAll, ax = h.axes ? (h.axes[2] || 0) : 0; if (Math.abs(ax) > 0.3) g.rot -= ax * 1.2 * 0.016;
    const dx = p ? p.x - g.sx : 0, dz = p ? p.z - g.sz : 0, c = Math.cos(g.rot), sn = Math.sin(g.rot);
    const T = (x, z) => { const X = x - g.cx, Z = z - g.cz; return [g.cx + dx + X * c + Z * sn, g.cz + dz - X * sn + Z * c]; };
    this.local.floor = g.floor.map(([x, z]) => T(x, z));
    this.local.obs = g.obs.map(o => { const [x, z] = T(o.x, o.z); return o.pts ? { ...o, x, z, pts: o.pts.map(([a, b]) => T(a, b)) } : { ...o, x, z, yaw: (o.yaw || 0) + g.rot }; });
    if (now() - (this.lastPrev || 0) > 0.08) { this.lastPrev = now(); this.preview(); }
    if (Input.up(h, 0)) { this.grabAll = null; this.preview(); Audio.play('place'); Input.pulse('main', 0.5, 50); this.say('Ensemble replacé. N\'oubliez pas ENREGISTRER ou VALIDER.'); }
  },
  deleteStep(h) {
    const m = this.aimedObstacle(h); if (m) m.material.color.setHex(0xff4455);
    if (m && HUDX.hover < 0 && (Input.down(h, 0) || Input.down(h, 5))) { this.local.obs.splice(m.userData.obs, 1); Audio.play('click'); Input.pulse('main', 0.5, 50); this.preview(); this.say('Meuble supprimé (' + this.local.obs.length + ' restants). Visez-en un autre, ou choisissez un outil.'); }
  },
  // ---------- Scan automatique des meubles dans la zone
  startScan() {
    if (this.local.floor.length < 3) { this.say('Placez d\'abord le portail ou tracez la zone.'); return; }
    if (!this.grid) this.grid = new HeightGrid(this.local.floor.map(([x, z]) => [x, z]));
    this.tool = 'scan';
    const session = World.renderer.xr.getSession(); let depth = false;
    try { depth = !!session && (session.enabledFeatures || []).includes('depth-sensing') && session.depthUsage === 'cpu-optimized'; } catch { depth = false; }
    this.scanMode = depth ? 'depth' : 'sweep';
    if (!this.cursor) { this.cursor = mesh(new THREE.SphereGeometry(1, 16, 10), M.add(0xffc23d, 0.35), World.scene); }
    this.cursor.visible = true;
    HUDX.openMenu('SCAN DES MEUBLES', (depth ? 'Regardez la pièce : les points apparaissent seuls. ' : '') + 'GÂCHETTE = pinceau · GRIP = gomme · B = annuler le dernier trait · joystick = taille', [
      { label: 'TERMINER', cb: () => this.finishScan(), color: '#50ffa0' },
      { label: 'ANNULER LE TRAIT (B)', cb: () => { if (this.hist && this.hist.length) { const [v, n] = this.hist.pop(); this.grid.v.set(v); this.grid.n.set(n); this.drawScan(); } }, color: '#ffc23d' },
      { label: 'TOUT GOMMER', cb: () => { (this.hist = this.hist || []).push([this.grid.v.slice(), this.grid.n.slice()]); this.grid = new HeightGrid(this.local.floor.map(([x, z]) => [x, z])); this.drawScan(); }, color: '#ff4455' },
      { label: 'ANNULER', cb: () => { this.tool = 'none'; this.cursor.visible = false; this.clearScanPreview(); this.mainMenu(); } },
    ], true);
    this.brushR = this.brushR || 0.1;
  },
  scanStep(frame) {
    const S = Input.state, g = this.grid, fy = World.floorY, m = S.main;
    // taille du pinceau au joystick
    const ax = m.axes ? (m.axes[3] || 0) : 0; if (Math.abs(ax) > 0.5) this.brushR = clamp(this.brushR - ax * 0.15 * 0.016, 0.04, 0.3);
    if ((Input.down(m, 0) && HUDX.hover < 0) || Input.down(m, 1)) { (this.hist = this.hist || []).push([g.v.slice(), g.n.slice()]); if (this.hist.length > 30) this.hist.shift(); }
    if (Input.down(m, 5) && this.hist && this.hist.length) { const [v, n] = this.hist.pop(); g.v.set(v); g.n.set(n); this.dirty = true; Audio.play('click'); }
    const erasing = Input.held(m, 1), painting = Input.held(m, 0) && HUDX.hover < 0;
    this.cursor.position.copy(m.pos); this.cursor.scale.setScalar(this.brushR); this.cursor.material.color.setHex(erasing ? 0xff4455 : 0xffc23d);
    if (painting && !erasing) { g.brush(m.pos.x, m.pos.y - fy - 0.03, m.pos.z, this.brushR); Input.pulse('main', 0.05, 10); this.dirty = true; }
    if (erasing) { if (g.erase(m.pos.x, m.pos.z, this.brushR)) { Input.pulse('main', 0.15, 10); this.dirty = true; } }
    if (S.off && Input.held(S.off, 1)) { if (g.erase(S.off.pos.x, S.off.pos.z, this.brushR)) this.dirty = true; }
    if (this.scanMode === 'depth' && frame && !erasing) {
      const ref = World.renderer.xr.getReferenceSpace(), pose = frame.getViewerPose(ref);
      if (pose) for (const view of pose.views.slice(0, 1)) {
        let di = null; try { di = frame.getDepthInformation(view); } catch { }
        if (!di) continue;
        const inv = new THREE.Matrix4().fromArray(view.projectionMatrix).invert(), cam = new THREE.Matrix4().fromArray(view.transform.matrix);
        for (let yy = 0; yy < 16; yy++) for (let xx = 0; xx < 16; xx++) {
          const u = (xx + 0.5) / 16, v = (yy + 0.5) / 16; let dm = 0; try { dm = di.getDepthInMeters(u, v); } catch { }
          if (!(dm > 0.2 && dm < 6)) continue;
          const dir = V3(u * 2 - 1, 1 - v * 2, 1).applyMatrix4(inv); dir.multiplyScalar(-dm / dir.z);
          const w = dir.applyMatrix4(cam); g.add(w.x, w.y - fy, w.z, true);
        }
        this.dirty = true;
      }
    }
    if (this.dirty && now() - this.lastScanDraw > 0.12) { this.dirty = false; this.lastScanDraw = now(); this.drawScan(); }
    if (now() - (this.lastInfo || 0) > 1.5) { this.lastInfo = now(); HUDX.menuSub = `${g.count()} points · ${g.objects(this.scanMode === 'depth' ? 3 : 1, 1).length} meubles détectés · gâchette pinceau · grip gomme · B annuler`; HUDX.drawMenu(); }
  },
  drawScan() {
    const g = this.grid; if (!g) return;
    if (!this.scanPts || this.scanPts.userData.cap < g.v.length) {
      this.clearScanPreview();
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(g.v.length * 3), 3));
      this.scanPts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffe070, size: 0.035 })); this.scanPts.userData.cap = g.v.length; this.scanPts.frustumCulled = false; World.scene.add(this.scanPts);
    }
    const a = this.scanPts.geometry.attributes.position; let n = 0;
    for (let i = 0; i < g.w; i++) for (let j = 0; j < g.h; j++) { const v = g.v[i * g.h + j]; if (v > 0) { a.array[n * 3] = g.b.x0 + (i + 0.5) * g.cell; a.array[n * 3 + 1] = v + World.floorY; a.array[n * 3 + 2] = g.b.z0 + (j + 0.5) * g.cell; n++; } }
    a.needsUpdate = true; this.scanPts.geometry.setDrawRange(0, n);
  },
  clearScanPreview() { if (this.scanPts) { World.scene.remove(this.scanPts); this.scanPts.geometry.dispose(); this.scanPts = null; } },
  finishScan() {
    const found = this.grid.objects(this.scanMode === 'depth' ? 3 : 1, 1); if (this.cursor) this.cursor.visible = false;
    this.local.obs = sanitizeObstacles([...this.local.obs.filter(o => o.pts), ...found], this.local.floor); this.tool = 'none'; this.clearScanPreview(); this.imported = true;
    this.mainMenu(); this.say(`${this.local.obs.length} meubles détectés (${this.local.obs.filter(o => o.shape === 'col').length} ronds). Corrigez si besoin puis VALIDER.`); this.preview();
  },
  importSensors() {
    const f = this.sensed, ref = World.renderer.xr.getReferenceSpace(), fy = World.floorY;
    if (!f || !ref) { this.say('Ce navigateur ne fournit pas la pièce : utilisez SCANNER LES MEUBLES.'); return; }
    let floorArea = 0, n = 0; const L = this.local, obs = [];
    const mat = space => { const pose = f.getPose(space, ref); return pose ? new THREE.Matrix4().fromArray(pose.transform.matrix) : null; };
    if (f.detectedPlanes) for (const pl of f.detectedPlanes) {
      const m = mat(pl.planeSpace); if (!m) continue; const pts = pl.polygon.map(q => V3(q.x, q.y, q.z).applyMatrix4(m)), lab = pl.semanticLabel || '';
      if (pl.orientation !== 'horizontal') continue;
      const y = pts.reduce((s, v) => s + v.y, 0) / pts.length - fy, bb = Geo.bounds(pts.map(v => [v.x, v.z]));
      if ((lab === 'floor' || (lab === '' && y < 0.15)) && bb.w * bb.d > floorArea) { floorArea = bb.w * bb.d; L.floor = pts.map(v => [v.x, v.z]); }
      else if (lab === 'ceiling') L.ceiling = clamp(y, 1.9, 4);
      else if (y > 0.15 && y < 2.2 && !f.detectedMeshes) { obs.push({ shape: 'box', x: bb.cx, z: bb.cz, w: Math.max(0.1, bb.w), d: Math.max(0.1, bb.d), h: y, yaw: 0 }); n++; }
    }
    if (f.detectedMeshes) for (const me of f.detectedMeshes) {
      const lab = me.semanticLabel || ''; if (/global|floor|wall|ceiling|door|window/i.test(lab)) continue;
      const m = mat(me.meshSpace); if (!m) continue; const ax = V3(1, 0, 0).transformDirection(m); const yaw = Math.atan2(-ax.z, ax.x), c = Math.cos(yaw), s = Math.sin(yaw);
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y1 = -Infinity; const v = me.vertices;
      for (let i = 0; i < v.length; i += 3) { const p = V3(v[i], v[i + 1], v[i + 2]).applyMatrix4(m); const lx = p.x * c - p.z * s, lz = p.x * s + p.z * c; x0 = Math.min(x0, lx); x1 = Math.max(x1, lx); z0 = Math.min(z0, lz); z1 = Math.max(z1, lz); y1 = Math.max(y1, p.y - fy); }
      if (y1 < 0.12 || x1 - x0 > 4 || z1 - z0 > 4) continue;
      const lcx = (x0 + x1) / 2, lcz = (z0 + z1) / 2; obs.push({ shape: /table|round/i.test(lab) && Math.abs((x1 - x0) - (z1 - z0)) < 0.1 ? 'col' : 'box', x: lcx * c + lcz * s, z: -lcx * s + lcz * c, w: x1 - x0, d: z1 - z0, h: y1, yaw }); n++;
    }
    if (L.floor.length < 3 && obs.length === 0) { this.say('Aucune donnée du casque : utilisez SCANNER LES MEUBLES.'); return; }
    L.obs = sanitizeObstacles(obs, L.floor.length > 2 ? L.floor : [[-3, -3], [3, -3], [3, 3], [-3, 3]]); this.imported = true;
    this.say(`Importé : sol ${L.floor.length >= 3 ? 'OK' : 'absent'}, ${n} meubles.`); this.preview();
  },
  preview() {
    while (this.group.children.length) this.group.remove(this.group.children[0]);
    this.group.position.y = World.floorY;
    const holo = M.add(0x3fa0ff, 0.25);
    this.local.obs.forEach((o, i) => { const m = mesh(obstacleGeo(o), M.add(0x3fa0ff, 0.3), this.group, o.x, 0, o.z); m.userData.obs = i; m.rotation.y = o.yaw; m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: 0x66ddff }))); });
    const pts = this.local.floor.map(([x, z]) => V3(x, 0.01, z)); if (pts.length > 2) this.group.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x50ffa0 })));
    this.clicks.forEach((c, i) => mesh(new THREE.SphereGeometry(i === 0 ? 0.045 : 0.03), M.glow(i === 0 ? 0xff8020 : 0xffc23d), this.group, c.x, 0.02, c.z));
    if (this.clicks.length > 1) this.group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(this.clicks.map(c => V3(c.x, 0.02, c.z))), new THREE.LineBasicMaterial({ color: 0xffc23d })));
    if (this.local.portal) { const p = this.local.portal, r = mesh(new THREE.TorusGeometry(1, 0.04, 8, 64), M.add(0xc050ff, 0.9), this.group, p.x, RY, p.z); r.scale.set(RX, RY, 1); r.rotation.y = Math.atan2(p.dx, p.dz); }
  },
  validate() {
    if (!this.local.portal) { this.say('Placez d\'abord le portail.'); return; }
    const before = this.local.obs.length, orig = this.local.obs.slice(); this.local.obs = sanitizeObstacles(this.local.obs, this.local.floor);
    Match.dropped = orig.filter(o => !this.local.obs.some(q => Math.abs(q.x - o.x) < 1e-6 && Math.abs(q.z - o.z) < 1e-6));
    prefs.set('room', toRelative(this.local));
    this.active = false; World.scene.remove(this.group, this.laser, this.ghost, this.floorMesh); HUDX.closeMenu(); this.clearScanPreview();
    HUDX.msg('CONNEXION…', (before > this.local.obs.length ? 'Trop de meubles : ' + (before - this.local.obs.length) + ' retirés (anti-triche). ' : '') + (G.mode === 'solo' || G.mode === 'tuto' ? '' : 'Mise en relation…'), 4, '#ffc23d');
    G.netReady.then(() => Match.begin(this.local)).catch(() => { });
  },
};

// ============================================================ PARTIE
const Match = {
  portal: null, rooms: [null, null], started: false,
  begin(local, mineOverride) {
    this.started = true; G.phase = 'wait';
    const T = portalTransform(local.portal, G.side);
    World.arena.rotation.y = -T.theta; World.arena.position.set(T.px, World.floorY, T.pz); World.arena.updateMatrixWorld(true);
    const mine = mineOverride || layoutToArena(local, G.side); Zone.setup(mine, G.side);
    this.droppedA = this.dropped && this.dropped.length && !mineOverride ? layoutToArena({ ...local, obs: this.dropped }, G.side).obs : []; this.base = [null, null];
    this.portal = buildPortal(G.side, G.side === 0 ? COL.a : COL.b); World.arena.add(this.portal);
    G.players[G.side] = G.players[G.side] || newPlayer(G.side);
    G.players[G.side].item = Local.cur;
    if (G.isHost) {
      Host.handle(0, { t: 'room', L: mine });
      if (G.mode === 'solo' || G.mode === 'tuto') {
        G.players[1] = newPlayer(1, true); const L = genArena((Math.random() * 1e9) | 0); G.layouts[1] = L; emit({ t: 'room', side: 1, L });
        G.bot = new Bot(L, difficulty);
        if (G.tuto) Tuto.start(); else HUDX.msg('ENTRAÎNEMENT', 'IA : ' + PROFILES[difficulty].name, 3, '#ffc23d');
      } else HUDX.msg(G.mode === 'public' ? 'SALON PUBLIC OUVERT' : 'PARTIE CRÉÉE', G.mode === 'public' ? 'En attente d\'un adversaire…' : 'Code à donner à votre ami : ' + Net.code, 8, '#ffc23d');
    } else Net.act({ t: 'room', L: mine });
  },
  // efface la partie en cours (tuto → vraie partie)
  reset() {
    for (const r of this.rooms) if (r) World.arena.remove(r.g); this.rooms = [null, null];
    if (this.portal) World.arena.remove(this.portal); this.portal = null;
    for (const p of G.players) if (p?.avatar) World.arena.remove(p.avatar);
    for (const n of Client.nades.values()) World.arena.remove(n.obj); Client.nades.clear();
    for (const o of Client.bars.values()) World.arena.remove(o); Client.bars.clear();
    Object.assign(G, { players: [null, null], layouts: [null, null], baseObs: null, bot: null, grenades: [], barricades: [], scores: [0, 0], round: 0, phase: 'setup', portalOpen: false, tuto: false });
    Client.lastPhase = null; this.started = false; Phys.rebuild();
  },
  rebuildRooms() {
    for (let s = 0; s < 2; s++) {
      if (this.rooms[s]?.L === G.layouts[s]) continue;
      if (this.rooms[s]) World.arena.remove(this.rooms[s].g);
      const L = G.layouts[s], gone = L && s === G.side ? [...(this.base?.[s] || []).filter(o => !L.obs.some(q => Math.hypot(q.x - o.x, q.z - o.z) < 0.05)), ...(this.droppedA || [])] : [];
      this.rooms[s] = L ? { L, g: buildRoom(L, s, s === G.side, G.ar, gone) } : null;
      if (this.rooms[s]) World.arena.add(this.rooms[s].g);
    }
    Phys.rebuild();
  },
};

// Mode écran : le joueur ne peut ni traverser les meubles, ni sortir de sa zone, ni passer le portail
function flatBlocked(worldPos) {
  if (!Match.started || !Zone.poly.length) return false;
  const a = toArena(worldPos); a.y = 1.0;
  if (!Zone.contains(a, 0.25)) return true;
  for (const b of Phys.boxes) { if (b.y - b.hy > 1.7 || b.y + b.hy < 0.1) continue; const [lx, , lz] = Phys.toLocal(b, a.x, 0, a.z); if (Math.abs(lx) < b.hx + 0.25 && Math.abs(lz) < b.hz + 0.25) return true; }
  return false;
}

function updateMyPose() {
  const me = G.players[G.side], S = Input.state; if (!me || !S) return;
  me.head.copy(toArena(World.head)); me.hq.copy(qToArena(World.headQ));
  if (S.main) { me.rh.copy(toArena(S.main.pos)); me.rq.copy(qToArena(S.main.q)); }
  if (S.off) { me.lh.copy(toArena(S.off.pos)); me.lq.copy(qToArena(S.off.q)); }
  me.item = Local.cur; me.shieldUp = Local.shieldUp; updateShieldPos(me);
}

// ============================================================ BOUTON « MENU » AU POIGNET : retour direct au menu principal
const MenuBtn = {
  P: null, hover: false,
  update() {
    if (G.desktop) return;
    if (!this.P) { this.P = new Panel(0.12, 0.05, 300); Local.offMount.add(this.P.mesh); this.P.mesh.position.set(0, 0.035, 0.16); this.P.mesh.rotation.x = -1.0; this.draw(); }
    const M = this.P.mesh, S = Input.state; M.visible = !!(S && S.off) && !HUDX.menuOpen;
    let hover = false; const h = S?.main;
    if (M.visible && h) {
      M.updateMatrixWorld(); const wp = M.getWorldPosition(V3()), wq = M.getWorldQuaternion(new THREE.Quaternion());
      const o = h.pos, dir = V3(0, 0, -1).applyQuaternion(h.q), n = V3(0, 0, 1).applyQuaternion(wq), den = dir.dot(n);
      if (Math.abs(den) > 1e-4) { const t = wp.clone().sub(o).dot(n) / den; if (t > 0 && t < 2) { const lp = M.worldToLocal(o.clone().addScaledVector(dir, t)); hover = Math.abs(lp.x) < 0.075 && Math.abs(lp.y) < 0.04; } }
      // ou toucher le bouton directement avec la main de tir
      if (!hover && h.pos.distanceTo(wp) < 0.05) hover = true;
    }
    if (hover !== this.hover) { this.hover = hover; this.draw(); if (hover) Input.pulse('main', 0.2, 20); }
    if (hover) { Tuto.block = true; if (Input.down(h, 0)) { Audio.play('click'); quitToMenu(); } }
  },
  draw() { const P = this.P; P.frame(this.hover ? '#50ffa0' : '#ffc23d', this.hover ? 'rgba(40,90,60,0.9)' : 'rgba(8,14,30,0.85)'); P.text('← MENU', 0.5, 0.52, 54, '#e6f6ff'); P.commit(); },
};

// ============================================================ TUTORIEL (partie 1 : manettes · partie 2 : mains · chaque étape peut être passée)
const Tuto = {
  on: false, part: 0, i: 0, block: false, P: null, el: null, base: null, t0: 0, hover: -1, yaw: 0, done: false,
  parts() { return G.desktop ? [IS_MOBILE ? 'mobile' : 'desk'] : ['pads', 'hands']; },
  steps: [
    { id: 'intro', title: 'PRÊT ?', auto: 4,
      pads: 'Prends tes deux manettes. Vise ce panneau avec le rayon et appuie sur la gâchette pour les boutons.',
      hands: 'Pose les manettes et montre tes mains devant le casque. Pour cliquer un bouton : vise-le et ferme la main (ou pince pouce + index).',
      desk: 'Souris pour viser (cliquez dans la fenêtre), ZQSD/WASD pour bouger.', mobile: 'Joystick à gauche pour bouger, glisse à droite pour viser.',
      check: T => T.part === 'pads' ? Input.usingPads : T.part === 'hands' ? !!Input.state?.main?.isHand : true },
    { id: 'cal', title: 'CALIBRAGE DU CORPS', xr: true, need: 1,
      all: 'Suis les consignes : tiens-toi droit, montre tes bras sous tous les angles, puis regarde tes pieds. Le jeu mesure ta taille, tes bras et la couleur de tes chaussures pour suivre tes pieds.' },
    { id: 'fire', title: 'TIRER (3 fois)', need: 3,
      pads: 'Gâchette de la main de tir. Vise l\'adversaire à travers le portail.', hands: 'Ferme la main de tir (poing) : ça tire. Garde le poing fermé pour les armes automatiques.',
      desk: 'Clic gauche.', mobile: 'Bouton TIR.' },
    { id: 'reloads', title: 'RECHARGER', need: 1,
      pads: 'Bouton B / Y de la main de tir, ou clic du joystick. (À vide : la gâchette recharge aussi.)', hands: 'Aux mains, le rechargement est automatique : vide ton chargeur en tirant.',
      desk: 'Touche R.', mobile: 'Bouton RECHARGER.' },
    { id: 'cycles', title: 'CHANGER D\'ARME', need: 1,
      pads: 'Bouton A / X de la main de tir, ou joystick vers la gauche ou la droite.', hands: 'Tape dans tes mains.',
      desk: 'Touche 1.', mobile: 'Bouton ARME.' },
    { id: 'shieldT', title: 'BOUCLIER', need: 0.4,
      pads: 'Maintiens la gâchette de la main libre : le bouclier se lève devant ta main.', hands: 'Main libre ouverte, doigts vers le haut, devant toi (comme pour dire stop).',
      desk: 'Maintiens G.', mobile: 'Maintiens BOUCLIER.' },
    { id: 'frag', title: 'GRENADE', need: 1,
      pads: 'Maintiens X / A de la main libre : la barre orange montre où elle tombe. Relâche pour lancer.', hands: 'Ferme la main libre : la grenade part. Ou garde-la fermée pour viser (barre orange) et ouvre pour lancer.',
      desk: 'Maintiens C, vise, relâche.', mobile: 'Maintiens GRENADE, vise, relâche.' },
    { id: 'smoke', title: 'FUMIGÈNE', need: 1,
      pads: 'Maintiens Y / B de la main libre, relâche pour lancer.', hands: 'Main libre : ferme-ouvre vite, puis referme et garde fermée → tu vises le fumigène, ouvre pour lancer.',
      desk: 'Maintiens X, relâche.', mobile: 'Maintiens FUMIGÈNE, relâche.' },
    { id: 'kicks', title: 'COUP DE PIED', need: 1, kick: true,
      pads: 'Une grenade (inoffensive ici) est au sol devant toi. Frappe-la avec ton pied (si tes pieds sont suivis), ou avance d\'un pas dessus : elle part vers l\'adversaire.', hands: 'Même chose sans manettes : frappe-la du pied ou avance d\'un pas dessus.',
      desk: 'Approche-toi de la grenade et appuie sur V.', mobile: 'Approche-toi de la grenade et appuie sur PIED.' },
    { id: 'med', title: 'SOIN', need: 1, hurt: true,
      pads: 'Change d\'arme (A / X) jusqu\'au KIT DE SOIN, approche-le de ta tête, gâchette.', hands: 'Tape dans tes mains jusqu\'au KIT DE SOIN, approche le poing de ta tête et ferme la main.',
      desk: 'Touche 1 jusqu\'au KIT DE SOIN, puis clic gauche.', mobile: 'ARME jusqu\'au KIT DE SOIN, puis TIR.' },
    { id: 'seal', title: 'FERMER LE PORTAIL', need: 1,
      pads: 'Clic du joystick de la main libre : le portail se ferme 6 s (une fois par manche).', hands: 'Pouce levé avec la main libre pendant une demi-seconde.',
      desk: 'Touche F.', mobile: 'Bouton PORTAIL.' },
    { id: 'rules', title: 'RÈGLE D\'OR', auto: 7,
      all: 'Balles et grenades traversent le portail, toi JAMAIS : le traverser = mort. Reste dans ta zone. 4 manches gagnantes.' },
  ],
  // Salle d'entraînement virtuelle, posée autour du joueur : le portail apparaît à 2 m devant lui
  begin() {
    const h = World.head, e = new THREE.Euler().setFromQuaternion(World.headQ, 'YXZ'), f = V3(-Math.sin(e.y), 0, -Math.cos(e.y));
    const local = { portal: { x: h.x + f.x * 2, z: h.z + f.z * 2, dx: -f.x, dz: -f.z }, floor: [], obs: [], ceiling: 2.6 };
    const floor = [[-2, -0.05], [2, -0.05], [2, -3.4], [-2, -3.4]];
    const L = { floor, ceiling: 2.6, stylized: true, tuto: true, walls: Geo.walls(floor, 2.6).filter(w => !(Math.abs(w[1]) < 0.1 && Math.abs(w[3]) < 0.1)),
      obs: [{ shape: 'box', x: -1.45, z: -1.0, w: 0.7, d: 0.6, h: 0.9, yaw: 0.2 }, { shape: 'hex', x: 1.45, z: -1.4, w: 0.8, d: 0.8, h: 1.1, yaw: 0 }, { shape: 'plat', x: 0, z: -3.0, w: 1.6, d: 0.5, h: 0.3, yaw: 0 }] };
    Match.begin(local, L);
  },
  // fin du tuto → configuration de la pièce puis vraie partie contre l'IA
  toGame() {
    HUDX.closeMenu(); Match.reset(); G.mode = 'solo'; Local.resetAmmo();
    if (G.desktop) { const saved = prefs.get('room', null), dl = demoLocal(); Match.begin(saved ? fromRelative(saved, dl.portal) : dl); }
    else Setup.start();
  },
  start() {
    this.on = true; this.part = 0; this.i = 0; this.enter(); this._b = null;
    if (G.desktop) this.dom();
    else { this.P = new Panel(0.78, 0.46, 900); World.scene.add(this.P.mesh); }
  },
  get step() { return this.steps[this.i]; },
  get mode() { return this.parts()[this.part]; },
  enter() {
    const st = this.step; this.base = { ...Local.stats }; this.t0 = now(); this.ok = 0; this.key = '';
    if (st.hurt && G.players[G.side]) G.players[G.side].hp = 55;
    if (st.kick) this.spawnBall();
    if (st.id === 'cal') { if (G.desktop || this.part > 0) { this.skipNow = true; return; } this.calDone = 0; setTimeout(() => BodyCal.start(() => { this.calDone = 1; }), 300); }
  },
  spawnBall() {
    const me = G.players[G.side]; if (!me) return;
    const f = V3(0, 0, -1).applyQuaternion(me.hq); f.y = 0; f.normalize();
    const free = q => Zone.contains(q, 0.2) && !Phys.boxes.some(b => { const [lx, ly, lz] = Phys.toLocal(b, q.x, q.y, q.z); return Math.abs(lx) < b.hx + 0.12 && Math.abs(ly) < b.hy + 0.12 && Math.abs(lz) < b.hz + 0.12; });
    let p = null; const r = V3(-f.z, 0, f.x);
    for (const d of [0.55, 0.4, 0.75]) for (const [a, c] of [[1, 0], [0.7, 0.7], [0.7, -0.7], [0, 1], [0, -1], [-0.7, 0.7], [-0.7, -0.7], [-1, 0]]) { if (p) break; const q = V3(me.head.x, 0.05, me.head.z).addScaledVector(f, a * d).addScaledVector(r, c * d); if (free(q)) p = q; }
    if (!p) p = V3(me.head.x, 0.05, me.head.z).addScaledVector(f, 0.3);
    G.grenades.push({ id: G.nextId++, type: 'frag', p, v: V3(), t: 0, fuse: 25, src: G.side, tuto: true });
    this.ballAt = now();
  },
  progress() {
    const st = this.step; if (st.id === 'cal') return this.calDone || 0; if (st.auto) return clamp((now() - this.t0) / st.auto, 0, 1) * (st.check ? (st.check(this) ? 1 : 0.5) : 1);
    return clamp((Local.stats[st.id] - this.base[st.id]) / st.need, 0, 1);
  },
  next(skipPart) {
    if (skipPart) { this.part++; this.i = 0; } else { this.i++; if (this.i >= this.steps.length) { this.part++; this.i = 0; } }
    if (this.part >= this.parts().length) return this.finish();
    if (this.i === 0) Audio.play('round');
    G.grenades = G.grenades.filter(g => !g.tuto); this.enter();
  },
  finish() {
    this.on = false; this.block = false; G.grenades = G.grenades.filter(g => !g.tuto);
    if (this.P) this.P.mesh.visible = false; if (this.el) this.el.remove();
    HUDX.openMenu('TUTO TERMINÉ', 'Bravo ! Tu connais toutes les commandes. JOUER : tu configures ta pièce, puis la partie commence.', [
      { label: 'JOUER CONTRE L\'IA', cb: () => this.toGame(), color: '#50ffa0' },
      { label: 'CONTINUER À S\'ENTRAÎNER', cb: () => HUDX.closeMenu() },
      { label: 'QUITTER', cb: quitToMenu }]);
  },
  text() { const st = this.step; return st.all || st[this.mode] || ''; },
  update(dt) {
    this.block = false; if (!this.on) return;
    if (this.skipNow) { this.skipNow = false; this.next(); return; }
    const st = this.step, pr = this.progress();
    if (pr >= 1) { this.ok = this.ok || now(); if (now() - this.ok > 0.8) { Audio.play('place'); Input.pulse('main', 0.5, 60); this.next(); return; } }
    if (st.kick && !G.grenades.some(g => g.tuto) && now() - this.ballAt > 2.5 && pr < 1) this.spawnBall();
    if (G.desktop) return this.domUpdate(pr);
    // panneau à gauche, qui suit la tête en douceur
    const e = new THREE.Euler().setFromQuaternion(World.headQ, 'YXZ'), d = Math.atan2(Math.sin(e.y - this.yaw), Math.cos(e.y - this.yaw));
    if (Math.abs(d) > 0.5) this.yaw += d * (1 - Math.exp(-dt * 3));
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, this.yaw + 0.45, 0));
    const M = this.P.mesh; M.position.copy(World.head).add(V3(0, -0.22, -0.95).applyQuaternion(q)); M.quaternion.copy(q); M.rotateX(-0.15); M.visible = !HUDX.menuOpen;
    // pointage des boutons avec le rayon de la main de tir
    const h = Input.state?.main; let hover = -1;
    if (h && M.visible) {
      const o = h.pos, dir = V3(0, 0, -1).applyQuaternion(h.q), n = V3(0, 0, 1).applyQuaternion(M.quaternion), den = dir.dot(n);
      if (Math.abs(den) > 1e-4) { const t = M.position.clone().sub(o).dot(n) / den; if (t > 0 && t < 4) { const lp = M.worldToLocal(o.clone().addScaledVector(dir, t)), u = lp.x / this.P.w + 0.5, v = 0.5 - lp.y / this.P.h;
        if (u > -0.03 && u < 1.03 && v > -0.03 && v < 1.03) { this.block = true; this.btns.forEach((b, i) => { const [x, y, w, bh] = b.rect; if (u > x && u < x + w && v > y && v < y + bh) hover = i; }); } } }
      if (hover >= 0 && Input.down(h, 0)) { Audio.play('click'); this.btns[hover].cb(); return; }
    }
    this.draw(pr, hover);
  },
  get btns() { return this._b || (this._b = [{ label: 'PASSER L\'ÉTAPE', cb: () => this.next() }, { label: 'PASSER LA PARTIE', cb: () => this.next(true) }, { label: 'MAIN / MANETTE', cb: () => { Setup.back = () => { Setup.back = null; HUDX.closeMenu(); }; Setup.padMenu(); } }, { label: 'QUITTER LE TUTO', cb: () => this.finish() }]); },
  draw(pr, hover) {
    const key = this.part + ':' + this.i + ':' + Math.round(pr * 20) + ':' + hover; if (key === this.key) return; this.key = key;
    const P = this.P, X = P.x, W = P.c.width, H = P.c.height, st = this.step, modes = this.parts();
    P.frame(pr >= 1 ? '#50ffa0' : '#ffc23d');
    P.text(`TUTO · PARTIE ${this.part + 1}/${modes.length} · ${this.mode === 'pads' ? 'AVEC MANETTES' : 'SANS MANETTES (MAINS)'}`, 0.5, 0.08, 26, '#8ea6c0');
    P.text(`${this.i + 1}/${this.steps.length}  ${st.title}`, 0.5, 0.2, 46, pr >= 1 ? '#50ffa0' : '#ffc23d');
    // texte sur plusieurs lignes
    X.font = '600 27px "Chakra Petch", sans-serif'; const words = this.text().split(' '), lines = []; let l = '';
    for (const w of words) { const t = l ? l + ' ' + w : w; if (X.measureText(t).width > W * 0.9) { lines.push(l); l = w; } else l = t; } if (l) lines.push(l);
    lines.slice(0, 4).forEach((t, k) => P.text(t, 0.5, 0.34 + k * 0.085, 27, '#e6f6ff', 'center', 600));
    P.bar(0.1, 0.68, 0.8, 0.035, pr, pr >= 1 ? '#50ffa0' : '#ffc23d', 20);
    this.btns.forEach((b, i) => { const x = 0.025 + i * 0.24, y = 0.8, w = 0.22, bh = 0.13; b.rect = [x, y, w, bh];
      X.fillStyle = i === hover ? 'rgba(255,194,61,0.4)' : 'rgba(255,194,61,0.1)'; X.fillRect(x * W, y * H, w * W, bh * H); X.strokeStyle = '#ffc23d'; X.lineWidth = 3; X.strokeRect(x * W, y * H, w * W, bh * H);
      P.text(b.label, x + w / 2, y + bh / 2, 19, '#e6f6ff'); });
    P.commit();
  },
  dom() {
    const el = this.el = document.createElement('div'); el.id = 'tuto';
    el.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:30;width:min(560px,94vw);background:#0d1124ee;border:2px solid #ffc23d;border-radius:14px;padding:10px 14px;color:#e6f6ff;font-family:"Chakra Petch",sans-serif;text-align:center';
    el.innerHTML = '<div class="h" style="font-weight:700;font-size:20px;color:#ffc23d"></div><div class="t" style="margin:6px 0;font-size:15px"></div><div style="height:8px;background:#ffffff18;border-radius:4px;overflow:hidden"><i style="display:block;height:100%;width:0;background:#ffc23d"></i></div><div style="display:flex;gap:8px;justify-content:center;margin-top:8px"><button data-a="s">PASSER L\'ÉTAPE (N)</button><button data-a="q">QUITTER LE TUTO</button></div>';
    for (const b of el.querySelectorAll('button')) { b.style.cssText = 'font:700 14px "Chakra Petch",sans-serif;padding:8px 12px;border-radius:8px;border:0;background:#ffc23d;color:#06101a'; b.onclick = e => { e.stopPropagation(); b.dataset.a === 's' ? this.next() : this.finish(); }; }
    document.body.appendChild(el);
  },
  domUpdate(pr) {
    const el = this.el; if (!el) return; const st = this.step;
    if (Input.desk.keys.KeyN) { Input.desk.keys.KeyN = false; return this.next(); }
    el.querySelector('.h').textContent = `TUTO ${this.i + 1}/${this.steps.length} · ${st.title}`; el.querySelector('.t').textContent = this.text();
    el.querySelector('i').style.width = Math.round(pr * 100) + '%'; el.querySelector('i').style.background = pr >= 1 ? '#50ffa0' : '#ffc23d';
  },
};

// ============================================================ VRAI SUIVI DES PIEDS
// Sources possibles, selon ce que le navigateur du casque accepte de donner :
//  1) suivi du corps du navigateur (Meta) · 2) capteur de profondeur (pieds = points bas qui bougent près de toi)
//  3) caméra couleur (la couleur de tes chaussures, apprise au calibrage) · sinon : pieds estimés.
const Legs = {
  src: 'estimé', camOk: false, camErr: '', video: null, cv: null, cx: null, n: 0,
  model: prefs.get('footColor', null), foot: [{ p: V3(), t: 0, conf: 0 }, { p: V3(), t: 0, conf: 0 }],
  async initCamera() {
    if (!IS_HEADSET || !navigator.mediaDevices?.getUserMedia) { this.camErr = 'non disponible'; return; }
    try {
      const st = await Promise.race([navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 320 }, height: { ideal: 240 } }, audio: false }), new Promise((_, r) => setTimeout(() => r(new Error('délai dépassé')), 6000))]);
      const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = st; await v.play();
      this.video = v; this.cv = document.createElement('canvas'); this.cv.width = 96; this.cv.height = 72; this.cx = this.cv.getContext('2d', { willReadFrequently: true }); this.camOk = true;
    } catch (e) { this.camErr = (e && (e.name || e.message)) || 'refusée'; }
  },
  fresh(i) { const f = this.foot[i]; return now() - f.t < 0.3 && f.conf > 0.5; },
  // image caméra → pixels YCbCr (96×72)
  grab() { const W = 96, H = 72; this.cx.drawImage(this.video, 0, 0, W, H); const d = this.cx.getImageData(0, 0, W, H).data, out = this.px || (this.px = new Float32Array(W * H * 3)); for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { const r = d[i], g = d[i + 1], b = d[i + 2]; out[j] = 0.299 * r + 0.587 * g + 0.114 * b; out[j + 1] = 128 - 0.169 * r - 0.331 * g + 0.5 * b; out[j + 2] = 128 + 0.5 * r - 0.419 * g - 0.081 * b; } return out; },
  // calibrage : centre de l'image = chaussure, couronne autour = sol
  sample() {
    if (!this.camOk) return null; const px = this.grab(), W = 96, H = 72, f = [0, 0, 0, 0, 0, 0, 0], b = [0, 0, 0, 0];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = (y * W + x) * 3, dx = (x - W / 2) / W, dy = (y - H / 2) / H, r = Math.hypot(dx, dy);
      if (r < 0.07) { f[0] += px[k]; f[1] += px[k + 1]; f[2] += px[k + 2]; f[3] += px[k] ** 2; f[4] += px[k + 1] ** 2; f[5] += px[k + 2] ** 2; f[6]++; }
      else if (r > 0.18 && r < 0.3) { b[0] += px[k]; b[1] += px[k + 1]; b[2] += px[k + 2]; b[3]++; } }
    const n = f[6] || 1, m = [f[0] / n, f[1] / n, f[2] / n], sd = [0, 1, 2].map(i => Math.sqrt(Math.max(0, f[3 + i] / n - m[i] ** 2)));
    return { m, sd, bg: [b[0] / b[3], b[1] / b[3], b[2] / b[3]] };
  },
  setModel(samples) {
    if (!samples.length) return; const avg = k => [0, 1, 2].map(i => samples.reduce((s, o) => s + o[k][i], 0) / samples.length);
    this.model = { m: avg('m'), sd: avg('sd'), bg: avg('bg') }; prefs.set('footColor', this.model);
  },
  update(frame, pelvisG, right, fwd) {
    const fy = World.floorY; let pts = null;
    // capteur de profondeur (accès processeur)
    const s = World.renderer.xr.getSession(), ref = World.renderer.xr.getReferenceSpace();
    if (frame && s && ref && s.depthUsage === 'cpu-optimized' && frame.getDepthInformation && (this.n++ & 1) === 0) {
      try {
        const pose = frame.getViewerPose(ref), view = pose && pose.views[0], di = view && frame.getDepthInformation(view);
        if (di) {
          pts = []; const inv = new THREE.Matrix4().fromArray(view.projectionMatrix).invert(), vm = new THREE.Matrix4().fromArray(view.transform.matrix), v = V3();
          for (let gy = 10; gy < 36; gy++) for (let gx = 0; gx < 48; gx++) {
            const u = (gx + 0.5) / 48, w = (gy + 0.5) / 36, d = di.getDepthInMeters(u, w); if (!(d > 0.15 && d < 2.2)) continue;
            v.set(u * 2 - 1, 1 - w * 2, -1).applyMatrix4(inv); v.multiplyScalar(d / -v.z).applyMatrix4(vm);
            const hgt = v.y - fy; if (hgt > 0.03 && hgt < 0.5) pts.push(v.clone());
          }
          this.src = 'capteur de profondeur';
        }
      } catch (e) { this.err = String(e); }
    }
    // caméra couleur (une image sur trois)
    if (!pts && this.camOk && this.model && (this.n++ % 3) === 0) {
      const px = this.grab(), W = 96, H = 72, M = this.model, tc = [Math.max(18, M.sd[0] * 2.5), Math.max(7, M.sd[1] * 2.5), Math.max(7, M.sd[2] * 2.5)];
      const hf = Math.tan(0.62), vf = hf * H / W, d = V3(), q = World.headQ, o = World.head; pts = [];
      for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
        const k = (y * W + x) * 3, e0 = Math.abs(px[k] - M.m[0]) / tc[0], e1 = Math.abs(px[k + 1] - M.m[1]) / tc[1], e2 = Math.abs(px[k + 2] - M.m[2]) / tc[2];
        if (e0 > 1 || e1 > 1 || e2 > 1) continue;
        const db = Math.hypot(px[k + 1] - M.bg[1], px[k + 2] - M.bg[2]), df = Math.hypot(px[k + 1] - M.m[1], px[k + 2] - M.m[2]); if (df > db * 0.7) continue; // plus proche du sol que de la chaussure
        d.set(((x + 0.5) / W - 0.5) * 2 * hf, -((y + 0.5) / H - 0.5) * 2 * vf, -1).applyQuaternion(q); if (d.y > -0.15) continue;
        const t = (fy + 0.05 - o.y) / d.y; pts.push(o.clone().addScaledVector(d, t));
      }
      this.src = 'caméra (couleur)';
    }
    if (!pts) { if (now() - Math.max(this.foot[0].t, this.foot[1].t) > 1) this.src = frame && frame.body ? 'suivi du corps' : 'estimé'; return; }
    // points proches du joueur, hors meubles, répartis gauche / droite
    const inv = World.arena.matrixWorld.clone().invert(), side = [[], []];
    for (const p of pts) {
      const rx = p.x - pelvisG.x, rz = p.z - pelvisG.z; if (rx * rx + rz * rz > 0.85 * 0.85) continue;
      if (Match.started) { const a = p.clone().applyMatrix4(inv); if (Phys.boxes.some(b => { if (b.kind === 'wall') return false; const [lx, ly, lz] = Phys.toLocal(b, a.x, a.y, a.z); return Math.abs(lx) < b.hx + 0.05 && Math.abs(ly) < b.hy + 0.05 && Math.abs(lz) < b.hz + 0.05; })) continue; }
      side[rx * right.x + rz * right.z < 0 ? 0 : 1].push(p);
    }
    this.dbg = [pts.length, side[0].length, side[1].length];
    side.forEach((L, i) => {
      if (L.length < 2) { this.foot[i].conf *= 0.7; return; }
      L.sort((a, b) => a.y - b.y); const low = L.slice(0, Math.max(3, Math.ceil(L.length * 0.4))), c = V3(); low.forEach(p => c.add(p)); c.divideScalar(low.length);
      // le bout du pied : le point bas le plus en avant
      let tip = low[0]; for (const p of low) if ((p.x - c.x) * fwd.x + (p.z - c.z) * fwd.z > (tip.x - c.x) * fwd.x + (tip.z - c.z) * fwd.z) tip = p;
      const f = this.foot[i], np = c.lerp(tip, 0.5); np.y = fy; f.p.lerp(np, now() - f.t > 0.3 ? 1 : 0.6); f.t = now(); f.conf = Math.min(1, L.length / 4);
    });
  },
};

// ============================================================ CALIBRAGE DU CORPS (taille, longueur des bras, couleur des chaussures)
const BodyCal = {
  on: false, k: 0, done: null, t0: 0, acc: null, samples: [],
  cal: prefs.get('bodyCal', null),
  steps: [
    { id: 'stand', sec: 3, title: 'TIENS-TOI DROIT', txt: 'Debout, regarde droit devant toi…' },
    { id: 'arm1', sec: 6, title: 'BRAS DROIT', txt: 'Tends le bras droit et bouge-le partout : devant, sur le côté, en haut, en bas. Regarde-le sous tous les angles.' },
    { id: 'arm0', sec: 6, title: 'BRAS GAUCHE', txt: 'Pareil avec le bras gauche : tends-le dans toutes les directions et regarde-le.' },
    { id: 'foot1', sec: 4, title: 'PIED DROIT', txt: 'Regarde ton pied droit et place-le dans le cercle orange. Bouge-le un peu.' },
    { id: 'foot0', sec: 4, title: 'PIED GAUCHE', txt: 'Pareil avec le pied gauche, dans le cercle.' },
  ],
  start(done) {
    this.on = true; this.k = 0; this.done = done; this.samples = []; this.res = { H0: 0, arm: [0, 0] }; this.enter();
    if (!this.ring) { this.ring = new THREE.Mesh(new THREE.RingGeometry(0.035, 0.05, 32), new THREE.MeshBasicMaterial({ color: 0xffa040, depthTest: false, transparent: true })); this.ring.renderOrder = 70; World.scene.add(this.ring); }
  },
  enter() {
    const st = this.steps[this.k]; this.t0 = now(); this.acc = 0;
    HUDX.openMenu('CALIBRAGE ' + (this.k + 1) + '/' + this.steps.length + ' · ' + st.title, st.txt, [
      { label: 'PASSER', cb: () => this.next() }, { label: 'RECOMMENCER', cb: () => this.enter() }, { label: 'TERMINER', cb: () => this.end(), color: '#50ffa0' }], true);
  },
  next() { this.k++; if (this.k >= this.steps.length) this.end(); else this.enter(); },
  end() {
    this.on = false; if (this.ring) this.ring.visible = false;
    const c = this.cal || {}; if (this.res.H0 > 1.2) c.H0 = this.res.H0; for (const i of [0, 1]) if (this.res.arm[i] > 0.45) (c.arm = c.arm || [0, 0])[i] = Math.min(0.85, this.res.arm[i]);
    if (c.arm && (!c.arm[0] || !c.arm[1])) c.arm = c.arm.map(v => v || c.arm[0] || c.arm[1]);
    this.cal = c; prefs.set('bodyCal', c); if (this.samples.length) Legs.setModel(this.samples);
    HUDX.closeMenu(); Audio.play('place'); const d = this.done; this.done = null; d && d();
  },
  update(dt) {
    if (!this.on) return; const st = this.steps[this.k], t = now() - this.t0;
    const e = new THREE.Euler().setFromQuaternion(World.headQ, 'YXZ'); this.ring.visible = st.id.startsWith('foot') && !G.desktop;
    if (this.ring.visible) { this.ring.position.copy(World.head).add(V3(0, 0, -0.6).applyQuaternion(World.headQ)); this.ring.quaternion.copy(World.headQ); }
    let ok = true, info = '';
    if (st.id === 'stand') this.res.H0 = Math.max(this.res.H0, World.head.y - World.floorY);
    else if (st.id.startsWith('arm')) {
      const i = +st.id[3], a = Body.arm(i), sh = Body.shW?.[i]; ok = !!(a && sh);
      if (ok) this.res.arm[i] = Math.max(this.res.arm[i], a.wrist.distanceTo(sh)); info = ok ? ` · longueur mesurée : ${Math.round(this.res.arm[i] * 100)} cm` : ' · main ou manette non suivie';
    } else {
      const down = e.x < -0.6; ok = down;
      if (!Legs.camOk && !(World.renderer.xr.getSession()?.depthUsage === 'cpu-optimized')) { info = ' · le navigateur ne donne ni la caméra ni la profondeur : jambes estimées (PASSER)'; ok = false; }
      else if (down && Legs.camOk && (this.n = (this.n || 0) + 1) % 6 === 0) { const s = Legs.sample(); if (s) this.samples.push(s); info = ` · couleur relevée (${this.samples.length})`; }
      else if (!down) info = ' · baisse la tête vers ton pied';
    }
    if (ok) this.acc += dt;
    if ((this.ui = (this.ui || 0) - dt) <= 0) { this.ui = 0.25; HUDX.menuSub = st.txt + info + `  [${Math.round(clamp(this.acc / st.sec, 0, 1) * 100)} %]`; HUDX.drawMenu(); }
    if (this.acc >= st.sec) { Audio.play('click'); Input.pulse('main', 0.4, 40); this.next(); }
  },
};

// ============================================================ CORPS ENTIER (bras, jambes, pieds)
// Meta : vraies articulations si le navigateur expose le suivi du corps (« body-tracking »).
// Sinon : corps estimé à partir de la tête et des mains (bras par cinématique inverse, jambes et pieds posés au sol).
const Body = {
  on: prefs.get('body', true), j: null, l: null, real: false, H0: 0, yaw: null, feet: null, last: 0, feetW: [],
  init() {
    if (this.j) return;
    this.j = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0.8, depthTest: false }), 48); this.j.frustumCulled = false; this.j.renderOrder = 43;
    this.l = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(100 * 3), 3)), new THREE.LineBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.7, depthTest: false })); this.l.frustumCulled = false; this.l.renderOrder = 42;
    World.scene.add(this.j, this.l);
  },
  // cinématique inverse à deux os : a = racine, cible, longueurs, direction de pliage souhaitée
  ik(a, target, l1, l2, pole) {
    const d = target.clone().sub(a), len = Math.max(0.05, Math.min(d.length(), l1 + l2 - 1e-3)), dir = d.normalize();
    const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    let side = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))); if (side.lengthSq() < 1e-6) side = V3(0, -1, 0); side.normalize();
    return a.clone().addScaledVector(dir, x).addScaledVector(side, h);
  },
  // Poignet + direction de l'avant-bras pour chaque main (vraie main articulée ou manette)
  arm(i) {
    const side = i ? 'right' : 'left', hp = Input.handPos?.[side];
    if (hp && hp.wrist) return { wrist: hp.wrist, back: V3(0, 0, 1).applyQuaternion(hp.q) }; // poignet : -Z vers les doigts → +Z vers le coude
    const S = Input.state || {}, h = (side === 'right') === Input.mainRight ? S.main : S.off;
    if (!h || h.tracked === false || h.isHand) return null;
    const q = h.gq || h.q, back = V3(0, 0.25, 1).normalize().applyQuaternion(q); // manette : l'avant-bras prolonge la poignée
    return { wrist: h.padWrist ? h.padWrist.clone() : (h.gpos || h.pos).clone().addScaledVector(back, 0.06), back };
  },
  update(frame, dt) {
    if (G.desktop) { this.flatFeet(); return; } this.init();
    const pts = [], segs = [], add = (v, r = 0.02) => pts.push([v, r]), seg = (a, b) => segs.push(a, b);
    const ref = World.renderer.xr.getReferenceSpace(), fy = World.floorY;
    if (frame && frame.body && ref) { // vrai suivi du corps (Meta)
      const P = {};
      for (const [name, space] of frame.body) { if (/toe|metatarsal|hand-|thumb|finger|palm/i.test(name)) continue; const p = frame.getPose(space, ref); if (!p) continue; const v = V3(p.transform.position.x, p.transform.position.y, p.transform.position.z); P[name] = v; add(v, 0.018); }
      const C = [['head', 'neck'], ['neck', 'chest'], ['chest', 'spine-middle'], ['spine-middle', 'spine-lower'], ['spine-lower', 'hips']];
      for (const s of ['left', 'right']) C.push(['chest', s + '-shoulder'], [s + '-shoulder', s + '-scapula'], [s + '-scapula', s + '-arm-upper'], [s + '-arm-upper', s + '-arm-lower'], [s + '-arm-lower', s + '-hand-wrist'], ['hips', s + '-upper-leg'], [s + '-upper-leg', s + '-lower-leg'], [s + '-lower-leg', s + '-foot-ankle'], [s + '-foot-ankle', s + '-foot-ball']);
      for (const [a, b] of C) if (P[a] && P[b]) seg(P[a], P[b]);
      if (Object.keys(P).length > 5) {
        this.real = true;
        ['left', 'right'].forEach((s, i) => { const f = P[s + '-foot-ball'] || P[s + '-foot-ankle']; if (f) this.trackFoot(i, f, dt); });
        if (this.on) this.draw(pts, segs); this.show(); return;
      }
      pts.length = 0; segs.length = 0;
    }
    this.real = false;
    const head = World.head.clone(), hq = World.headQ, H = head.y - fy;
    // taille debout : maximum glissant de la hauteur de tête
    const C = BodyCal.cal;
    this.H0 = C && C.H0 ? C.H0 : Math.max(1.2, this.H0 ? (H > this.H0 ? lerp(this.H0, H, 0.2) : this.H0 - dt * 0.002) : Math.max(H, 1.55));
    const H0 = this.H0, torso = H0 * 0.29, leg = H0 * 0.47, armL = i => (C && C.arm && C.arm[i]) || H0 * 0.335;
    // orientation du corps : suit la tête avec une zone morte (on peut tourner la tête sans tourner le buste) + direction des mains
    const e = new THREE.Euler().setFromQuaternion(hq, 'YXZ'); let target = e.y;
    const A = [this.arm(0), this.arm(1)];
    if (A[0] && A[1]) { const mid = A[0].wrist.clone().add(A[1].wrist).multiplyScalar(0.5).sub(head); if (Math.hypot(mid.x, mid.z) > 0.15) { const hy = Math.atan2(-mid.x, -mid.z), dd = Math.atan2(Math.sin(hy - e.y), Math.cos(hy - e.y)); if (Math.abs(dd) < 1.2) target = e.y + dd * 0.5; } }
    if (this.yaw === null) this.yaw = target;
    const dy = Math.atan2(Math.sin(target - this.yaw), Math.cos(target - this.yaw));
    const moving = this.lastHead ? Math.hypot(head.x - this.lastHead.x, head.z - this.lastHead.z) / Math.max(dt, 1e-3) : 0;
    if (Math.abs(dy) > 0.7) this.yaw += dy - Math.sign(dy) * 0.7; // la tête tourne trop : le buste suit
    this.yaw += dy * (1 - Math.exp(-dt * (moving > 0.3 ? 4 : 1.2)));
    const yq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, this.yaw, 0)), fwd = V3(0, 0, -1).applyQuaternion(yq), right = V3(1, 0, 0).applyQuaternion(yq);
    // cou : sous et derrière les yeux (suit l'inclinaison de la tête)
    const neck = head.clone().add(V3(0, -0.11, 0.09).applyQuaternion(hq));
    // bassin : sous le cou ; en se penchant il recule, en s'accroupissant il descend
    const lean = clamp((-e.x - 0.5) * 0.3, 0, 0.25) * clamp((this.H0 - H) / 0.25, 0, 1); // penché en avant (tête plus basse + regard bas) : le bassin recule
    const pelvis = neck.clone().add(V3(0, -torso, 0)).addScaledVector(fwd, -lean);
    pelvis.y = Math.min(pelvis.y, fy + leg * 0.98);
    const crouch = clamp((fy + leg * 0.98 - (neck.y - torso)) / (leg * 0.6), 0, 1);
    const chest = neck.clone().lerp(pelvis, 0.18), sh = [-1, 1].map(s => chest.clone().addScaledVector(right, s * 0.19)); this.shW = sh;
    try { Legs.update(frame, V3(pelvis.x, fy, pelvis.z), right, fwd); } catch (e) { Legs.err = String(e); }
    const hips = [-1, 1].map(s => pelvis.clone().addScaledVector(right, s * 0.1));
    // pieds : posés au sol, un pas à la fois, avec anticipation du déplacement
    const vel = this.lastHead ? head.clone().sub(this.lastHead).divideScalar(Math.max(dt, 1e-3)) : V3(); vel.y = 0; if (vel.length() > 3) vel.setLength(3);
    this.vs = (this.vs || V3()).lerp(vel, 1 - Math.exp(-dt * 8)); this.lastHead = head.clone();
    if (!this.feet) this.feet = hips.map(h => ({ p: V3(h.x, fy, h.z), from: V3(), to: V3(), t: 1, yaw: this.yaw, v: V3(), prev: V3(h.x, fy, h.z) }));
    const stance = i => V3(hips[i].x, fy, hips[i].z).addScaledVector(right, (i ? 1 : -1) * (0.03 + crouch * 0.08)).addScaledVector(this.vs, 0.3).addScaledVector(fwd, crouch * 0.05);
    const stepping = this.feet.some(f => f.t < 1);
    if (!stepping) {
      let best = -1, bd = 0;
      this.feet.forEach((f, i) => { if (Legs.fresh(i)) return; const d = Math.hypot(f.p.x - stance(i).x, f.p.z - stance(i).z) + Math.abs(Math.atan2(Math.sin(this.yaw - f.yaw), Math.cos(this.yaw - f.yaw))) * 0.35; if (d > bd) { bd = d; best = i; } });
      if (best >= 0 && bd > (this.vs.length() > 0.25 ? 0.1 : 0.17)) { const f = this.feet[best]; f.from.copy(f.p); f.to.copy(stance(best)); f.t = 0; f.dur = clamp(0.32 - this.vs.length() * 0.08, 0.18, 0.32); }
    }
    this.feet.forEach((f, i) => {
      f.prev.copy(f.p);
      if (Legs.fresh(i)) { const T = Legs.foot[i].p; f.p.lerp(T, 1 - Math.exp(-dt * 25)); f.t = 1; const mv = V3(T.x - f.prev.x, 0, T.z - f.prev.z); if (mv.length() > 0.004) f.yaw = lerp(f.yaw, Math.atan2(-mv.x, -mv.z), 0.05); f.yaw += Math.atan2(Math.sin(this.yaw - f.yaw), Math.cos(this.yaw - f.yaw)) * 0.05; }
      else if (f.t < 1) { f.t = Math.min(1, f.t + dt / f.dur); const s = f.t * f.t * (3 - 2 * f.t); f.p.lerpVectors(f.from, f.to, s); f.p.y = fy + Math.sin(Math.PI * f.t) * 0.09; f.yaw += Math.atan2(Math.sin(this.yaw - f.yaw), Math.cos(this.yaw - f.yaw)) * 0.3; }
      else f.p.y = fy;
      f.v.copy(f.p).sub(f.prev).divideScalar(Math.max(dt, 1e-3));
      this.feetW[i] = { p: f.p.clone(), v: f.v.clone(), tracked: Legs.fresh(i) };
    });
    if (!this.on) { this.hide(); return; }
    add(head, 0.03); add(neck, 0.02); add(chest, 0.02); add(pelvis, 0.025); seg(head, neck); seg(neck, chest); seg(chest, pelvis);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, a = A[i]; const up1 = armL(i) * 0.52, fore = armL(i) * 0.48;
      // bras : le coude est placé dans le prolongement de l'avant-bras (orientation du poignet ou de la manette)
      let wrist, elbow;
      if (a) {
        wrist = a.wrist.clone();
        const guess = wrist.clone().addScaledVector(a.back, fore), mid = sh[i].clone().lerp(wrist, 0.5);
        const pole = guess.sub(mid).add(V3(0, -0.15, 0).addScaledVector(right, s * 0.15)); // léger penchant naturel vers le bas et l'extérieur
        elbow = this.ik(sh[i], wrist, up1, fore, pole);
      } else {
        wrist = sh[i].clone().add(V3(0, -(up1 + fore) * 0.95, 0)).addScaledVector(right, s * 0.04);
        elbow = sh[i].clone().lerp(wrist, 0.5).addScaledVector(right, s * 0.02);
      }
      // jambes : genou vers l'avant (et un peu vers l'extérieur), plus plié en position accroupie
      const f = this.feet[i], fq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, f.yaw, 0)), ff = V3(0, 0, -1).applyQuaternion(fq);
      const ankle = f.p.clone().add(V3(0, 0.07, 0)).addScaledVector(ff, -0.05);
      const knee = this.ik(hips[i], ankle, leg * 0.5, leg * 0.5 - 0.035, ff.clone().add(fwd).addScaledVector(right, s * 0.25).add(V3(0, 0.05, 0)));
      const toe = V3(f.p.x, Math.max(fy + 0.02, f.p.y + 0.02), f.p.z).addScaledVector(ff, 0.13);
      add(sh[i]); add(elbow); add(wrist, 0.016); add(hips[i]); add(knee); add(ankle, 0.022); add(toe, 0.015);
      seg(chest, sh[i]); seg(sh[i], elbow); seg(elbow, wrist); seg(pelvis, hips[i]); seg(hips[i], knee); seg(knee, ankle); seg(ankle, toe);
    }
    this.draw(pts, segs); this.show();
  },
  trackFoot(i, p, dt) { const o = this.feetW[i]; const v = o ? p.clone().sub(o.p).divideScalar(Math.max(dt, 1e-3)) : V3(); this.feetW[i] = { p: p.clone(), v: o ? o.v.lerp(v, 0.5) : v }; },
  // PC / téléphone : un « pied » devant le joueur pour les coups de pied au clavier
  flatFeet() { const h = World.head, d = Input.desk, f = V3(-Math.sin(d.yaw), 0, -Math.cos(d.yaw)); this.feetW = [{ p: V3(h.x, World.floorY, h.z).addScaledVector(f, 0.25), v: V3() }]; this.fwdFlat = f; },
  show() { this.j.visible = this.l.visible = this.on; }, hide() { if (this.j) this.j.visible = this.l.visible = false; },
  draw(pts, segs) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(); let n = 0;
    for (const [v, r] of pts) if (n < 48) { m.compose(v, q, V3(r, r, r)); this.j.setMatrixAt(n++, m); }
    this.j.count = n; this.j.instanceMatrix.needsUpdate = true;
    const a = this.l.geometry.attributes.position; let k = 0; for (const v of segs) if (k < 100) { a.array.set(v.toArray(), k * 3); k++; }
    a.needsUpdate = true; this.l.geometry.setDrawRange(0, k);
  },
};

// vitesse d'un tir en cloche qui retombe sur la cible (sommet ≈ 1,2 m : passe sous le haut du portail)
function kickVel(from, tgt) { const d = Math.hypot(tgt.x - from.x, tgt.z - from.z), T = clamp(d / 7, 0.3, 1.0); return V3((tgt.x - from.x) / T, 0.5 * 9.81 * T - (from.y - 0.05) / T, (tgt.z - from.z) / T); }
// ============================================================ COUP DE PIED DANS LES GRENADES
// Une grenade au sol près d'un pied qui bouge (ou touche V / bouton PIED) est renvoyée vers l'adversaire.
const Kick = {
  cd: new Map(),
  update() {
    if (!Match.started || !Client.nades.size) return;
    const me = G.players[G.side]; if (!me || !me.alive) return;
    const feet = Body.feetW || [], key = G.desktop && (Input.desk.keys.KeyV || Input.desk.kick);
    if (Input.desk.kick) Input.desk.kick = false;
    const inv = World.arena.matrixWorld.clone().invert(), hd = toArena(World.head);
    const F = feet.filter(Boolean).map(f => { const p = f.p.clone().applyMatrix4(inv), v = f.v.lengthSq() ? f.v.clone().transformDirection(inv).multiplyScalar(f.v.length()) : V3(); return { p, v, tracked: f.tracked }; });
    const list = [...Client.nades].sort((a, b) => a[1].obj.position.distanceToSquared(hd) - b[1].obj.position.distanceToSquared(hd));
    for (const [id, n] of list) {
      const gp = n.obj.position; if (gp.y > 0.6 || (gp.z < 0 ? 0 : 1) !== G.side) continue;
      if ((this.cd.get(id) || 0) > now()) continue;
      for (const f of F) {
        const d = Math.hypot(f.p.x - gp.x, f.p.z - gp.z), vh = V3(f.v.x, 0, f.v.z), sp = vh.length(), toward = vh.x * (gp.x - f.p.x) + vh.z * (gp.z - f.p.z);
        let v = null;
        if (G.desktop) { if (key && d < 1.1 && gp.y < 0.35) v = this.aim(gp.clone(), Body.fwdFlat.clone().transformDirection(inv).setY(0).normalize(), 2); }
        else if (f.tracked) {
          // vrai pied suivi : vraie physique (on peut dribbler, jongler, tirer)
          const dy = gp.y - (f.p.y + 0.06); if (d < 0.17 && Math.abs(dy) < 0.22 && sp > 0.25 && toward > 0) {
            v = vh.clone().multiplyScalar(1.35); v.y = Math.max(f.v.y * 1.2, 0.35 + sp * 0.22);
            if (sp > 2.4) { const foe = G.players[1 - G.side]; if (foe) { const to = V3(foe.head.x - gp.x, 0, foe.head.z - gp.z); if (to.normalize().dot(vh.clone().normalize()) > 0.88) v.lerp(kickVel(gp, V3(foe.head.x, 0, foe.head.z)), 0.35); } }
          }
        } else if (gp.y < 0.35 && ((d < 0.3 && sp > 0.55 && toward > -0.02) || d < 0.12)) {
          const dir = sp > 0.2 ? vh.clone().normalize() : V3(gp.x - f.p.x, 0, gp.z - f.p.z).normalize(); v = this.aim(gp.clone(), dir, sp);
        }
        if (!v) continue;
        this.cd.set(id, now() + (f.tracked ? 0.22 : 0.5)); Net.act({ t: 'kick', id, v: v.toArray() });
        Audio.play('shell', null, 1); Input.pulse('main', 0.4, 40); Input.pulse('off', 0.4, 40); Local.stats.kicks++;
        return;
      }
    }
  },
  // vise l'adversaire si le pied part à peu près dans sa direction ; sinon tir droit devant
  aim(from, dir, speed) {
    const foe = G.players[1 - G.side]; let tgt = null;
    if (foe) { const t = V3(foe.head.x, 0, foe.head.z), to = t.clone().sub(from); to.y = 0; const ang = Math.acos(clamp(to.clone().normalize().dot(dir), -1, 1)); if (ang < 0.9) tgt = t; }
    if (!tgt) tgt = from.clone().addScaledVector(dir, clamp(3 + speed * 3, 3, 8));
    return kickVel(from, tgt);
  },
};

// ============================================================ MODE ÉCRAN : PC (souris verrouillée) et TÉLÉPHONE (commandes tactiles)
const Flat = {
  el: null,
  init() {
    const css = document.createElement('style');
    css.textContent = `
      #fx{position:fixed;inset:0;z-index:7;pointer-events:none;font-family:"Chakra Petch",sans-serif;user-select:none;-webkit-user-select:none}
      #fx .cross{position:absolute;left:50%;top:50%;width:22px;height:22px;margin:-11px;border:2px solid #ffffffcc;border-radius:50%;box-shadow:0 0 6px #3fe0ff}
      #fx .cross::after{content:"";position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px;background:#fff;border-radius:50%}
      #fx .hint{position:absolute;left:50%;top:58%;transform:translateX(-50%);color:#e6f6ff;background:#000a;padding:8px 14px;border-radius:10px;font-size:15px}
      #fx .joy{position:absolute;left:24px;bottom:24px;width:150px;height:150px;border-radius:50%;background:#ffffff14;border:2px solid #3fe0ff66;pointer-events:auto;touch-action:none}
      #fx .joy i{position:absolute;left:50%;top:50%;width:62px;height:62px;margin:-31px;border-radius:50%;background:#3fe0ff88}
      #fx .look{position:absolute;right:0;top:0;width:55%;height:100%;pointer-events:auto;touch-action:none}
      #fx .btns{position:absolute;right:14px;bottom:16px;display:grid;grid-template-columns:repeat(2,58px);grid-template-areas:'gr fu' 're ar' 'bo po' 'ac pi' 'ti ti';gap:9px;pointer-events:auto;justify-items:center}
      @media (orientation:landscape){#fx .btns{grid-template-columns:repeat(4,54px) 104px;grid-template-areas:'gr fu re ar ti' 'bo po ac pi ti';align-items:center}}
      #fx .btns b{display:flex;align-items:center;justify-content:center;width:58px;height:58px;box-sizing:border-box;border-radius:50%;background:#0d1124cc;border:2px solid #3fe0ff88;color:#e6f6ff;font-size:11px;font-weight:700;text-align:center;touch-action:none;line-height:1.1;user-select:none;-webkit-user-select:none}
      @media (orientation:landscape){#fx .btns b{width:54px;height:54px}}
      #fx .btns b.fire{grid-area:ti;width:104px;height:104px;border-radius:50%;background:#ff3d9aaa;border:3px solid #ff3d9a;font-size:20px;box-shadow:0 0 18px #ff3d9a88}
      #fx .btns b.on{background:#3fe0ffaa}
      #fx .pause{position:absolute;left:12px;top:12px;width:48px;height:48px;border-radius:12px;background:#0d1124cc;border:2px solid #3fe0ff88;color:#fff;font-size:22px;display:flex;align-items:center;justify-content:center;pointer-events:auto}
      #fm{position:fixed;inset:0;z-index:9;display:none;align-items:center;justify-content:center;background:#000a;font-family:"Chakra Petch",sans-serif}
      #fm.on{display:flex}#fm>div{background:#0d1124;border:2px solid #3fe0ff;border-radius:18px;padding:22px;max-width:min(560px,92vw);text-align:center;color:#e6f6ff}
      #fm h2{margin:0 0 6px;font-size:30px}#fm p{color:#8ea6c0;margin:0 0 14px}#fm .g{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}
      #fm button{min-height:52px;font:700 17px "Chakra Petch",sans-serif;color:#06101a;background:#3fe0ff;border:0;border-radius:10px;cursor:pointer}`;
    document.head.appendChild(css);
    const fx = document.createElement('div'); fx.id = 'fx'; document.body.appendChild(fx); this.el = fx;
    fx.innerHTML = `<div class="back" style="position:absolute;left:${IS_MOBILE ? 70 : 12}px;top:12px;height:48px;padding:0 14px;border-radius:12px;background:#0d1124cc;border:2px solid #ffc23d;color:#fff;font-weight:700;font-size:16px;display:flex;align-items:center;pointer-events:auto;cursor:pointer">← MENU</div><div style="position:absolute;right:10px;top:8px;color:#8ea6c0;font-size:13px">${VERSION}</div>` + '<div class="cross"></div>' + (IS_MOBILE
      ? '<div class="look"></div><div class="joy"><i></i></div><div class="btns"><b data-k="KeyC" style="grid-area:gr">GRE-<br>NADE</b><b data-k="KeyX" style="grid-area:fu">FUMI-<br>GÈNE</b><b data-k="KeyR" style="grid-area:re">RECHAR-<br>GER</b><b data-k="Digit1" style="grid-area:ar">ARME</b><b data-k="KeyG" style="grid-area:bo">BOU-<br>CLIER</b><b data-k="KeyF" style="grid-area:po">POR-<br>TAIL</b><b data-k="ControlLeft" style="grid-area:ac">ACCROU-<br>PIR</b><b data-k="kick" style="grid-area:pi">PIED</b><b data-k="fire" class="fire">TIR</b></div><div class="pause">☰</div>'
      : '<div class="hint">Cliquez pour viser à la souris · Échap = pause · Retour arrière (⌫) = menu principal</div>');
    const bk = fx.querySelector('.back'); bk.addEventListener('click', e => { e.stopPropagation(); quitToMenu(); }); bk.addEventListener('touchend', e => { e.preventDefault(); quitToMenu(); });
    const m = document.createElement('div'); m.id = 'fm'; m.innerHTML = '<div><h2></h2><p></p><div class="g"></div></div>'; document.body.appendChild(m); this.menuEl = m;
    const d = Input.desk, cv = World.renderer.domElement;
    if (IS_MOBILE) {
      World.renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
      // joystick de déplacement
      const joy = fx.querySelector('.joy'), knob = joy.querySelector('i'); let jid = null;
      const jmove = e => { for (const t of e.changedTouches) if (t.identifier === jid) { const r = joy.getBoundingClientRect(), x = clamp((t.clientX - r.left - r.width / 2) / (r.width / 2), -1, 1), y = clamp((t.clientY - r.top - r.height / 2) / (r.height / 2), -1, 1); d.move = { x, y }; knob.style.transform = `translate(${x * 44}px,${y * 44}px)`; } e.preventDefault(); };
      joy.addEventListener('touchstart', e => { jid = e.changedTouches[0].identifier; jmove(e); }, { passive: false });
      joy.addEventListener('touchmove', jmove, { passive: false });
      const jend = e => { for (const t of e.changedTouches) if (t.identifier === jid) { jid = null; d.move = null; knob.style.transform = ''; } };
      joy.addEventListener('touchend', jend); joy.addEventListener('touchcancel', jend);
      // regard : glisser le doigt à droite
      const look = fx.querySelector('.look'); let lid = null, lx = 0, ly = 0;
      look.addEventListener('touchstart', e => { const t = e.changedTouches[0]; lid = t.identifier; lx = t.clientX; ly = t.clientY; Audio.resume(); }, { passive: true });
      look.addEventListener('touchmove', e => { for (const t of e.changedTouches) if (t.identifier === lid) { d.yaw -= (t.clientX - lx) * 0.006; d.pitch = clamp(d.pitch - (t.clientY - ly) * 0.006, -1.3, 1.3); lx = t.clientX; ly = t.clientY; } e.preventDefault(); }, { passive: false });
      look.addEventListener('touchend', e => { for (const t of e.changedTouches) if (t.identifier === lid) lid = null; });
      // boutons
      for (const b of fx.querySelectorAll('.btns b')) {
        const k = b.dataset.k, set = v => { if (v) { if (k === 'kick') d.kick = true; else if (k === 'fire') d.fire = true; else d.keys[k] = true; } else (d.release = d.release || []).push(k); b.classList.toggle('on', v); };
        b.addEventListener('touchstart', e => { set(true); Audio.resume(); e.preventDefault(); }, { passive: false });
        b.addEventListener('touchend', e => { set(false); e.preventDefault(); }, { passive: false });
        b.addEventListener('touchcancel', () => set(false));
      }
      fx.querySelector('.pause').addEventListener('click', () => this.pause());
    } else {
      // PC : souris verrouillée pour viser
      cv.addEventListener('click', () => { if (!HUDX.menuOpen && document.pointerLockElement !== cv) cv.requestPointerLock?.(); });
      document.addEventListener('pointerlockchange', () => { const locked = document.pointerLockElement === cv; const h = fx.querySelector('.hint'); if (h) h.style.display = locked ? 'none' : ''; });
      addEventListener('mousemove', e => { if (document.pointerLockElement === cv) { d.yaw -= e.movementX * 0.0025; d.pitch = clamp(d.pitch - e.movementY * 0.0025, -1.3, 1.3); } });
    }
  },
  pause() { HUDX.openMenu('PAUSE', 'La partie continue pendant la pause', [{ label: 'REPRENDRE', cb: () => HUDX.closeMenu() }, { label: '← MENU PRINCIPAL', cb: quitToMenu }]); },
  menu(title, sub, buttons) {
    if (document.pointerLockElement) document.exitPointerLock();
    const m = this.menuEl; m.querySelector('h2').textContent = title + '  ·  ' + VERSION; m.querySelector('p').textContent = sub || '';
    const g = m.querySelector('.g'); g.innerHTML = '';
    for (const b of buttons) { const el = document.createElement('button'); el.textContent = b.label; if (b.color) el.style.background = b.color; el.onclick = () => { Audio.play('click'); b.cb(); }; g.appendChild(el); }
    m.classList.add('on');
  },
  setSub(t) { if (this.menuEl) this.menuEl.querySelector('p').textContent = t || ''; },
  closeMenu() { this.menuEl?.classList.remove('on'); },
};

// ============================================================ BOUCLE
let last = now();
const xrCaps = { ar: false, vr: false };
const UA = navigator.userAgent, IS_HEADSET = /OculusBrowser|Quest|VIVE|Wolvic|Pico|HTC/i.test(UA);
const IS_MOBILE = !IS_HEADSET && (/Android|iPhone|iPad|iPod|Mobile/i.test(UA) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(UA)));
function loop(t, frame) {
  try { step(t, frame); } catch (e) { console.error(e); if (!loop.err || now() - loop.err > 3) { loop.err = now(); try { HUDX.msg('ERREUR', String(e && e.message || e).slice(0, 80), 3, '#ff4455'); } catch { } } }
  try { World.renderer.render(World.scene, World.camera); } catch (e) { console.error(e); }
}
function step(t, frame) {
  const dt = Math.min(0.05, now() - last); last = now(); World.time.value += dt;
  const r = World.renderer;
  if (r.xr.isPresenting && frame) {
    const pose = frame.getViewerPose(r.xr.getReferenceSpace());
    if (pose) { const p = pose.transform.position, o = pose.transform.orientation; World.head.set(p.x, p.y, p.z); World.headQ.set(o.x, o.y, o.z, o.w); }
  } else { World.head.copy(World.camera.position); World.headQ.copy(World.camera.quaternion); }
  Input.update(dt, frame); try { Body.update(frame, dt); BodyCal.update(dt); } catch (e) { console.error(e); }
  if (G.tutoPending && r.xr.isPresenting && World.head.y > 0.5) { G.tutoPending = false; G.netReady.then(() => Tuto.begin()); }
  if (Setup.active) Setup.update(frame);
  else if (Match.started) {
    updateMyPose(); try { Tuto.update(dt); MenuBtn.update(); } catch (e) { console.error(e); } Local.update(dt); Zone.update(dt);
    if (G.isHost) Host.tick(dt);
    Net.tick(); Client.update(dt); try { Kick.update(); } catch (e) { console.error(e); }
  }
  FX.update(dt); HUDX.update(dt); HUDX.updateDiag(frame);
}

// ============================================================ DÉMARRAGE
function demoLocal() {
  return { portal: { x: 0, z: -2, dx: 0, dz: 1 }, ceiling: 2.5, floor: [[-2.2, -2.05], [-2.2, 2.5], [2.2, 2.5], [2.2, -2.05]],
    obs: [{ shape: 'box', x: 0.7, z: -0.6, w: 1.9, d: 0.9, h: 0.8, yaw: 0 }, { shape: 'box', x: -1.2, z: 0.4, w: 1.0, d: 0.6, h: 0.45, yaw: 0.26 }] };
}
async function connect(mode) {
  if (mode === 'create') await Net.hostAs(Net.makeCode());
  else if (mode === 'join') await Net.join(document.getElementById('code').value.trim().toUpperCase());
  else if (mode === 'public') { HUDX.msg('RECHERCHE D\'ADVERSAIRE', 'Salons publics…', 6, '#ffc23d'); const role = await Net.publicMatch(); G.isHost = role === 'host'; G.side = G.isHost ? 0 : 1; }
}
async function start(mode) {
  Audio.init(); Audio.resume();
  if (IS_HEADSET && document.getElementById('footCam')?.checked !== false) Legs.initCamera();
  G.mode = mode; G.tuto = mode === 'tuto'; Input.mainRight = prefs.get('hand', 'right') !== 'left';
  G.isHost = mode !== 'join'; G.side = G.isHost ? 0 : 1;
  let session = null;
  const xm = document.getElementById('xrmode')?.value || 'auto', force = document.getElementById('forceHands')?.checked;
  const want = xm === 'vr' && xrCaps.vr ? 'immersive-vr' : xm === 'ar' && xrCaps.ar ? 'immersive-ar' : xrCaps.ar ? 'immersive-ar' : xrCaps.vr ? 'immersive-vr' : null;
  if (want) {
    try { session = await navigator.xr.requestSession(want, { requiredFeatures: force ? ['local-floor', 'hand-tracking'] : ['local-floor'], handTracking: { frequencyHint: 'high' }, ...(/OculusBrowser/i.test(navigator.userAgent) ? { optionalFeatures: ['plane-detection', 'mesh-detection', 'depth-sensing', 'hand-tracking', 'body-tracking'], depthSensing: { usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32'] } } : { optionalFeatures: ['plane-detection', 'mesh-detection', 'hand-tracking', 'depth-sensing'], depthSensing: { usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32'] } }) }); }
    catch (e) { return showOverlay('Impossible de démarrer la session XR', (force ? 'Le navigateur refuse le suivi des mains obligatoire : il ne le prend probablement pas en charge. Décochez « Forcer le suivi des mains ». ' : '') + e.message, true); }
  }
  UI.landing.style.display = 'none';
  G.ar = want === 'immersive-ar';
  World.scene.background = G.ar ? null : new THREE.Color(0x05060c);
  Input.init(); Local.init(); HUDX.init();
  World.renderer.setAnimationLoop(loop);
  G.netReady = connect(mode).catch(e => {
    const msg = (e && e.type === 'peer-unavailable' ? 'Code inconnu ou partie fermée.' : (e && e.message) || String(e)) + ' Vérifiez le code et la connexion Internet.';
    if (session) HUDX.openMenu('CONNEXION IMPOSSIBLE', msg, [{ label: 'QUITTER', cb: quitToMenu }]);
    else showOverlay('Connexion impossible', msg, true);
    throw e;
  });
  if (session) {
    World.renderer.xr.setReferenceSpaceType('local-floor'); World.renderer.xr.setFramebufferScaleFactor?.(0.9); await World.renderer.xr.setSession(session);
    World.renderer.xr.setFoveation?.(1);
    session.addEventListener('end', () => location.reload()); Input.bindSession(session);
    if (G.tuto) G.tutoPending = true; else Setup.start();
  } else {
    G.desktop = true; Flat.init(); World.renderer.domElement.style.display = 'block'; World.renderer.domElement.style.position = 'fixed'; World.renderer.domElement.style.inset = '0'; document.getElementById('deskHelp').style.display = IS_MOBILE ? 'none' : 'block';
    const saved = prefs.get('room', null), dl = demoLocal();
    try { await G.netReady; } catch { return; }
    if (G.tuto) Tuto.begin(); else Match.begin(saved ? fromRelative(saved, dl.portal) : dl);
  }
}
function quitToMenu() { Net.close(); const s = World.renderer.xr.getSession(); if (s) s.end(); else location.reload(); }
function showOverlay(t, p, back) { UI.overlay.classList.add('on'); UI.ovT.textContent = t; UI.ovP.textContent = p; UI.ovB.style.display = back ? 'flex' : 'none'; if (back) UI.landing.style.display = ''; }
UI.ovB.onclick = () => location.reload();

// Page d'accueil
(async () => {
  const ver = document.getElementById('ver'); if (ver) { ver.textContent = 'Version ' + VERSION; document.getElementById('changes').innerHTML = CHANGES.map(([v, t]) => `<tr><td>${v}</td><td>${t}</td></tr>`).join(''); }
  const caps = document.getElementById('caps');
  if (navigator.xr && !IS_MOBILE) { try { xrCaps.ar = await navigator.xr.isSessionSupported('immersive-ar'); } catch { } try { xrCaps.vr = await navigator.xr.isSessionSupported('immersive-vr'); } catch { } }
  const pill = (ok, txt) => `<span class="pill ${ok ? 'ok' : 'no'}">${ok ? '✓' : '✕'} ${txt}</span>`;
  caps.innerHTML = xrCaps.ar ? pill(true, 'Réalité mixte (passthrough) disponible') + pill(true, 'WebXR')
    : xrCaps.vr ? pill(false, 'Réalité mixte indisponible dans ce navigateur') + pill(true, 'Mode VR (pièce virtuelle)')
    : IS_MOBILE ? pill(true, 'Mode téléphone : commandes tactiles') + '<span class="pill">Pièce virtuelle</span>' : pill(true, 'Mode PC : clavier + souris') + '<span class="pill">Pièce virtuelle</span>';
  const diff = document.getElementById('diff');
  diff.innerHTML = PROFILES.map((p, i) => `<button class="btn ${i === difficulty ? 'amb' : 'ghost'}" data-d="${i}">${p.name}</button>`).join('');
  diff.onclick = e => { const d = e.target.closest('[data-d]'); if (!d) return; difficulty = +d.dataset.d; prefs.set('diff', difficulty); diff.querySelectorAll('.btn').forEach((b, i) => b.className = 'btn ' + (i === difficulty ? 'amb' : 'ghost')); };
  const prim = document.getElementById('prim'), hand = document.getElementById('hand');
  prim.value = prefs.get('prim', 'rifle'); hand.value = prefs.get('hand', 'right');
  const xmS = document.getElementById('xrmode'), fh = document.getElementById('forceHands'); xmS.value = prefs.get('xrmode', 'auto'); fh.checked = prefs.get('forceHands', false); xmS.onchange = () => prefs.set('xrmode', xmS.value); fh.onchange = () => prefs.set('forceHands', fh.checked);
  prim.onchange = () => prefs.set('prim', prim.value); hand.onchange = () => prefs.set('hand', hand.value);
  const info = document.getElementById('roomInfo');
  info.textContent = prefs.get('room', null) ? 'Pièce enregistrée : il suffira de replacer le portail.' : 'Aucune pièce enregistrée : configuration au premier lancement.';
  document.getElementById('bSetup').onclick = () => { prefs.set('room', null); info.textContent = 'Pièce effacée : vous la configurerez au prochain lancement.'; };
  document.getElementById('bSolo').onclick = () => start('solo');
  document.getElementById('bTuto').onclick = () => start('tuto');
  document.getElementById('bCreate').onclick = () => start('create');
  document.getElementById('bPublic').onclick = () => start('public');
  document.getElementById('bJoin').onclick = () => { const c = document.getElementById('code').value.trim(); if (c.length < 4) { document.getElementById('code').focus(); return; } start('join'); };
})();
window.PB = { G, Host, Local, Phys, Zone, Match, THREE, Setup, HeightGrid, Input, HUDX, World, Body, Tuto, Kick, Client, MenuBtn, Legs, BodyCal }; window.PB_Legs = Legs;
