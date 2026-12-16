<?php

use App\Models\Hero;
use App\Models\MatchGame;
use App\Models\OverlayMatch;
use App\Models\Team;
use App\Models\TournamentEvent;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->actingAs(User::factory()->create());
});

test('operator can save mlbb matchId per game and switch victory overlay between game 1, 2, 3', function (): void {
    $match = OverlayMatch::firstOrCreateDefault();
    $aamon = Hero::factory()->create(['external_id' => 109, 'name' => 'Aamon']);
    $hylos = Hero::factory()->create(['external_id' => 49, 'name' => 'Hylos']);

    Http::fake([
        'https://sg-api.mobilelegends.com/matchTools/v1/getMatchUrl*' => Http::response([
            'code' => 0,
            'message' => 'OK',
            'data' => [
                'name' => 'MLBB Game 20261211',
                'status' => 'result',
                'battleData' => [
                    'win_camp' => 2,
                    'blue_camp_kill' => 1,
                    'red_camp_kill' => 0,
                    'battleidStr' => '637795902154344995',
                    'end_time' => '2026-12-11 06:37:51',
                    'game_time' => 90,
                    'player_list' => [
                        [
                            'name' => 'iNoobiee',
                            'camp' => 1,
                            'heroid' => 109,
                            'battle_skill_id' => 20020,
                            'kill_num' => 0,
                            'dead_num' => 1,
                            'assist_num' => 0,
                            'gold_total' => 547,
                            'max_level' => 2,
                            'score' => 6,
                            'grade' => 3,
                            'is_mvp' => false,
                            'hero_hurt' => 74,
                            'hero_hurt_rate' => 100,
                            'hurted' => 2750,
                            'hurted_rate' => 100,
                            'tower_hurt' => 0,
                            'tower_hurt_rate' => 0,
                            'destroy_Tower_num' => 0,
                            'fight_rate' => 0,
                            'equip_list' => [0, 0, 0, 0, 0, 0],
                        ],
                        [
                            'name' => 'MaxGaming',
                            'camp' => 2,
                            'heroid' => 49,
                            'battle_skill_id' => 20050,
                            'kill_num' => 1,
                            'dead_num' => 0,
                            'assist_num' => 0,
                            'gold_total' => 954,
                            'max_level' => 3,
                            'score' => 9,
                            'grade' => 1,
                            'is_mvp' => true,
                            'hero_hurt' => 2394,
                            'hero_hurt_rate' => 100,
                            'hurted' => 115,
                            'hurted_rate' => 100,
                            'tower_hurt' => 0,
                            'tower_hurt_rate' => 0,
                            'destroy_Tower_num' => 0,
                            'fight_rate' => 100,
                            'equip_list' => [3562, 0, 0, 0, 0, 0],
                        ],
                        [
                            'name' => '',
                            'camp' => 0,
                            'heroid' => 0,
                        ],
                    ],
                ],
            ],
        ], 200),
    ]);

    // Paste full URL for Game 1 and raw matchId for Game 2.
    $res1 = $this->postJson(route('matches.games.mlbb_result', $match), [
        'game_number' => 1,
        'match_id' => 'https://sg-api.mobilelegends.com/matchTools/v1/getMatchUrl?matchId=6b1c08e8292f5c4430fe5749&_t=1796999807796',
    ])->assertOk();

    $res1
        ->assertJsonPath('mlbb_match_id', '6b1c08e8292f5c4430fe5749')
        ->assertJsonPath('match.series_games.0.game_number', 1)
        ->assertJsonPath('match.series_games.0.mlbb_match_id', '6b1c08e8292f5c4430fe5749')
        ->assertJsonPath('match.series_games.0.post_match_data.winner_side', 'red')
        ->assertJsonPath('match.series_games.0.post_match_data.blue_players.0.local_hero_id', $aamon->id)
        ->assertJsonPath('match.series_games.0.post_match_data.red_players.0.local_hero_id', $hylos->id)
        ->assertJsonPath('match.series_games.0.post_match_data.red_players.0.is_mvp', true);

    $this->postJson(route('matches.games.mlbb_result', $match), [
        'game_number' => 2,
        'match_id' => '7c2d19f9303e6d5541af6850',
    ])->assertOk();

    expect(MatchGame::query()->where('series_key', $match->fresh()->series_key)->count())->toBe(2);

    // Switch victory overlay to display Game 1, then Game 2, then back to main Victory screen.
    $this->postJson(route('matches.game.update', $match), [
        'action' => 'set_victory_game',
        'game_number' => 1,
    ])->assertOk()
        ->assertJsonPath('match.active_scene', 'victory')
        ->assertJsonPath('match.victory_game_number', 1);

    $this->postJson(route('matches.game.update', $match), [
        'action' => 'set_victory_game',
        'game_number' => 2,
    ])->assertOk()
        ->assertJsonPath('match.victory_game_number', 2);

    $this->postJson(route('matches.game.update', $match), [
        'action' => 'set_victory_game',
        'game_number' => null,
    ])->assertOk()
        ->assertJsonPath('match.victory_game_number', null);
});

test('invalid mlbb matchId returns validation error', function (): void {
    $match = OverlayMatch::firstOrCreateDefault();

    $this->postJson(route('matches.games.mlbb_result', $match), [
        'game_number' => 1,
        'match_id' => 'bad',
    ])->assertStatus(422);
});

test('operator can save post-match game statistics extracted from a screenshot without match_id', function (): void {
    $match = OverlayMatch::firstOrCreateDefault();
    $fanny = Hero::factory()->create(['external_id' => 17, 'name' => 'Fanny']);
    $tigreal = Hero::factory()->create(['external_id' => 6, 'name' => 'Tigreal']);

    $response = $this->postJson(route('matches.games.mlbb_result', $match), [
        'game_number' => 1,
        'post_match_data' => [
            'battle_id' => '637795902154344995',
            'game_time' => 872,
            'winner_side' => 'blue',
            'blue_kills' => 20,
            'red_kills' => 10,
            'blue_players' => [
                [
                    'name' => 'Kairi',
                    'local_hero_id' => $fanny->id,
                    'kill_num' => 10,
                    'dead_num' => 2,
                    'assist_num' => 6,
                    'gold_total' => 14250,
                    'max_level' => 15,
                    'score' => 11.4,
                    'is_mvp' => true,
                    'hero_hurt_rate' => 34,
                ],
            ],
            'red_players' => [
                [
                    'name' => 'Kiboy',
                    'local_hero_id' => $tigreal->id,
                    'kill_num' => 1,
                    'dead_num' => 5,
                    'assist_num' => 7,
                    'gold_total' => 8900,
                    'max_level' => 13,
                    'score' => 6.8,
                    'is_mvp' => false,
                    'hero_hurt_rate' => 12,
                ],
            ],
        ],
    ]);

    $response->assertOk()
        ->assertJsonPath('source', 'screenshot')
        ->assertJsonPath('mlbb_match_id', null)
        ->assertJsonPath('match.blue_series_score', 1)
        ->assertJsonPath('match.series_games.0.winner', 'blue')
        ->assertJsonPath('match.series_games.0.post_match_data.source', 'screenshot')
        ->assertJsonPath('match.series_games.0.post_match_data.battle_id', '637795902154344995')
        ->assertJsonPath('match.series_games.0.post_match_data.game_time', 872)
        ->assertJsonPath('match.series_games.0.post_match_data.blue_kills', 20)
        ->assertJsonPath('match.series_games.0.post_match_data.red_kills', 10)
        ->assertJsonPath('match.series_games.0.post_match_data.blue_players.0.heroid', 17)
        ->assertJsonPath('match.series_games.0.post_match_data.blue_players.0.fight_rate', 80)
        ->assertJsonPath('match.series_games.0.post_match_data.blue_players.0.is_mvp', true)
        ->assertJsonPath('match.series_games.0.post_match_data.red_players.0.heroid', 6)
        ->assertJsonPath('match.series_games.0.post_match_data.red_players.0.fight_rate', 80);
});

test('saving screenshot stats validates required fields when match_id is omitted', function (): void {
    $match = OverlayMatch::firstOrCreateDefault();

    $this->postJson(route('matches.games.mlbb_result', $match), [
        'game_number' => 1,
    ])->assertUnprocessable()
        ->assertJsonValidationErrors(['match_id', 'post_match_data']);

    $this->postJson(route('matches.games.mlbb_result', $match), [
        'game_number' => 1,
        'post_match_data' => [
            'game_time' => 600,
            'winner_side' => 'green',
            'blue_kills' => 10,
            'red_kills' => 5,
            'blue_players' => [],
            'red_players' => [],
        ],
    ])->assertUnprocessable()
        ->assertJsonValidationErrors([
            'post_match_data.winner_side',
            'post_match_data.blue_players',
            'post_match_data.red_players',
        ]);
});

test('saving post-match stats automatically updates player names on match and teams and feeds into event statistics', function (): void {
    $event = TournamentEvent::factory()->create(['name' => 'MPL Test Cup']);
    $blueTeam = Team::factory()->create([
        'tournament_event_id' => $event->id,
        'name' => 'ONIC',
        'players' => ['[Player 1]', '[Player 2]', '[Player 3]', '[Player 4]', '[Player 5]'],
    ]);
    $redTeam = Team::factory()->create([
        'tournament_event_id' => $event->id,
        'name' => 'RRQ',
        'players' => ['[Player 1]', '[Player 2]', '[Player 3]', '[Player 4]', '[Player 5]'],
    ]);
    $match = OverlayMatch::factory()->create([
        'tournament_event_id' => $event->id,
        'tournament_name' => $event->name,
        'blue_team_id' => $blueTeam->id,
        'red_team_id' => $redTeam->id,
        'blue_team_name' => $blueTeam->name,
        'red_team_name' => $redTeam->name,
        'blue_players' => $blueTeam->players,
        'red_players' => $redTeam->players,
    ]);

    $fanny = Hero::factory()->create(['external_id' => 17, 'name' => 'Fanny']);
    $ling = Hero::factory()->create(['external_id' => 84, 'name' => 'Ling']);

    $res1 = $this->postJson(route('matches.games.mlbb_result', $match), [
        'game_number' => 1,
        'post_match_data' => [
            'game_time' => 900,
            'winner_side' => 'blue',
            'blue_kills' => 15,
            'red_kills' => 8,
            'blue_players' => [
                [
                    'name' => 'Kairi',
                    'local_hero_id' => $fanny->id,
                    'kill_num' => 8,
                    'dead_num' => 1,
                    'assist_num' => 4,
                    'gold_total' => 14000,
                    'max_level' => 15,
                    'score' => 11.2,
                    'is_mvp' => true,
                    'hero_hurt_rate' => 35,
                ],
                [
                    'name' => 'Sanz',
                    'local_hero_id' => null,
                    'kill_num' => 3,
                    'dead_num' => 2,
                    'assist_num' => 7,
                    'gold_total' => 11000,
                    'max_level' => 15,
                    'score' => 9.0,
                    'is_mvp' => false,
                ],
            ],
            'red_players' => [
                [
                    'name' => 'Skylar',
                    'local_hero_id' => $ling->id,
                    'kill_num' => 4,
                    'dead_num' => 4,
                    'assist_num' => 2,
                    'gold_total' => 10500,
                    'max_level' => 14,
                    'score' => 7.4,
                    'is_mvp' => false,
                    'hero_hurt_rate' => 30,
                ],
            ],
        ],
    ])->assertOk();

    // Player names automatically synced to OverlayMatch, MatchGame, and Team records.
    $res1
        ->assertJsonPath('match.blue_players.0', 'Kairi')
        ->assertJsonPath('match.blue_players.1', 'Sanz')
        ->assertJsonPath('match.blue_players.2', '[Player 3]')
        ->assertJsonPath('match.red_players.0', 'Skylar')
        ->assertJsonPath('eventGamesCount', 1)
        ->assertJsonPath("allEventStats.{$fanny->id}.picks", 1)
        ->assertJsonPath("allEventStats.{$fanny->id}.wins", 1)
        ->assertJsonPath("allEventStats.{$fanny->id}.kda", 12)
        ->assertJsonPath("allEventStats.{$ling->id}.picks", 1)
        ->assertJsonPath("allEventStats.{$ling->id}.wins", 0)
        ->assertJsonPath('eventPlayerStats.0.name', 'Kairi')
        ->assertJsonPath('eventPlayerStats.0.team_name', 'ONIC')
        ->assertJsonPath('eventPlayerStats.0.mvp_count', 1)
        ->assertJsonPath('eventPlayerStats.0.kda', 12);

    expect($blueTeam->fresh()->players[0])->toBe('Kairi')
        ->and($blueTeam->fresh()->players[1])->toBe('Sanz')
        ->and($redTeam->fresh()->players[0])->toBe('Skylar');

    // Game 2 accumulates player and hero stats across the event.
    $res2 = $this->postJson(route('matches.games.mlbb_result', $match), [
        'game_number' => 2,
        'post_match_data' => [
            'game_time' => 1020,
            'winner_side' => 'blue',
            'blue_kills' => 12,
            'red_kills' => 6,
            'blue_players' => [
                [
                    'name' => 'Kairi',
                    'local_hero_id' => $fanny->id,
                    'kill_num' => 6,
                    'dead_num' => 1,
                    'assist_num' => 4,
                    'gold_total' => 12000,
                    'max_level' => 15,
                    'score' => 10.4,
                    'is_mvp' => true,
                    'hero_hurt_rate' => 31,
                ],
            ],
            'red_players' => [
                [
                    'name' => 'Skylar',
                    'local_hero_id' => $ling->id,
                    'kill_num' => 3,
                    'dead_num' => 2,
                    'assist_num' => 1,
                    'gold_total' => 9500,
                    'max_level' => 14,
                    'score' => 7.0,
                    'is_mvp' => false,
                ],
            ],
        ],
    ])->assertOk();

    $res2
        ->assertJsonPath('eventGamesCount', 2)
        ->assertJsonPath("allEventStats.{$fanny->id}.picks", 2)
        ->assertJsonPath("allEventStats.{$fanny->id}.wins", 2)
        ->assertJsonPath('eventPlayerStats.0.name', 'Kairi')
        ->assertJsonPath('eventPlayerStats.0.games', 2)
        ->assertJsonPath('eventPlayerStats.0.wins', 2)
        ->assertJsonPath('eventPlayerStats.0.kills', 14)
        ->assertJsonPath('eventPlayerStats.0.deaths', 2)
        ->assertJsonPath('eventPlayerStats.0.assists', 8)
        ->assertJsonPath('eventPlayerStats.0.kda', 11)
        ->assertJsonPath('eventPlayerStats.0.avg_gold', 13000)
        ->assertJsonPath('eventPlayerStats.0.avg_rating', 10.8)
        ->assertJsonPath('eventPlayerStats.0.mvp_count', 2);

    // Resetting event statistics clears recorded games and stats while preserving teams and matches.
    $this->deleteJson(route('studio.events.stats.reset', $event))
        ->assertOk()
        ->assertJsonPath('eventGamesCount', 0)
        ->assertJsonPath('allEventStats', [])
        ->assertJsonPath('eventPlayerStats', [])
        ->assertJsonCount(2, 'teams')
        ->assertJsonCount(1, 'matches');

    expect(MatchGame::query()->where('overlay_match_id', $match->id)->count())->toBe(0);
});

test('swapping teams on a saved post-match game flips winner, series score, players, and event stats cleanly', function (): void {
    $event = TournamentEvent::factory()->create(['name' => 'Swap Cup']);
    $blueTeam = Team::factory()->create(['tournament_event_id' => $event->id, 'name' => 'Alpha']);
    $redTeam = Team::factory()->create(['tournament_event_id' => $event->id, 'name' => 'Beta']);
    $match = OverlayMatch::factory()->create([
        'tournament_event_id' => $event->id,
        'tournament_name' => $event->name,
        'series_format' => 'BO3',
        'blue_team_id' => $blueTeam->id,
        'red_team_id' => $redTeam->id,
        'blue_team_name' => $blueTeam->name,
        'red_team_name' => $redTeam->name,
    ]);

    $fanny = Hero::factory()->create(['external_id' => 17, 'name' => 'Fanny']);
    $ling = Hero::factory()->create(['external_id' => 84, 'name' => 'Ling']);

    $bluePlayer = [
        'name' => 'PlayerBlue',
        'local_hero_id' => $fanny->id,
        'kill_num' => 9,
        'dead_num' => 1,
        'assist_num' => 5,
        'gold_total' => 13500,
        'max_level' => 15,
        'score' => 11.2,
        'is_mvp' => true,
        'hero_hurt_rate' => 35,
        'fight_rate' => 70,
    ];
    $redPlayer = [
        'name' => 'PlayerRed',
        'local_hero_id' => $ling->id,
        'kill_num' => 2,
        'dead_num' => 5,
        'assist_num' => 3,
        'gold_total' => 8200,
        'max_level' => 12,
        'score' => 5.5,
        'is_mvp' => false,
        'hero_hurt_rate' => 18,
        'fight_rate' => 50,
    ];

    $this->postJson(route('matches.games.mlbb_result', $match), [
        'game_number' => 1,
        'post_match_data' => [
            'game_time' => 780,
            'winner_side' => 'blue',
            'blue_kills' => 20,
            'red_kills' => 10,
            'blue_players' => [$bluePlayer],
            'red_players' => [$redPlayer],
        ],
    ])->assertOk()
        ->assertJsonPath('match.blue_series_score', 1)
        ->assertJsonPath('match.red_series_score', 0)
        ->assertJsonPath('match.series_games.0.winner', 'blue');

    // Swap teams on Game 1: red wins, scores flip 0-1, kills flip 10-20, players swap.
    $this->postJson(route('matches.games.mlbb_result', $match), [
        'game_number' => 1,
        'post_match_data' => [
            'game_time' => 780,
            'winner_side' => 'red',
            'blue_kills' => 10,
            'red_kills' => 20,
            'blue_players' => [$redPlayer],
            'red_players' => [$bluePlayer],
        ],
    ])->assertOk()
        ->assertJsonPath('match.blue_series_score', 0)
        ->assertJsonPath('match.red_series_score', 1)
        ->assertJsonPath('match.series_games.0.winner', 'red')
        ->assertJsonPath('match.blue_players.0', 'PlayerRed')
        ->assertJsonPath('match.red_players.0', 'PlayerBlue')
        ->assertJsonPath("allEventStats.{$fanny->id}.wins", 1)
        ->assertJsonPath("allEventStats.{$ling->id}.wins", 0);

    expect($blueTeam->fresh()->players[0])->toBe('PlayerRed')
        ->and($redTeam->fresh()->players[0])->toBe('PlayerBlue');
});
