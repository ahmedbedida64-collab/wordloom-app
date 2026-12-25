export function shouldRegisterServiceWorker(isProduction: boolean, mode: string): boolean {
  return isProduction && mode === 'production';
}
