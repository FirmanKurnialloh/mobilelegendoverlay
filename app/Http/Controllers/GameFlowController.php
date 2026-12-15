<?php

namespace App\Http\Controllers;

use App\Http\Requests\GameFlowRequest;
use App\Models\OverlayMatch;
use App\Services\MatchHistoryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class GameFlowController extends Controller
{
    public function update(
        GameFlowRequest $request,
        OverlayMatch $match,
        MatchHistoryService $history,
    ): JsonResponse {
        $validated = $request->validated();
        $action = (string) $validated['action'];

        $updatedMatch = DB::transaction(function () use ($validated, $action, $match, $history): OverlayMatch {
            $locked = OverlayMatch::query()->whereKey($match->id)->lockForUpdate()->firstOrFail();

            switch ($action) {
                case 'winner':
                    $game = $history->snapshotGame($locked);
                    $previousWinner = $game->winner;
                    $nextWinner = (string) $validated['side'];

                    if ($previousWinner !== $nextWinner) {
                        if ($previousWinner === 'blue') {
                            $locked->blue_series_score = max(0, (int) $locked->blue_series_score - 1);
                        } elseif ($previousWinner === 'red') {
                            $locked->red_series_score = max(0, (int) $locked->red_series_score - 1);
                        }

                        if ($nextWinner === 'blue') {
                            $locked->blue_series_score = min(4, (int) $locked->blue_series_score + 1);
                        } elseif ($nextWinner === 'red') {
                            $locked->red_series_score = min(4, (int) $locked->red_series_score + 1);
                        }

                        $game->winner = $nextWinner;
                        $game->save();
                    }

                    $seriesFinished = $locked->isSeriesFinished();
                    if ($seriesFinished) {
                        $locked->status = 'finished';
                    }

                    $logos = $locked->logoUrls();
                    $currentDraft = $locked->draft_state ?? OverlayMatch::defaultDraftState();
                    $victoryAction = [
                        'action_id' => (string) Str::uuid(),
                        'kind' => 'game_victory',
                        'winner_side' => $nextWinner,
                        'winner_team_name' => $nextWinner === 'blue' ? $locked->blue_team_name : $locked->red_team_name,
                        'winner_logo_url' => $nextWinner === 'blue' ? $logos['blue'] : $logos['red'],
                        'winner_players' => array_values(
                            ($nextWinner === 'blue' ? $locked->blue_players : $locked->red_players) ?? OverlayMatch::defaultPlayers()
                        ),
                        'winner_picks' => array_values(
                            ($nextWinner === 'blue' ? ($currentDraft['blue_picks'] ?? []) : ($currentDraft['red_picks'] ?? []))
                        ),
                        'game_number' => (int) $locked->game_number,
                        'series_finished' => $seriesFinished,
                        'blue_team_name' => $locked->blue_team_name,
                        'red_team_name' => $locked->red_team_name,
                        'blue_series_score' => (int) $locked->blue_series_score,
                        'red_series_score' => (int) $locked->red_series_score,
                        'series_format' => $locked->series_format,
                        'timestamp' => now()->toIso8601String(),
                    ];

                    if (! $seriesFinished && ! empty($validated['auto_next'])) {
                        if (! empty($validated['swap_sides'])) {
                            $locked->swapSides();
                        }
                        $locked->game_number = min(7, max(1, (int) $locked->game_number + 1));
                        $this->resetMatchStates($locked);
                    }

                    $locked->active_scene = 'victory';
                    $locked->victory_game_number = null;
                    $locked->last_action = $victoryAction;
                    break;

                case 'set_victory_game':
                    $locked->victory_game_number = isset($validated['game_number'])
                        ? (int) $validated['game_number']
                        : null;
                    $locked->active_scene = 'victory';
                    break;

                case 'next_game':
                    $history->snapshotGame($locked);
                    if (! empty($validated['swap_sides'])) {
                        $locked->swapSides();
                    }
                    $locked->game_number = min(7, max(1, (int) $locked->game_number + 1));
                    $this->resetMatchStates($locked);
                    break;

                case 'new_series':
                    $locked->series_key = (string) Str::uuid();
                    $locked->game_number = 1;
                    $locked->status = 'live';
                    $locked->blue_series_score = 0;
                    $locked->red_series_score = 0;
                    $this->resetMatchStates($locked);
                    break;
            }

            $locked->state_version = $locked->state_version + 1;
            $locked->save();

            return $locked;
        });

        return response()->json([
            'state_version' => $updatedMatch->state_version,
            'match' => $updatedMatch->toOverlayPayload(),
        ]);
    }

    private function resetMatchStates(OverlayMatch $locked): void
    {
        $currentDraft = $locked->draft_state ?? OverlayMatch::defaultDraftState();
        $freshDraft = OverlayMatch::defaultDraftState();
        $freshDraft['blue_coach_name'] = $currentDraft['blue_coach_name'] ?? '[COACH A]';
        $freshDraft['red_coach_name'] = $currentDraft['red_coach_name'] ?? '[COACH B]';
        $freshDraft['stage_mode'] = $currentDraft['stage_mode'] ?? 'spotlight';
        $freshDraft['draft_layout'] = $currentDraft['draft_layout'] ?? 'classic';
        $freshDraft['bgm_volume'] = $currentDraft['bgm_volume'] ?? 0.25;
        $freshDraft['standby_view'] = $currentDraft['standby_view'] ?? 'loop';
        $freshDraft['standby_loop_seconds'] = $currentDraft['standby_loop_seconds'] ?? 10;
        $freshDraft['auto_advance'] = (bool) ($currentDraft['auto_advance'] ?? true);

        $locked->draft_state = $freshDraft;
        $locked->ingame_state = OverlayMatch::defaultInGameState();
        $locked->analysis_state = OverlayMatch::defaultAnalysisState();
        $locked->active_scene = 'draft';
        $locked->victory_game_number = null;
        $locked->last_action = null;
    }
}
