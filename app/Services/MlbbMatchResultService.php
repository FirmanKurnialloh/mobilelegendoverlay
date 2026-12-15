<?php

namespace App\Services;

use App\Models\Hero;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Support\Facades\Http;
use InvalidArgumentException;
use RuntimeException;
use Throwable;

class MlbbMatchResultService
{
    private const ENDPOINT = 'https://sg-api.mobilelegends.com/matchTools/v1/getMatchUrl';

    /**
     * Extract a clean MLBB matchId from either a raw ID or a full getMatchUrl link.
     */
    public function extractMatchId(string $rawInput): string
    {
        $trimmed = trim($rawInput);
        if ($trimmed === '') {
            throw new InvalidArgumentException('Match ID tidak boleh kosong.');
        }

        if (str_contains($trimmed, 'matchId=')) {
            $query = parse_url($trimmed, PHP_URL_QUERY);
            if (is_string($query)) {
                parse_str($query, $params);
                if (isset($params['matchId']) && is_string($params['matchId'])) {
                    $trimmed = trim($params['matchId']);
                }
            }
        }

        if (! preg_match('/^[a-zA-Z0-9_-]{6,64}$/', $trimmed)) {
            throw new InvalidArgumentException('Format Match ID tidak valid. Contoh: 6b1c08e8292f5c4430fe5749');
        }

        return $trimmed;
    }

    /**
     * Fetch and normalize post-match battleData from MLBB matchTools API.
     *
     * @return array<string, mixed>
     */
    public function fetchMatchResult(string $matchId): array
    {
        $userAgent = (string) config('services.mlbb_api.user_agent', 'MlbbStreamOverlay/1.0');

        try {
            $response = Http::withHeaders(['User-Agent' => $userAgent])
                ->acceptJson()
                ->connectTimeout(5)
                ->timeout(15)
                ->retry([200, 500], 0, function (Throwable $exception): bool {
                    return $exception instanceof ConnectionException
                        || ($exception instanceof RequestException
                            && ($exception->response->serverError() || $exception->response->status() === 429));
                })
                ->get(self::ENDPOINT, [
                    'matchId' => $matchId,
                    '_t' => (int) round(microtime(true) * 1000),
                ]);
        } catch (Throwable $exception) {
            throw new RuntimeException('Gagal menghubungi server MLBB: '.$exception->getMessage(), 0, $exception);
        }

        if (! $response->successful()) {
            throw new RuntimeException(sprintf('Server MLBB merespons HTTP %d.', $response->status()));
        }

        $payload = $response->json();
        if (! is_array($payload) || (int) ($payload['code'] ?? -1) !== 0) {
            $msg = is_array($payload) ? (string) ($payload['message'] ?? 'Unknown error') : 'Invalid JSON';
            throw new RuntimeException('API MLBB mengembalikan error: '.$msg);
        }

        $battleData = data_get($payload, 'data.battleData');
        if (! is_array($battleData)) {
            throw new RuntimeException('Data battleData belum tersedia untuk Match ID ini (match mungkin belum selesai).');
        }

        $rawPlayers = is_array($battleData['player_list'] ?? null) ? $battleData['player_list'] : [];
        $heroExternalIds = [];
        foreach ($rawPlayers as $player) {
            if (is_array($player) && (int) ($player['heroid'] ?? 0) > 0) {
                $heroExternalIds[] = (int) $player['heroid'];
            }
        }
        $heroExternalIds = array_values(array_unique($heroExternalIds));

        $localHeroMap = $heroExternalIds === []
            ? []
            : Hero::query()
                ->whereIn('external_id', $heroExternalIds)
                ->pluck('id', 'external_id')
                ->all();

        $bluePlayers = [];
        $redPlayers = [];

        foreach ($rawPlayers as $player) {
            if (! is_array($player)) {
                continue;
            }

            $camp = (int) ($player['camp'] ?? 0);
            $heroId = (int) ($player['heroid'] ?? 0);
            $name = trim((string) ($player['name'] ?? ''));

            if (($camp !== 1 && $camp !== 2) || ($heroId <= 0 && $name === '')) {
                continue;
            }

            $normalizedPlayer = [
                'name' => $name !== '' ? $name : 'Player',
                'camp' => $camp,
                'heroid' => $heroId,
                'local_hero_id' => isset($localHeroMap[$heroId]) ? (int) $localHeroMap[$heroId] : null,
                'battle_skill_id' => (int) ($player['battle_skill_id'] ?? 0),
                'kill_num' => (int) ($player['kill_num'] ?? 0),
                'dead_num' => (int) ($player['dead_num'] ?? 0),
                'assist_num' => (int) ($player['assist_num'] ?? 0),
                'gold_total' => (int) ($player['gold_total'] ?? 0),
                'max_level' => (int) ($player['max_level'] ?? 0),
                'score' => (float) ($player['score'] ?? 0),
                'grade' => (int) ($player['grade'] ?? 0),
                'is_mvp' => (bool) ($player['is_mvp'] ?? false),
                'hero_hurt' => (int) ($player['hero_hurt'] ?? 0),
                'hero_hurt_rate' => (int) ($player['hero_hurt_rate'] ?? 0),
                'hurted' => (int) ($player['hurted'] ?? 0),
                'hurted_rate' => (int) ($player['hurted_rate'] ?? 0),
                'tower_hurt' => (int) ($player['tower_hurt'] ?? 0),
                'tower_hurt_rate' => (int) ($player['tower_hurt_rate'] ?? 0),
                'destroy_tower_num' => (int) ($player['destroy_Tower_num'] ?? 0),
                'fight_rate' => (int) ($player['fight_rate'] ?? 0),
                'equip_list' => array_values(array_map(
                    'intval',
                    is_array($player['equip_list'] ?? null) ? $player['equip_list'] : [0, 0, 0, 0, 0, 0]
                )),
            ];

            if ($camp === 1) {
                $bluePlayers[] = $normalizedPlayer;
            } else {
                $redPlayers[] = $normalizedPlayer;
            }
        }

        $winCamp = (int) ($battleData['win_camp'] ?? 0);

        return [
            'match_id' => $matchId,
            'name' => (string) data_get($payload, 'data.name', ''),
            'battle_id' => (string) ($battleData['battleidStr'] ?? ($battleData['battleid'] ?? '')),
            'end_time' => (string) ($battleData['end_time'] ?? ''),
            'game_time' => (int) ($battleData['game_time'] ?? 0),
            'win_camp' => $winCamp,
            'winner_side' => $winCamp === 1 ? 'blue' : ($winCamp === 2 ? 'red' : null),
            'blue_kills' => (int) ($battleData['blue_camp_kill'] ?? 0),
            'red_kills' => (int) ($battleData['red_camp_kill'] ?? 0),
            'blue_players' => $bluePlayers,
            'red_players' => $redPlayers,
            'fetched_at' => now()->toIso8601String(),
        ];
    }

    /**
     * Normalize post-match statistics extracted from a screenshot or manual editor
     * into the same schema produced by the MLBB matchTools API.
     *
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function normalizeScreenshotResult(array $input): array
    {
        $rawBlue = is_array($input['blue_players'] ?? null) ? array_values($input['blue_players']) : [];
        $rawRed = is_array($input['red_players'] ?? null) ? array_values($input['red_players']) : [];

        $localHeroIds = [];
        foreach (array_merge($rawBlue, $rawRed) as $player) {
            if (is_array($player) && is_numeric($player['local_hero_id'] ?? null)) {
                $localHeroIds[] = (int) $player['local_hero_id'];
            }
        }
        $localHeroIds = array_values(array_unique($localHeroIds));

        $externalHeroMap = $localHeroIds === []
            ? []
            : Hero::query()
                ->whereIn('id', $localHeroIds)
                ->pluck('external_id', 'id')
                ->all();

        $blueKills = max(0, (int) ($input['blue_kills'] ?? 0));
        $redKills = max(0, (int) ($input['red_kills'] ?? 0));

        $normalizeSide = function (array $players, int $camp, int $teamKills) use ($externalHeroMap): array {
            $normalized = [];

            foreach (array_slice($players, 0, 5) as $idx => $player) {
                if (! is_array($player)) {
                    continue;
                }

                $localHeroId = is_numeric($player['local_hero_id'] ?? null) ? (int) $player['local_hero_id'] : null;
                $kills = max(0, (int) ($player['kill_num'] ?? 0));
                $deaths = max(0, (int) ($player['dead_num'] ?? 0));
                $assists = max(0, (int) ($player['assist_num'] ?? 0));
                $fightRate = isset($player['fight_rate']) && is_numeric($player['fight_rate'])
                    ? max(0, min(100, (int) $player['fight_rate']))
                    : ($teamKills > 0 ? min(100, (int) round((($kills + $assists) / $teamKills) * 100)) : 0);

                $name = trim((string) ($player['name'] ?? ''));

                $normalized[] = [
                    'name' => $name !== '' ? $name : 'Player '.($idx + 1),
                    'camp' => $camp,
                    'heroid' => $localHeroId !== null ? (int) ($externalHeroMap[$localHeroId] ?? 0) : 0,
                    'local_hero_id' => $localHeroId,
                    'battle_skill_id' => 0,
                    'kill_num' => $kills,
                    'dead_num' => $deaths,
                    'assist_num' => $assists,
                    'gold_total' => max(0, (int) ($player['gold_total'] ?? 0)),
                    'max_level' => max(1, min(15, (int) ($player['max_level'] ?? 15))),
                    'score' => round(max(0.0, min(30.0, (float) ($player['score'] ?? 0))), 1),
                    'grade' => 0,
                    'is_mvp' => (bool) ($player['is_mvp'] ?? false),
                    'hero_hurt' => 0,
                    'hero_hurt_rate' => max(0, min(100, (int) ($player['hero_hurt_rate'] ?? 0))),
                    'hurted' => 0,
                    'hurted_rate' => 0,
                    'tower_hurt' => 0,
                    'tower_hurt_rate' => 0,
                    'destroy_tower_num' => 0,
                    'fight_rate' => $fightRate,
                    'equip_list' => [0, 0, 0, 0, 0, 0],
                ];
            }

            return $normalized;
        };

        $winnerSide = in_array($input['winner_side'] ?? null, ['blue', 'red'], true)
            ? (string) $input['winner_side']
            : null;

        return [
            'match_id' => null,
            'source' => 'screenshot',
            'name' => '',
            'battle_id' => trim((string) ($input['battle_id'] ?? '')),
            'end_time' => now()->format('Y-m-d H:i:s'),
            'game_time' => max(0, (int) ($input['game_time'] ?? 0)),
            'win_camp' => $winnerSide === 'blue' ? 1 : ($winnerSide === 'red' ? 2 : 0),
            'winner_side' => $winnerSide,
            'blue_kills' => $blueKills,
            'red_kills' => $redKills,
            'blue_players' => $normalizeSide($rawBlue, 1, $blueKills),
            'red_players' => $normalizeSide($rawRed, 2, $redKills),
            'fetched_at' => now()->toIso8601String(),
        ];
    }
}
