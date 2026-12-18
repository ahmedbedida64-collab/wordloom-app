export interface VoiceLoadProgress {
  progress: number | null;
  file?: string;
  status?: string;
}

export type VoiceProgressHandler = (progress: VoiceLoadProgress) => void;

interface WorkerMessage {
  type: 'ready' | 'audio' | 'error' | 'progress';
  id?: number;
  audio?: ArrayBuffer;
  message?: string;
  progress?: number | null;
  file?: string;
  status?: string;
}

interface PendingRequest {
  resolve: (value: void | Blob) => void;
  reject: (reason: Error) => void;
  cleanup: () => void;
}

let voiceWorker: Worker | null = null;
let nextRequestId = 1;
let modelReady = false;
let modelLoadPromise: Promise<void> | null = null;
const pendingRequests = new Map<number, PendingRequest>();
const progressHandlers = new Set<VoiceProgressHandler>();

function getWorker(): Worker {
  if (voiceWorker) return voiceWorker;

  const worker = new Worker(new URL('./wordloomVoice.worker.ts', import.meta.url), { type: 'module' });
  voiceWorker = worker;

  worker.addEventListener('message', (event: MessageEvent<WorkerMessage>) => {
    const message = event.data;
    if (message.type === 'progress') {
      const progress = {
        progress: typeof message.progress === 'number' ? message.progress : null,
        file: message.file,
        status: message.status,
      };
      for (const handler of progressHandlers) handler(progress);
      return;
    }

    if (typeof message.id !== 'number') return;
    const pending = pendingRequests.get(message.id);
    if (!pending) return;
    pendingRequests.delete(message.id);
    pending.cleanup();

    if (message.type === 'error') {
      pending.reject(new Error(message.message || 'Wordloom Voice could not prepare local speech.'));
    } else if (message.type === 'audio' && message.audio) {
      pending.resolve(new Blob([message.audio], { type: 'audio/wav' }));
    } else {
      pending.resolve(undefined);
    }
  });

  const failWorker = () => {
    for (const pending of pendingRequests.values()) {
      pending.cleanup();
      pending.reject(new Error('The local voice worker stopped unexpectedly.'));
    }
    pendingRequests.clear();
    modelReady = false;
    modelLoadPromise = null;
    worker.terminate();
    if (voiceWorker === worker) voiceWorker = null;
  };
  worker.addEventListener('error', failWorker);
  worker.addEventListener('messageerror', failWorker);
  return worker;
}

function requestWorker(type: 'load' | 'speak', data: Record<string, unknown>, signal?: AbortSignal) {
  if (signal?.aborted) return Promise.reject(new DOMException('Voice request cancelled.', 'AbortError'));
  const worker = getWorker();
  const id = nextRequestId++;

  return new Promise<void | Blob>((resolve, reject) => {
    const onAbort = () => {
      pendingRequests.delete(id);
      worker.postMessage({ type: 'cancel', id });
      reject(new DOMException('Voice request cancelled.', 'AbortError'));
    };
    const cleanup = () => signal?.removeEventListener('abort', onAbort);
    pendingRequests.set(id, { resolve, reject, cleanup });
    signal?.addEventListener('abort', onAbort, { once: true });
    worker.postMessage({ id, type, ...data });
  });
}

export function loadWordloomVoiceModel(onProgress?: VoiceProgressHandler): Promise<void> {
  if (modelReady) return Promise.resolve();
  if (onProgress) progressHandlers.add(onProgress);
  if (!modelLoadPromise) {
    modelLoadPromise = requestWorker('load', {})
      .then(() => {
        modelReady = true;
      })
      .catch((error: unknown) => {
        modelLoadPromise = null;
        throw error;
      });
  }

  const promise = modelLoadPromise;
  return promise.finally(() => {
    if (onProgress) progressHandlers.delete(onProgress);
  });
}

export async function generateLocalSpeech(
  text: string,
  voicePresetId: string,
  speed: number,
  options: { signal?: AbortSignal; onProgress?: VoiceProgressHandler } = {}
): Promise<Blob> {
  const cleanText = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleanText) throw new Error('Add text before starting voice playback.');
  await loadWordloomVoiceModel(options.onProgress);
  if (options.signal?.aborted) {
    throw new DOMException('Voice request cancelled.', 'AbortError');
  }

  const result = await requestWorker(
    'speak',
    {
      text: cleanText,
      voice: voicePresetId,
      speed: Math.min(1.2, Math.max(0.7, speed)),
    },
    options.signal
  );
  if (!(result instanceof Blob)) throw new Error('Wordloom Voice returned no audio.');
  return result;
}

export function isWordloomVoiceReady(): boolean {
  return modelReady;
}
