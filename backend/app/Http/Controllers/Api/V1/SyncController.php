<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\BookProgress;
use App\Models\ReadingMetric;
use App\Models\SyncMutation;
use App\Models\User;
use App\Models\UserSetting;
use App\Models\VocabularyEntry;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class SyncController extends Controller
{
    public function pull(Request $request): JsonResponse
    {
        $user = $request->user();
        $validated = $request->validate([
            'since' => ['nullable', 'date'],
        ]);
        $sinceRaw = $validated['since'] ?? null;
        $since = is_string($sinceRaw) && $sinceRaw !== '' ? CarbonImmutable::parse($sinceRaw)->utc() : null;
        $cursor = CarbonImmutable::now('UTC')->toIso8601String();

        $settings = UserSetting::where('user_id', $user->id)
            ->when($since, fn ($q) => $q->where('updated_at', '>=', $since))
            ->first();

        $bookProgress = BookProgress::where('user_id', $user->id)
            ->when($since, fn ($q) => $q->where('updated_at', '>=', $since))
            ->get()
            ->map->toSyncArray()
            ->values();

        $vocabulary = VocabularyEntry::where('user_id', $user->id)
            ->when($since, fn ($q) => $q->where('updated_at', '>=', $since))
            ->get()
            ->map->toSyncArray()
            ->values();

        $metrics = ReadingMetric::where('user_id', $user->id)
            ->when($since, fn ($q) => $q->where('updated_at', '>=', $since))
            ->first();

        return response()->json([
            'syncCursor' => $cursor,
            'settings' => $settings?->toSyncArray(),
            'bookProgress' => (object) $bookProgress->all(),
            'vocabulary' => (object) $vocabulary->all(),
            'metrics' => $metrics?->toSyncArray(),
        ]);
    }

    public function push(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'mutations' => ['required', 'array', 'max:500'],
            'mutations.*.id' => ['required', 'string', 'max:128'],
            'mutations.*.entityType' => ['required', 'in:settings,book_progress,vocabulary,metrics'],
            'mutations.*.entityId' => ['required', 'string', 'max:180'],
            'mutations.*.operation' => ['required', 'in:upsert,delete'],
            'mutations.*.payload' => ['required', 'array'],
            'mutations.*.updatedAt' => ['required', 'date'],
        ]);

        $user = $request->user();
        $ackedIds = [];

        DB::transaction(function () use ($user, $validated, &$ackedIds) {
            foreach ($validated['mutations'] as $mutation) {
                $mutationId = $mutation['id'];

                $alreadyProcessed = SyncMutation::where('user_id', $user->id)
                    ->where('client_mutation_id', $mutationId)
                    ->exists();

                if ($alreadyProcessed) {
                    $ackedIds[] = $mutationId;
                    continue;
                }

                $updatedAt = CarbonImmutable::parse($mutation['updatedAt'])->utc();
                $payload = $mutation['payload'];

                match ($mutation['entityType']) {
                    'settings' => $this->applySettings($user, $payload, $updatedAt),
                    'book_progress' => $this->applyBookProgress($user, $mutation['entityId'], $payload, $updatedAt, $mutation['operation']),
                    'vocabulary' => $this->applyVocabulary($user, $mutation['entityId'], $payload, $updatedAt, $mutation['operation']),
                    'metrics' => $this->applyMetrics($user, $payload, $updatedAt),
                };

                SyncMutation::create([
                    'user_id' => $user->id,
                    'client_mutation_id' => $mutationId,
                    'entity_type' => $mutation['entityType'],
                    'entity_id' => $mutation['entityId'],
                    'processed_at' => CarbonImmutable::now('UTC'),
                ]);

                $ackedIds[] = $mutationId;
            }
        });

        return response()->json([
            'ackedIds' => $ackedIds,
            'serverTime' => CarbonImmutable::now('UTC')->toIso8601String(),
        ]);
    }

    public function export(Request $request): JsonResponse
    {
        $user = $request->user();

        $settings = UserSetting::where('user_id', $user->id)->first();
        $bookProgress = BookProgress::where('user_id', $user->id)
            ->get()
            ->mapWithKeys(fn (BookProgress $b) => [$b->book_id => $b->toSyncArray()]);
        $vocabulary = VocabularyEntry::where('user_id', $user->id)
            ->get()
            ->mapWithKeys(fn (VocabularyEntry $v) => [$v->word_key => $v->toSyncArray()]);
        $metrics = ReadingMetric::where('user_id', $user->id)->first();

        return response()->json([
            'schemaVersion' => 2,
            'exportedAt' => CarbonImmutable::now('UTC')->toIso8601String(),
            'source' => 'wordloom-server',
            'settings' => $settings?->toSyncArray() ?? [
                'motherLanguage' => 'ar',
                'learnerLevel' => 'A1',
                'readerVoice' => 'clara-female-human',
                'readerEmotion' => 'tender',
                'graphicsMode' => 'on',
                'updatedAt' => CarbonImmutable::now('UTC')->toIso8601String(),
            ],
            'bookProgress' => (object) $bookProgress->all(),
            'vocabulary' => (object) $vocabulary->all(),
            'metrics' => $metrics?->toSyncArray() ?? [
                'words' => 0,
                'minutes' => 0,
                'pages' => 0,
                'lookups' => 0,
                'streak' => 0,
                'lastDay' => '',
                'updatedAt' => CarbonImmutable::now('UTC')->toIso8601String(),
            ],
        ]);
    }

    public function import(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'mode' => ['nullable', 'in:merge,replace'],
            'snapshot' => ['required', 'array'],
            'snapshot.schemaVersion' => ['required', 'integer', 'in:2'],
            'snapshot.settings' => ['nullable', 'array'],
            'snapshot.bookProgress' => ['nullable', 'array'],
            'snapshot.vocabulary' => ['nullable', 'array'],
            'snapshot.metrics' => ['nullable', 'array'],
        ]);

        $user = $request->user();
        $mode = $validated['mode'] ?? 'merge';
        $snapshot = $validated['snapshot'];
        $now = CarbonImmutable::now('UTC');

        DB::transaction(function () use ($user, $mode, $snapshot, $now) {
            if ($mode === 'replace') {
                BookProgress::where('user_id', $user->id)->delete();
                VocabularyEntry::where('user_id', $user->id)->delete();
                UserSetting::where('user_id', $user->id)->delete();
                ReadingMetric::where('user_id', $user->id)->delete();
            }

            if (! empty($snapshot['settings'])) {
                $ts = isset($snapshot['settings']['updatedAt'])
                    ? CarbonImmutable::parse($snapshot['settings']['updatedAt'])->utc()
                    : $now;
                $this->applySettings($user, $snapshot['settings'], $ts);
            }

            if (! empty($snapshot['bookProgress'])) {
                foreach ($snapshot['bookProgress'] as $bookId => $entry) {
                    if (! is_array($entry)) {
                        continue;
                    }
                    $ts = isset($entry['updatedAt']) ? CarbonImmutable::parse($entry['updatedAt'])->utc() : $now;
                    $op = ! empty($entry['deletedAt']) ? 'delete' : 'upsert';
                    $this->applyBookProgress($user, (string) ($entry['bookId'] ?? $bookId), $entry, $ts, $op);
                }
            }

            if (! empty($snapshot['vocabulary'])) {
                foreach ($snapshot['vocabulary'] as $wordKey => $entry) {
                    if (! is_array($entry)) {
                        continue;
                    }
                    $ts = isset($entry['updatedAt']) ? CarbonImmutable::parse($entry['updatedAt'])->utc() : $now;
                    $op = ! empty($entry['deletedAt']) ? 'delete' : 'upsert';
                    $this->applyVocabulary($user, (string) ($entry['wordKey'] ?? $wordKey), $entry, $ts, $op);
                }
            }

            if (! empty($snapshot['metrics'])) {
                $ts = isset($snapshot['metrics']['updatedAt'])
                    ? CarbonImmutable::parse($snapshot['metrics']['updatedAt'])->utc()
                    : $now;
                $this->applyMetrics($user, $snapshot['metrics'], $ts);
            }
        });

        return response()->json([
            'ok' => true,
            'syncCursor' => CarbonImmutable::now('UTC')->toIso8601String(),
        ]);
    }

    public function showBookProgress(Request $request, string $bookId): JsonResponse
    {
        $record = BookProgress::where('book_id', $bookId)
            ->where('user_id', $request->user()->id)
            ->firstOrFail();

        $this->authorize('view', $record);

        return response()->json($record->toSyncArray());
    }

    private function applySettings(User $user, array $payload, CarbonImmutable $updatedAt): void
    {
        $existing = UserSetting::where('user_id', $user->id)->first();
        if ($existing && $existing->client_updated_at && $existing->client_updated_at->gt($updatedAt)) {
            return;
        }

        UserSetting::updateOrCreate(
            ['user_id' => $user->id],
            [
                'mother_language' => substr((string) ($payload['motherLanguage'] ?? 'ar'), 0, 16),
                'learner_level' => substr((string) ($payload['learnerLevel'] ?? 'A1'), 0, 8),
                'reader_voice' => substr((string) ($payload['readerVoice'] ?? 'clara-female-human'), 0, 64),
                'reader_emotion' => substr((string) ($payload['readerEmotion'] ?? 'tender'), 0, 32),
                'graphics_mode' => ($payload['graphicsMode'] ?? 'on') === 'off' ? 'off' : 'on',
                'client_updated_at' => $updatedAt,
            ]
        );
    }

    private function applyBookProgress(
        User $user,
        string $bookId,
        array $payload,
        CarbonImmutable $updatedAt,
        string $operation
    ): void {
        $existing = BookProgress::where('user_id', $user->id)
            ->where('book_id', $bookId)
            ->first();

        if ($existing && $existing->client_updated_at && $existing->client_updated_at->gt($updatedAt)) {
            return;
        }

        $isSameTimestamp = $existing && $existing->client_updated_at && $existing->client_updated_at->eq($updatedAt);

        $deletedAt = $operation === 'delete'
            ? (isset($payload['deletedAt']) ? CarbonImmutable::parse($payload['deletedAt'])->utc() : $updatedAt)
            : ($isSameTimestamp ? $existing->deleted_at : null);

        $progress = max(0, min(100, (int) ($payload['progress'] ?? 0)));
        $lastPage = max(0, (int) ($payload['lastPage'] ?? 0));
        $isFavorite = (bool) ($payload['isFavorite'] ?? false);
        $inHistory = (bool) ($payload['inHistory'] ?? false);

        if ($isSameTimestamp) {
            $progress = max($existing->progress, $progress);
            $lastPage = max($existing->last_page, $lastPage);
            $isFavorite = $existing->is_favorite || $isFavorite;
            $inHistory = $existing->in_history || $inHistory;
        }

        BookProgress::updateOrCreate(
            ['user_id' => $user->id, 'book_id' => substr($bookId, 0, 180)],
            [
                'progress' => $progress,
                'last_page' => $lastPage,
                'is_favorite' => $isFavorite,
                'in_history' => $inHistory,
                'client_updated_at' => $updatedAt,
                'deleted_at' => $deletedAt,
            ]
        );
    }

    private function applyVocabulary(
        User $user,
        string $wordKey,
        array $payload,
        CarbonImmutable $updatedAt,
        string $operation
    ): void {
        $existing = VocabularyEntry::where('user_id', $user->id)
            ->where('word_key', $wordKey)
            ->first();

        if ($existing && $existing->client_updated_at && $existing->client_updated_at->gt($updatedAt)) {
            return;
        }

        $incomingSrs = is_array($payload['srsState'] ?? null) ? $payload['srsState'] : [];
        $existingSrs = is_array($existing?->srs_state) ? $existing->srs_state : [];
        $incomingReviews = (int) ($incomingSrs['reviewCount'] ?? 0);
        $existingReviews = (int) ($existingSrs['reviewCount'] ?? 0);
        $isSameTimestamp = $existing && $existing->client_updated_at && $existing->client_updated_at->eq($updatedAt);
        $remoteWins = ! $isSameTimestamp || $incomingReviews >= $existingReviews;

        $mergedTranslations = $remoteWins
            ? array_merge(
                is_array($existing?->translations_by_lang) ? $existing->translations_by_lang : [],
                is_array($payload['translationsByLang'] ?? null) ? $payload['translationsByLang'] : []
            )
            : array_merge(
                is_array($payload['translationsByLang'] ?? null) ? $payload['translationsByLang'] : [],
                is_array($existing?->translations_by_lang) ? $existing->translations_by_lang : []
            );

        if (! $remoteWins) {
            $existing->update(['translations_by_lang' => $mergedTranslations]);
            return;
        }

        $deletedAt = $operation === 'delete'
            ? (isset($payload['deletedAt']) ? CarbonImmutable::parse($payload['deletedAt'])->utc() : $updatedAt)
            : null;

        VocabularyEntry::updateOrCreate(
            ['user_id' => $user->id, 'word_key' => substr($wordKey, 0, 180)],
            [
                'display_word' => substr((string) ($payload['displayWord'] ?? $existing?->display_word ?? $wordKey), 0, 180),
                'meaning' => (string) ($payload['meaning'] ?? $existing?->meaning ?? ''),
                'definition' => (string) ($payload['definition'] ?? $existing?->definition ?? ''),
                'pos' => substr((string) ($payload['pos'] ?? $existing?->pos ?? ''), 0, 64),
                'ipa' => substr((string) ($payload['ipa'] ?? $existing?->ipa ?? ''), 0, 128),
                'translations_by_lang' => $mergedTranslations,
                'srs_state' => $incomingSrs,
                'is_saved' => $operation === 'delete' ? false : (bool) ($payload['isSaved'] ?? false),
                'client_updated_at' => $updatedAt,
                'deleted_at' => $deletedAt,
            ]
        );
    }

    private function applyMetrics(User $user, array $payload, CarbonImmutable $updatedAt): void
    {
        $existing = ReadingMetric::where('user_id', $user->id)->first();

        $localDay = (string) ($existing?->last_day ?? '');
        $remoteDay = substr((string) ($payload['lastDay'] ?? ''), 0, 32);
        $latestDay = $remoteDay >= $localDay ? $remoteDay : $localDay;
        $streak = $remoteDay === $localDay
            ? max((int) ($existing?->streak ?? 0), (int) ($payload['streak'] ?? 0))
            : ($remoteDay > $localDay ? (int) ($payload['streak'] ?? 0) : (int) ($existing?->streak ?? 0));

        ReadingMetric::updateOrCreate(
            ['user_id' => $user->id],
            [
                'words' => max((int) ($existing?->words ?? 0), max(0, (int) ($payload['words'] ?? 0))),
                'minutes' => max((int) ($existing?->minutes ?? 0), max(0, (int) ($payload['minutes'] ?? 0))),
                'pages' => max((int) ($existing?->pages ?? 0), max(0, (int) ($payload['pages'] ?? 0))),
                'lookups' => max((int) ($existing?->lookups ?? 0), max(0, (int) ($payload['lookups'] ?? 0))),
                'streak' => max(0, $streak),
                'last_day' => $latestDay,
                'client_updated_at' => $updatedAt,
            ]
        );
    }
}
