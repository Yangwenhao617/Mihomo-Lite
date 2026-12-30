import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'cmd.exe' : 'npm';

function runStep(args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = isWin
      ? spawn(npmCmd, ['/c', 'npm', ...args], { cwd: rootDir, stdio: 'inherit', env })
      : spawn(npmCmd, args, { cwd: rootDir, stdio: 'inherit', env });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`npm ${args.join(' ')} exited with code ${code}`));
    });
  });
}

function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timed out waiting for ${url}`));
          return;
        }
        setTimeout(tick, 250);
      });
    };
    tick();
  });
}

async function main() {
  await runStep(['run', 'build:electron']);

  const viteArgs = isWin ? ['/c', 'npx', 'vite'] : ['vite'];
  const viteProc = spawn(isWin ? 'cmd.exe' : 'npx', viteArgs, {
    cwd: rootDir,
    stdio: 'inherit',
  });

  const cleanup = () => {
    if (!viteProc.killed) viteProc.kill();
  };
  process.on('SIGINT', () => {
    cleanup();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    cleanup();
    process.exit(0);
  });

  await waitForServer('http://127.0.0.1:5173');

  const electronBin = path.join(
    rootDir,
    'node_modules',
    '.bin',
    isWin ? 'electron.cmd' : 'electron'
  );
  const electronArgs = isWin ? ['/c', electronBin, '.'] : ['.'];
  const electronProc = spawn(isWin ? 'cmd.exe' : electronBin, electronArgs, {
    cwd: rootDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_DEV_SERVER_URL: 'http://127.0.0.1:5173',
    },
  });

  electronProc.on('exit', (code) => {
    cleanup();
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
