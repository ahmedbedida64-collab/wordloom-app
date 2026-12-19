<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('user_settings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('mother_language', 16)->default('ar');
            $table->string('learner_level', 8)->default('A1');
            $table->string('reader_voice', 64)->default('clara-female-human');
            $table->string('reader_emotion', 32)->default('tender');
            $table->string('graphics_mode', 8)->default('on');
            $table->timestampTz('client_updated_at')->nullable();
            $table->timestampsTz();
        });

        Schema::create('book_progress', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('book_id', 180);
            $table->unsignedSmallInteger('progress')->default(0);
            $table->unsignedInteger('last_page')->default(0);
            $table->boolean('is_favorite')->default(false);
            $table->boolean('in_history')->default(false);
            $table->timestampTz('client_updated_at')->nullable();
            $table->timestampTz('deleted_at')->nullable();
            $table->timestampsTz();

            $table->unique(['user_id', 'book_id']);
            $table->index(['user_id', 'updated_at']);
        });

        Schema::create('vocabulary_entries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('word_key', 180);
            $table->string('display_word', 180);
            $table->text('meaning')->default('');
            $table->text('definition')->default('');
            $table->string('pos', 64)->default('');
            $table->string('ipa', 128)->default('');
            $table->json('translations_by_lang')->nullable();
            $table->json('srs_state')->nullable();
            $table->boolean('is_saved')->default(false);
            $table->timestampTz('client_updated_at')->nullable();
            $table->timestampTz('deleted_at')->nullable();
            $table->timestampsTz();

            $table->unique(['user_id', 'word_key']);
            $table->index(['user_id', 'updated_at']);
        });

        Schema::create('reading_metrics', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('words')->default(0);
            $table->unsignedInteger('minutes')->default(0);
            $table->unsignedInteger('pages')->default(0);
            $table->unsignedInteger('lookups')->default(0);
            $table->unsignedInteger('streak')->default(0);
            $table->string('last_day', 32)->default('');
            $table->timestampTz('client_updated_at')->nullable();
            $table->timestampsTz();
        });

        Schema::create('sync_mutations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('client_mutation_id', 128);
            $table->string('entity_type', 32);
            $table->string('entity_id', 180);
            $table->timestampTz('processed_at');

            $table->unique(['user_id', 'client_mutation_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sync_mutations');
        Schema::dropIfExists('reading_metrics');
        Schema::dropIfExists('vocabulary_entries');
        Schema::dropIfExists('book_progress');
        Schema::dropIfExists('user_settings');
    }
};
