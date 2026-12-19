<?php

namespace App\Policies;

use App\Models\User;
use App\Models\VocabularyEntry;

class VocabularyEntryPolicy
{
    public function view(User $user, VocabularyEntry $entry): bool
    {
        return (int) $user->id === (int) $entry->user_id;
    }

    public function update(User $user, VocabularyEntry $entry): bool
    {
        return (int) $user->id === (int) $entry->user_id;
    }

    public function delete(User $user, VocabularyEntry $entry): bool
    {
        return (int) $user->id === (int) $entry->user_id;
    }
}
