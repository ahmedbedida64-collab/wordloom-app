<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;

class TranslateController extends Controller
{
    private const ALLOWED_LANGS = ['ar', 'en', 'es', 'fr', 'de', 'it', 'pt', 'ja', 'ko', 'zh', 'tr', 'ru', 'hi'];

    public function translate(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'text' => ['required', 'string', 'max:420'],
            'targetLang' => ['nullable', 'string', 'max:10'],
            'includeDefinition' => ['nullable', 'boolean'],
        ]);

        $text = trim($validated['text']);
        $rawLang = strtolower(trim((string) ($validated['targetLang'] ?? 'ar')));
        $targetLang = in_array($rawLang, self::ALLOWED_LANGS, true) ? $rawLang : 'ar';

        $result = $this->translateWord($text, $targetLang);

        return response()->json([
            'text' => $text,
            'targetLang' => $targetLang,
            ...$result,
        ]);
    }

    public function translateBatch(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'words' => ['required', 'array', 'max:60'],
            'words.*' => ['nullable', 'string', 'max:120'],
            'targetLang' => ['nullable', 'string', 'max:10'],
            'includeDefinition' => ['nullable', 'boolean'],
        ]);

        $rawLang = strtolower(trim((string) ($validated['targetLang'] ?? 'ar')));
        $targetLang = in_array($rawLang, self::ALLOWED_LANGS, true) ? $rawLang : 'ar';

        $translations = [];
        foreach ($validated['words'] as $word) {
            if (! is_string($word)) {
                continue;
            }
            $key = strtolower(trim($word));
            if ($key === '' || isset($translations[$key])) {
                continue;
            }
            $translations[$key] = $this->translateWord($key, $targetLang);
        }

        return response()->json([
            'targetLang' => $targetLang,
            'translations' => (object) $translations,
        ]);
    }

    /**
     * Calls the configured server-side translation provider using server credentials only.
     *
     * @return array{translation: string, definition: string, ipa: string, pos: string, source: string}
     */
    private function translateWord(string $text, string $targetLang): array
    {
        $endpoint = config('services.translation.endpoint');
        $apiKey = config('services.translation.key');

        if (is_string($endpoint) && $endpoint !== '') {
            try {
                $response = Http::timeout(5)
                    ->when(is_string($apiKey) && $apiKey !== '', fn ($http) => $http->withToken($apiKey))
                    ->post($endpoint, [
                        'q' => $text,
                        'source' => 'en',
                        'target' => $targetLang,
                    ]);

                if ($response->successful()) {
                    $json = $response->json();
                    return [
                        'translation' => (string) ($json['translatedText'] ?? $json['translation'] ?? $text),
                        'definition' => (string) ($json['definition'] ?? ''),
                        'ipa' => (string) ($json['ipa'] ?? ''),
                        'pos' => (string) ($json['pos'] ?? ''),
                        'source' => (string) ($json['source'] ?? 'provider'),
                    ];
                }
            } catch (\Throwable) {
                // Fall back cleanly when external provider is unreachable
            }
        }

        return [
            'translation' => $text,
            'definition' => '',
            'ipa' => '',
            'pos' => '',
            'source' => 'none',
        ];
    }
}
