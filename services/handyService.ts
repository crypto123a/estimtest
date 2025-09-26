import fetch from 'node-fetch'; // Node.js fetch
import type { DeviceCommand } from '../types';

// ===== Handy API Config =====
export const HANDY_API_URL = 'https://www.handyfeeling.com/api/handy-rest/v3';
export const CONNECTION_KEY_STORAGE = 'synara_handy_connection_key';

// ===== Connection key =====
let connectionKey: string | null = 'nuB8ErwM'; // Replace with your valid key

// ===== Utility sleep =====
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// ===== Node.js local storage emulation (optional) =====
const saveKey = (key: string) => {
  connectionKey = key; // For Node.js, just keep it in memory
};

const loadKey = (): string | null => connectionKey;

// ===== Ensure connection key =====
const ensureConnectionKey = (): string => {
  if (!connectionKey) loadKey();
  if (!connectionKey) console.warn("⚠️ Handy connection key is not set.");
  return connectionKey || '';
};

// ===== Fetch wrapper (Node.js safe) =====
const fetchWithKey = async (endpoint: string, options: any = {}) => {
  const key = ensureConnectionKey();
  if (!key) return { ok: false, status: 401, message: "No connection key set" };

  // Determine method
  const method = options.method || (options.body ? 'POST' : 'GET');

  const headers: any = options.headers || {};
  headers['X-Connection-Key'] = key;
  if (options.body) headers['Content-Type'] = 'application/json';

  console.log(`[Handy API] ${method} ${endpoint}`);

  try {
    const response = await fetch(`${HANDY_API_URL}${endpoint}`, {
      ...options,
      method,
      headers,
    });

    if (!response.ok) {
      let errorText = response.statusText;
      try {
        const errorData = await response.json();
        errorText = errorData.title || errorData.message || errorText;
      } catch {}
      console.warn(`⚠️ Handy API Error (${response.status}): ${errorText}`);
      return { ok: false, status: response.status, message: errorText };
    }

    return response.json();
  } catch (err) {
    console.warn("⚠️ Fetch failed:", err);
    return { ok: false, error: String(err) };
  }
};

// ===== Public API =====
export const setConnectionKey = (key: string) => saveKey(key);
export const getConnectionKey = (): string | null => loadKey();

export const verifyConnection = async (key: string = 'nuB8ErwM') => {
  setConnectionKey(key);
  const data = await fetchWithKey('/connected');
  return (data?.connected === true) ? { ok: true } : { ok: false, ...data };
};

export const sendCommand = async (command: DeviceCommand) => {
  let { handyPattern, speed, stroke } = command;

  switch (handyPattern) {
    case 'hard_thrust': speed = 95; stroke = 90; break;
    case 'tease': speed = 30; stroke = 20; break;
    case 'pulse': speed = 85; stroke = 10; break;
    case 'slow_grind': speed = 20; stroke = 100; break;
    case 'edge': speed = 90; stroke = 70; break;
    case 'simple':
    default: break;
  }

  if (speed === undefined || stroke === undefined) {
    console.warn(`⚠️ Command missing speed/stroke for pattern '${handyPattern}'`);
    return { ok: false, message: "Missing speed/stroke" };
  }

  return fetchWithKey('/hamp/set', { method: 'POST', body: JSON.stringify({ v: speed, s: stroke }) });
};

export const stop = async () => {
  if (!connectionKey) return { ok: false, message: "No connection key" };
  const result = await fetchWithKey('/hamp/stop', { method: 'POST', body: '{}' });
  await sleep(50);
  return result;
};

export const playEdgeSignal = async () => {
  await sendCommand({ handyPattern: 'simple', speed: 100, stroke: 10 });
  await sleep(1200);
  return stop();
};

// ===== Debug helper =====
export const debugPing = async () => {
  const res = await fetch(`${HANDY_API_URL}/connected`, {
    headers: { 'X-Connection-Key': connectionKey! }
  });
  console.log(await res.json());
};

