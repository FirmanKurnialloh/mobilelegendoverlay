<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreEventRequest;
use App\Http\Requests\UpdateEventRequest;
use App\Models\MatchGame;
use App\Models\OverlayMatch;
use App\Models\Team;
use App\Models\TournamentEvent;
use App\Services\MatchHistoryService;
use App\Services\StudioStateService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class StudioEventController extends Controller
{
    public function store(StoreEventRequest $request, StudioStateService $studio): JsonResponse
    {
        $validated = $request->validated();

        $eventLogoPath = $request->hasFile('event_logo')
            ? $request->file('event_logo')->store('event', 'logos')
            : null;
        $sponsorLogoPath = $request->hasFile('sponsor_logo')
            ? $request->file('sponsor_logo')->store('sponsor', 'logos')
            : null;

        $event = DB::transaction(function () use ($validated, $eventLogoPath, $sponsorLogoPath): TournamentEvent {
            $slug = (string) ($validated['slug'] ?? '');
            if ($slug === '' || OverlayMatch::query()->where('slug', $slug)->exists()) {
                $base = $slug !== '' ? $slug : (Str::slug((string) $validated['name']) ?: 'event');
                $slug = $base.'-'.Str::lower(Str::random(4));
            }

            $event = TournamentEvent::query()->create([
                'name' => trim((string) $validated['name']),
                'slug' => $slug,
                'default_format' => (string) $validated['default_format'],
                'sponsor_name' => trim((string) ($validated['sponsor_name'] ?? '')) ?: 'Official Partner',
                'event_logo_path' => $eventLogoPath,
                'sponsor_logo_path' => $sponsorLogoPath,
                'status' => 'active',
            ]);

            if (! empty($validated['clone_teams_from_event_id'])) {
                $sourceTeams = Team::query()
                    ->where('tournament_event_id', (int) $validated['clone_teams_from_event_id'])
                    ->get();

                foreach ($sourceTeams as $sourceTeam) {
                    Team::query()->create([
                        'tournament_event_id' => $event->id,
                        'name' => $sourceTeam->name,
                        'tag' => $sourceTeam->tag,
                        'coach_name' => $sourceTeam->coach_name,
                        'logo_path' => $sourceTeam->logo_path,
                        'players' => $sourceTeam->normalizedPlayers(),
                    ]);
                }
            }

            return $event;
        });

        if ($request->hasSession()) {
            $request->session()->put('active_event_id', $event->id);
        }

        return response()->json($studio->buildPayload($event), 201);
    }

    public function update(
        UpdateEventRequest $request,
        TournamentEvent $event,
        StudioStateService $studio,
    ): JsonResponse {
        $validated = $request->validated();

        $newEventLogo = $request->hasFile('event_logo')
            ? $request->file('event_logo')->store('event', 'logos')
            : null;
        $newSponsorLogo = $request->hasFile('sponsor_logo')
            ? $request->file('sponsor_logo')->store('sponsor', 'logos')
            : null;

        DB::transaction(function () use ($event, $validated, $newEventLogo, $newSponsorLogo): void {
            $oldEventLogo = $event->event_logo_path;
            $oldSponsorLogo = $event->sponsor_logo_path;

            $event->name = trim((string) $validated['name']);
            if (! empty($validated['slug'])) {
                $event->slug = (string) $validated['slug'];
            }
            $event->default_format = (string) $validated['default_format'];
            $event->sponsor_name = trim((string) ($validated['sponsor_name'] ?? '')) ?: 'Official Partner';
            if (! empty($validated['status'])) {
                $event->status = (string) $validated['status'];
            }
            if ($newEventLogo !== null) {
                $event->event_logo_path = $newEventLogo;
            }
            if ($newSponsorLogo !== null) {
                $event->sponsor_logo_path = $newSponsorLogo;
            }
            $event->save();

            // Keep linked matches synced with latest event branding.
            $linkedMatches = OverlayMatch::query()
                ->where('tournament_event_id', $event->id)
                ->get();

            foreach ($linkedMatches as $linkedMatch) {
                $linkedMatch->tournament_name = $event->name;
                $linkedMatch->event_logo_path = $event->event_logo_path;
                $linkedMatch->sponsor_logo_path = $event->sponsor_logo_path;
                $linkedMatch->state_version = (int) $linkedMatch->state_version + 1;
                $linkedMatch->save();
            }

            if ($newEventLogo !== null && is_string($oldEventLogo) && $oldEventLogo !== '' && $oldEventLogo !== $newEventLogo) {
                Storage::disk('logos')->delete($oldEventLogo);
            }
            if ($newSponsorLogo !== null && is_string($oldSponsorLogo) && $oldSponsorLogo !== '' && $oldSponsorLogo !== $newSponsorLogo) {
                Storage::disk('logos')->delete($oldSponsorLogo);
            }
        });

        return response()->json($studio->buildPayload($event->fresh()));
    }

    public function activate(
        Request $request,
        TournamentEvent $event,
        StudioStateService $studio,
    ): JsonResponse {
        if ($request->hasSession()) {
            $request->session()->put('active_event_id', $event->id);
        }

        return response()->json($studio->buildPayload($event));
    }

    public function resetStats(
        TournamentEvent $event,
        MatchHistoryService $history,
        StudioStateService $studio,
    ): JsonResponse {
        DB::transaction(function () use ($event, $history): void {
            $eventSlug = $history->resolveEventSlug($event->name);
            $eventMatchIds = OverlayMatch::query()
                ->where('tournament_event_id', $event->id)
                ->pluck('id')
                ->all();

            MatchGame::query()
                ->where(function ($query) use ($eventSlug, $eventMatchIds): void {
                    $query->where('event_slug', $eventSlug);
                    if ($eventMatchIds !== []) {
                        $query->orWhereIn('overlay_match_id', $eventMatchIds);
                    }
                })
                ->delete();

            if ($eventMatchIds !== []) {
                OverlayMatch::query()
                    ->whereIn('id', $eventMatchIds)
                    ->update([
                        'victory_game_number' => null,
                        'state_version' => DB::raw('state_version + 1'),
                    ]);
            }
        });

        return response()->json($studio->buildPayload($event->fresh()));
    }

    public function destroy(
        Request $request,
        TournamentEvent $event,
        StudioStateService $studio,
    ): JsonResponse {
        $fallbackEvent = TournamentEvent::query()
            ->whereKeyNot($event->id)
            ->orderByDesc('id')
            ->first();

        if ($fallbackEvent === null) {
            return response()->json([
                'message' => 'Minimal harus tersisa 1 event. Generate event lain sebelum menghapus event ini.',
            ], 422);
        }

        $oldEventLogo = $event->event_logo_path;
        $oldSponsorLogo = $event->sponsor_logo_path;

        DB::transaction(function () use ($event): void {
            $event->active_match_id = null;
            $event->save();

            $event->matches()->delete();
            $event->teams()->delete();
            $event->delete();
        });

        if (is_string($oldEventLogo) && $oldEventLogo !== ''
            && ! TournamentEvent::query()->where('event_logo_path', $oldEventLogo)->exists()
            && ! OverlayMatch::query()->where('event_logo_path', $oldEventLogo)->exists()) {
            Storage::disk('logos')->delete($oldEventLogo);
        }

        if (is_string($oldSponsorLogo) && $oldSponsorLogo !== ''
            && ! TournamentEvent::query()->where('sponsor_logo_path', $oldSponsorLogo)->exists()
            && ! OverlayMatch::query()->where('sponsor_logo_path', $oldSponsorLogo)->exists()) {
            Storage::disk('logos')->delete($oldSponsorLogo);
        }

        $nextActiveEvent = $fallbackEvent;
        if ($request->hasSession()) {
            $sessionEventId = (int) $request->session()->get('active_event_id');
            if ($sessionEventId !== 0 && $sessionEventId !== (int) $event->id) {
                $nextActiveEvent = TournamentEvent::query()->find($sessionEventId) ?? $fallbackEvent;
            }
            $request->session()->put('active_event_id', $nextActiveEvent->id);
        }

        return response()->json($studio->buildPayload($nextActiveEvent));
    }
}
