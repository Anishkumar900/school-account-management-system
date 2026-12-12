import { useEffect, useState } from 'react';

/**
 * Tiny router (no extra package needed). Every page has its own address, e.g. /students or /fees,
 * so refreshing the browser keeps you on the same page and Back / Forward buttons work.
 */
const listeners = new Set();

export function navigate(to, { replace = false } = {}) {
  if (to === window.location.pathname + window.location.search) return;
  window.history[replace ? 'replaceState' : 'pushState'](null, '', to);
  listeners.forEach((f) => f());
}

export function useLocation() {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    listeners.add(f);
    window.addEventListener('popstate', f);
    return () => { listeners.delete(f); window.removeEventListener('popstate', f); };
  }, []);
  return { pathname: window.location.pathname, search: window.location.search };
}

/** prefix is '/schools/12' while a superadmin is looking at school 12, so a refresh keeps the same school and page. */
export const pagePath = (page, q, prefix = '') => prefix + '/' + page.toLowerCase() + (q ? '?q=' + encodeURIComponent(q) : '');
