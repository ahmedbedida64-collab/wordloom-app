<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class BookProgress extends Model
{
    protected $table = 'book_progress';

    protected $fillable = [
        'user_id',
        'book_id',
        'progress',
        'last_page',
        'is_favorite',
        'in_history',
        'client_updated_at',
        'deleted_at',
    ];

    protected function casts(): array
    {
        return [
            'progress' => 'integer',
            'last_page' => 'integer',
            'is_favorite' => 'boolean',
            'in_history' => 'boolean',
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
            'bookId' => $this->book_id,
            'progress' => $this->progress,
            'lastPage' => $this->last_page,
            'isFavorite' => $this->is_favorite,
            'inHistory' => $this->in_history,
            'updatedAt' => ($this->client_updated_at ?? $this->updated_at)?->toIso8601String(),
            'deletedAt' => $this->deleted_at?->toIso8601String(),
        ];
    }
}
