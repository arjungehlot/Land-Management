// tiny hash router: #/dashboard, #/lands/new ...
import { useSyncExternalStore } from 'react';
const subs = new Set();
addEventListener('hashchange', () => subs.forEach((f) => f()));
export const route = () => (location.hash.replace(/^#\/?/, '') || 'dashboard');
export const go = (p) => { const h = '#/' + p; if (location.hash === h) subs.forEach((f) => f()); else location.hash = h; };
export const useRoute = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, route);
