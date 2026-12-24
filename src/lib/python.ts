// Python runs in the browser via Pyodide inside a Web Worker: sandboxed, nothing executes on our server.
const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v0.27.2/full/';
const workerSrc = `
importScripts('${PYODIDE}pyodide.js');
const ready = loadPyodide({ indexURL: '${PYODIDE}' });
onmessage = async (e) => {
  const py = await ready;
  let out = '';
  py.setStdout({ batched: (s) => { out += s + '\\n'; } });
  py.setStderr({ batched: (s) => { out += s + '\\n'; } });
  try { await py.runPythonAsync(e.data.code); postMessage({ out, ok: true }); }
  catch (err) { postMessage({ out: out + String(err.message ?? err), ok: false }); }
};`;

let worker: Worker | null = null;
const getWorker = () => (worker ??= new Worker(URL.createObjectURL(new Blob([workerSrc], { type: 'text/javascript' }))));

export function runPython(code: string, timeoutMs = 20000): Promise<{ out: string; ok: boolean; timedOut?: boolean }> {
  return new Promise((resolve) => {
    const w = getWorker();
    const t = setTimeout(() => { w.terminate(); worker = null; resolve({ out: `Timed out after ${timeoutMs / 1000}s (infinite loop?)`, ok: false, timedOut: true }); }, timeoutMs);
    w.onmessage = (e) => { clearTimeout(t); resolve(e.data); };
    w.postMessage({ code });
  });
}

/** Appends a harness that runs every test_* function and prints a machine-readable summary. */
export function withTests(code: string, tests: string) {
  return `${code}\n\n${tests}\n\nimport traceback as __tb
__results = []
for __name, __fn in list(globals().items()):
    if __name.startswith('test_') and callable(__fn):
        try:
            __fn(); __results.append((__name, True, ''))
        except RuntimeError as __e:
            # Browser Python (WebAssembly) has no OS threads; concurrency tests can't run here.
            __results.append((__name, None if "start new thread" in str(__e) else False, f"RuntimeError: {__e}"))
        except Exception as __e:
            __results.append((__name, False, f"{type(__e).__name__}: {__e}"))
for __n, __ok, __msg in __results:
    print(('PASS ' + __n) if __ok else ('SKIP ' + __n + '  -> needs threads, which browser Python lacks') if __ok is None else ('FAIL ' + __n + '  -> ' + __msg))
__ran = [r for r in __results if r[1] is not None]
print(f"__SUMMARY__ {sum(1 for r in __ran if r[1])}/{len(__ran)}" + (f" ({len(__results) - len(__ran)} skipped)" if len(__ran) < len(__results) else ""))`;
}
