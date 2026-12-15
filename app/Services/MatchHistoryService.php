<?php

namespace App\Services;

use App\Models\MatchGame;
use App\Models\OverlayMatch;
use Illuminate\Support\Str;

class MatchHistoryService
{
    public function ensureSeriesKey(OverlayMatch $match): string
    {
        if (is_string($match->series_key) && trim($match->series_key) !== '') {
            return $match->series_key;
        }

        $seriesKey = (string) Str::uuid();
        $match->series_key = $seriesKey;
        if ($match->exists) {
            $match->saveQuietly();
        }

        return $seriesKey;
    }

    public function resolveEventSlug(?string $tournamentName): string
    {
        $clean = trim((string) $tournamentName);
        if ($clean === '') {
            $clean = '[NAMA TURNAMEN]';
        }

        return Str::slug($clean) ?: 'default-event';
    }

    public function snapshotGame(OverlayMatch $match, ?string $winner = null): MatchGame
    {
        $seriesKey = $this->ensureSeriesKey($match);
        $draft = $match->draft_state ?? OverlayMatch::defaultDraftState();
        $eventName = trim((string) $match->tournament_name) !== ''
            ? trim((string) $match->tournament_name)
            : '[NAMA TURNAMEN]';
        $eventSlug = $this->resolveEventSlug($eventName);
        $gameNumber = max(1, (int) $match->game_number);

        $existing = MatchGame::query()
            ->where('series_key', $seriesKey)
            ->where('game_number', $gameNumber)
            ->first();

        $attributes = [
            'overlay_match_id' => $match->id,
            'event_slug' => $eventSlug,
            'event_name' => $eventName,
            'blue_team_name' => $match->blue_team_name,
            'red_team_name' => $match->red_team_name,
            'blue_players' => array_values($match->blue_players ?? OverlayMatch::defaultPlayers()),
            'red_players' => array_values($match->red_players ?? OverlayMatch::defaultPlayers()),
            'blue_bans' => $this->normalizeSlotIds($draft['blue_bans'] ?? []),
            'red_bans' => $this->normalizeSlotIds($draft['red_bans'] ?? []),
            'blue_picks' => $this->normalizeSlotIds($draft['blue_picks'] ?? []),
            'red_picks' => $this->normalizeSlotIds($draft['red_picks'] ?? []),
            'winner' => $winner ?? $existing?->winner,
            'locked_at' => $existing?->locked_at ?? now(),
        ];

        return MatchGame::query()->updateOrCreate(
            [
                'series_key' => $seriesKey,
                'game_number' => $gameNumber,
            ],
            $attributes,
        );
    }

    public function forgetCurrentGame(OverlayMatch $match): void
    {
        if (! is_string($match->series_key) || $match->series_key === '') {
            return;
        }

        MatchGame::query()
            ->where('series_key', $match->series_key)
            ->where('game_number', (int) $match->game_number)
            ->delete();
    }

    /**
     * Summary of archived games in the active series.
     *
     * @return list<array{
     *     game_number: int,
     *     blue_team_name: string,
     *     red_team_name: string,
     *     blue_players: list<string>,
     *     red_players: list<string>,
     *     blue_picks: list<int|null>,
     *     red_picks: list<int|null>,
     *     winner: ?string,
     *     mlbb_match_id: ?string,
     *     post_match_data: ?array<string, mixed>
     * }>
     */
    public function seriesSummary(OverlayMatch $match): array
    {
        if (! is_string($match->series_key) || $match->series_key === '') {
            return [];
        }

        return MatchGame::query()
            ->where('series_key', $match->series_key)
            ->orderBy('game_number')
            ->get([
                'game_number',
                'blue_team_name',
                'red_team_name',
                'blue_players',
                'red_players',
                'blue_picks',
                'red_picks',
                'winner',
                'mlbb_match_id',
                'post_match_data',
            ])
            ->map(fn (MatchGame $game): array => [
                'game_number' => (int) $game->game_number,
                'blue_team_name' => (string) $game->blue_team_name,
                'red_team_name' => (string) $game->red_team_name,
                'blue_players' => array_values($game->blue_players ?? OverlayMatch::defaultPlayers()),
                'red_players' => array_values($game->red_players ?? OverlayMatch::defaultPlayers()),
                'blue_picks' => $this->normalizeSlotIds($game->blue_picks ?? []),
                'red_picks' => $this->normalizeSlotIds($game->red_picks ?? []),
                'winner' => $game->winner,
                'mlbb_match_id' => $game->mlbb_match_id,
                'post_match_data' => $game->post_match_data,
            ])
            ->values()
            ->all();
    }

    /**
     * Previous game's picks annotated with their live status in the current draft.
     *
     * @return array<string, mixed>|null
     */
    public function previousGame(OverlayMatch $match): ?array
    {
        $gameNumber = (int) $match->game_number;
        if ($gameNumber <= 1 || ! is_string($match->series_key) || $match->series_key === '') {
            return null;
        }

        $prev = MatchGame::query()
            ->where('series_key', $match->series_key)
            ->where('game_number', $gameNumber - 1)
            ->first();

        if ($prev === null) {
            return null;
        }

        $draft = $match->draft_state ?? OverlayMatch::defaultDraftState();
        $currentBlueBans = $this->nonNullIntIds($draft['blue_bans'] ?? []);
        $currentRedBans = $this->nonNullIntIds($draft['red_bans'] ?? []);
        $currentBluePicks = $this->nonNullIntIds($draft['blue_picks'] ?? []);
        $currentRedPicks = $this->nonNullIntIds($draft['red_picks'] ?? []);

        $buildEntry = function (int $heroId, int $slotIndex, string $originalSide, string $originalTeam) use (
            $match,
            $currentBlueBans,
            $currentRedBans,
            $currentBluePicks,
            $currentRedPicks,
        ): array {
            $status = 'available';
            $currentTeam = null;
            $currentSide = null;

            if (in_array($heroId, $currentBlueBans, true)) {
                $status = 'banned';
                $currentSide = 'blue';
                $currentTeam = $match->blue_team_name;
            } elseif (in_array($heroId, $currentRedBans, true)) {
                $status = 'banned';
                $currentSide = 'red';
                $currentTeam = $match->red_team_name;
            } elseif (in_array($heroId, $currentBluePicks, true)) {
                $currentSide = 'blue';
                $currentTeam = $match->blue_team_name;
                $status = $this->sameTeamName($currentTeam, $originalTeam) ? 'repicked' : 'stolen';
            } elseif (in_array($heroId, $currentRedPicks, true)) {
                $currentSide = 'red';
                $currentTeam = $match->red_team_name;
                $status = $this->sameTeamName($currentTeam, $originalTeam) ? 'repicked' : 'stolen';
            }

            return [
                'hero_id' => $heroId,
                'slot_index' => $slotIndex,
                'original_side' => $originalSide,
                'original_team' => $originalTeam,
                'status' => $status,
                'current_team' => $currentTeam,
                'current_side' => $currentSide,
            ];
        };

        $prevBlueEntries = [];
        foreach ($this->normalizeSlotIds($prev->blue_picks ?? []) as $idx => $heroId) {
            if ($heroId !== null) {
                $prevBlueEntries[] = $buildEntry($heroId, $idx, 'blue', (string) $prev->blue_team_name);
            }
        }

        $prevRedEntries = [];
        foreach ($this->normalizeSlotIds($prev->red_picks ?? []) as $idx => $heroId) {
            if ($heroId !== null) {
                $prevRedEntries[] = $buildEntry($heroId, $idx, 'red', (string) $prev->red_team_name);
            }
        }

        if ($prevBlueEntries === [] && $prevRedEntries === []) {
            return null;
        }

        // Group entries by which team is CURRENTLY on Blue Side / Red Side (handles side swaps).
        $currentBlueEntries = $prevBlueEntries;
        $currentRedEntries = $prevRedEntries;
        if ($this->sameTeamName($match->blue_team_name, $prev->red_team_name)
            && ! $this->sameTeamName($match->blue_team_name, $prev->blue_team_name)) {
            $currentBlueEntries = $prevRedEntries;
            $currentRedEntries = $prevBlueEntries;
        }

        return [
            'game_number' => (int) $prev->game_number,
            'blue_team_name' => (string) $prev->blue_team_name,
            'red_team_name' => (string) $prev->red_team_name,
            'winner' => $prev->winner,
            'blue' => $currentBlueEntries,
            'red' => $currentRedEntries,
            'entries' => array_merge($prevBlueEntries, $prevRedEntries),
        ];
    }

    /**
     * Aggregate pick/ban/win counts for the match's current tournament event.
     *
     * @param  list<int>|null  $limitToHeroIds
     * @return array{games: int, heroes: array<int, array{picks: int, bans: int, wins: int, win_rate: float, pick_rate: float, ban_rate: float}>}
     */
    public function eventStats(OverlayMatch $match, ?array $limitToHeroIds = null): array
    {
        $eventSlug = $this->resolveEventSlug($match->tournament_name);
        $eventMatchIds = $match->tournament_event_id
            ? OverlayMatch::query()
                ->where('tournament_event_id', $match->tournament_event_id)
                ->pluck('id')
                ->all()
            : [];

        $games = MatchGame::query()
            ->where(function ($query) use ($eventSlug, $eventMatchIds): void {
                $query->where('event_slug', $eventSlug);
                if ($eventMatchIds !== []) {
                    $query->orWhereIn('overlay_match_id', $eventMatchIds);
                }
            })
            ->get(['blue_bans', 'red_bans', 'blue_picks', 'red_picks', 'winner', 'post_match_data']);

        $totalGames = $games->count();
        if ($totalGames === 0) {
            return [
                'games' => 0,
                'heroes' => [],
            ];
        }

        $counts = [];
        $ensureBucket = function (int $heroId) use (&$counts): void {
            if (! isset($counts[$heroId])) {
                $counts[$heroId] = [
                    'picks' => 0,
                    'bans' => 0,
                    'wins' => 0,
                    'kills' => 0,
                    'deaths' => 0,
                    'assists' => 0,
                    'post_games' => 0,
                ];
            }
        };

        foreach ($games as $game) {
            $gameBans = array_unique(array_merge(
                $this->nonNullIntIds($game->blue_bans ?? []),
                $this->nonNullIntIds($game->red_bans ?? []),
            ));
            foreach ($gameBans as $heroId) {
                $ensureBucket($heroId);
                $counts[$heroId]['bans']++;
            }

            $postData = is_array($game->post_match_data) ? $game->post_match_data : null;
            $postBluePlayers = is_array($postData['blue_players'] ?? null) ? $postData['blue_players'] : [];
            $postRedPlayers = is_array($postData['red_players'] ?? null) ? $postData['red_players'] : [];

            $bluePicks = $this->nonNullIntIds($game->blue_picks ?? []);
            if ($bluePicks === [] && $postBluePlayers !== []) {
                $bluePicks = $this->nonNullIntIds(array_column($postBluePlayers, 'local_hero_id'));
            }
            $bluePicks = array_unique($bluePicks);

            $winner = $game->winner ?? ($postData['winner_side'] ?? null);

            foreach ($bluePicks as $heroId) {
                $ensureBucket($heroId);
                $counts[$heroId]['picks']++;
                if ($winner === 'blue') {
                    $counts[$heroId]['wins']++;
                }
            }

            $redPicks = $this->nonNullIntIds($game->red_picks ?? []);
            if ($redPicks === [] && $postRedPlayers !== []) {
                $redPicks = $this->nonNullIntIds(array_column($postRedPlayers, 'local_hero_id'));
            }
            $redPicks = array_unique($redPicks);

            foreach ($redPicks as $heroId) {
                $ensureBucket($heroId);
                $counts[$heroId]['picks']++;
                if ($winner === 'red') {
                    $counts[$heroId]['wins']++;
                }
            }

            foreach (array_merge($postBluePlayers, $postRedPlayers) as $player) {
                if (! is_array($player) || ! is_numeric($player['local_hero_id'] ?? null)) {
                    continue;
                }
                $heroId = (int) $player['local_hero_id'];
                $ensureBucket($heroId);
                $counts[$heroId]['kills'] += (int) ($player['kill_num'] ?? 0);
                $counts[$heroId]['deaths'] += (int) ($player['dead_num'] ?? 0);
                $counts[$heroId]['assists'] += (int) ($player['assist_num'] ?? 0);
                $counts[$heroId]['post_games']++;
            }
        }

        $filterSet = $limitToHeroIds !== null
            ? array_flip(array_map('intval', $limitToHeroIds))
            : null;

        $result = [];
        foreach ($counts as $heroId => $stat) {
            if ($filterSet !== null && ! isset($filterSet[$heroId])) {
                continue;
            }
            $picks = $stat['picks'];
            $bans = $stat['bans'];
            $wins = $stat['wins'];
            $postGames = $stat['post_games'];
            $result[$heroId] = [
                'picks' => $picks,
                'bans' => $bans,
                'wins' => $wins,
                'win_rate' => $picks > 0 ? round(($wins / $picks) * 100, 1) : 0.0,
                'pick_rate' => round(($picks / $totalGames) * 100, 1),
                'ban_rate' => round(($bans / $totalGames) * 100, 1),
                'kills' => $stat['kills'],
                'deaths' => $stat['deaths'],
                'assists' => $stat['assists'],
                'kda' => $postGames > 0
                    ? round(($stat['kills'] + $stat['assists']) / max(1, $stat['deaths']), 2)
                    : null,
            ];
        }

        return [
            'games' => $totalGames,
            'heroes' => $result,
        ];
    }

    /**
     * Aggregate per-player post-match statistics across all recorded games in the event.
     *
     * @return list<array<string, mixed>>
     */
    public function eventPlayerStats(OverlayMatch $match): array
    {
        $eventSlug = $this->resolveEventSlug($match->tournament_name);
        $eventMatchIds = $match->tournament_event_id
            ? OverlayMatch::query()
                ->where('tournament_event_id', $match->tournament_event_id)
                ->pluck('id')
                ->all()
            : [];

        $games = MatchGame::query()
            ->whereNotNull('post_match_data')
            ->where(function ($query) use ($eventSlug, $eventMatchIds): void {
                $query->where('event_slug', $eventSlug);
                if ($eventMatchIds !== []) {
                    $query->orWhereIn('overlay_match_id', $eventMatchIds);
                }
            })
            ->orderBy('id')
            ->get(['blue_team_name', 'red_team_name', 'winner', 'post_match_data']);

        $buckets = [];

        foreach ($games as $game) {
            $postData = is_array($game->post_match_data) ? $game->post_match_data : null;
            if ($postData === null) {
                continue;
            }

            $winner = $game->winner ?? ($postData['winner_side'] ?? null);

            foreach (['blue', 'red'] as $side) {
                $players = is_array($postData[$side.'_players'] ?? null) ? $postData[$side.'_players'] : [];
                $teamName = (string) ($side === 'blue' ? $game->blue_team_name : $game->red_team_name);
                $won = $winner === $side;

                foreach ($players as $player) {
                    if (! is_array($player)) {
                        continue;
                    }
                    $name = trim((string) ($player['name'] ?? ''));
                    if ($name === '') {
                        continue;
                    }

                    $key = strtolower($name).'|'.strtolower(trim($teamName));
                    if (! isset($buckets[$key])) {
                        $buckets[$key] = [
                            'name' => $name,
                            'team_name' => $teamName,
                            'games' => 0,
                            'wins' => 0,
                            'kills' => 0,
                            'deaths' => 0,
                            'assists' => 0,
                            'gold_sum' => 0,
                            'rating_sum' => 0.0,
                            'rating_games' => 0,
                            'dmg_rate_sum' => 0,
                            'fight_rate_sum' => 0,
                            'mvp_count' => 0,
                            'hero_ids' => [],
                        ];
                    }

                    $buckets[$key]['name'] = $name;
                    $buckets[$key]['games']++;
                    if ($won) {
                        $buckets[$key]['wins']++;
                    }
                    $buckets[$key]['kills'] += max(0, (int) ($player['kill_num'] ?? 0));
                    $buckets[$key]['deaths'] += max(0, (int) ($player['dead_num'] ?? 0));
                    $buckets[$key]['assists'] += max(0, (int) ($player['assist_num'] ?? 0));
                    $buckets[$key]['gold_sum'] += max(0, (int) ($player['gold_total'] ?? 0));

                    $score = (float) ($player['score'] ?? 0);
                    if ($score > 0) {
                        $buckets[$key]['rating_sum'] += $score;
                        $buckets[$key]['rating_games']++;
                    }

                    $buckets[$key]['dmg_rate_sum'] += max(0, min(100, (int) ($player['hero_hurt_rate'] ?? 0)));
                    $buckets[$key]['fight_rate_sum'] += max(0, min(100, (int) ($player['fight_rate'] ?? 0)));
                    if (! empty($player['is_mvp'])) {
                        $buckets[$key]['mvp_count']++;
                    }

                    if (is_numeric($player['local_hero_id'] ?? null)) {
                        $buckets[$key]['hero_ids'][] = (int) $player['local_hero_id'];
                    }
                }
            }
        }

        $rows = [];
        foreach ($buckets as $stat) {
            $g = max(1, $stat['games']);
            $rows[] = [
                'name' => $stat['name'],
                'team_name' => $stat['team_name'],
                'games' => $stat['games'],
                'wins' => $stat['wins'],
                'win_rate' => round(($stat['wins'] / $g) * 100, 1),
                'kills' => $stat['kills'],
                'deaths' => $stat['deaths'],
                'assists' => $stat['assists'],
                'avg_kills' => round($stat['kills'] / $g, 1),
                'avg_deaths' => round($stat['deaths'] / $g, 1),
                'avg_assists' => round($stat['assists'] / $g, 1),
                'kda' => round(($stat['kills'] + $stat['assists']) / max(1, $stat['deaths']), 2),
                'avg_gold' => (int) round($stat['gold_sum'] / $g),
                'avg_rating' => $stat['rating_games'] > 0
                    ? round($stat['rating_sum'] / $stat['rating_games'], 1)
                    : 0.0,
                'avg_dmg_rate' => (int) round($stat['dmg_rate_sum'] / $g),
                'avg_fight_rate' => (int) round($stat['fight_rate_sum'] / $g),
                'mvp_count' => $stat['mvp_count'],
                'hero_ids' => array_values(array_unique($stat['hero_ids'])),
            ];
        }

        usort($rows, function (array $a, array $b): int {
            return [$b['mvp_count'], $b['avg_rating'], $b['kda'], $b['kills']]
                <=> [$a['mvp_count'], $a['avg_rating'], $a['kda'], $a['kills']];
        });

        return $rows;
    }

    /**
     * Collect all hero IDs from the previous game if present.
     *
     * @return list<int>
     */
    public function previousGameHeroIds(OverlayMatch $match): array
    {
        $gameNumber = (int) $match->game_number;
        if ($gameNumber <= 1 || ! is_string($match->series_key) || $match->series_key === '') {
            return [];
        }

        $prev = MatchGame::query()
            ->where('series_key', $match->series_key)
            ->where('game_number', $gameNumber - 1)
            ->first(['blue_picks', 'red_picks']);

        if ($prev === null) {
            return [];
        }

        return array_values(array_unique(array_merge(
            $this->nonNullIntIds($prev->blue_picks ?? []),
            $this->nonNullIntIds($prev->red_picks ?? []),
        )));
    }

    /**
     * @param  array<int, mixed>  $raw
     * @return list<int|null>
     */
    private function normalizeSlotIds(array $raw): array
    {
        $slots = [];
        for ($i = 0; $i < 5; $i++) {
            $val = $raw[$i] ?? null;
            $slots[] = is_numeric($val) ? (int) $val : null;
        }

        return $slots;
    }

    /**
     * @param  array<int, mixed>  $raw
     * @return list<int>
     */
    private function nonNullIntIds(array $raw): array
    {
        $out = [];
        foreach ($raw as $val) {
            if (is_numeric($val)) {
                $out[] = (int) $val;
            }
        }

        return $out;
    }

    private function sameTeamName(?string $a, ?string $b): bool
    {
        $na = strtolower(trim((string) $a));
        $nb = strtolower(trim((string) $b));

        return $na !== '' && $na === $nb;
    }
}
