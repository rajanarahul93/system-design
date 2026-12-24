import { spawn, execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';

// User code never runs in this process: each run gets a throwaway container with no network,
// capped memory/CPU/pids, read-only root, no capabilities, an unprivileged user and a hard timeout.
const LANGS: Record<string, { image: string; cmd: string }> = {
  java: { image: 'eclipse-temurin:21-jdk', cmd: 'cat > Main.java && javac -d . Main.java 2>&1 && java -Xmx128m -cp . Main' },
  cpp: { image: 'gcc:14', cmd: 'cat > main.cpp && g++ -std=c++17 -O1 -o main main.cpp 2>&1 && ./main' },
};
const TIMEOUT_MS = 20_000;
const MAX_OUT = 64_000;

export const dockerAvailable = () => new Promise<boolean>((res) => execFile('docker', ['info', '--format', '{{.ServerVersion}}'], { timeout: 4000 }, (err) => res(!err)));

export async function runCode(language: string, code: string): Promise<{ stdout: string; exitCode: number | null; timedOut: boolean; error?: string }> {
  const lang = LANGS[language];
  if (!lang) return { stdout: '', exitCode: null, timedOut: false, error: `Unsupported language: ${language}` };
  if (code.length > 100_000) return { stdout: '', exitCode: null, timedOut: false, error: 'Code too large (100 KB max).' };
  if (!(await dockerAvailable())) return { stdout: '', exitCode: null, timedOut: false, error: 'The code sandbox (Docker) is not running. Start Docker Desktop to run Java/C++. Python runs in your browser and needs no setup.' };

  const name = `dd-run-${randomUUID()}`;
  const args = ['run', '--rm', '-i', '--name', name, '--network', 'none', '--memory', '384m', '--memory-swap', '384m', '--cpus', '1', '--pids-limit', '128',
    '--read-only', '--tmpfs', '/work:rw,exec,size=64m,mode=1777', '--tmpfs', '/tmp:rw,exec,size=64m,mode=1777', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
    '--user', '65534:65534', '-e', 'HOME=/tmp', '-w', '/work', lang.image, 'sh', '-c', lang.cmd];
  return new Promise((resolve) => {
    const p = spawn('docker', args);
    let out = '', timedOut = false;
    const add = (b: Buffer) => { if (out.length < MAX_OUT) out += b.toString(); };
    p.stdout.on('data', add); p.stderr.on('data', add);
    const t = setTimeout(() => { timedOut = true; execFile('docker', ['kill', name], () => {}); }, TIMEOUT_MS);
    p.on('close', (exitCode) => { clearTimeout(t); resolve({ stdout: out.slice(0, MAX_OUT), exitCode, timedOut }); });
    p.stdin.end(code);
  });
}
