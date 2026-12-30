export interface ChromeStorageArea {
  get(keys: string[] | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string[]): Promise<void>;
}

export interface ChromeStorageChange {
  newValue?: unknown;
  oldValue?: unknown;
}

type StorageChangeListener = (changes: Record<string, ChromeStorageChange>, areaName: string) => void;

export interface ChromeStorage {
  local: ChromeStorageArea;
  onChanged: {
    addListener(listener: StorageChangeListener): void;
  };
}

export interface ChromePermissions {
  request(permissions: { origins: string[] }): Promise<boolean>;
}

export interface ChromeAlarm {
  name: string;
}

type AlarmListener = (alarm: ChromeAlarm) => void;

export interface ChromeAlarms {
  create(name: string, alarmInfo: { periodInMinutes: number }): void;
  onAlarm: {
    addListener(listener: AlarmListener): void;
  };
}

export interface ChromeNotificationOptions {
  type: 'basic';
  iconUrl: string;
  title: string;
  message: string;
}

export interface ChromeNotifications {
  create(id: string, options: ChromeNotificationOptions): Promise<string>;
  clear(id: string): Promise<boolean>;
  onClicked: {
    addListener(listener: (notificationId: string) => void): void;
  };
}

export interface ChromeSidePanel {
  setPanelBehavior(behavior: { openPanelOnActionClick: boolean }): Promise<void>;
}

export interface ChromeRuntime {
  getURL(path: string): string;
  onInstalled: {
    addListener(listener: () => void): void;
  };
  onStartup: {
    addListener(listener: () => void): void;
  };
}

export interface ChromeTab {
  id?: number;
  url?: string;
}

export interface ChromeTabs {
  create(createProperties: { url: string }): Promise<unknown>;
  query(queryInfo: { active: boolean; currentWindow: boolean }): Promise<ChromeTab[]>;
  update(tabId: number, updateProperties: { url: string }): Promise<unknown>;
}

export interface ChromeScripting {
  executeScript(injection: { target: { tabId: number }; func: () => void }): Promise<unknown>;
}

export interface ChromeExtensionApis {
  storage: ChromeStorage;
  permissions: ChromePermissions;
  alarms: ChromeAlarms;
  notifications: ChromeNotifications;
  sidePanel: ChromeSidePanel;
  runtime: ChromeRuntime;
  tabs: ChromeTabs;
  scripting?: ChromeScripting;
}

export function getChromeApis(): ChromeExtensionApis | null {
  const candidate = (globalThis as { chrome?: ChromeExtensionApis }).chrome;
  return candidate?.storage?.local ? candidate : null;
}

export function isExtensionEnvironment(): boolean {
  return getChromeApis() !== null;
}

export async function requestTrueForgeHostPermission(baseUrl: string): Promise<boolean> {
  const apis = getChromeApis();
  if (!apis) return true;
  let origin: string;
  try {
    origin = new URL(baseUrl).origin;
  } catch {
    return false;
  }
  return apis.permissions.request({ origins: [`${origin}/*`] });
}

export async function openTrueForgeUrl(
  url: string,
  baseUrl: string,
  mode: 'reuse-or-new-tab' | 'only-if-open',
): Promise<boolean> {
  const apis = getChromeApis();
  if (!apis) return false;
  const [activeTab] = await apis.tabs.query({ active: true, currentWindow: true });
  if (activeTab?.id !== undefined && activeTab.url?.startsWith(baseUrl)) {
    await apis.tabs.update(activeTab.id, { url });
    return true;
  }
  if (mode === 'reuse-or-new-tab') {
    await apis.tabs.create({ url });
    return true;
  }
  return false;
}

export async function collapseTrueForgeSidebar(baseUrl: string): Promise<void> {
  const apis = getChromeApis();
  if (!apis?.scripting) return;
  const [activeTab] = await apis.tabs.query({ active: true, currentWindow: true });
  if (activeTab?.id === undefined || !activeTab.url?.startsWith(baseUrl)) return;
  try {
    await apis.scripting.executeScript({
      target: { tabId: activeTab.id },
      func: () => {
        const button = document.querySelector<HTMLButtonElement>('button[aria-label="Collapse sidebar"]');
        button?.click();
      },
    });
  } catch {
    // Ignore tabs where scripting is unavailable
  }
}
