<?php

namespace App\Http\Controllers;

use App\Models\Hero;
use App\Models\OverlayMatch;
use App\Services\StudioStateService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Inertia\Inertia;
use Inertia\Response;

class PanelController extends Controller
{
    public function show(
        Request $request,
        ?OverlayMatch $match = null,
        ?StudioStateService $studio = null,
    ): Response {
        $studio ??= app(StudioStateService::class);
        $activeEvent = $studio->resolveActiveEvent($request, $match);
        $activeMatch = $match ?? $activeEvent->findActiveMatch() ?? $activeEvent->makePlaceholderMatch();

        $studioPayload = $studio->buildPayload($activeEvent, $activeMatch);

        $heroes = Hero::query()
            ->orderBy('name')
            ->get(['id', 'external_id', 'name', 'slug', 'role', 'secondary_role', 'lane', 'specialty', 'portrait_url', 'wallpaper_url', 'voice_pick_url', 'voice_ban_url', 'stats_payload']);

        return Inertia::render('Panel/Index', [
            'match' => $studioPayload['match'],
            'heroes' => $heroes,
            'allEventStats' => $studioPayload['allEventStats'],
            'draftSequence' => OverlayMatch::draftSequence(),
            'overlayUrls' => $studioPayload['overlayUrls'],
            'heroStats' => [
                'count' => $heroes->count(),
                'hasCacheFile' => Storage::disk('local')->exists('mlbb/heroes.json'),
            ],
            'studio' => [
                'events' => $studioPayload['events'],
                'activeEvent' => $studioPayload['activeEvent'],
                'teams' => $studioPayload['teams'],
                'matches' => $studioPayload['matches'],
                'eventGamesCount' => $studioPayload['eventGamesCount'],
                'eventPlayerStats' => $studioPayload['eventPlayerStats'],
            ],
        ]);
    }
}
