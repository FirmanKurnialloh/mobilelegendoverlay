<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreMlbbMatchResultRequest;
use App\Models\MatchGame;
use App\Models\OverlayMatch;
use App\Models\Team;
use App\Services\MatchHistoryService;
use App\Services\MlbbMatchResultService;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use RuntimeException;

class MatchResultController extends Controller
{
    public function store(
        StoreMlbbMatchResultRequest $request,
        OverlayMatch $match,
        MlbbMatchResultService $mlbbService,
        MatchHistoryService $history,
    ): JsonResponse {
        $validated = $request->validated();
        $gameNumber = (int) $validated['game_number'];
        $matchId = null;

        if (! empty($validated['post_match_data']) && is_array($validated['post_match_data'])) {
            $postMatchData = $mlbbService->normalizeScreenshotResult($validated['post_match_data']);
        } else {
            try {
                $matchId = $mlbbService->extractMatchId((string) ($validated['match_id'] ?? ''));
                $postMatchData = $mlbbService->fetchMatchResult($matchId);
            } catch (InvalidArgumentException $exception) {
                return response()->json(['message' => $exception->getMessage()], 422);
            } catch (RuntimeException $exception) {
                return response()->json(['message' => $exception->getMessage()], 502);
            }
        }

        $updatedMatch = DB::transaction(function () use ($match, $gameNumber, $matchId, $postMatchData, $history): OverlayMatch {
            $locked = OverlayMatch::query()->whereKey($match->id)->lockForUpdate()->firstOrFail();
            $seriesKey = $history->ensureSeriesKey($locked);

            $game = MatchGame::query()
                ->where('series_key', $seriesKey)
                ->where('game_number', $gameNumber)
                ->first();

            if ($game === null) {
                if ($gameNumber === (int) $locked->game_number) {
                    $game = $history->snapshotGame($locked);
                } else {
                    $eventName = trim((string) $locked->tournament_name) !== ''
                        ? trim((string) $locked->tournament_name)
                        : '[NAMA TURNAMEN]';

                    $game = MatchGame::query()->create([
                        'overlay_match_id' => $locked->id,
                        'series_key' => $seriesKey,
                        'event_slug' => $history->resolveEventSlug($eventName),
                        'event_name' => $eventName,
                        'game_number' => $gameNumber,
                        'blue_team_name' => $locked->blue_team_name,
                        'red_team_name' => $locked->red_team_name,
                        'blue_players' => array_values($locked->blue_players ?? OverlayMatch::defaultPlayers()),
                        'red_players' => array_values($locked->red_players ?? OverlayMatch::defaultPlayers()),
                        'blue_bans' => [null, null, null, null, null],
                        'red_bans' => [null, null, null, null, null],
                        'blue_picks' => [null, null, null, null, null],
                        'red_picks' => [null, null, null, null, null],
                        'winner' => null,
                        'locked_at' => now(),
                    ]);
                }
            }

            if ($matchId !== null) {
                $game->mlbb_match_id = $matchId;
            }
            $game->post_match_data = $postMatchData;

            $postBluePlayers = is_array($postMatchData['blue_players'] ?? null) ? $postMatchData['blue_players'] : [];
            $postRedPlayers = is_array($postMatchData['red_players'] ?? null) ? $postMatchData['red_players'] : [];

            $syncedBluePlayers = $this->mergePlayerNames(
                $postBluePlayers,
                array_values($game->blue_players ?? $locked->blue_players ?? OverlayMatch::defaultPlayers()),
            );
            $syncedRedPlayers = $this->mergePlayerNames(
                $postRedPlayers,
                array_values($game->red_players ?? $locked->red_players ?? OverlayMatch::defaultPlayers()),
            );

            $game->blue_players = $syncedBluePlayers;
            $game->red_players = $syncedRedPlayers;
            $game->blue_picks = $this->mergeHeroPicks($postBluePlayers, $game->blue_picks ?? []);
            $game->red_picks = $this->mergeHeroPicks($postRedPlayers, $game->red_picks ?? []);

            $locked->blue_players = $syncedBluePlayers;
            $locked->red_players = $syncedRedPlayers;

            if ($locked->blue_team_id !== null) {
                $blueTeam = Team::query()->find($locked->blue_team_id);
                if ($blueTeam !== null) {
                    $blueTeam->players = $syncedBluePlayers;
                    $blueTeam->save();
                }
            }
            if ($locked->red_team_id !== null) {
                $redTeam = Team::query()->find($locked->red_team_id);
                if ($redTeam !== null) {
                    $redTeam->players = $syncedRedPlayers;
                    $redTeam->save();
                }
            }

            $previousWinner = $game->winner;
            $nextWinner = in_array($postMatchData['winner_side'] ?? null, ['blue', 'red'], true)
                ? (string) $postMatchData['winner_side']
                : null;

            if ($nextWinner !== null && $previousWinner !== $nextWinner) {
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
                $locked->status = $locked->isSeriesFinished() ? 'finished' : 'live';
            }
            $game->save();

            $locked->state_version = $locked->state_version + 1;
            $locked->save();

            return $locked;
        });

        $eventStats = $history->eventStats($updatedMatch, null);
        $eventPlayerStats = $history->eventPlayerStats($updatedMatch);
        $studioTeams = $updatedMatch->tournament_event_id !== null
            ? Team::query()
                ->where('tournament_event_id', $updatedMatch->tournament_event_id)
                ->orderBy('name')
                ->get()
                ->map(fn (Team $team): array => $team->toStudioPayload())
                ->values()
                ->all()
            : null;

        return response()->json([
            'state_version' => $updatedMatch->state_version,
            'game_number' => $gameNumber,
            'mlbb_match_id' => $matchId,
            'source' => $matchId !== null ? 'mlbb_api' : 'screenshot',
            'match' => $updatedMatch->toOverlayPayload(),
            'allEventStats' => $eventStats['heroes'],
            'eventGamesCount' => $eventStats['games'],
            'eventPlayerStats' => $eventPlayerStats,
            'teams' => $studioTeams,
        ]);
    }

    /**
     * Merge extracted post-match player IGNs onto the 5-slot roster while keeping
     * existing names for any missing or generic placeholder slots.
     *
     * @param  list<array<string, mixed>>  $postPlayers
     * @param  list<string>  $fallbackPlayers
     * @return list<string>
     */
    private function mergePlayerNames(array $postPlayers, array $fallbackPlayers): array
    {
        $result = [];

        for ($i = 0; $i < 5; $i++) {
            $fallback = trim((string) ($fallbackPlayers[$i] ?? ''));
            if ($fallback === '') {
                $fallback = '[Player '.($i + 1).']';
            }

            $incoming = trim((string) ($postPlayers[$i]['name'] ?? ''));
            $isGenericIncoming = $incoming === '' || (bool) preg_match('/^\[?player\s*\d*\]?$/i', $incoming);

            $result[] = $isGenericIncoming ? $fallback : $incoming;
        }

        return $result;
    }

    /**
     * Sync hero picks from post-match stats onto the 5-slot pick array so event
     * hero statistics reflect games saved from screenshots or Match IDs.
     *
     * @param  list<array<string, mixed>>  $postPlayers
     * @param  array<int, mixed>  $existingPicks
     * @return list<int|null>
     */
    private function mergeHeroPicks(array $postPlayers, array $existingPicks): array
    {
        $picks = [];

        for ($i = 0; $i < 5; $i++) {
            $incoming = $postPlayers[$i]['local_hero_id'] ?? null;
            $existing = $existingPicks[$i] ?? null;

            if (is_numeric($incoming)) {
                $picks[] = (int) $incoming;
            } elseif (is_numeric($existing)) {
                $picks[] = (int) $existing;
            } else {
                $picks[] = null;
            }
        }

        return $picks;
    }
}
