<?php

use App\Models\OverlayMatch;
use App\Models\Team;
use App\Models\TournamentEvent;
use App\Models\User;
use App\Services\TeamExcelImportService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->actingAs(User::factory()->create());
});

it('imports scheduled matches from csv by team name or tag, with optional scores', function (): void {
    $event = TournamentEvent::factory()->create();
    $onic = Team::factory()->create(['tournament_event_id' => $event->id, 'name' => 'ONIC Esports', 'tag' => 'ONIC']);
    $evos = Team::factory()->create(['tournament_event_id' => $event->id, 'name' => 'EVOS Glory', 'tag' => 'EVOS']);

    $csv = "label,blue_team,red_team,format,blue_score,red_score\n"
        ."Semifinal 1,ONIC Esports,evos,BO3,2,0\n"
        ."Semifinal 2,ONIC,Tim Hantu,BO3,,\n";
    $file = UploadedFile::fake()->createWithContent('jadwal.csv', $csv);

    $response = $this->postJson(route('studio.matches.import', $event), ['file' => $file])
        ->assertOk()
        ->assertJsonPath('import_summary.created', 1)
        ->assertJsonPath('import_summary.skipped', 1);

    expect($response->json('import_summary.errors'))->toHaveCount(1);

    $match = OverlayMatch::query()->where('tournament_event_id', $event->id)->firstOrFail();
    expect($match->blue_team_id)->toBe($onic->id)
        ->and($match->red_team_id)->toBe($evos->id)
        ->and($match->blue_series_score)->toBe(2)
        ->and($match->status)->toBe('finished');

    $this->postJson(route('studio.matches.import', $event), ['file' => UploadedFile::fake()->createWithContent('jadwal.csv', $csv)])
        ->assertJsonPath('import_summary.created', 0);
});

it('serves the match schedule import template', function (): void {
    $this->get(route('studio.matches.import_template'))->assertOk();
});

it('updates the series score once when an mlbb match id reveals the winner', function (): void {
    $match = OverlayMatch::firstOrCreateDefault();

    Http::fake([
        'https://sg-api.mobilelegends.com/matchTools/v1/getMatchUrl*' => Http::response([
            'code' => 0,
            'message' => 'OK',
            'data' => [
                'status' => 'result',
                'battleData' => ['win_camp' => 2, 'player_list' => []],
            ],
        ], 200),
    ]);

    $payload = ['game_number' => 1, 'match_id' => '6b1c08e8292f5c4430fe5749'];

    $this->postJson(route('matches.games.mlbb_result', $match), $payload)
        ->assertOk()
        ->assertJsonPath('match.red_series_score', 1)
        ->assertJsonPath('match.blue_series_score', 0);

    $this->postJson(route('matches.games.mlbb_result', $match), $payload)
        ->assertJsonPath('match.red_series_score', 1);
});

it('resets the schedule and the team list of an event', function (): void {
    $this->actingAs(User::factory()->create());
    $event = TournamentEvent::factory()->create();
    $teams = Team::factory()->count(2)->create(['tournament_event_id' => $event->id]);
    OverlayMatch::factory()->create([
        'tournament_event_id' => $event->id,
        'blue_team_id' => $teams[0]->id,
        'red_team_id' => $teams[1]->id,
    ]);

    $this->deleteJson(route('studio.matches.reset', $event))->assertOk()->assertJsonCount(0, 'matches');
    expect(OverlayMatch::query()->where('tournament_event_id', $event->id)->count())->toBe(0);

    $this->deleteJson(route('studio.teams.reset', $event))->assertOk()->assertJsonCount(0, 'teams');
    expect(Team::query()->where('tournament_event_id', $event->id)->count())->toBe(0);
});

it('builds templates from existing data', function (): void {
    $event = TournamentEvent::factory()->create();
    $team = Team::factory()->create(['tournament_event_id' => $event->id, 'name' => 'Zeta Unique FC']);

    $binary = app(TeamExcelImportService::class)->generateTemplateXlsx([$team]);
    $path = tempnam(sys_get_temp_dir(), 'tpl');
    file_put_contents($path, $binary);
    $zip = new ZipArchive;
    $zip->open($path);

    expect($zip->getFromName('xl/worksheets/sheet1.xml'))->toContain('Zeta Unique FC')->not->toContain('ONIC Esports');
});

it('serves both templates through the studio routes', function (): void {
    $this->actingAs(User::factory()->create());
    $this->get(route('studio.matches.import_template'))->assertOk();
    $this->get(route('studio.teams.import_template'))->assertOk();
});
