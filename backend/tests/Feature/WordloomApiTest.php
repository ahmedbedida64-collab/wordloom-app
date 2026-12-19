<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class WordloomApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_health_endpoint_returns_ok(): void
    {
        $this->getJson('/api/v1/health')
            ->assertOk()
            ->assertJson(['ok' => true]);
    }

    public function test_sanctum_register_login_me_and_logout(): void
    {
        $register = $this->postJson('/api/v1/auth/register', [
            'name' => 'Ahmed',
            'email' => 'ahmed@example.com',
            'password' => 'secret-password-123',
            'deviceName' => 'macbook-desktop',
        ]);

        $register->assertCreated()
            ->assertJsonPath('user.email', 'ahmed@example.com')
            ->assertJsonStructure(['user' => ['id', 'name', 'email'], 'token']);

        $token = $register->json('token');

        $this->withToken($token)
            ->getJson('/api/v1/auth/me')
            ->assertOk()
            ->assertJsonPath('user.email', 'ahmed@example.com');

        $this->withToken($token)
            ->postJson('/api/v1/auth/logout')
            ->assertOk()
            ->assertJson(['ok' => true]);
    }

    public function test_unauthenticated_requests_are_rejected_and_users_are_isolated(): void
    {
        $this->getJson('/api/v1/sync/pull')->assertUnauthorized();

        $userA = User::factory()->create();
        $userB = User::factory()->create();

        $this->actingAs($userA, 'sanctum')
            ->postJson('/api/v1/sync/push', [
                'mutations' => [
                    [
                        'id' => 'mut-a-1',
                        'entityType' => 'book_progress',
                        'entityId' => 'secret-book-a',
                        'operation' => 'upsert',
                        'payload' => [
                            'bookId' => 'secret-book-a',
                            'progress' => 65,
                            'lastPage' => 12,
                            'isFavorite' => true,
                            'inHistory' => true,
                        ],
                        'updatedAt' => '2026-12-19T20:00:00Z',
                    ],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('ackedIds.0', 'mut-a-1');

        // User B must not see User A's book progress in pull or direct lookup
        $this->actingAs($userB, 'sanctum')
            ->getJson('/api/v1/sync/pull')
            ->assertOk()
            ->assertJsonCount(0, 'bookProgress');

        $this->actingAs($userA, 'sanctum')
            ->getJson('/api/v1/books/secret-book-a/progress')
            ->assertOk()
            ->assertJsonPath('bookId', 'secret-book-a')
            ->assertJsonPath('progress', 65);

        $this->actingAs($userB, 'sanctum')
            ->getJson('/api/v1/books/secret-book-a/progress')
            ->assertNotFound();
    }

    public function test_register_normalizes_email_case_before_uniqueness_check(): void
    {
        $this->postJson('/api/v1/auth/register', [
            'name' => 'Alice',
            'email' => 'Alice@Example.com',
            'password' => 'secret-password-123',
        ])->assertCreated()
            ->assertJsonPath('user.email', 'alice@example.com');

        $this->postJson('/api/v1/auth/register', [
            'name' => 'Alice Dup',
            'email' => 'ALICE@example.com',
            'password' => 'secret-password-123',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['email']);
    }

    public function test_invalid_sync_cursor_and_empty_json_objects(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user, 'sanctum')
            ->getJson('/api/v1/sync/pull?since=not-a-date')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['since']);

        $exportRaw = $this->actingAs($user, 'sanctum')
            ->getJson('/api/v1/export')
            ->assertOk()
            ->getContent();
        $this->assertStringContainsString('"bookProgress":{}', $exportRaw);
        $this->assertStringContainsString('"vocabulary":{}', $exportRaw);

        $batchRaw = $this->postJson('/api/v1/translate-batch', [
            'words' => ['   '],
            'targetLang' => 'en',
        ])->assertOk()
            ->assertJsonPath('targetLang', 'en')
            ->getContent();
        $this->assertStringContainsString('"translations":{}', $batchRaw);
    }

    public function test_same_timestamp_tie_breaking_and_delete_tombstones(): void
    {
        $user = User::factory()->create();
        $ts = '2026-12-19T22:00:00Z';

        $this->actingAs($user, 'sanctum')
            ->postJson('/api/v1/sync/push', [
                'mutations' => [
                    [
                        'id' => 'tie-b1',
                        'entityType' => 'book_progress',
                        'entityId' => 'tie-book',
                        'operation' => 'upsert',
                        'payload' => ['bookId' => 'tie-book', 'progress' => 30, 'lastPage' => 6, 'isFavorite' => true, 'inHistory' => true],
                        'updatedAt' => $ts,
                    ],
                    [
                        'id' => 'tie-b2',
                        'entityType' => 'book_progress',
                        'entityId' => 'tie-book',
                        'operation' => 'upsert',
                        'payload' => ['bookId' => 'tie-book', 'progress' => 55, 'lastPage' => 11, 'isFavorite' => false, 'inHistory' => true],
                        'updatedAt' => $ts,
                    ],
                    [
                        'id' => 'tie-v1',
                        'entityType' => 'vocabulary',
                        'entityId' => 'vivid',
                        'operation' => 'upsert',
                        'payload' => ['wordKey' => 'vivid', 'displayWord' => 'vivid', 'meaning' => 'حي', 'translationsByLang' => ['ar' => 'حي'], 'srsState' => ['reviewCount' => 5], 'isSaved' => true],
                        'updatedAt' => $ts,
                    ],
                    [
                        'id' => 'tie-v2',
                        'entityType' => 'vocabulary',
                        'entityId' => 'vivid',
                        'operation' => 'upsert',
                        'payload' => ['wordKey' => 'vivid', 'displayWord' => 'vivid', 'meaning' => 'vif', 'translationsByLang' => ['fr' => 'vif'], 'srsState' => ['reviewCount' => 2], 'isSaved' => true],
                        'updatedAt' => $ts,
                    ],
                ],
            ])->assertOk();

        $this->actingAs($user, 'sanctum')
            ->getJson('/api/v1/sync/pull')
            ->assertOk()
            ->assertJsonPath('bookProgress.0.progress', 55)
            ->assertJsonPath('bookProgress.0.isFavorite', true)
            ->assertJsonPath('vocabulary.0.srsState.reviewCount', 5)
            ->assertJsonPath('vocabulary.0.translationsByLang.ar', 'حي')
            ->assertJsonPath('vocabulary.0.translationsByLang.fr', 'vif');

        // Tombstone deletion preserves deletedAt and clears isSaved
        $this->actingAs($user, 'sanctum')
            ->postJson('/api/v1/sync/push', [
                'mutations' => [
                    [
                        'id' => 'del-v1',
                        'entityType' => 'vocabulary',
                        'entityId' => 'vivid',
                        'operation' => 'delete',
                        'payload' => ['wordKey' => 'vivid'],
                        'updatedAt' => '2026-12-19T22:05:00Z',
                    ],
                ],
            ])->assertOk();

        $pull = $this->actingAs($user, 'sanctum')->getJson('/api/v1/sync/pull');
        $pull->assertOk()
            ->assertJsonPath('vocabulary.0.isSaved', false);
        $this->assertNotNull($pull->json('vocabulary.0.deletedAt'));
    }

    public function test_sync_push_is_idempotent_and_merges_two_devices(): void
    {
        $user = User::factory()->create();

        $payload = [
            'mutations' => [
                [
                    'id' => 'mut-dev1-1',
                    'entityType' => 'settings',
                    'entityId' => 'default',
                    'operation' => 'upsert',
                    'payload' => [
                        'motherLanguage' => 'fr',
                        'learnerLevel' => 'B1',
                        'readerVoice' => 'marcus-male-human',
                        'readerEmotion' => 'tender',
                        'graphicsMode' => 'off',
                    ],
                    'updatedAt' => '2026-12-19T20:10:00Z',
                ],
                [
                    'id' => 'mut-dev1-2',
                    'entityType' => 'vocabulary',
                    'entityId' => 'serene',
                    'operation' => 'upsert',
                    'payload' => [
                        'wordKey' => 'serene',
                        'displayWord' => 'serene',
                        'meaning' => 'هادئ',
                        'translationsByLang' => ['ar' => 'هادئ'],
                        'srsState' => ['reviewCount' => 2],
                        'isSaved' => true,
                    ],
                    'updatedAt' => '2026-12-19T20:10:00Z',
                ],
                [
                    'id' => 'mut-dev1-3',
                    'entityType' => 'metrics',
                    'entityId' => 'default',
                    'operation' => 'upsert',
                    'payload' => [
                        'words' => 1000,
                        'minutes' => 30,
                        'pages' => 12,
                        'lookups' => 15,
                        'streak' => 3,
                        'lastDay' => '2026-12-19',
                    ],
                    'updatedAt' => '2026-12-19T20:10:00Z',
                ],
            ],
        ];

        // First push + duplicate retry
        $this->actingAs($user, 'sanctum')
            ->postJson('/api/v1/sync/push', $payload)
            ->assertOk()
            ->assertJsonCount(3, 'ackedIds');

        $this->actingAs($user, 'sanctum')
            ->postJson('/api/v1/sync/push', $payload)
            ->assertOk()
            ->assertJsonCount(3, 'ackedIds');

        // Second device pushes newer vocabulary translation + lower words count (monotonic max keeps 1000)
        $this->actingAs($user, 'sanctum')
            ->postJson('/api/v1/sync/push', [
                'mutations' => [
                    [
                        'id' => 'mut-dev2-1',
                        'entityType' => 'vocabulary',
                        'entityId' => 'serene',
                        'operation' => 'upsert',
                        'payload' => [
                            'wordKey' => 'serene',
                            'displayWord' => 'serene',
                            'meaning' => 'serein',
                            'translationsByLang' => ['fr' => 'serein'],
                            'srsState' => ['reviewCount' => 3],
                            'isSaved' => true,
                        ],
                        'updatedAt' => '2026-12-19T20:15:00Z',
                    ],
                    [
                        'id' => 'mut-dev2-2',
                        'entityType' => 'metrics',
                        'entityId' => 'default',
                        'operation' => 'upsert',
                        'payload' => [
                            'words' => 400,
                            'minutes' => 45,
                            'pages' => 10,
                            'lookups' => 20,
                            'streak' => 4,
                            'lastDay' => '2026-12-19',
                        ],
                        'updatedAt' => '2026-12-19T20:15:00Z',
                    ],
                ],
            ])
            ->assertOk();

        $pull = $this->actingAs($user, 'sanctum')->getJson('/api/v1/sync/pull');
        $pull->assertOk()
            ->assertJsonPath('settings.motherLanguage', 'fr')
            ->assertJsonPath('vocabulary.0.translationsByLang.ar', 'هادئ')
            ->assertJsonPath('vocabulary.0.translationsByLang.fr', 'serein')
            ->assertJsonPath('metrics.words', 1000)
            ->assertJsonPath('metrics.minutes', 45)
            ->assertJsonPath('metrics.streak', 4);
    }

    public function test_export_and_import_backup_restore(): void
    {
        $user = User::factory()->create();

        $snapshot = [
            'schemaVersion' => 2,
            'settings' => [
                'motherLanguage' => 'es',
                'learnerLevel' => 'C1',
                'readerVoice' => 'clara-female-human',
                'readerEmotion' => 'tender',
                'graphicsMode' => 'on',
            ],
            'bookProgress' => [
                'book-restore-1' => [
                    'bookId' => 'book-restore-1',
                    'progress' => 90,
                    'lastPage' => 20,
                    'isFavorite' => true,
                    'inHistory' => true,
                ],
            ],
            'vocabulary' => [],
            'metrics' => [
                'words' => 2500,
                'minutes' => 90,
                'pages' => 40,
                'lookups' => 50,
                'streak' => 7,
                'lastDay' => '2026-12-19',
            ],
        ];

        $this->actingAs($user, 'sanctum')
            ->postJson('/api/v1/import', ['snapshot' => $snapshot, 'mode' => 'replace'])
            ->assertOk()
            ->assertJson(['ok' => true]);

        $this->actingAs($user, 'sanctum')
            ->getJson('/api/v1/export')
            ->assertOk()
            ->assertJsonPath('schemaVersion', 2)
            ->assertJsonPath('settings.motherLanguage', 'es')
            ->assertJsonPath('bookProgress.book-restore-1.progress', 90)
            ->assertJsonPath('metrics.words', 2500);
    }

    public function test_translate_endpoints_use_server_configuration(): void
    {
        config()->set('services.translation.endpoint', 'https://translator.internal/translate');
        config()->set('services.translation.key', 'server-secret-key');

        Http::fake([
            'https://translator.internal/translate' => Http::response([
                'translatedText' => 'مرحبا',
                'definition' => 'a greeting',
                'ipa' => '/həˈloʊ/',
                'pos' => 'interjection',
            ], 200),
        ]);

        $this->postJson('/api/v1/translate', [
            'text' => 'hello',
            'targetLang' => 'ar',
        ])
            ->assertOk()
            ->assertJsonPath('translation', 'مرحبا')
            ->assertJsonPath('targetLang', 'ar');

        $this->postJson('/api/v1/translate-batch', [
            'words' => ['hello'],
            'targetLang' => 'ar',
        ])
            ->assertOk()
            ->assertJsonPath('translations.hello.translation', 'مرحبا');
    }
}
