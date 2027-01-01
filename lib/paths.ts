// Only ever redirect within this site.
export const safePath = (path: string | null | undefined, fallback = '/home') => (path && /^\/(?![/\\])/.test(path) ? path : fallback);
