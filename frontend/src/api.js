import { useCallback, useEffect, useState } from 'react';

let csrf;

export function clearToken() { csrf = undefined; }

export async function api(path, { method = 'GET', body, signal } = {}) {
  const headers = {};
  if (method !== 'GET') {
    csrf ||= api('/auth/csrf').catch(error => { clearToken(); throw error; });
    const { header, token } = await csrf;
    headers[header] = token;
  }
  const form = body instanceof FormData;
  if (body !== undefined && !form) headers['Content-Type'] = 'application/json';
  const response = await fetch('/api' + path, { method, headers, signal, cache: 'no-store',
    body: body === undefined || form ? body : JSON.stringify(body) });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) clearToken();
    const payload = await response.json().catch(() => ({}));
    throw Object.assign(new Error(payload.message || 'The request could not be completed.'), payload, { status: response.status });
  }
  const content = await response.text();
  return content ? JSON.parse(content) : undefined;
}

export function useData(path, { initial } = {}) {
  const [data, setData] = useState(initial);
  const [dataPath, setDataPath] = useState(path);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(Boolean(path) && initial == null);
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision(n => n + 1), []);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api(path, { signal: controller.signal }).then(value => {
      if (!controller.signal.aborted) {
        setDataPath(path);
        setData(value);
      }
    }).catch(problem => {
      if (!controller.signal.aborted) setError(problem.message);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [path, revision]);
  return { data: dataPath === path ? data : undefined, setData, error, loading, reload };
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function run(action) {
    setBusy(true);
    setError(null);
    try { return await action(); }
    catch (problem) { setError(problem); }
    finally { setBusy(false); }
  }
  return { busy, error, run };
}

export function readLocal(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

export function uuid() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
