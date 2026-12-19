<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UserSetting extends Model
{
    protected $fillable = [
        'user_id',
        'mother_language',
        'learner_level',
        'reader_voice',
        'reader_emotion',
        'graphics_mode',
        'client_updated_at',
    ];

    protected function casts(): array
    {
        return [
            'client_updated_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function toSyncArray(): array
    {
        return [
            'motherLanguage' => $this->mother_language,
            'learnerLevel' => $this->learner_level,
            'readerVoice' => $this->reader_voice,
            'readerEmotion' => $this->reader_emotion,
            'graphicsMode' => $this->graphics_mode,
            'updatedAt' => ($this->client_updated_at ?? $this->updated_at)?->toIso8601String(),
        ];
    }
}
