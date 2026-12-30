// Spielwelt = Kartenbild assets/karte.jpg
import { MASK } from "./mask.js?v=1798641441";

export const MAP = { w: 1670, h: 941, src: "assets/karte.jpg?v=1798641441" };

// Begehbarkeits-Raster entpacken
const bits = (() => {
  const raw = atob(MASK.data);
  const out = new Uint8Array(MASK.cols * MASK.rows);
  for (let i = 0; i < out.length; i++) out[i] = (raw.charCodeAt(i >> 3) >> (7 - (i & 7))) & 1;
  return out;
})();

export function walkable(x, y) {
  const c = Math.floor(x / MASK.cell), r = Math.floor(y / MASK.cell);
  if (c < 0 || r < 0 || c >= MASK.cols || r >= MASK.rows) return false;
  return bits[r * MASK.cols + c] === 1;
}

// Inseln: Mitte (für Zuordnung) und Ecke für den Inselnamen
export const ISLANDS = {
  green:  { cx: 380,  cy: 230, corner: [22, 36],   align: "left" },
  red:    { cx: 1240, cy: 240, corner: [1646, 36], align: "right" },
  yellow: { cx: 400,  cy: 690, corner: [22, 905],  align: "left" },
  blue:   { cx: 1250, cy: 690, corner: [1646, 905], align: "right" },
};
// Testcenter: die vier kleinen Burgen [x, y, Radius x, Radius y]
const CASTLES = [[848, 105, 90, 45], [1556, 432, 80, 45], [843, 838, 100, 50], [122, 434, 85, 45]];
const HUB_RECT = [600, 300, 1085, 560]; // Burg in der Mitte

export function regionAt(x, y) {
  if (x >= HUB_RECT[0] && x <= HUB_RECT[2] && y >= HUB_RECT[1] && y <= HUB_RECT[3]) return "hub";
  if (CASTLES.some(([cx, cy, rx, ry]) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1)) return "test";
  let best = null, bd = Infinity;
  for (const [id, I] of Object.entries(ISLANDS)) {
    const d = (x - I.cx) ** 2 + (y - I.cy) ** 2;
    if (d < bd) { bd = d; best = id; }
  }
  return best;
}

export const START = { x: 843, y: 534 };
export const SHOP = { x: 843, y: 440, label: "Garderobe" };

// Positionen der Posten (Anteil an Breite/Höhe des Bildes)
export const POST_POS = {
  "gta-vi": [0.7934, 0.2487], "pegi-usk": [0.8623, 0.3167], "game-sammlung": [0.6497, 0.2465],
  "bartle-test": [0.7725, 0.3592], "game-literatur": [0.6946, 0.1998],
  "wassermuehle": [0.6796, 0.3560],
  "class-dojo": [0.3078, 0.1998], "beispiele": [0.2305, 0.2317], "gamification": [0.3784, 0.2550],
  "zembi": [0.3395, 0.3443], "games-unterricht": [0.1647, 0.3146], "websters": [0.2485, 0.3560],
  "pro-juventute": [0.2545, 0.6185], "elternmagazin": [0.3323, 0.6610], "akzent": [0.1365, 0.7736],
  "medien-kindersicher": [0.2455, 0.7226], "jugend-und-medien": [0.2964, 0.8162], "zischtig": [0.3832, 0.7673],
  "medienarchiv": [0.7246, 0.6164], "100-karten": [0.8623, 0.6738], "jim-kim": [0.6557, 0.6823],
  "james": [0.8683, 0.7694], "eu-kids-online": [0.6976, 0.7991], "mike": [0.8114, 0.8119],
  "test-nord": [0.5054, 0.1254], "test-ost": [0.9305, 0.4740], "test-sued": [0.5066, 0.9033], "test-west": [0.0719, 0.4761],
};

// Pixel-Position eines Postens (gespeicherte Position > Standard > Inselmitte)
export function postXY(p) {
  const f = p.pos || POST_POS[p.id];
  if (f) return [f[0] * MAP.w, f[1] * MAP.h];
  if (p.island === "test") return [843, 590]; // neuer Testcenter-Posten ohne Position: Steg südlich der Burg
  const I = ISLANDS[p.island] || ISLANDS.green;
  return [I.cx, I.cy];
}

// Nächster begehbarer Punkt (z. B. falls ein Posten knapp im Wasser liegt)
export function nearestWalkable(x, y) {
  if (walkable(x, y)) return [x, y];
  for (let r = 6; r < 200; r += 6) {
    for (let a = 0; a < 16; a++) {
      const px = x + Math.cos((a / 16) * Math.PI * 2) * r, py = y + Math.sin((a / 16) * Math.PI * 2) * r;
      if (walkable(px, py)) return [px, py];
    }
  }
  return [START.x, START.y];
}

// ---------- Wegfindung (A*) über das Begehbarkeits-Raster ----------
const C = MASK.cell, COLS = MASK.cols, ROWS = MASK.rows;
const cellOf = (x, y) => [Math.floor(x / C), Math.floor(y / C)];
const open = (c, r) => c >= 0 && r >= 0 && c < COLS && r < ROWS && bits[r * COLS + c] === 1;

// Freie Sichtlinie mit etwas Abstand zu Wasserkanten (damit man nicht hängen bleibt)
function lineFree(ax, ay, bx, by, margin = 4) {
  const d = Math.hypot(bx - ax, by - ay);
  if (d < 0.01) return true;
  const nx = -(by - ay) / d * margin, ny = (bx - ax) / d * margin;
  const n = Math.ceil(d / 2);
  for (let i = 1; i <= n; i++) {
    const t = i / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
    if (!walkable(x, y)) return false;
    if (t > 0.05 && t < 0.95 && (!walkable(x + nx, y + ny) || !walkable(x - nx, y - ny))) return false;
  }
  return true;
}

export function findPath(sx, sy, tx, ty) {
  if (lineFree(sx, sy, tx, ty)) return [[tx, ty]];
  const [sc, sr] = cellOf(sx, sy), [tc, tr] = cellOf(tx, ty);
  if (!open(tc, tr) || !open(sc, sr)) return null;
  const N = COLS * ROWS, start = sr * COLS + sc, goal = tr * COLS + tc;
  const gScore = new Float32Array(N).fill(Infinity);
  const came = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const heap = []; // [f, idx]
  const push = (f, i) => {
    heap.push([f, i]);
    let k = heap.length - 1;
    while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last; let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1; let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m;
      }
    }
    return top;
  };
  const h = (i) => { const c = i % COLS, r = (i / COLS) | 0; const dx = Math.abs(c - tc), dy = Math.abs(r - tr); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
  gScore[start] = 0; push(h(start), start);
  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  let found = false;
  while (heap.length) {
    const [, cur] = pop();
    if (cur === goal) { found = true; break; }
    if (closed[cur]) continue;
    closed[cur] = 1;
    const c = cur % COLS, r = (cur / COLS) | 0;
    for (const [dc, dr, cost] of DIRS) {
      const nc = c + dc, nr = r + dr;
      if (!open(nc, nr)) continue;
      if (dc && dr && (!open(c + dc, r) || !open(c, r + dr))) continue; // keine Ecken abschneiden
      const ni = nr * COLS + nc;
      const ng = gScore[cur] + cost;
      if (ng < gScore[ni]) { gScore[ni] = ng; came[ni] = cur; push(ng + h(ni), ni); }
    }
  }
  if (!found) return null;
  const cells = [];
  for (let i = goal; i !== -1; i = came[i]) cells.push([(i % COLS) * C + C / 2, ((i / COLS) | 0) * C + C / 2]);
  cells.reverse();
  cells[cells.length - 1] = [tx, ty];
  // Weg glätten: nur Punkte behalten, die man nicht direkt sieht
  const pts = [];
  let ax = sx, ay = sy, k = 0;
  while (k < cells.length) {
    let j = cells.length - 1;
    while (j > k && !lineFree(ax, ay, cells[j][0], cells[j][1])) j--;
    pts.push(cells[j]);
    [ax, ay] = cells[j];
    k = j + 1;
  }
  return pts;
}
