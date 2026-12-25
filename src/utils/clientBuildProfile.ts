export interface ClientBuildProfile {
  base: string;
  outDir: string;
}

export function resolveClientBuildProfile(mode: string, webBasePath?: string): ClientBuildProfile {
  if (mode === 'capacitor') {
    return { base: '/', outDir: 'dist-capacitor' };
  }

  if (mode === 'tauri') {
    return { base: './', outDir: 'dist-tauri' };
  }

  return { base: webBasePath || '/', outDir: 'dist' };
}
