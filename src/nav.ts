export type Route = 'play' | 'umpire';

export const UMPIRE_PATH = '/umpire';

export function routeFor(pathname: string): Route {
  return pathname.replace(/\/+$/, '').toLowerCase() === UMPIRE_PATH ? 'umpire' : 'play';
}

const ICON_BALL = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5v17M6 6.2c3.3 3.1 8.7 3.1 12 0M6 17.8c3.3-3.1 8.7-3.1 12 0"/></svg>`;
const ICON_SCREEN = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="12" rx="2.5"/><path d="M8.5 20h7M12 16.5V20M7.5 12.5l2.5-3 2.5 2 4-4.5"/></svg>`;

/** The Play | Third Umpire switch shared by the game header and the Review Room. Plain links: each page loads alone. */
export function navPill(active: Route, extraClass = ''): string {
  const item = (route: Route, href: string, icon: string, label: string) =>
    `<a class="nav-item${route === active ? ' active' : ''}" href="${href}"${route === active ? ' aria-current="page"' : ''}>${icon}<span>${label}</span></a>`;
  return `<nav class="nav-pill interactive ${extraClass}" aria-label="Switch view">${item('play', '/', ICON_BALL, 'Play')}${item('umpire', UMPIRE_PATH, ICON_SCREEN, 'Third Umpire')}</nav>`;
}
