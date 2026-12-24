/** Resolve a public asset path under Vite's configured base URL. */
export function publicPath(path: string): string {
  const baseUrl = import.meta.env?.BASE_URL || '/';
  return `${baseUrl}${path.replace(/^\/+/, '')}`;
}
