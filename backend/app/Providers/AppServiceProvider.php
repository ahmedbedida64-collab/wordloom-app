<?php

namespace App\Providers;

use App\Models\BookProgress;
use App\Models\VocabularyEntry;
use App\Policies\BookProgressPolicy;
use App\Policies\VocabularyEntryPolicy;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Gate::policy(BookProgress::class, BookProgressPolicy::class);
        Gate::policy(VocabularyEntry::class, VocabularyEntryPolicy::class);

        RateLimiter::for('translate', function (Request $request) {
            return Limit::perMinute(60)->by($request->user()?->id ?: $request->ip());
        });

        RateLimiter::for('auth', function (Request $request) {
            return Limit::perMinute(20)->by($request->ip());
        });
    }
}
