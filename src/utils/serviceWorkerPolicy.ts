export function shouldRegisterServiceWorker(mode: string): boolean {
  return mode === 'production';
}
