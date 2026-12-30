import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const REG_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings';
const DEFAULT_OVERRIDE =
  'localhost;127.*;10.*;172.16.*;172.17.*;172.18.*;172.19.*;172.20.*;172.21.*;172.22.*;172.23.*;172.24.*;172.25.*;172.26.*;172.27.*;172.28.*;172.29.*;172.30.*;172.31.*;192.168.*;<local>';
const MAC_BYPASS_DOMAINS = [
  '127.0.0.1',
  'localhost',
  '192.168.0.0/16',
  '10.0.0.0/8',
  '172.16.0.0/12',
  '*.local',
];

async function refreshWinInet(): Promise<void> {
  if (process.platform !== 'win32') return;
  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class WinInet {
  [DllImport("wininet.dll", SetLastError = true)]
  public static extern bool InternetSetOption(IntPtr hInternet, int dwOption, IntPtr lpBuffer, int dwBufferLength);
}
"@
[WinInet]::InternetSetOption([IntPtr]::Zero, 39, [IntPtr]::Zero, 0) | Out-Null
[WinInet]::InternetSetOption([IntPtr]::Zero, 37, [IntPtr]::Zero, 0) | Out-Null
`;
  try {
    await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true,
      timeout: 5000,
    });
  } catch {
    // Best-effort notification
  }
}

async function getMacNetworkServices(): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync('networksetup', ['-listallnetworkservices'], {
      timeout: 5000,
    });
    return stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('An asterisk') && !line.startsWith('*'));
  } catch {
    return [];
  }
}

export async function enableSystemProxy(port: number): Promise<void> {
  if (process.platform === 'win32') {
    const server = `127.0.0.1:${port}`;
    await execFileAsync('reg.exe', ['add', REG_KEY, '/v', 'ProxyEnable', '/t', 'REG_DWORD', '/d', '1', '/f'], {
      windowsHide: true,
    });
    await execFileAsync('reg.exe', ['add', REG_KEY, '/v', 'ProxyServer', '/t', 'REG_SZ', '/d', server, '/f'], {
      windowsHide: true,
    });
    await execFileAsync(
      'reg.exe',
      ['add', REG_KEY, '/v', 'ProxyOverride', '/t', 'REG_SZ', '/d', DEFAULT_OVERRIDE, '/f'],
      { windowsHide: true }
    );
    await refreshWinInet();
    return;
  }

  if (process.platform === 'darwin') {
    const services = await getMacNetworkServices();
    if (services.length === 0) {
      throw new Error('未检测到可用的 macOS 网络服务');
    }
    const portStr = String(port);
    for (const service of services) {
      try {
        await execFileAsync('networksetup', ['-setwebproxy', service, '127.0.0.1', portStr]);
        await execFileAsync('networksetup', ['-setsecurewebproxy', service, '127.0.0.1', portStr]);
        await execFileAsync('networksetup', ['-setsocksfirewallproxy', service, '127.0.0.1', portStr]);
        await execFileAsync('networksetup', ['-setproxybypassdomains', service, ...MAC_BYPASS_DOMAINS]);
        await execFileAsync('networksetup', ['-setwebproxystate', service, 'on']);
        await execFileAsync('networksetup', ['-setsecurewebproxystate', service, 'on']);
        await execFileAsync('networksetup', ['-setsocksfirewallproxystate', service, 'on']);
      } catch {
        // Skip virtual or disconnected interfaces
      }
    }
    return;
  }

  throw new Error('当前平台暂不支持自动设置系统代理');
}

export async function disableSystemProxy(): Promise<void> {
  if (process.platform === 'win32') {
    await execFileAsync('reg.exe', ['add', REG_KEY, '/v', 'ProxyEnable', '/t', 'REG_DWORD', '/d', '0', '/f'], {
      windowsHide: true,
    });
    await refreshWinInet();
    return;
  }

  if (process.platform === 'darwin') {
    const services = await getMacNetworkServices();
    for (const service of services) {
      try {
        await execFileAsync('networksetup', ['-setwebproxystate', service, 'off']);
        await execFileAsync('networksetup', ['-setsecurewebproxystate', service, 'off']);
        await execFileAsync('networksetup', ['-setsocksfirewallproxystate', service, 'off']);
      } catch {
        // Ignore unavailable interfaces
      }
    }
  }
}

export async function querySystemProxyEnabled(): Promise<boolean> {
  if (process.platform === 'win32') {
    try {
      const { stdout } = await execFileAsync('reg.exe', ['query', REG_KEY, '/v', 'ProxyEnable'], {
        windowsHide: true,
      });
      return /0x1\b/i.test(stdout);
    } catch {
      return false;
    }
  }

  if (process.platform === 'darwin') {
    const services = await getMacNetworkServices();
    for (const service of services) {
      try {
        const { stdout } = await execFileAsync('networksetup', ['-getwebproxy', service], {
          timeout: 3000,
        });
        if (/Enabled:\s*Yes/i.test(stdout)) return true;
      } catch {
        // Continue checking remaining services
      }
    }
    return false;
  }

  return false;
}
