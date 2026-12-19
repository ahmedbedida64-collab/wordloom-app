<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class VocabularyEntry extends Model
{
    protected $fillable = [
        'user_id',
        'word_key',
        'display_word',
        'meaning',
        'definition',
        'pos',
        'ipa',
        'translations_by_lang',
        'srs_state',
        'is_saved',
        'client_updated_at',
        'deleted_at',
    ];

    protected function casts(): array
    {
        return [
            'translations_by_lang' => 'array',
            'srs_state' => 'array',
            'is_saved' => 'boolean',
            'client_updated_at' => 'datetime',
            'deleted_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function toSyncArray(): array
    {
        return [
            'wordKey' => $this->word_key,
            'displayWord' => $this->display_word,
            'meaning' => $this->meaning,
            'definition' => $this->definition,
            'pos' => $this->pos,
            'ipa' => $this->ipa,
            'translationsByLang' => (object) ($this->translations_by_lang ?? []),
            'srsState' => (object) ($this->srs_state ?? []),
            'isSaved' => $this->is_saved,
            'updatedAt' => ($this->client_updated_at ?? $this->updated_at)?->toIso8601String(),
            'deletedAt' => $this->deleted_at?->toIso8601String(),
        ];
    }
}
