<?php

use App\Http\Controllers\AnalysisController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\DraftController;
use App\Http\Controllers\GameFlowController;
use App\Http\Controllers\HeroSyncController;
use App\Http\Controllers\InGameController;
use App\Http\Controllers\LogoController;
use App\Http\Controllers\MatchInfoController;
use App\Http\Controllers\MatchResultController;
use App\Http\Controllers\OverlayController;
use App\Http\Controllers\OverlayStateController;
use App\Http\Controllers\PanelController;
use App\Http\Controllers\SceneAudioController;
use App\Http\Controllers\StudioEventController;
use App\Http\Controllers\StudioMatchController;
use App\Http\Controllers\StudioTeamController;
use App\Http\Middleware\HandleInertiaRequests;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\Support\Facades\Route;
use Illuminate\View\Middleware\ShareErrorsFromSession;

Route::middleware('guest')->group(function (): void {
    Route::get('/login', [AuthController::class, 'create'])->name('login');
    Route::post('/login', [AuthController::class, 'store'])->name('login.store');
});

/* Public OBS Browser Source Overlay Routes */
Route::get('/overlay/draft/{match?}', [OverlayController::class, 'draft'])->name('overlay.draft');
Route::get('/overlay/analysis/{match?}', [OverlayController::class, 'analysis'])->name('overlay.analysis');
Route::get('/overlay/ingame/{match?}', [OverlayController::class, 'inGame'])->name('overlay.ingame');
Route::get('/overlay/victory/{match?}', [OverlayController::class, 'victory'])->name('overlay.victory');
Route::get('/overlay/{match?}', [OverlayController::class, 'master'])->name('overlay.master');

Route::get('/matches/{match}/state', [OverlayStateController::class, 'show'])
    ->name('matches.state')
    ->withoutMiddleware([
        EncryptCookies::class,
        AddQueuedCookiesToResponse::class,
        StartSession::class,
        ShareErrorsFromSession::class,
        PreventRequestForgery::class,
        HandleInertiaRequests::class,
    ]);

/* Authenticated Operator Studio & Live Control Routes */
Route::middleware('auth')->group(function (): void {
    Route::post('/logout', [AuthController::class, 'destroy'])->name('logout');

    Route::get('/', [PanelController::class, 'show'])->name('home');
    Route::get('/panel/{match?}', [PanelController::class, 'show'])->name('panel.show');

    Route::post('/studio/events', [StudioEventController::class, 'store'])->name('studio.events.store');
    Route::post('/studio/events/{event}', [StudioEventController::class, 'update'])->name('studio.events.update');
    Route::post('/studio/events/{event}/activate', [StudioEventController::class, 'activate'])->name('studio.events.activate');
    Route::delete('/studio/events/{event}/stats', [StudioEventController::class, 'resetStats'])->name('studio.events.stats.reset');
    Route::delete('/studio/events/{event}', [StudioEventController::class, 'destroy'])->name('studio.events.destroy');

    Route::get('/studio/teams/import-template', [StudioTeamController::class, 'importTemplate'])->name('studio.teams.import_template');
    Route::post('/studio/events/{event}/teams/import', [StudioTeamController::class, 'import'])->name('studio.teams.import');
    Route::post('/studio/events/{event}/teams', [StudioTeamController::class, 'store'])->name('studio.teams.store');
    Route::post('/studio/teams/{team}', [StudioTeamController::class, 'update'])->name('studio.teams.update');
    Route::delete('/studio/teams/{team}', [StudioTeamController::class, 'destroy'])->name('studio.teams.destroy');

    Route::get('/studio/matches/import-template', [StudioMatchController::class, 'importTemplate'])->name('studio.matches.import_template');
    Route::post('/studio/events/{event}/matches/import', [StudioMatchController::class, 'import'])->name('studio.matches.import');
    Route::post('/studio/events/{event}/matches', [StudioMatchController::class, 'store'])->name('studio.matches.store');
    Route::post('/studio/events/{event}/bracket', [StudioMatchController::class, 'generateBracket'])->name('studio.bracket.generate');
    Route::delete('/studio/events/{event}/bracket', [StudioMatchController::class, 'clearBracket'])->name('studio.bracket.clear');
    Route::delete('/studio/events/{event}/matches', [StudioMatchController::class, 'reset'])->name('studio.matches.reset');
    Route::delete('/studio/events/{event}/teams', [StudioTeamController::class, 'reset'])->name('studio.teams.reset');
    Route::post('/studio/matches/{match}/activate', [StudioMatchController::class, 'activate'])->name('studio.matches.activate');
    Route::patch('/studio/matches/{match}/score', [StudioMatchController::class, 'updateScore'])->name('studio.matches.score');
    Route::delete('/studio/matches/{match}', [StudioMatchController::class, 'destroy'])->name('studio.matches.destroy');

    Route::post('/matches/{match}/draft/assign', [DraftController::class, 'assign'])->name('matches.draft.assign');
    Route::post('/matches/{match}/draft/action', [DraftController::class, 'action'])->name('matches.draft.action');
    Route::post('/matches/{match}/ingame', [InGameController::class, 'update'])->name('matches.ingame.update');
    Route::post('/matches/{match}/analysis', [AnalysisController::class, 'update'])->name('matches.analysis.update');
    Route::post('/matches/{match}/game', [GameFlowController::class, 'update'])->name('matches.game.update');
    Route::post('/matches/{match}/games/mlbb-result', [MatchResultController::class, 'store'])->name('matches.games.mlbb_result');
    Route::post('/matches/{match}/logos', [LogoController::class, 'store'])->name('matches.logos.store');
    Route::delete('/matches/{match}/logos/{slot}', [LogoController::class, 'destroy'])->name('matches.logos.destroy');
    Route::patch('/matches/{match}/info', [MatchInfoController::class, 'update'])->name('matches.info.update');

    Route::post('/heroes/sync', [HeroSyncController::class, 'store'])->name('heroes.sync');
    Route::post('/heroes/{hero}/artwork', [HeroSyncController::class, 'artwork'])->name('heroes.artwork');
    Route::post('/heroes/{hero}/voice', [HeroSyncController::class, 'voice'])->name('heroes.voice');

    Route::get('/studio/audio', [SceneAudioController::class, 'index'])->name('studio.audio.index');
    Route::post('/studio/audio/{slot}', [SceneAudioController::class, 'store'])->name('studio.audio.store');
    Route::delete('/studio/audio/{slot}', [SceneAudioController::class, 'destroy'])->name('studio.audio.destroy');
});
