<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('overlay_matches', function (Blueprint $table): void {
            $table->unsignedTinyInteger('bracket_round')->nullable()->after('label');
            $table->unsignedTinyInteger('bracket_position')->nullable()->after('bracket_round');
        });
    }

    public function down(): void
    {
        Schema::table('overlay_matches', function (Blueprint $table): void {
            $table->dropColumn(['bracket_round', 'bracket_position']);
        });
    }
};
