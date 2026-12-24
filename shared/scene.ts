// Turns a raw Excalidraw element list into a graph the evaluator/interviewer can reason about.
type El = Record<string, any>;
const SHAPES = new Set(['rectangle', 'ellipse', 'diamond', 'frame']);

export interface SceneGraph {
  nodes: { id: string; label: string }[];
  edges: { from: string; to: string; label: string }[];
  freeText: string[];
}

export function extractGraph(elements: El[] = []): SceneGraph {
  const live = elements.filter((e) => e && !e.isDeleted);
  const byId = new Map(live.map((e) => [e.id, e]));
  const boundText = new Map<string, string>();
  const freeText: string[] = [];
  for (const e of live) {
    if (e.type !== 'text') continue;
    const t = String(e.originalText ?? e.text ?? '').trim();
    if (!t) continue;
    if (e.containerId && byId.has(e.containerId)) boundText.set(e.containerId, t);
    else freeText.push(t);
  }
  const shapes = live.filter((e) => SHAPES.has(e.type));
  const label = (s: El) => boundText.get(s.id) ?? s.name ?? '';
  const nodes = shapes.map((s) => ({ id: s.id, label: label(s) })).filter((n) => n.label);

  // Free text sitting inside a shape (user typed on top instead of binding) labels that shape.
  for (const s of shapes) {
    if (boundText.has(s.id)) continue;
    const inside = live.find((t) => t.type === 'text' && !t.containerId && t.x >= s.x && t.y >= s.y && t.x <= s.x + s.width && t.y <= s.y + s.height);
    if (inside) nodes.push({ id: s.id, label: String(inside.text).trim() });
  }

  const nodeAt = (x: number, y: number) => {
    let best: El | undefined, bestD = 40; // px tolerance for arrows that stop near a box
    for (const s of shapes) {
      const dx = Math.max(s.x - x, 0, x - (s.x + s.width));
      const dy = Math.max(s.y - y, 0, y - (s.y + s.height));
      const d = Math.hypot(dx, dy);
      if (d < bestD) { bestD = d; best = s; }
    }
    return best?.id;
  };
  const edges: SceneGraph['edges'] = [];
  for (const a of live) {
    if (a.type !== 'arrow' && a.type !== 'line') continue;
    const pts: number[][] = a.points ?? [[0, 0]];
    const [sx, sy] = pts[0], [ex, ey] = pts[pts.length - 1];
    const from = a.startBinding?.elementId ?? nodeAt(a.x + sx, a.y + sy);
    const to = a.endBinding?.elementId ?? nodeAt(a.x + ex, a.y + ey);
    if (from && to && from !== to) edges.push({ from, to, label: boundText.get(a.id) ?? '' });
  }
  return { nodes, edges, freeText };
}

/** Human-readable dump used in AI prompts and keyword matching. */
export function describeGraph(g: SceneGraph): string {
  const name = new Map(g.nodes.map((n) => [n.id, n.label.split('\n')[0]]));
  const lines = [
    'COMPONENTS / CLASSES:',
    ...g.nodes.map((n) => `- ${n.label.replace(/\n/g, ' | ')}`),
    'CONNECTIONS:',
    ...g.edges.map((e) => `- ${name.get(e.from) ?? '?'} -> ${name.get(e.to) ?? '?'}${e.label ? ` [${e.label}]` : ''}`),
  ];
  if (g.freeText.length) lines.push('FREE TEXT ON BOARD:', ...g.freeText.map((t) => `- ${t.replace(/\n/g, ' ')}`));
  return lines.join('\n');
}
