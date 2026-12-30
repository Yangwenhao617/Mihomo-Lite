import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppConfig,
  AppSettings,
  ConnectionsSnapshot,
  CoreStatus,
  LogEntry,
  ProfileItem,
  ProxiesResponse,
  ProxyMode,
  TrafficPoint,
} from './types';

const api = {
  getConfig: (): Promise<AppConfig> => ipcRenderer.invoke('app:getConfig'),
  updateSettings: (partial: Partial<AppSettings>): Promise<AppSettings> =>
    ipcRenderer.invoke('app:updateSettings', partial),
  selectCoreFile: (): Promise<string | null> => ipcRenderer.invoke('dialog:selectCore'),
  importYamlFile: (): Promise<{ name: string; content: string } | null> =>
    ipcRenderer.invoke('dialog:importYaml'),
  openDataFolder: (): Promise<void> => ipcRenderer.invoke('app:openDataFolder'),
  quitApp: (): Promise<void> => ipcRenderer.invoke('app:quit'),

  getStatus: (): Promise<CoreStatus> => ipcRenderer.invoke('core:status'),
  startCore: (): Promise<CoreStatus> => ipcRenderer.invoke('core:start'),
  stopCore: (): Promise<CoreStatus> => ipcRenderer.invoke('core:stop'),
  restartCore: (): Promise<CoreStatus> => ipcRenderer.invoke('core:restart'),
  setMode: (mode: ProxyMode): Promise<CoreStatus> => ipcRenderer.invoke('core:setMode', mode),
  setSystemProxy: (enabled: boolean): Promise<CoreStatus> =>
    ipcRenderer.invoke('core:setSystemProxy', enabled),
  setTunEnabled: (enabled: boolean): Promise<CoreStatus> =>
    ipcRenderer.invoke('core:setTunEnabled', enabled),
  relaunchAsAdmin: (): Promise<boolean> => ipcRenderer.invoke('app:relaunchAsAdmin'),

  getProxies: (): Promise<ProxiesResponse> => ipcRenderer.invoke('mihomo:proxies'),
  selectProxy: (groupName: string, proxyName: string): Promise<void> =>
    ipcRenderer.invoke('mihomo:selectProxy', groupName, proxyName),
  testProxyDelay: (proxyName: string, url?: string, timeout?: number): Promise<number> =>
    ipcRenderer.invoke('mihomo:testDelay', proxyName, url, timeout),
  closeAllConnections: (): Promise<void> => ipcRenderer.invoke('mihomo:closeAllConnections'),
  closeConnection: (id: string): Promise<void> => ipcRenderer.invoke('mihomo:closeConnection', id),

  getProfiles: (): Promise<ProfileItem[]> => ipcRenderer.invoke('profiles:list'),
  getProfileContent: (id: string): Promise<string> => ipcRenderer.invoke('profiles:getContent', id),
  createLocalProfile: (name: string, content: string): Promise<ProfileItem> =>
    ipcRenderer.invoke('profiles:createLocal', name, content),
  saveProfileContent: (id: string, content: string, name?: string): Promise<ProfileItem> =>
    ipcRenderer.invoke('profiles:saveContent', id, content, name),
  addRemoteProfile: (name: string, url: string): Promise<ProfileItem> =>
    ipcRenderer.invoke('profiles:addRemote', name, url),
  updateRemoteProfile: (id: string): Promise<ProfileItem> =>
    ipcRenderer.invoke('profiles:updateRemote', id),
  deleteProfile: (id: string): Promise<ProfileItem[]> => ipcRenderer.invoke('profiles:delete', id),
  activateProfile: (id: string): Promise<ProfileItem> => ipcRenderer.invoke('profiles:activate', id),

  onStatus: (cb: (status: CoreStatus) => void) => {
    const listener = (_: Electron.IpcRendererEvent, data: CoreStatus) => cb(data);
    ipcRenderer.on('event:status', listener);
    return () => ipcRenderer.removeListener('event:status', listener);
  },
  onTraffic: (cb: (point: TrafficPoint) => void) => {
    const listener = (_: Electron.IpcRendererEvent, data: TrafficPoint) => cb(data);
    ipcRenderer.on('event:traffic', listener);
    return () => ipcRenderer.removeListener('event:traffic', listener);
  },
  onLog: (cb: (entry: LogEntry) => void) => {
    const listener = (_: Electron.IpcRendererEvent, data: LogEntry) => cb(data);
    ipcRenderer.on('event:log', listener);
    return () => ipcRenderer.removeListener('event:log', listener);
  },
  onConnections: (cb: (snapshot: ConnectionsSnapshot) => void) => {
    const listener = (_: Electron.IpcRendererEvent, data: ConnectionsSnapshot) => cb(data);
    ipcRenderer.on('event:connections', listener);
    return () => ipcRenderer.removeListener('event:connections', listener);
  },
};

contextBridge.exposeInMainWorld('api', api);

export type ElectronApi = typeof api;
