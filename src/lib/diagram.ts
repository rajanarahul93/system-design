import { convertToExcalidrawElements } from '@excalidraw/excalidraw';
import type { Graph } from '../../shared/types';
import { COMPONENTS, CATEGORY_COLORS } from '../../shared/components';

type Skel = Record<string, any>;
const FONT = 16;
const charW = 8.2;
const SANS = 2; // Helvetica: a system font, so sizes match on first paint (the hand-drawn font loads late and is wider)

const nodeSize = (label: string) => {
  const lines = label.split('\n');
  return { w: Math.max(150, Math.max(...lines.map((l) => l.length)) * charW + 32), h: Math.max(64, lines.length * 22 + 28) };
};
const styleFor = (kind?: string) => {
  const c = kind && COMPONENTS[kind];
  if (c) return { ...CATEGORY_COLORS[c.category], shape: c.shape ?? 'rectangle' };
  if (kind === 'interface') return { stroke: '#6741d9', bg: '#f3f0ff', shape: 'rectangle' };
  if (kind === 'enum') return { stroke: '#e8590c', bg: '#fff4e6', shape: 'rectangle' };
  return { stroke: '#1e1e1e', bg: '#ffffff', shape: 'rectangle' };
};

/** Layered left-to-right layout (longest path from sources), then convert to Excalidraw elements. */
export function graphToElements(g: Graph, opts: { highlight?: Set<string>; dim?: boolean } = {}) {
  const layer = new Map<string, number>(g.nodes.map((n) => [n.id, 0]));
  for (let i = 0; i < g.nodes.length; i++) {
    let changed = false;
    for (const e of g.edges) {
      const l = (layer.get(e.from) ?? 0) + 1;
      if (layer.has(e.to) && l > layer.get(e.to)! && l < g.nodes.length) { layer.set(e.to, l); changed = true; }
    }
    if (!changed) break;
  }
  const cols = new Map<number, string[]>();
  for (const n of g.nodes) cols.set(layer.get(n.id)!, [...(cols.get(layer.get(n.id)!) ?? []), n.id]);
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const pos = new Map<string, { x: number; y: number; w: number; h: number }>();
  let x = 0;
  for (const l of [...cols.keys()].sort((a, b) => a - b)) {
    const ids = cols.get(l)!;
    const sizes = ids.map((id) => nodeSize(byId.get(id)!.label));
    const colW = Math.max(...sizes.map((s) => s.w));
    const totalH = sizes.reduce((s, z) => s + z.h + 60, 0);
    let y = -totalH / 2;
    ids.forEach((id, i) => { pos.set(id, { x: x + (colW - sizes[i].w) / 2, y, ...sizes[i] }); y += sizes[i].h + 60; });
    x += colW + 170;
  }
  const skel: Skel[] = [];
  for (const n of g.nodes) {
    const p = pos.get(n.id)!, s = styleFor(n.kind);
    const hi = opts.highlight?.has(n.id);
    skel.push({
      type: s.shape, id: n.id, x: p.x, y: p.y, width: p.w, height: p.h,
      strokeColor: hi ? '#e03131' : s.stroke, backgroundColor: hi ? '#ffe3e3' : s.bg, fillStyle: 'solid', strokeWidth: hi ? 3 : 2,
      strokeStyle: hi ? 'dashed' : 'solid', roundness: s.shape === 'rectangle' ? { type: 3 } : null, opacity: opts.dim && !hi ? 60 : 100,
      label: { text: n.label, fontSize: FONT, fontFamily: SANS, textAlign: n.label.includes('\n') ? 'left' : 'center', verticalAlign: 'middle' },
    });
  }
  for (const e of g.edges) {
    const a = pos.get(e.from), b = pos.get(e.to);
    if (!a || !b) continue;
    skel.push({ type: 'arrow', x: a.x + a.w, y: a.y + a.h / 2, width: b.x - a.x - a.w, height: b.y - a.y, start: { id: e.from }, end: { id: e.to }, strokeColor: '#495057', ...(e.label ? { label: { text: e.label, fontSize: 13, fontFamily: SANS } } : {}) });
  }
  return convertToExcalidrawElements(skel as any, { regenerateIds: false });
}

// ---------- libraries ----------
let uid = 0;
const item = (name: string, skel: Skel[]) => ({ id: `lib-${name}-${uid++}`, status: 'published' as const, name, created: 1, elements: convertToExcalidrawElements(skel as any) });
const box = (text: string, stroke: string, bg: string, shape = 'rectangle', w = 170, h = 70, extra: Skel = {}) =>
  ({ type: shape, x: 0, y: 0, width: w, height: h, strokeColor: stroke, backgroundColor: bg, fillStyle: 'solid', strokeWidth: 2, roundness: shape === 'rectangle' ? { type: 3 } : null, label: { text, fontSize: FONT }, ...extra });

const componentItems = () => Object.values(COMPONENTS).map((c) => {
  const col = CATEGORY_COLORS[c.category];
  return item(c.label, [box(c.label, col.stroke, col.bg, c.shape ?? 'rectangle', c.shape === 'diamond' ? 180 : 170, c.shape === 'diamond' ? 100 : 70)]);
});
const umlItems = () => [
  item('Class', [box('ClassName\n──────────\n- field: Type\n──────────\n+ method(): Type', '#1e1e1e', '#ffffff', 'rectangle', 220, 130, { label: { text: 'ClassName\n──────────\n- field: Type\n──────────\n+ method(): Type', fontSize: FONT, textAlign: 'left' } })]),
  item('Interface', [box('«interface»\nName\n──────────\n+ operation()', '#6741d9', '#f3f0ff', 'rectangle', 200, 100)]),
  item('Abstract class', [box('«abstract»\nName\n──────────\n# template()', '#1971c2', '#e7f5ff', 'rectangle', 200, 100)]),
  item('Enum', [box('«enum»\nName\n──────────\nVALUE_A\nVALUE_B', '#e8590c', '#fff4e6', 'rectangle', 180, 120)]),
  item('Inheritance', [{ type: 'arrow', x: 0, y: 0, width: 160, height: 0, endArrowhead: 'triangle', label: { text: 'extends', fontSize: 13 } }]),
  item('Implements', [{ type: 'arrow', x: 0, y: 0, width: 160, height: 0, endArrowhead: 'triangle', strokeStyle: 'dashed', label: { text: 'implements', fontSize: 13 } }]),
  item('Composition', [{ type: 'arrow', x: 0, y: 0, width: 160, height: 0, startArrowhead: 'diamond', endArrowhead: null, label: { text: 'has 1..*', fontSize: 13 } }]),
  item('Aggregation', [{ type: 'arrow', x: 0, y: 0, width: 160, height: 0, startArrowhead: 'diamond_outline', endArrowhead: null, label: { text: 'has', fontSize: 13 } }]),
  item('Dependency', [{ type: 'arrow', x: 0, y: 0, width: 160, height: 0, strokeStyle: 'dashed', label: { text: 'uses', fontSize: 13 } }]),
];
const sequenceItems = () => [
  item('Participant', [box('Participant', '#1971c2', '#e7f5ff', 'rectangle', 150, 50), { type: 'line', x: 75, y: 50, points: [[0, 0], [0, 400]], strokeStyle: 'dashed', strokeColor: '#868e96' }]),
  item('Actor', [box('Actor', '#2f9e44', '#ebfbee', 'ellipse', 120, 60), { type: 'line', x: 60, y: 60, points: [[0, 0], [0, 400]], strokeStyle: 'dashed', strokeColor: '#868e96' }]),
  item('Activation', [{ type: 'rectangle', x: 0, y: 0, width: 16, height: 120, backgroundColor: '#e9ecef', fillStyle: 'solid' }]),
  item('Message', [{ type: 'arrow', x: 0, y: 0, width: 220, height: 0, label: { text: 'request()', fontSize: 13 } }]),
  item('Return', [{ type: 'arrow', x: 0, y: 0, width: 220, height: 0, strokeStyle: 'dashed', label: { text: 'response', fontSize: 13 } }]),
  item('Alt / loop frame', [{ type: 'rectangle', x: 0, y: 0, width: 360, height: 180, strokeStyle: 'dashed', strokeColor: '#868e96' }, { type: 'text', x: 8, y: 6, text: 'alt [condition]', fontSize: 14 }]),
];
const erItems = () => [
  item('Entity table', [box('users\n──────────\nPK id BIGINT\n   email VARCHAR UNIQUE\nFK org_id', '#1e1e1e', '#ffffff', 'rectangle', 240, 130, { label: { text: 'users\n──────────\nPK id BIGINT\n   email VARCHAR UNIQUE\nFK org_id', fontSize: FONT, textAlign: 'left' } })]),
  item('Relationship', [box('has', '#e8590c', '#fff4e6', 'diamond', 140, 90)]),
  item('Attribute', [box('attribute', '#2f9e44', '#ebfbee', 'ellipse', 140, 60)]),
  item('One-to-many', [{ type: 'arrow', x: 0, y: 0, width: 180, height: 0, endArrowhead: 'crowfoot_many', startArrowhead: 'crowfoot_one', label: { text: '1 : N', fontSize: 13 } }]),
  item('Many-to-many', [{ type: 'arrow', x: 0, y: 0, width: 180, height: 0, endArrowhead: 'crowfoot_many', startArrowhead: 'crowfoot_many', label: { text: 'N : M', fontSize: 13 } }]),
];
const flowItems = () => [
  item('Start / End', [box('Start', '#2f9e44', '#ebfbee', 'ellipse', 140, 60)]),
  item('Process', [box('Process step', '#1971c2', '#e7f5ff')]),
  item('Decision', [box('Condition?', '#e8590c', '#fff4e6', 'diamond', 170, 110)]),
  item('Input / Output', [box('Read input', '#6741d9', '#f3f0ff', 'rectangle', 170, 60, { roundness: null, strokeStyle: 'dashed' })]),
  item('Flow', [{ type: 'arrow', x: 0, y: 0, width: 140, height: 0 }]),
];
const dfdItems = () => [
  item('External entity', [box('User', '#1e1e1e', '#f1f3f5', 'rectangle', 150, 60, { roundness: null })]),
  item('Process', [box('1.0 Process', '#1971c2', '#e7f5ff', 'ellipse', 170, 80)]),
  item('Data store', [box('D1 | Orders', '#2f9e44', '#ebfbee', 'rectangle', 180, 50, { roundness: null })]),
  item('Data flow', [{ type: 'arrow', x: 0, y: 0, width: 160, height: 0, label: { text: 'data', fontSize: 13 } }]),
];
const commonItems = () => [
  item('Sticky note', [{ type: 'rectangle', x: 0, y: 0, width: 200, height: 140, backgroundColor: '#fff3bf', strokeColor: '#f08c00', fillStyle: 'solid', label: { text: 'Note / assumption', fontSize: 15 } }]),
];

export const CANVAS_MODES = {
  freehand: { label: 'Freehand whiteboard', items: () => [...commonItems(), ...componentItems(), ...umlItems(), ...flowItems()] },
  uml: { label: 'UML class diagram', items: () => [...umlItems(), ...commonItems()] },
  sequence: { label: 'Sequence diagram', items: () => [...sequenceItems(), ...commonItems()] },
  er: { label: 'Entity relationship', items: () => [...erItems(), ...commonItems()] },
  hld: { label: 'HLD architecture', items: () => [...componentItems(), ...commonItems()] },
  dfd: { label: 'Data flow diagram', items: () => [...dfdItems(), ...componentItems().slice(0, 8), ...commonItems()] },
  flowchart: { label: 'Flowchart', items: () => [...flowItems(), ...commonItems()] },
} as const;
export type CanvasMode = keyof typeof CANVAS_MODES;

export function libraryFor(mode: string, custom: { name: string; description?: string }[] = []) {
  const m = CANVAS_MODES[mode as CanvasMode] ?? CANVAS_MODES.freehand;
  return [...custom.map((c) => item(c.name, [box(c.description ? `${c.name}\n${c.description}` : c.name, '#0c8599', '#e3fafc', 'rectangle', 190, c.description ? 90 : 70)])), ...m.items()];
}
