export type AppRoute = 'site' | 'panel';

const ROUTE_CHANGE_EVENT = 'mektebli:routechange';

function normalizeBasePath(): string {
  const raw =
    typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : '/';
  const withLeading = raw.startsWith('/') ? raw : `/${raw}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

function extractRouteFromSegment(raw: string): AppRoute | null {
  const cleaned = raw.replace(/^#\/?/, '').replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!cleaned) return null;
  const parts = cleaned.split('/').filter(Boolean);
  const last = parts[parts.length - 1];
  if (last === 'sayt' || last === 'vitrin' || last === 'store') {
    return 'site';
  }
  if (
    last === 'panel' ||
    last === 'admin' ||
    last === 'kassa' ||
    last === 'giris' ||
    last === 'login'
  ) {
    return 'panel';
  }
  return null;
}

export function restoreRedirectedRouteIfNeeded(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    const redirected = url.searchParams.get('route');
    if (!redirected) return;
    const detected = extractRouteFromSegment(redirected);
    const base = normalizeBasePath();
    if (detected === 'site') {
      window.history.replaceState(null, '', `${base}sayt${url.hash || ''}`);
    } else if (detected === 'panel') {
      window.history.replaceState(null, '', `${base}panel${url.hash || ''}`);
    } else {
      url.searchParams.delete('route');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  } catch {
    // Ignore URL errors
  }
}

export function getCurrentAppRoute(): AppRoute {
  if (typeof window === 'undefined') return 'site';

  const hashRoute = extractRouteFromSegment(window.location.hash || '');
  if (hashRoute) return hashRoute;

  try {
    const params = new URLSearchParams(window.location.search);
    const queryRoute = extractRouteFromSegment(params.get('route') || '');
    if (queryRoute) return queryRoute;
  } catch {
    // Ignore query errors
  }

  const base = normalizeBasePath();
  const pathname = window.location.pathname || '/';
  const relativePath =
    base !== '/' && pathname.startsWith(base)
      ? pathname.slice(base.length)
      : pathname;
  const pathRoute = extractRouteFromSegment(relativePath);
  if (pathRoute) return pathRoute;

  return 'site';
}

export function getRouteHref(route: AppRoute): string {
  const base = normalizeBasePath();
  if (route === 'site') return `${base}sayt`;
  return `${base}panel`;
}

export function getShareableRouteUrl(route: AppRoute): string {
  const path = getRouteHref(route);
  if (typeof window === 'undefined') return path;
  return `${window.location.origin}${path}`;
}

export function getGitHubPagesRouteUrl(route: AppRoute): string {
  if (route === 'site') return 'https://meherremov.github.io/anbar/sayt';
  return 'https://meherremov.github.io/anbar/panel';
}

export function navigateAppRoute(route: AppRoute): void {
  if (typeof window === 'undefined') return;
  const targetHref = getRouteHref(route);
  try {
    window.history.pushState({ route }, '', targetHref);
  } catch {
    window.location.hash = route === 'site' ? '#/sayt' : '#/panel';
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
  window.dispatchEvent(new CustomEvent<AppRoute>(ROUTE_CHANGE_EVENT, { detail: route }));
}

export function subscribeAppRoute(onChange: (route: AppRoute) => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const sync = () => {
    onChange(getCurrentAppRoute());
  };

  window.addEventListener('popstate', sync);
  window.addEventListener('hashchange', sync);
  window.addEventListener(ROUTE_CHANGE_EVENT, sync);

  return () => {
    window.removeEventListener('popstate', sync);
    window.removeEventListener('hashchange', sync);
    window.removeEventListener(ROUTE_CHANGE_EVENT, sync);
  };
}
