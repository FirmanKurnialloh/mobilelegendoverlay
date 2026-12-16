<?php

namespace App\Http\Controllers;

use App\Http\Requests\GenerateBracketRequest;
use App\Http\Requests\ImportMatchesRequest;
use App\Http\Requests\StoreStudioMatchRequest;
use App\Http\Requests\UpdateStudioMatchScoreRequest;
use App\Models\OverlayMatch;
use App\Models\Team;
use App\Models\TournamentEvent;
use App\Services\BracketGeneratorService;
use App\Services\MatchScheduleImportService;
use App\Services\StudioStateService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;

class StudioMatchController extends Controller
{
    public function store(
        StoreStudioMatchRequest $request,
        TournamentEvent $event,
        StudioStateService $studio,
    ): JsonResponse {
        $validated = $request->validated();

        $blueTeam = Team::query()
            ->where('tournament_event_id', $event->id)
            ->find((int) $validated['blue_team_id']);
        $redTeam = Team::query()
            ->where('tournament_event_id', $event->id)
            ->find((int) $validated['red_team_id']);

        if ($blueTeam === null || $redTeam === null) {
            return response()->json([
                'message' => 'Tim harus berasal dari event yang dipilih.',
            ], 422);
        }

        $match = DB::transaction(function () use ($event, $validated, $blueTeam, $redTeam): OverlayMatch {
            $maxVersion = (int) ($event->matches()->max('state_version') ?? 0);

            OverlayMatch::query()
                ->where('tournament_event_id', $event->id)
                ->where('status', 'live')
                ->update(['status' => 'scheduled']);

            $draft = OverlayMatch::defaultDraftState();
            $draft['blue_coach_name'] = $blueTeam->coach_name ?: '[COACH A]';
            $draft['red_coach_name'] = $redTeam->coach_name ?: '[COACH B]';

            $slug = Str::slug($event->slug.'-'.$blueTeam->tag.'-vs-'.$redTeam->tag.'-'.Str::lower(Str::random(4)));

            $created = OverlayMatch::query()->create([
                'tournament_event_id' => $event->id,
                'slug' => $slug,
                'series_key' => (string) Str::uuid(),
                'tournament_name' => $event->name,
                'label' => trim((string) $validated['label']),
                'event_logo_path' => $event->event_logo_path,
                'sponsor_logo_path' => $event->sponsor_logo_path,
                'series_format' => (string) $validated['series_format'],
                'game_number' => 1,
                'status' => 'live',
                'active_scene' => 'draft',
                'blue_team_id' => $blueTeam->id,
                'red_team_id' => $redTeam->id,
                'blue_team_name' => $blueTeam->name,
                'red_team_name' => $redTeam->name,
                'blue_logo_path' => $blueTeam->logo_path,
                'red_logo_path' => $redTeam->logo_path,
                'blue_series_score' => 0,
                'red_series_score' => 0,
                'blue_players' => $blueTeam->normalizedPlayers(),
                'red_players' => $redTeam->normalizedPlayers(),
                'draft_state' => $draft,
                'ingame_state' => OverlayMatch::defaultInGameState(),
                'analysis_state' => OverlayMatch::defaultAnalysisState(),
                'last_action' => null,
                'state_version' => max(1, $maxVersion + 1),
            ]);

            $event->active_match_id = $created->id;
            $event->save();

            return $created;
        });

        if ($request->hasSession()) {
            $request->session()->put('active_event_id', $event->id);
        }

        return response()->json($studio->buildPayload($event->fresh(), $match), 201);
    }

    public function import(
        ImportMatchesRequest $request,
        TournamentEvent $event,
        MatchScheduleImportService $importer,
        StudioStateService $studio,
    ): JsonResponse {
        try {
            $summary = $importer->import($request->file('file'), $event);
        } catch (InvalidArgumentException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }

        return response()->json(array_merge(
            $studio->buildPayload($event->fresh()),
            ['import_summary' => $summary],
        ));
    }

    public function generateBracket(
        GenerateBracketRequest $request,
        TournamentEvent $event,
        BracketGeneratorService $generator,
        StudioStateService $studio,
    ): JsonResponse {
        $validated = $request->validated();

        $teams = Team::query()
            ->where('tournament_event_id', $event->id)
            ->whereIn('id', $validated['team_ids'])
            ->get()
            ->sortBy(fn (Team $team): int => (int) array_search($team->id, $validated['team_ids'], true))
            ->values();

        if ($teams->count() < 2) {
            return response()->json(['message' => 'Pilih minimal 2 tim dari event ini.'], 422);
        }

        if ($validated['seeding'] === 'random') {
            $teams = $teams->shuffle()->values();
        }

        $created = $generator->generate($event, $teams, array_values($validated['round_formats']));

        return response()->json(array_merge(
            $studio->buildPayload($event->fresh()),
            ['bracket_summary' => ['created' => $created]],
        ));
    }

    public function clearBracket(
        TournamentEvent $event,
        BracketGeneratorService $generator,
        StudioStateService $studio,
    ): JsonResponse {
        $generator->clear($event);

        return response()->json($studio->buildPayload($event->fresh()));
    }

    public function updateScore(
        UpdateStudioMatchScoreRequest $request,
        OverlayMatch $match,
        StudioStateService $studio,
    ): JsonResponse {
        $validated = $request->validated();

        $event = DB::transaction(function () use ($match, $validated): TournamentEvent {
            $locked = OverlayMatch::query()->whereKey($match->id)->lockForUpdate()->firstOrFail();
            $event = $locked->tournament_event_id !== null
                ? TournamentEvent::query()->findOrFail($locked->tournament_event_id)
                : TournamentEvent::firstOrCreateDefault();

            $locked->blue_series_score = (int) $validated['blue_series_score'];
            $locked->red_series_score = (int) $validated['red_series_score'];

            if ($locked->isSeriesFinished()) {
                $locked->status = 'finished';
            } elseif ($locked->status === 'finished') {
                $locked->status = (int) $event->active_match_id === (int) $locked->id ? 'live' : 'scheduled';
            }

            $locked->state_version = (int) $locked->state_version + 1;
            $locked->save();

            if ($event->active_match_id !== null && (int) $event->active_match_id !== (int) $locked->id) {
                OverlayMatch::query()->whereKey($event->active_match_id)->increment('state_version');
            }

            return $event->fresh();
        });

        return response()->json($studio->buildPayload($event));
    }

    public function reset(TournamentEvent $event, StudioStateService $studio): JsonResponse
    {
        DB::transaction(function () use ($event): void {
            $event->active_match_id = null;
            $event->save();
            OverlayMatch::query()->where('tournament_event_id', $event->id)->delete();
        });

        return response()->json($studio->buildPayload($event->fresh()));
    }

    public function importTemplate(Request $request, MatchScheduleImportService $importer, StudioStateService $studio): Response
    {
        $event = $studio->resolveActiveEvent($request);
        $matches = OverlayMatch::query()->where('tournament_event_id', $event->id)->orderBy('id')->get();

        return response($importer->generateTemplateXlsx($matches), 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => 'attachment; filename="template-import-jadwal-match.xlsx"',
            'Cache-Control' => 'no-store, no-cache',
        ]);
    }

    public function activate(
        Request $request,
        OverlayMatch $match,
        StudioStateService $studio,
    ): JsonResponse {
        $event = $studio->resolveActiveEvent($request, $match);

        $activated = DB::transaction(function () use ($event, $match): OverlayMatch {
            $maxVersion = (int) ($event->matches()->max('state_version') ?? 0);

            OverlayMatch::query()
                ->where('tournament_event_id', $event->id)
                ->whereKeyNot($match->id)
                ->where('status', 'live')
                ->update(['status' => 'scheduled']);

            $match->tournament_event_id = $event->id;
            $match->status = 'live';
            $match->active_scene = 'standby';
            $match->state_version = max((int) $match->state_version, $maxVersion) + 1;
            $match->save();

            $event->active_match_id = $match->id;
            $event->save();

            return $match;
        });

        if ($request->hasSession()) {
            $request->session()->put('active_event_id', $event->id);
        }

        return response()->json($studio->buildPayload($event->fresh(), $activated));
    }

    public function destroy(
        Request $request,
        OverlayMatch $match,
        StudioStateService $studio,
    ): JsonResponse {
        $event = TournamentEvent::query()->find($match->tournament_event_id)
            ?? $studio->resolveActiveEvent($request, $match);

        $fallbackMatch = OverlayMatch::query()
            ->where('tournament_event_id', $event->id)
            ->whereKeyNot($match->id)
            ->orderByDesc('id')
            ->first();

        $nextActive = DB::transaction(function () use ($event, $match, $fallbackMatch): ?OverlayMatch {
            $wasActive = (int) $event->active_match_id === (int) $match->id;

            if ($wasActive) {
                if ($fallbackMatch !== null) {
                    $maxVersion = (int) ($event->matches()->max('state_version') ?? 0);
                    $fallbackMatch->status = 'live';
                    $fallbackMatch->state_version = max((int) $fallbackMatch->state_version, $maxVersion) + 1;
                    $fallbackMatch->save();
                }

                $event->active_match_id = $fallbackMatch?->id;
                $event->save();
            }

            $match->delete();

            return $wasActive ? $fallbackMatch : null;
        });

        if ($request->hasSession()) {
            $request->session()->put('active_event_id', $event->id);
        }

        return response()->json($studio->buildPayload($event->fresh(), $nextActive));
    }
}
