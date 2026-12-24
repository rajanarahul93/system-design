import { useEffect, useRef, useState } from 'react';
import { Excalidraw, MainMenu, exportToSvg } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import { api } from '../api';
import { libraryFor } from '../lib/diagram';
import { useApp } from '../App';

type El = { id: string; version: number; [k: string]: any };
const versionSum = (els: readonly El[]) => els.reduce((s, e) => s + e.version * 31 + (e.isDeleted ? 1 : 0), els.length);

export interface BoardProps {
  boardId?: number;               // persisted board; omit for a scratch/read-only canvas
  shareToken?: string;            // collaborator / viewer via share link
  initialElements?: readonly any[];
  mode?: string;
  readOnly?: boolean;
  onApi?: (api: any) => void;
  onSaved?: (at: number) => void;
  onChange?: (elements: readonly El[]) => void;
}

export default function Board({ boardId, shareToken, initialElements = [], mode = 'freehand', readOnly, onApi, onSaved, onChange }: BoardProps) {
  const { theme, user } = useApp();
  const apiRef = useRef<any>(null);
  const lastSent = useRef(versionSum(initialElements as El[]));
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();
  const wsRef = useRef<WebSocket | null>(null);
  const [peers, setPeers] = useState(0);
  const [status, setStatus] = useState<'saved' | 'saving' | 'error' | ''>('');
  const wrapRef = useRef<HTMLDivElement>(null);
  const fit = () => apiRef.current?.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.9, minZoom: 0.6, maxZoom: 1 }); // minZoom keeps labels legible on long diagrams; pan for the rest

  // Read-only diagrams refit whenever their box gets its real size (lazy load, tab switch, window resize).
  useEffect(() => {
    if (!readOnly || !wrapRef.current) return;
    let t: ReturnType<typeof setTimeout>;
    const ro = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(fit, 120); });
    ro.observe(wrapRef.current);
    return () => { ro.disconnect(); clearTimeout(t); };
  }, [readOnly]);

  // Swap the component library when the canvas mode changes.
  useEffect(() => { apiRef.current?.updateLibrary({ libraryItems: libraryFor(mode, user?.settings.customComponents), merge: false }); }, [mode, user?.settings.customComponents]);

  // Realtime: owner listens for collaborator edits; collaborators send their edits over the socket.
  useEffect(() => {
    if (!boardId && !shareToken) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws?${shareToken ? `share=${shareToken}` : `board=${boardId}`}`);
    wsRef.current = ws;
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'peers') setPeers(msg.count);
      if (msg.type === 'scene' && apiRef.current) {
        const local = new Map<string, El>(apiRef.current.getSceneElementsIncludingDeleted().map((e: El) => [e.id, e]));
        for (const e of msg.elements as El[]) if (!local.has(e.id) || e.version > local.get(e.id)!.version) local.set(e.id, e);
        const merged = [...local.values()];
        lastSent.current = versionSum(merged);
        apiRef.current.updateScene({ elements: merged });
      }
    };
    return () => ws.close();
  }, [boardId, shareToken]);

  const handleChange = (elements: readonly El[]) => {
    onChange?.(elements);
    if (readOnly) return;
    const v = versionSum(elements);
    if (v === lastSent.current) return;
    clearTimeout(saveTimer.current);
    setStatus('saving');
    saveTimer.current = setTimeout(async () => {
      lastSent.current = v;
      const els = apiRef.current?.getSceneElementsIncludingDeleted() ?? elements;
      try {
        if (shareToken) wsRef.current?.readyState === WebSocket.OPEN && wsRef.current.send(JSON.stringify({ type: 'scene', elements: els }));
        else if (boardId) { await api(`/boards/${boardId}`, { method: 'PUT', body: { scene: { elements: els.filter((e: El) => !e.isDeleted) } } }); onSaved?.(Date.now()); }
        setStatus('saved');
      } catch { setStatus('error'); lastSent.current = -1; }
    }, 900);
  };

  const exportPdf = async () => {
    const a = apiRef.current;
    const svg = await exportToSvg({ elements: a.getSceneElements(), appState: { ...a.getAppState(), exportBackground: true, exportWithDarkMode: false }, files: a.getFiles() });
    const w = window.open('', '_blank');
    if (!w) return alert('Allow pop-ups to export PDF');
    w.document.write(`<title>Board export</title><style>@page{size:landscape;margin:12mm}body{margin:0;display:flex;justify-content:center}svg{max-width:100%;height:auto}</style>${svg.outerHTML}`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
  };

  return (
    <div ref={wrapRef} className="relative h-full w-full">
      <Excalidraw
        excalidrawAPI={(a) => { apiRef.current = a; onApi?.(a); a.updateLibrary({ libraryItems: libraryFor(mode, user?.settings.customComponents), merge: false }); setTimeout(() => readOnly ? fit() : a.toggleSidebar({ name: 'default', tab: 'library', force: true }), 300); }}
        initialData={{ elements: initialElements as any, appState: { viewBackgroundColor: '#ffffff' /* Excalidraw inverts this in dark theme */, currentItemFontFamily: 2, defaultSidebarDockedPreference: true }, scrollToContent: true }}
        onChange={(els) => handleChange(els as any)}
        theme={theme}
        viewModeEnabled={readOnly}
        gridModeEnabled={!readOnly}
        UIOptions={{ canvasActions: { loadScene: !readOnly, saveToActiveFile: false }, tools: { image: true } }}
      >
        <MainMenu>
          <MainMenu.DefaultItems.LoadScene />
          <MainMenu.DefaultItems.SaveAsImage />
          <MainMenu.DefaultItems.Export />
          <MainMenu.Item onSelect={exportPdf}>Export as PDF</MainMenu.Item>
          <MainMenu.DefaultItems.ClearCanvas />
          <MainMenu.Separator />
          <MainMenu.DefaultItems.ToggleTheme />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
          <MainMenu.DefaultItems.Help />
        </MainMenu>
      </Excalidraw>
      <div className="pointer-events-none absolute bottom-3 right-16 z-10 flex gap-2 text-[11px] text-zinc-500">
        {peers > 1 && <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-700">{peers} people here</span>}
        {!readOnly && status && <span className="rounded bg-white/80 px-1.5 py-0.5 dark:bg-zinc-900/80">{status === 'saving' ? 'Saving…' : status === 'saved' ? 'All changes saved' : 'Save failed — retrying on next edit'}</span>}
      </div>
    </div>
  );
}
