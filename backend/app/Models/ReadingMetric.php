<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ReadingMetric extends Model
{
    protected $fillable = [
        'user_id',
        'words',
        'minutes',
        'pages',
        'lookups',
        'streak',
        'last_day',
        'client_updated_at',
    ];

    protected function casts(): array
    {
        return [
            'words' => 'integer',
            'minutes' => 'integer',
            'pages' => 'integer',
            'lookups' => 'integer',
            'streak' => 'integer',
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
            'words' => $this->words,
            'minutes' => $this->minutes,
            'pages' => $this->pages,
            'lookups' => $this->lookups,
            'streak' => $this->streak,
            'lastDay' => $this->last_day,
            'updatedAt' => ($this->client_updated_at ?? $this->updated_at)?->toIso8601String(),
        ];
    }
}
