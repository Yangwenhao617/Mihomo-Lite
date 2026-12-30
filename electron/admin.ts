import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { app } from 'electron';

const execFileAsync = promisify(execFile);

/**
 * Checks whether the current process is running with elevated privileges
 * (Administrator on Windows, root on macOS/Linux).
 */
export async function isRunningAsAdmin(): Promise<boolean> {
  if (process.platform !== 'win32') {
    return typeof process.getuid === 'function' ? process.getuid() === 0 : false;
  }
  try {
    await execFileAsync('net.exe', ['session'], {
      windowsHide: true,
      timeout: 3000,
    });
    return true;
  } catch {
    return false;
  }
}

function escapePowerShellSingleQuoted(value: string): string {
  return value.replace(/'/g, "''");
}

/**
 * Relaunches the application elevated (UAC prompt) on Windows.
 * On macOS/Linux, returns false (users should grant mihomo capability or launch with sudo).
 */
export async function relaunchAsAdmin(): Promise<boolean> {
  if (process.platform !== 'win32') return false;
  const exePath = process.execPath;
  const args = app.isPackaged ? [] : [app.getAppPath()];

  const quotedExe = `'${escapePowerShellSingleQuoted(exePath)}'`;
  const cmd =
    args.length > 0
      ? `Start-Process -FilePath ${quotedExe} -ArgumentList ${args
          .map((a) => `'${escapePowerShellSingleQuoted(a)}'`)
          .join(',')} -Verb RunAs`
      : `Start-Process -FilePath ${quotedExe} -Verb RunAs`;

  return new Promise((resolve) => {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', cmd],
      {
        windowsHide: true,
        stdio: 'ignore',
      }
    );
    child.on('error', () => resolve(false));
    child.on('exit', (code) => resolve(code === 0));
  });
}
