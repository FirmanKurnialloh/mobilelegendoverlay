<?php

use App\Models\OverlayMatch;
use App\Models\Team;
use App\Models\TournamentEvent;
use App\Models\User;
use App\Services\TournamentBracketService;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

function bracketMatch(TournamentEvent $event, string $label, Team $blue, Team $red, int $blueScore = 0, int $redScore = 0): OverlayMatch
{
    return OverlayMatch::factory()->create([
        'tournament_event_id' => $event->id,
        'label' => $label,
        'series_format' => 'BO1',
        'blue_team_id' => $blue->id,
        'red_team_id' => $red->id,
        'blue_team_name' => $blue->name,
        'red_team_name' => $red->name,
        'blue_series_score' => $blueScore,
        'red_series_score' => $redScore,
    ]);
}

it('is empty when the event has no scheduled matches', function (): void {
    $event = TournamentEvent::factory()->create();
    Team::factory()->count(4)->create(['tournament_event_id' => $event->id]);

    expect(app(TournamentBracketService::class)->build($event))->toBe(['rounds' => [], 'champion' => null]);
});

it('builds rounds from schedule labels and fills the missing final', function (): void {
    $event = TournamentEvent::factory()->create();
    [$first, $second, $third, $fourth] = Team::factory()->count(4)->create(['tournament_event_id' => $event->id]);

    bracketMatch($event, 'Semifinal 1', $first, $fourth, 1, 0);
    bracketMatch($event, 'Semifinal 2', $second, $third, 0, 1);

    $bracket = app(TournamentBracketService::class)->build($event);

    expect($bracket['rounds'])->toHaveCount(2)
        ->and($bracket['rounds'][0]['name'])->toBe('Semifinal')
        ->and($bracket['rounds'][0]['nodes'])->toHaveCount(2)
        ->and($bracket['rounds'][0]['nodes'][0]['slots'][0]['is_winner'])->toBeTrue()
        ->and($bracket['rounds'][1]['name'])->toBe('Final')
        ->and($bracket['rounds'][1]['nodes'][0]['slots'][0]['team'])->toBeNull()
        ->and($bracket['champion'])->toBeNull();
});

it('splits unlabelled schedule order into halving rounds and exposes the champion in the overlay payload', function (): void {
    $event = TournamentEvent::factory()->create();
    [$first, $second, $third, $fourth] = Team::factory()->count(4)->create(['tournament_event_id' => $event->id]);

    $opening = bracketMatch($event, 'Match 1', $fourth, $first, 0, 1);
    bracketMatch($event, 'Match 2', $second, $third, 1, 0);
    bracketMatch($event, 'Match 3', $first, $second, 1, 0);

    $bracket = $opening->fresh()->toOverlayPayload()['bracket'];

    expect($bracket['rounds'])->toHaveCount(2)
        ->and($bracket['rounds'][0]['nodes'])->toHaveCount(2)
        ->and($bracket['rounds'][1]['nodes'])->toHaveCount(1)
        ->and($bracket['champion']['id'])->toBe($first->id);
});

it('allows switching the overlay to the bracket scene', function (): void {
    $this->actingAs(User::factory()->create());
    $match = OverlayMatch::firstOrCreateDefault();

    $this->postJson(route('matches.draft.action', $match), [
        'action' => 'set_scene',
        'scene' => 'bracket',
    ])
        ->assertOk()
        ->assertJsonPath('match.active_scene', 'bracket');
});

it('generates a bracket into the schedule with byes and advances winners automatically', function (): void {
    $this->actingAs(User::factory()->create());
    $event = TournamentEvent::factory()->create();
    $teams = Team::factory()->count(6)->create(['tournament_event_id' => $event->id]);

    $this->postJson(route('studio.bracket.generate', $event), [
        'team_ids' => $teams->pluck('id')->all(),
        'seeding' => 'order',
        'round_formats' => ['BO1', 'BO5', 'BO3'],
    ])->assertOk()->assertJsonPath('bracket_summary.created', 5);

    $matches = OverlayMatch::query()->where('tournament_event_id', $event->id)->get();
    $quarter = $matches->where('bracket_round', 1)->sortBy('bracket_position')->values();
    expect($quarter)->toHaveCount(2)
        ->and($matches->firstWhere('bracket_round', 2)->series_format)->toBe('BO5')
        ->and($matches->firstWhere('bracket_round', 3)->series_format)->toBe('BO3');

    $semiOne = $matches->where('bracket_round', 2)->firstWhere('bracket_position', 0);
    expect($semiOne->blue_team_id)->toBe($teams[0]->id)->and($semiOne->red_team_id)->toBeNull();

    $first = $quarter[0];
    $first->blue_series_score = 1;
    $first->save();

    expect($semiOne->fresh()->red_team_id)->toBe($first->blue_team_id);

    $this->postJson(route('studio.bracket.generate', $event), [
        'team_ids' => $teams->take(2)->pluck('id')->all(),
        'seeding' => 'random',
        'round_formats' => ['BO1'],
    ])->assertOk();
    expect(OverlayMatch::query()->where('tournament_event_id', $event->id)->count())->toBe(1);
});

it('updates and preserves standby view mode and loop duration across draft reset and next game', function (): void {
    $this->actingAs(User::factory()->create());
    $match = OverlayMatch::firstOrCreateDefault();

    $this->postJson(route('matches.draft.action', $match), [
        'action' => 'set_standby_view',
        'standby_view' => 'loop',
        'standby_loop_seconds' => 15,
    ])
        ->assertOk()
        ->assertJsonPath('match.draft_state.standby_view', 'loop')
        ->assertJsonPath('match.draft_state.standby_loop_seconds', 15);

    $this->postJson(route('matches.draft.action', $match), [
        'action' => 'set_standby_view',
        'standby_view' => 'bracket',
    ])
        ->assertOk()
        ->assertJsonPath('match.draft_state.standby_view', 'bracket')
        ->assertJsonPath('match.draft_state.standby_loop_seconds', 15);

    $this->postJson(route('matches.draft.action', $match), [
        'action' => 'reset',
    ])
        ->assertOk()
        ->assertJsonPath('match.draft_state.standby_view', 'bracket')
        ->assertJsonPath('match.draft_state.standby_loop_seconds', 15);

    $this->postJson(route('matches.game.update', $match), [
        'action' => 'next_game',
    ])
        ->assertOk()
        ->assertJsonPath('match.draft_state.standby_view', 'bracket')
        ->assertJsonPath('match.draft_state.standby_loop_seconds', 15);
});

it('validates standby view mode and loop duration bounds', function (): void {
    $this->actingAs(User::factory()->create());
    $match = OverlayMatch::firstOrCreateDefault();

    $this->postJson(route('matches.draft.action', $match), [
        'action' => 'set_standby_view',
        'standby_view' => 'invalid_mode',
    ])->assertUnprocessable()
        ->assertJsonValidationErrors(['standby_view']);

    $this->postJson(route('matches.draft.action', $match), [
        'action' => 'set_standby_view',
        'standby_view' => 'loop',
        'standby_loop_seconds' => 2,
    ])->assertUnprocessable()
        ->assertJsonValidationErrors(['standby_loop_seconds']);

    $this->postJson(route('matches.draft.action', $match), [
        'action' => 'set_standby_view',
        'standby_view' => 'loop',
        'standby_loop_seconds' => 121,
    ])->assertUnprocessable()
        ->assertJsonValidationErrors(['standby_loop_seconds']);
});

it('updates match score from the schedule page, toggles finished status, and advances bracket winner', function (): void {
    $this->actingAs(User::factory()->create());
    $event = TournamentEvent::factory()->create();
    $teams = Team::factory()->count(4)->create(['tournament_event_id' => $event->id]);

    $this->postJson(route('studio.bracket.generate', $event), [
        'team_ids' => $teams->pluck('id')->all(),
        'seeding' => 'order',
        'round_formats' => ['BO3', 'BO5'],
    ])->assertOk();

    $semiOne = OverlayMatch::query()
        ->where('tournament_event_id', $event->id)
        ->where('bracket_round', 1)
        ->where('bracket_position', 0)
        ->firstOrFail();

    $final = OverlayMatch::query()
        ->where('tournament_event_id', $event->id)
        ->where('bracket_round', 2)
        ->firstOrFail();

    $this->patchJson(route('studio.matches.score', $semiOne), [
        'blue_series_score' => 2,
        'red_series_score' => 1,
    ])->assertOk();

    expect($semiOne->fresh()->blue_series_score)->toBe(2)
        ->and($semiOne->fresh()->red_series_score)->toBe(1)
        ->and($semiOne->fresh()->status)->toBe('finished')
        ->and($final->fresh()->blue_team_id)->toBe($semiOne->blue_team_id);

    // Lowering score back to unfinished restores scheduled status.
    $this->patchJson(route('studio.matches.score', $semiOne), [
        'blue_series_score' => 1,
        'red_series_score' => 1,
    ])->assertOk();

    expect($semiOne->fresh()->blue_series_score)->toBe(1)
        ->and($semiOne->fresh()->red_series_score)->toBe(1)
        ->and($semiOne->fresh()->status)->toBe('scheduled');

    // Out-of-range score fails validation.
    $this->patchJson(route('studio.matches.score', $semiOne), [
        'blue_series_score' => 5,
        'red_series_score' => -1,
    ])->assertUnprocessable()
        ->assertJsonValidationErrors(['blue_series_score', 'red_series_score']);
});
