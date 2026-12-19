<?php

namespace App\Policies;

use App\Models\BookProgress;
use App\Models\User;

class BookProgressPolicy
{
    public function view(User $user, BookProgress $bookProgress): bool
    {
        return (int) $user->id === (int) $bookProgress->user_id;
    }

    public function update(User $user, BookProgress $bookProgress): bool
    {
        return (int) $user->id === (int) $bookProgress->user_id;
    }

    public function delete(User $user, BookProgress $bookProgress): bool
    {
        return (int) $user->id === (int) $bookProgress->user_id;
    }
}
