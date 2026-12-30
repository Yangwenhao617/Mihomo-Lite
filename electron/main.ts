import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  shell,
  Tray,
} from 'electron';
import { relaunchAsAdmin } from './admin';
import { MihomoManager } from './mihomo';
import { AppStore } from './store';
import { createTrayIcon } from './tray';
import type { AppSettings, CoreStatus, ProxyMode } from './types';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let isShuttingDown = false;

const store = new AppStore();
const manager = new MihomoManager(store);

function applyThemeSource(): void {
  const theme = store.getSettings().theme;
  nativeTheme.themeSource = theme;
}

function sendToRenderer(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

async function refreshTray(): Promise<void> {
  if (!tray) return;
  const status = await manager.getStatus();
  tray.setImage(createTrayIcon(status.running, status.systemProxy || status.tunEnabled));
  const modeNote =
    status.tunEnabled && status.systemProxy
      ? 'TUN + 系统代理'
      : status.tunEnabled
        ? 'TUN 模式'
        : status.systemProxy
          ? '系统代理已开启'
          : '';
  tray.setToolTip(
    status.running
      ? `Mihomo Lite · 运行中${modeNote ? `（${modeNote}）` : ''}`
      : 'Mihomo Lite · 已停止'
  );

  const modeLabel: Record<ProxyMode, string> = {
    rule: '规则模式',
    global: '全局模式',
    direct: '直连模式',
  };

  const contextMenu = Menu.buildFromTemplate([
    {
      label: status.running ? `内核运行中（${status.mode.toUpperCase()}）` : '内核未启动',
      enabled: false,
    },
    { type: 'separator' },
    {
      label: status.running ? '停止内核' : '启动内核',
      click: async () => {
        try {
          if (status.running) await manager.stop();
          else await manager.start();
        } catch (err) {
          sendToRenderer('event:log', {
            type: 'error',
            payload: err instanceof Error ? err.message : '操作失败',
            time: Date.now(),
          });
        }
      },
    },
    {
      label: '系统代理',
      type: 'checkbox',
      checked: status.systemProxy,
      click: async (menuItem) => {
        try {
          await manager.setSystemProxy(menuItem.checked);
        } catch (err) {
          sendToRenderer('event:log', {
            type: 'error',
            payload: err instanceof Error ? err.message : '切换系统代理失败',
            time: Date.now(),
          });
        }
      },
    },
    {
      label: status.isAdmin ? 'TUN 模式' : 'TUN 模式（需管理员权限）',
      type: 'checkbox',
      checked: status.tunEnabled,
      click: async (menuItem) => {
        try {
          await toggleTunWithPrompt(menuItem.checked);
        } catch (err) {
          sendToRenderer('event:log', {
            type: 'error',
            payload: err instanceof Error ? err.message : '切换 TUN 模式失败',
            time: Date.now(),
          });
        }
      },
    },
    {
      label: '代理模式',
      submenu: (['rule', 'global', 'direct'] as ProxyMode[]).map((mode) => ({
        label: modeLabel[mode],
        type: 'radio',
        checked: status.mode === mode,
        click: async () => {
          await manager.setMode(mode);
        },
      })),
    },
    { type: 'separator' },
    {
      label: '显示主窗口',
      click: () => showWindow(),
    },
    {
      label: '退出 Mihomo Lite',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
}

function showWindow(): void {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createTray(): void {
  tray = new Tray(createTrayIcon(false, false));
  tray.on('click', () => {
    if (!mainWindow || !mainWindow.isVisible()) showWindow();
    else mainWindow.focus();
  });
  tray.on('double-click', () => showWindow());
  void refreshTray();
}

function createWindow(): void {
  applyThemeSource();
  mainWindow = new BrowserWindow({
    width: 920,
    height: 640,
    minWidth: 720,
    minHeight: 520,
    show: false,
    autoHideMenuBar: true,
    title: 'Mihomo Lite',
    icon: createTrayIcon(true, true),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting && store.getSettings().minimizeToTray && tray) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

async function toggleTunWithPrompt(enabled: boolean): Promise<CoreStatus> {
  try {
    return await manager.setTunEnabled(enabled);
  } catch (err) {
    if (err instanceof Error && err.message === 'ADMIN_REQUIRED') {
      const isWin = process.platform === 'win32';
      const boxOptions: Electron.MessageBoxOptions = isWin
        ? {
            type: 'question',
            buttons: ['以管理员身份重启', '取消'],
            defaultId: 0,
            cancelId: 1,
            title: '需要管理员权限',
            message: 'TUN 模式需要管理员权限才能创建虚拟网卡（Wintun）。',
            detail: '点击「以管理员身份重启」后将弹出 UAC 确认框，重启后会自动启用 TUN 模式。',
          }
        : {
            type: 'info',
            buttons: ['知道了'],
            defaultId: 0,
            title: '需要管理员权限',
            message: 'macOS 下启用 TUN 模式需要 root/管理员权限。',
            detail: '请使用 sudo 启动本应用，或为 mihomo 内核赋予相应网络权限后再开启 TUN 模式。',
          };
      const choice = mainWindow
        ? await dialog.showMessageBox(mainWindow, boxOptions)
        : await dialog.showMessageBox(boxOptions);
      if (isWin && choice.response === 0) {
        store.updateSettings({ tunEnabled: true, autoStartCore: true });
        const launched = await relaunchAsAdmin();
        if (launched) {
          isQuitting = true;
          app.quit();
        }
      }
      return manager.getStatus();
    }
    throw err;
  }
}

function registerIpc(): void {
  ipcMain.handle('app:getConfig', () => store.getConfig());
  ipcMain.handle('app:updateSettings', async (_, partial: Partial<AppSettings>) => {
    const prev = store.getSettings();
    const next = store.updateSettings(partial);
    if (partial.theme !== undefined) {
      applyThemeSource();
    }
    const coreSensitiveChanged =
      prev.mixedPort !== next.mixedPort ||
      prev.controllerPort !== next.controllerPort ||
      prev.allowLan !== next.allowLan ||
      prev.logLevel !== next.logLevel ||
      prev.secret !== next.secret ||
      prev.tunStack !== next.tunStack ||
      prev.tunStrictRoute !== next.tunStrictRoute;
    const status = await manager.getStatus();
    if (status.running && coreSensitiveChanged) {
      await manager.restart();
    }
    void refreshTray();
    return next;
  });

  ipcMain.handle('dialog:selectCore', async () => {
    const res = await dialog.showOpenDialog({
      title: '选择 mihomo 内核可执行文件',
      properties: ['openFile'],
      filters:
        process.platform === 'win32'
          ? [{ name: 'Executable', extensions: ['exe'] }]
          : undefined,
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('dialog:importYaml', async () => {
    const res = await dialog.showOpenDialog({
      title: '导入 YAML 配置文件',
      properties: ['openFile'],
      filters: [{ name: 'YAML', extensions: ['yaml', 'yml'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const filePath = res.filePaths[0];
    const content = fs.readFileSync(filePath, 'utf8');
    const name = path.basename(filePath, path.extname(filePath));
    return { name, content };
  });

  ipcMain.handle('app:openDataFolder', async () => {
    await shell.openPath(store.baseDir);
  });

  ipcMain.handle('app:quit', () => {
    isQuitting = true;
    app.quit();
  });

  ipcMain.handle('core:status', () => manager.getStatus());
  ipcMain.handle('core:start', () => manager.start());
  ipcMain.handle('core:stop', () => manager.stop());
  ipcMain.handle('core:restart', () => manager.restart());
  ipcMain.handle('core:setMode', (_, mode: ProxyMode) => manager.setMode(mode));
  ipcMain.handle('core:setSystemProxy', (_, enabled: boolean) => manager.setSystemProxy(enabled));
  ipcMain.handle('core:setTunEnabled', (_, enabled: boolean) => toggleTunWithPrompt(enabled));
  ipcMain.handle('app:relaunchAsAdmin', async () => {
    const launched = await relaunchAsAdmin();
    if (launched) {
      isQuitting = true;
      app.quit();
    }
    return launched;
  });

  ipcMain.handle('mihomo:proxies', () => manager.getProxies());
  ipcMain.handle('mihomo:selectProxy', (_, groupName: string, proxyName: string) =>
    manager.selectProxy(groupName, proxyName)
  );
  ipcMain.handle('mihomo:testDelay', (_, proxyName: string, url?: string, timeout?: number) =>
    manager.testProxyDelay(proxyName, url, timeout)
  );
  ipcMain.handle('mihomo:closeAllConnections', () => manager.closeAllConnections());
  ipcMain.handle('mihomo:closeConnection', (_, id: string) => manager.closeConnection(id));

  ipcMain.handle('profiles:list', () => store.getProfiles());
  ipcMain.handle('profiles:getContent', (_, id: string) => store.getProfileContent(id));
  ipcMain.handle('profiles:createLocal', (_, name: string, content: string) =>
    store.createLocalProfile(name, content)
  );
  ipcMain.handle('profiles:saveContent', async (_, id: string, content: string, name?: string) => {
    const saved = store.saveProfileContent(id, content, name);
    if (store.getSettings().activeProfileId === id) {
      try {
        await manager.reloadConfig();
      } catch {
        // Reload only when running
      }
    }
    return saved;
  });
  ipcMain.handle('profiles:addRemote', (_, name: string, url: string) =>
    store.addRemoteProfile(name, url)
  );
  ipcMain.handle('profiles:updateRemote', async (_, id: string) => {
    const updated = await store.updateRemoteProfile(id);
    if (store.getSettings().activeProfileId === id) {
      try {
        await manager.reloadConfig();
      } catch {
        // Reload only when running
      }
    }
    return updated;
  });
  ipcMain.handle('profiles:delete', (_, id: string) => {
    store.deleteProfile(id);
    return store.getProfiles();
  });
  ipcMain.handle('profiles:activate', async (_, id: string) => {
    const profile = store.setActiveProfile(id);
    try {
      await manager.reloadConfig();
    } catch {
      // Reload only when running
    }
    return profile;
  });
}

manager.on('status', (status: CoreStatus) => {
  sendToRenderer('event:status', status);
  void refreshTray();
});
manager.on('traffic', (point) => sendToRenderer('event:traffic', point));
manager.on('log', (entry) => sendToRenderer('event:log', entry));
manager.on('connections', (snapshot) => sendToRenderer('event:connections', snapshot));

const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());

  app.whenReady().then(async () => {
    registerIpc();
    createWindow();
    createTray();

    if (store.getSettings().autoStartCore) {
      try {
        await manager.start();
      } catch {
        // Error surfaced in status
      }
    }
  });
}

app.on('before-quit', async (event) => {
  if (!isShuttingDown) {
    isQuitting = true;
    isShuttingDown = true;
    event.preventDefault();
    await manager.shutdown();
    app.exit(0);
  }
});

app.on('activate', () => {
  showWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !store.getSettings().minimizeToTray) {
    app.quit();
  }
});
