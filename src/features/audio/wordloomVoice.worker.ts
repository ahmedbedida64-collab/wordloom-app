import { KokoroTTS as SpeechModel } from 'kokoro-js';
import { env } from '@huggingface/transformers';
import type { VoicePresetId } from '../../voiceSettings';

const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const LOCAL_MODEL_PATH = `/models/${MODEL_ID}`;
const ORT_WASM_URL = new URL(
  '../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm',
  import.meta.url
).href;

interface WorkerRequest {
  id: number;
  type: 'load' | 'speak' | 'cancel';
  text?: string;
  voice?: VoicePresetId;
  speed?: number;
}

interface WorkerResponse {
  type: 'ready' | 'audio' | 'error' | 'progress';
  id?: number;
  audio?: ArrayBuffer;
  message?: string;
  progress?: number | null;
  file?: string;
  status?: string;
}

interface VoiceWorkerScope {
  location: Location;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
}

const workerScope = globalThis as unknown as VoiceWorkerScope;
let modelPromise: Promise<SpeechModel> | null = null;
let generationQueue = Promise.resolve();

function configureBundledVoiceModel(): void {
  env.allowLocalModels = true;
  env.allowRemoteModels = false;
  env.localModelPath = '/models/';
  env.backends.onnx.wasm!.wasmPaths = { wasm: ORT_WASM_URL };

  const browserFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const inputUrl = input instanceof Request ? input.url : String(input);
    const requestUrl = new URL(inputUrl, workerScope.location.href);
    if (requestUrl.origin === workerScope.location.origin) {
      return browserFetch(input, init);
    }

    const voiceAsset = requestUrl.pathname.match(
      /^\/onnx-community\/Kokoro-82M-v1\.0-ONNX\/resolve\/main\/voices\/(af_heart|am_michael)\.bin$/
    );
    if (requestUrl.origin === 'https://huggingface.co' && voiceAsset) {
      const localUrl = new URL(`${LOCAL_MODEL_PATH}/voices/${voiceAsset[1]}.bin`, workerScope.location.origin);
      return browserFetch(localUrl, init);
    }

    return Promise.reject(new Error('Wordloom Voice uses bundled model files; external model downloads are disabled.'));
  }) as typeof globalThis.fetch;
}

configureBundledVoiceModel();

function getModel(): Promise<SpeechModel> {
  if (!modelPromise) {
    modelPromise = SpeechModel.from_pretrained(MODEL_ID, {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: (info) => {
        const progressInfo = info as unknown as {
          progress?: number;
          file?: string;
          status?: string;
        };
        workerScope.postMessage({
          type: 'progress',
          progress: typeof progressInfo.progress === 'number' ? progressInfo.progress : null,
          file: progressInfo.file,
          status: progressInfo.status,
        });
      },
    }).catch((error: unknown) => {
      modelPromise = null;
      throw error;
    });
  }
  return modelPromise;
}

workerScope.onmessage = async ({ data }) => {
  if (data.type === 'cancel') return;
  try {
    const model = await getModel();
    if (data.type === 'load') {
      workerScope.postMessage({ type: 'ready', id: data.id });
      return;
    }

    const generation = generationQueue.then(async () => {
      const audio = await model.generate(data.text || '', {
        voice: data.voice || 'af_heart',
        speed: data.speed || 0.96,
      });
      const buffer = audio.toWav();
      workerScope.postMessage({ type: 'audio', id: data.id, audio: buffer }, [buffer]);
    });
    generationQueue = generation.then(
      () => undefined,
      () => undefined
    );
    await generation;
  } catch (error) {
    workerScope.postMessage({
      type: 'error',
      id: data.id,
      message: error instanceof Error ? error.message : 'Wordloom Voice could not generate speech.',
    });
  }
};
