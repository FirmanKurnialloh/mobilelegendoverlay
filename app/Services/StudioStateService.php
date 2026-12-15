<?php

namespace App\Services;

use App\Models\OverlayMatch;
use App\Models\Team;
use App\Models\TournamentEvent;
use Illuminate\Http\Request;

class StudioStateService
{
    public function __construct(public MatchHistoryService $history) {}

    /**
     * Resolve the active tournament event for the current session or fallback to default.
     */
    public function resolveActiveEvent(?Request $request = null, ?OverlayMatch $explicitMatch = null): TournamentEvent
    {
        if ($explicitMatch !== null) {
            if ($explicitMatch->tournament_event_id !== null) {
                $event = TournamentEvent::query()->find($explicitMatch->tournament_event_id);
                if ($event !== null) {
                    if ($request !== null && $request->hasSession()) {
                        $request->session()->put('active_event_id', $event->id);
                    }

                    return $event;
                }
            }

            $defaultEvent = TournamentEvent::firstOrCreateDefault();
            $explicitMatch->tournament_event_id = $defaultEvent->id;
            $explicitMatch->saveQuietly();
            $defaultEvent->active_match_id = $explicitMatch->id;
            $defaultEvent->saveQuietly();

            return $defaultEvent;
        }

        $sessionEventId = ($request !== null && $request->hasSession())
            ? $request->session()->get('active_event_id')
            : null;

        if (is_numeric($sessionEventId)) {
            $event = TournamentEvent::query()->find((int) $sessionEventId);
            if ($event !== null) {
                return $event;
            }
        }

        return TournamentEvent::firstOrCreateDefault();
    }

    /**
     * Build the complete studio payload for the Inertia panel and Studio APIs.
     *
     * @return array<string, mixed>
     */
    public function buildPayload(
        TournamentEvent $activeEvent,
        ?OverlayMatch $activeMatch = null,
    ): array {
        $activeMatch ??= $activeEvent->findActiveMatch() ?? $activeEvent->makePlaceholderMatch();

        $events = TournamentEvent::query()
            ->withCount(['teams', 'matches'])
            ->orderByDesc('id')
            ->get()
            ->map(fn (TournamentEvent $evt): array => $evt->toStudioPayload())
            ->values()
            ->all();

        $activeEvent->loadCount(['teams', 'matches']);

        $teams = Team::query()
            ->where('tournament_event_id', $activeEvent->id)
            ->orderBy('name')
            ->get()
            ->map(fn (Team $team): array => $team->toStudioPayload())
            ->values()
            ->all();

        $matches = OverlayMatch::query()
            ->with(['blueTeam:id,name,tag,logo_path', 'redTeam:id,name,tag,logo_path'])
            ->where('tournament_event_id', $activeEvent->id)
            ->orderBy('id')
            ->get()
            ->map(function (OverlayMatch $item) use ($activeEvent): array {
                $logos = $item->logoUrls();

                return [
                    'id' => $item->id,
                    'slug' => $item->slug,
                    'label' => $item->label ?? 'Live Match',
                    'series_format' => $item->series_format,
                    'game_number' => (int) $item->game_number,
                    'status' => $item->status ?? 'live',
                    'is_active_live' => (int) $activeEvent->active_match_id === (int) $item->id,
                    'blue_team_id' => $item->blue_team_id,
                    'red_team_id' => $item->red_team_id,
                    'blue_team_name' => $item->blue_team_name,
                    'red_team_name' => $item->red_team_name,
                    'blue_tag' => $item->blueTeam?->tag ?? 'BLU',
                    'red_tag' => $item->redTeam?->tag ?? 'RED',
                    'blue_logo_url' => $logos['blue'],
                    'red_logo_url' => $logos['red'],
                    'blue_series_score' => (int) $item->blue_series_score,
                    'red_series_score' => (int) $item->red_series_score,
                    'bracket_round' => $item->bracket_round,
                ];
            })
            ->values()
            ->all();

        $eventStats = $this->history->eventStats($activeMatch, null);
        $eventPlayerStats = $this->history->eventPlayerStats($activeMatch);

        $overlayUrls = [
            'master' => route('overlay.master', ['match' => $activeEvent->slug]),
            'draft' => route('overlay.draft', ['match' => $activeEvent->slug]),
            'analysis' => route('overlay.analysis', ['match' => $activeEvent->slug]),
            'ingame' => route('overlay.ingame', ['match' => $activeEvent->slug]),
            'victory' => route('overlay.victory', ['match' => $activeEvent->slug]),
            'state' => route('matches.state', ['match' => $activeEvent->slug]),
        ];

        return [
            'events' => $events,
            'activeEvent' => $activeEvent->toStudioPayload(),
            'teams' => $teams,
            'matches' => $matches,
            'match' => $activeMatch->toOverlayPayload(),
            'allEventStats' => $eventStats['heroes'],
            'eventGamesCount' => $eventStats['games'],
            'eventPlayerStats' => $eventPlayerStats,
            'overlayUrls' => $overlayUrls,
        ];
    }
}
