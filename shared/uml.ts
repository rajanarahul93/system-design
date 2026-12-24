// Bridges the UML class diagram on the board and the coding playground.
import type { SceneGraph } from './scene';

export interface UmlClass { name: string; stereotype: string; parent?: string; interfaces: string[]; fields: { name: string; type: string }[]; methods: { name: string; params: string; ret: string }[] }

const ident = (s: string) => s.replace(/[^A-Za-z0-9_]/g, '');
export function parseUml(g: SceneGraph): UmlClass[] {
  const classes = new Map<string, UmlClass>();
  for (const n of g.nodes) {
    const lines = n.label.split('\n').map((l) => l.trim()).filter((l) => l && !/^[─—\-_=]{3,}$/.test(l));
    let stereotype = '';
    if (/^«.*»$|^<<.*>>$/.test(lines[0] ?? '')) stereotype = lines.shift()!.replace(/[«»<>]/g, '').toLowerCase();
    const name = ident(lines.shift() ?? '');
    if (!name || !/^[A-Z]/.test(name)) continue; // class names are PascalCase; skips free-form labels
    const c: UmlClass = { name, stereotype, interfaces: [], fields: [], methods: [] };
    for (const l of lines) {
      const body = l.replace(/^[+\-#~]\s*/, '');
      const m = body.match(/^(\w+)\s*\(([^)]*)\)\s*(?::\s*(.+))?$/);
      if (m) c.methods.push({ name: m[1], params: m[2].trim(), ret: (m[3] ?? 'void').trim() });
      else { const f = body.match(/^(\w+)\s*(?::\s*(.+))?$/); if (f) c.fields.push({ name: f[1], type: (f[2] ?? 'Object').trim() }); }
    }
    classes.set(n.id, c);
  }
  for (const e of g.edges) {
    const from = classes.get(e.from), to = classes.get(e.to);
    if (!from || !to) continue;
    if (/implement|realiz/i.test(e.label)) from.interfaces.push(to.name);
    else if (/extend|inherit|is-a|is a/i.test(e.label)) from.parent = to.name;
  }
  return [...classes.values()];
}

const pyParams = (p: string) => p.split(',').map((x) => x.trim().split(/[:\s]/)[0]).filter(Boolean).map(ident).filter(Boolean);
function parentsFirst(classes: UmlClass[]) {
  const out: UmlClass[] = [], done = new Set<string>(), names = new Set(classes.map((c) => c.name));
  while (out.length < classes.length) {
    const next = classes.filter((c) => !done.has(c.name) && [c.parent, ...c.interfaces].every((b) => !b || done.has(b) || !names.has(b)));
    for (const c of next.length ? next : classes.filter((c) => !done.has(c.name))) { out.push(c); done.add(c.name); } // cycles: emit as-is
  }
  return out;
}

export function umlToCode(input: UmlClass[], lang: 'python' | 'java' | 'cpp'): string {
  const classes = parentsFirst(input);
  if (lang === 'python') return `from abc import ABC, abstractmethod\nfrom enum import Enum\n\n\n` + classes.map((c) => {
    const bases = [c.parent, ...c.interfaces].filter(Boolean);
    const isIface = c.stereotype === 'interface' || c.stereotype === 'abstract';
    const lines = [`class ${c.name}${bases.length ? `(${bases.join(', ')})` : isIface ? '(ABC)' : ''}:`];
    if (c.stereotype === 'enum') { lines[0] = `class ${c.name}(Enum):`; lines.push(...(c.fields.length ? c.fields.map((f, i) => `    ${f.name} = ${i + 1}`) : ['    pass'])); return lines.join('\n'); }
    if (c.fields.length) lines.push('    def __init__(self):', ...c.fields.map((f) => `        self.${f.name} = None  # ${f.type}`), '');
    for (const m of c.methods) lines.push(...(isIface ? ['    @abstractmethod'] : []), `    def ${m.name}(self${pyParams(m.params).map((p) => ', ' + p).join('')}):`, `        raise NotImplementedError  # -> ${m.ret}`, '');
    if (lines.length === 1) lines.push('    pass');
    return lines.join('\n');
  }).join('\n\n\n') + '\n';
  const jt = (t: string) => t.replace(/List<(.+)>/, lang === 'java' ? 'List<$1>' : 'std::vector<$1>').replace(/^string$/i, lang === 'java' ? 'String' : 'std::string');
  if (lang === 'java') return `import java.util.*;\n\n${classes.map((c) => {
    const kw = c.stereotype === 'interface' ? 'interface' : c.stereotype === 'enum' ? 'enum' : c.stereotype === 'abstract' ? 'abstract class' : 'class';
    const head = `${kw} ${c.name}${c.parent ? ` extends ${c.parent}` : ''}${c.interfaces.length ? ` implements ${c.interfaces.join(', ')}` : ''} {`;
    if (kw === 'enum') return `${head}\n    ${c.fields.map((f) => f.name).join(', ')}\n}`;
    const body = [...(kw === 'interface' ? [] : c.fields.map((f) => `    private ${jt(f.type)} ${f.name};`)),
      ...c.methods.map((m) => kw === 'interface' ? `    ${jt(m.ret)} ${m.name}(${m.params});` : `    public ${jt(m.ret)} ${m.name}(${m.params}) { throw new UnsupportedOperationException(); }`)];
    return `${head}\n${body.join('\n')}\n}`;
  }).join('\n\n')}\n\npublic class Main {\n    public static void main(String[] args) {\n        System.out.println("Skeleton compiles");\n    }\n}\n`;
  return `#include <bits/stdc++.h>\nusing namespace std;\n\n${classes.map((c) => c.stereotype === 'enum'
    ? `enum class ${c.name} { ${c.fields.map((f) => f.name).join(', ')} };`
    : `class ${c.name}${c.parent || c.interfaces.length ? ' : ' + [c.parent, ...c.interfaces].filter(Boolean).map((b) => `public ${b}`).join(', ') : ''} {\npublic:\n${[...c.fields.map((f) => `    ${jt(f.type)} ${f.name};`), ...c.methods.map((m) => `    virtual ${jt(m.ret)} ${m.name}(${m.params})${c.stereotype === 'interface' ? ' = 0;' : ' { throw runtime_error("not implemented"); }'}`), ...(c.stereotype === 'interface' ? [`    virtual ~${c.name}() = default;`] : [])].join('\n')}\n};`).join('\n\n')}\n\nint main() {\n    cout << "Skeleton compiles" << endl;\n}\n`;
}

/** Which diagram classes are missing from the code, and which code classes are missing from the diagram. */
export function diffUmlCode(classes: UmlClass[], code: string) {
  const inCode = new Set([...code.matchAll(/\b(?:class|interface|enum|struct)\s+([A-Z]\w*)/g)].map((m) => m[1]));
  const inDiagram = new Set(classes.map((c) => c.name));
  return { missingInCode: [...inDiagram].filter((c) => !inCode.has(c)), missingInDiagram: [...inCode].filter((c) => !inDiagram.has(c) && c !== 'Main') };
}
