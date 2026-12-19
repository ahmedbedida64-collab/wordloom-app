<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SyncMutation extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'user_id',
        'client_mutation_id',
        'entity_type',
        'entity_id',
        'processed_at',
    ];

    protected function casts(): array
    {
        return [
            'processed_at' => 'datetime',
        ];
    }
}
