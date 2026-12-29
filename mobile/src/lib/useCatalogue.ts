import { useSyncExternalStore, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { baseline, readCorrections, catalogueAt, catalogueEndpoint } from './catalogue';
import { banffDate } from './trip';
const key = 'bb.corrections.1';
let manifest = baseline,
  day = banffDate(),
  value = catalogueAt(baseline, day),
  refreshing = false,
  next = 0;
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
export const currentCatalogue = () => {
  const now = banffDate();
  if (day !== now) {
    day = now;
    value = catalogueAt(manifest, day);
  }
  return value;
};
export function useCatalogue() {
  return useSyncExternalStore(subscribe, currentCatalogue, currentCatalogue);
}
function install(raw: string, cache = false) {
  const edit = readCorrections(raw, manifest, banffDate(), cache);
  if (edit === manifest) return false;
  manifest = edit;
  value = catalogueAt(edit, (day = banffDate()));
  listeners.forEach((cb) => cb());
  return true;
}
export function useCatalogueRefresh() {
  useEffect(() => {
    const refresh = async () => {
      if (day !== banffDate()) {
        currentCatalogue();
        listeners.forEach((cb) => cb());
      }
      if (refreshing || Date.now() < next) return;
      refreshing = true;
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), 8000);
      try {
        install((await AsyncStorage.getItem(key).catch(() => null)) || '', true);
        const response = await fetch(
          catalogueEndpoint + '?revisionWindow=' + Math.floor(Date.now() / 21600000),
          { signal: abort.signal, credentials: 'omit', cache: 'no-store' },
        );
        if (!response.ok || Number(response.headers.get('content-length')) > 64000) return;
        const raw = await response.text();
        if (install(raw)) await AsyncStorage.setItem(key, JSON.stringify(manifest));
      } catch {
        /* offline or rejected update. Keep the last validated withdrawals. */
      } finally {
        clearTimeout(timer);
        refreshing = false;
        next = Date.now() + 6 * 3600000;
      }
    };
    void refresh();
    const timer = setInterval(refresh, 60000);
    const listener = AppState.addEventListener('change', (s) => {
      if (s === 'active') void refresh();
    });
    return () => {
      clearInterval(timer);
      listener.remove();
    };
  }, []);
}
