export type ProxyMode = 'rule' | 'global' | 'direct';
export type ThemePreference = 'system' | 'light' | 'dark';
export type LogLevel = 'debug' | 'info' | 'warning' | 'error' | 'silent';
export type TunStack = 'mixed' | 'system' | 'gvisor';

export interface ProfileItem {
  id: string;
  name: string;
  type: 'local' | 'remote';
  url?: string;
  updatedAt: number;
  fileName: string;
  bytes: number;
}

export interface AppSettings {
  corePath: string;
  mixedPort: number;
  controllerPort: number;
  secret: string;
  allowLan: boolean;
  logLevel: LogLevel;
  mode: ProxyMode;
  theme: ThemePreference;
  testUrl: string;
  activeProfileId: string | null;
  autoStartCore: boolean;
  systemProxyEnabled: boolean;
  tunEnabled: boolean;
  tunStack: TunStack;
  tunStrictRoute: boolean;
  minimizeToTray: boolean;
}

export interface AppConfig {
  settings: AppSettings;
  profiles: ProfileItem[];
}

export interface CoreStatus {
  running: boolean;
  starting: boolean;
  pid: number | null;
  corePath: string;
  coreExists: boolean;
  version: string | null;
  systemProxy: boolean;
  tunEnabled: boolean;
  isAdmin: boolean;
  mode: ProxyMode;
  error: string | null;
  startedAt: number | null;
}

export interface ProxyNode {
  name: string;
  type: string;
  now?: string;
  all?: string[];
  udp?: boolean;
  alive?: boolean;
  history: Array<{ time: string; delay: number }>;
}

export interface ProxiesResponse {
  proxies: Record<string, ProxyNode>;
}

export interface TrafficPoint {
  up: number;
  down: number;
  time: number;
}

export interface LogEntry {
  type: string;
  payload: string;
  time: number;
}

export interface ConnectionMetadata {
  network: string;
  type: string;
  sourceIP: string;
  destinationIP: string;
  sourcePort: string;
  destinationPort: string;
  host: string;
  processPath?: string;
}

export interface ConnectionItem {
  id: string;
  metadata: ConnectionMetadata;
  upload: number;
  download: number;
  start: string;
  chains: string[];
  rule: string;
  rulePayload: string;
}

export interface ConnectionsSnapshot {
  downloadTotal: number;
  uploadTotal: number;
  connections: ConnectionItem[];
}

export type NavTab = 'overview' | 'proxies' | 'profiles' | 'logs' | 'settings';
