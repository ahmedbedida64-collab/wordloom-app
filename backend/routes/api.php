<?php

use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\SyncController;
use App\Http\Controllers\Api\V1\TranslateController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    Route::get('/health', fn () => response()->json(['ok' => true]));

    Route::prefix('auth')->group(function () {
        Route::post('/register', [AuthController::class, 'register'])->middleware('throttle:auth');
        Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:auth');

        Route::middleware('auth:sanctum')->group(function () {
            Route::post('/logout', [AuthController::class, 'logout']);
            Route::get('/me', [AuthController::class, 'me']);
        });
    });

    Route::middleware('auth:sanctum')->group(function () {
        Route::get('/sync/pull', [SyncController::class, 'pull']);
        Route::post('/sync/push', [SyncController::class, 'push']);
        Route::get('/books/{bookId}/progress', [SyncController::class, 'showBookProgress']);

        Route::get('/export', [SyncController::class, 'export']);
        Route::post('/import', [SyncController::class, 'import']);
    });

    Route::middleware('throttle:translate')->group(function () {
        Route::post('/translate', [TranslateController::class, 'translate']);
        Route::post('/translate-batch', [TranslateController::class, 'translateBatch']);
    });
});
