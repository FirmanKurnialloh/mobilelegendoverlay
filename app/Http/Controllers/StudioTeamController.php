<?php

namespace App\Http\Controllers;

use App\Http\Requests\ImportTeamsRequest;
use App\Http\Requests\StoreTeamRequest;
use App\Http\Requests\UpdateTeamRequest;
use App\Models\OverlayMatch;
use App\Models\Team;
use App\Models\TeamLogo;
use App\Models\TournamentEvent;
use App\Services\StudioStateService;
use App\Services\TeamExcelImportService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use InvalidArgumentException;

class StudioTeamController extends Controller
{
    public function store(
        StoreTeamRequest $request,
        TournamentEvent $event,
        StudioStateService $studio,
    ): JsonResponse {
        $validated = $request->validated();
        $logoPath = $request->hasFile('logo')
            ? $request->file('logo')->store('teams', 'logos')
            : null;

        DB::transaction(function () use ($event, $validated, $logoPath): Team {
            $name = trim((string) $validated['name']);
            $tag = Str::upper(trim((string) $validated['tag']));
            $coach = trim((string) ($validated['coach_name'] ?? '')) ?: '[COACH]';
            $players = array_values(array_map(
                static fn (mixed $player): string => trim((string) $player),
                $validated['players'],
            ));

            $team = Team::query()->create([
                'tournament_event_id' => $event->id,
                'name' => $name,
                'tag' => $tag,
                'coach_name' => $coach,
                'logo_path' => $logoPath,
                'players' => $players,
            ]);

            if ($logoPath !== null) {
                $slug = Str::slug($name);
                if ($slug !== '') {
                    TeamLogo::query()->updateOrCreate(
                        ['slug' => $slug],
                        [
                            'name' => $name,
                            'logo_path' => $logoPath,
                        ],
                    );
                }
            }

            return $team;
        });

        return response()->json($studio->buildPayload($event), 201);
    }

    public function update(
        UpdateTeamRequest $request,
        Team $team,
        StudioStateService $studio,
    ): JsonResponse {
        $validated = $request->validated();
        $newLogoPath = $request->hasFile('logo')
            ? $request->file('logo')->store('teams', 'logos')
            : null;

        DB::transaction(function () use ($team, $validated, $newLogoPath): void {
            $oldLogoPath = $team->logo_path;
            $name = trim((string) $validated['name']);
            $tag = Str::upper(trim((string) $validated['tag']));
            $coach = trim((string) ($validated['coach_name'] ?? '')) ?: '[COACH]';
            $players = array_values(array_map(
                static fn (mixed $player): string => trim((string) $player),
                $validated['players'],
            ));

            $team->name = $name;
            $team->tag = $tag;
            $team->coach_name = $coach;
            $team->players = $players;
            if ($newLogoPath !== null) {
                $team->logo_path = $newLogoPath;
            }
            $team->save();

            if ($team->logo_path !== null) {
                $slug = Str::slug($name);
                if ($slug !== '') {
                    TeamLogo::query()->updateOrCreate(
                        ['slug' => $slug],
                        [
                            'name' => $name,
                            'logo_path' => $team->logo_path,
                        ],
                    );
                }
            }

            // Sync updates onto linked matches referencing this team.
            $linkedMatches = OverlayMatch::query()
                ->where(function ($query) use ($team): void {
                    $query->where('blue_team_id', $team->id)
                        ->orWhere('red_team_id', $team->id);
                })
                ->get();

            foreach ($linkedMatches as $linkedMatch) {
                $draft = $linkedMatch->draft_state ?? OverlayMatch::defaultDraftState();
                if ((int) $linkedMatch->blue_team_id === (int) $team->id) {
                    $linkedMatch->blue_team_name = $team->name;
                    $linkedMatch->blue_logo_path = $team->logo_path;
                    $linkedMatch->blue_players = $players;
                    $draft['blue_coach_name'] = $team->coach_name;
                }
                if ((int) $linkedMatch->red_team_id === (int) $team->id) {
                    $linkedMatch->red_team_name = $team->name;
                    $linkedMatch->red_logo_path = $team->logo_path;
                    $linkedMatch->red_players = $players;
                    $draft['red_coach_name'] = $team->coach_name;
                }
                $linkedMatch->draft_state = $draft;
                $linkedMatch->state_version = (int) $linkedMatch->state_version + 1;
                $linkedMatch->save();
            }

            if ($newLogoPath !== null && is_string($oldLogoPath) && $oldLogoPath !== '' && $oldLogoPath !== $newLogoPath) {
                $stillReferenced = Team::query()->where('logo_path', $oldLogoPath)->exists()
                    || OverlayMatch::query()
                        ->where('blue_logo_path', $oldLogoPath)
                        ->orWhere('red_logo_path', $oldLogoPath)
                        ->exists();
                if (! $stillReferenced) {
                    Storage::disk('logos')->delete($oldLogoPath);
                }
            }
        });

        $event = TournamentEvent::query()->findOrFail($team->tournament_event_id);

        return response()->json($studio->buildPayload($event));
    }

    public function reset(TournamentEvent $event, StudioStateService $studio): JsonResponse
    {
        Team::query()->where('tournament_event_id', $event->id)->delete();

        return response()->json($studio->buildPayload($event->fresh()));
    }

    public function destroy(Team $team, StudioStateService $studio): JsonResponse
    {
        $event = TournamentEvent::query()->findOrFail($team->tournament_event_id);

        if ($event->active_match_id !== null) {
            $activeMatch = OverlayMatch::query()->find($event->active_match_id);
            if ($activeMatch !== null && (
                (int) $activeMatch->blue_team_id === (int) $team->id
                || (int) $activeMatch->red_team_id === (int) $team->id
            )) {
                return response()->json([
                    'message' => 'Tim sedang digunakan oleh match aktif. Aktifkan match lain sebelum menghapus tim.',
                ], 422);
            }
        }

        $oldLogoPath = $team->logo_path;
        $team->delete();

        if (is_string($oldLogoPath) && $oldLogoPath !== '') {
            $stillUsed = Team::query()->where('logo_path', $oldLogoPath)->exists()
                || OverlayMatch::query()
                    ->where('blue_logo_path', $oldLogoPath)
                    ->orWhere('red_logo_path', $oldLogoPath)
                    ->exists();
            if (! $stillUsed) {
                Storage::disk('logos')->delete($oldLogoPath);
            }
        }

        return response()->json($studio->buildPayload($event));
    }

    public function import(
        ImportTeamsRequest $request,
        TournamentEvent $event,
        TeamExcelImportService $importer,
        StudioStateService $studio,
    ): JsonResponse {
        try {
            $summary = $importer->import($request->file('file'), $event);
        } catch (InvalidArgumentException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }

        return response()->json(array_merge(
            $studio->buildPayload($event),
            ['import_summary' => $summary],
        ));
    }

    public function importTemplate(Request $request, TeamExcelImportService $importer, StudioStateService $studio): Response
    {
        $event = $studio->resolveActiveEvent($request);
        $teams = Team::query()->where('tournament_event_id', $event->id)->orderBy('name')->get();
        $binary = $importer->generateTemplateXlsx($teams);

        return response($binary, 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => 'attachment; filename="template-import-tim-mlbb.xlsx"',
            'Cache-Control' => 'no-store, no-cache',
        ]);
    }
}
