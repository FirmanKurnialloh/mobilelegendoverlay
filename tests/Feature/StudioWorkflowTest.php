<?php

use App\Models\OverlayMatch;
use App\Models\Team;
use App\Models\TournamentEvent;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

test('operator can login, access studio panel, and logout', function (): void {
    $user = User::factory()->create([
        'email' => 'producer@studio.test',
        'password' => 'secret1234',
    ]);

    $this->get(route('login'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->component('Auth/Login'));

    $this->from(route('login'))
        ->post(route('login.store'), [
            'email' => 'producer@studio.test',
            'password' => 'wrong-password',
        ])
        ->assertRedirect(route('login'))
        ->assertSessionHasErrors('email');

    $this->assertGuest();

    $this->post(route('login.store'), [
        'email' => 'producer@studio.test',
        'password' => 'secret1234',
        'remember' => true,
    ])->assertRedirect(route('home'));

    $this->assertAuthenticatedAs($user);

    $this->post(route('logout'))->assertRedirect(route('login'));
    $this->assertGuest();
});

test('authenticated operator can generate an event with logos and clone existing teams', function (): void {
    Storage::fake('logos');
    $this->actingAs(User::factory()->create());

    $seedEvent = TournamentEvent::factory()->create(['name' => 'Season 15', 'slug' => 'season-15']);
    Team::factory()->count(2)->create(['tournament_event_id' => $seedEvent->id]);

    $response = $this->postJson(route('studio.events.store'), [
        'name' => 'MPL ID Season 16',
        'slug' => 'mpl-id-s16',
        'default_format' => 'BO5',
        'sponsor_name' => 'Studio Partner',
        'event_logo' => UploadedFile::fake()->image('event.png', 200, 200),
        'sponsor_logo' => UploadedFile::fake()->image('sponsor.webp', 200, 100),
        'clone_teams_from_event_id' => $seedEvent->id,
    ]);

    $response->assertCreated()
        ->assertJsonPath('activeEvent.name', 'MPL ID Season 16')
        ->assertJsonPath('activeEvent.slug', 'mpl-id-s16')
        ->assertJsonPath('activeEvent.default_format', 'BO5')
        ->assertJsonCount(2, 'teams')
        ->assertJsonPath('overlayUrls.master', route('overlay.master', ['match' => 'mpl-id-s16']));

    $createdEvent = TournamentEvent::query()->where('slug', 'mpl-id-s16')->firstOrFail();
    Storage::disk('logos')->assertExists($createdEvent->event_logo_path);
    Storage::disk('logos')->assertExists($createdEvent->sponsor_logo_path);
});

test('team crud syncs roster updates to active match and blocks deleting active match teams', function (): void {
    Storage::fake('logos');
    $this->actingAs(User::factory()->create());

    $event = TournamentEvent::factory()->create(['slug' => 'cup-open']);
    $alphaRes = $this->postJson(route('studio.teams.store', $event), [
        'name' => 'Team Alpha',
        'tag' => 'ALP',
        'coach_name' => 'Coach A',
        'logo' => UploadedFile::fake()->image('alpha.png', 120, 120),
        'players' => ['A1', 'A2', 'A3', 'A4', 'A5'],
    ])->assertCreated();

    $alphaId = $alphaRes->json('teams.0.id');
    $bravo = Team::factory()->create([
        'tournament_event_id' => $event->id,
        'name' => 'Team Bravo',
        'tag' => 'BRV',
    ]);
    $spare = Team::factory()->create([
        'tournament_event_id' => $event->id,
        'name' => 'Team Spare',
        'tag' => 'SPR',
    ]);

    // Create auto-populated match referencing Alpha and Bravo.
    $matchRes = $this->postJson(route('studio.matches.store', $event), [
        'label' => 'Semifinal 1',
        'series_format' => 'BO3',
        'blue_team_id' => $alphaId,
        'red_team_id' => $bravo->id,
    ])->assertCreated();

    $matchRes
        ->assertJsonPath('match.blue_team_name', 'Team Alpha')
        ->assertJsonPath('match.red_team_name', 'Team Bravo')
        ->assertJsonPath('match.blue_players.0', 'A1')
        ->assertJsonPath('match.draft_state.blue_coach_name', 'Coach A');

    // Selecting identical blue and red team fails validation.
    $this->postJson(route('studio.matches.store', $event), [
        'label' => 'Invalid Match',
        'series_format' => 'BO3',
        'blue_team_id' => $alphaId,
        'red_team_id' => $alphaId,
    ])->assertUnprocessable();

    // Updating Alpha automatically updates the active match roster & coach.
    $this->postJson(route('studio.teams.update', $alphaId), [
        'name' => 'Team Alpha Prime',
        'tag' => 'ALPP',
        'coach_name' => 'Coach Prime',
        'players' => ['P1', 'P2', 'P3', 'P4', 'P5'],
    ])->assertOk()
        ->assertJsonPath('match.blue_team_name', 'Team Alpha Prime')
        ->assertJsonPath('match.blue_players.0', 'P1')
        ->assertJsonPath('match.draft_state.blue_coach_name', 'Coach Prime');

    // Deleting team currently in active live match is rejected with 422.
    $this->deleteJson(route('studio.teams.destroy', $alphaId))->assertUnprocessable();

    // Deleting unused spare team succeeds.
    $this->deleteJson(route('studio.teams.destroy', $spare))->assertOk();
    expect(Team::query()->find($spare->id))->toBeNull();
});

test('event slug OBS route dynamically resolves and tracks active match switches', function (): void {
    $this->actingAs(User::factory()->create());

    $event = TournamentEvent::factory()->create(['name' => 'MSC Stage', 'slug' => 'msc-stage']);
    $t1 = Team::factory()->create(['tournament_event_id' => $event->id, 'name' => 'ONIC', 'tag' => 'ONC']);
    $t2 = Team::factory()->create(['tournament_event_id' => $event->id, 'name' => 'EVOS', 'tag' => 'EVS']);
    $t3 = Team::factory()->create(['tournament_event_id' => $event->id, 'name' => 'RRQ', 'tag' => 'RRQ']);

    $m1Res = $this->postJson(route('studio.matches.store', $event), [
        'label' => 'Match 1',
        'series_format' => 'BO3',
        'blue_team_id' => $t1->id,
        'red_team_id' => $t2->id,
    ])->assertCreated();
    $m1Slug = $m1Res->json('match.slug');
    $m1Id = $m1Res->json('match.id');

    // Public OBS route using event slug resolves Match 1 without auth.
    auth()->logout();
    $this->get(route('overlay.master', ['match' => 'msc-stage']))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Overlay/Master')
            ->where('roomSlug', 'msc-stage')
            ->where('match.blue_team_name', 'ONIC')
        );

    $state1 = $this->getJson(route('matches.state', ['match' => 'msc-stage']))
        ->assertOk()
        ->assertJsonPath('match.blue_team_name', 'ONIC');
    $v1 = $state1->json('state_version');

    // Create Match 2 as operator, then switch back to Match 1 and confirm monotonic version bump.
    $this->actingAs(User::factory()->create());
    $this->postJson(route('studio.matches.store', $event), [
        'label' => 'Match 2',
        'series_format' => 'BO3',
        'blue_team_id' => $t2->id,
        'red_team_id' => $t3->id,
    ])->assertCreated();

    $state2 = $this->getJson(route('matches.state', ['match' => 'msc-stage', 'v' => $v1]))
        ->assertOk()
        ->assertJsonPath('unchanged', false)
        ->assertJsonPath('match.blue_team_name', 'EVOS')
        ->assertJsonPath('match.red_team_name', 'RRQ');
    $v2 = $state2->json('state_version');
    expect($v2)->toBeGreaterThan($v1);

    // Re-activating Match 1 switches it to standby and bumps version even higher so OBS switches immediately.
    $this->postJson(route('studio.matches.activate', ['match' => $m1Slug]))
        ->assertOk()
        ->assertJsonPath('match.active_scene', 'standby');
    $state3 = $this->getJson(route('matches.state', ['match' => 'msc-stage', 'v' => $v2]))
        ->assertOk()
        ->assertJsonPath('unchanged', false)
        ->assertJsonPath('match.id', $m1Id)
        ->assertJsonPath('match.active_scene', 'standby')
        ->assertJsonPath('match.blue_team_name', 'ONIC');
    expect($state3->json('state_version'))->toBeGreaterThan($v2);
});

test('studio matches can be deleted including the last remaining match without recreating dummy live match', function (): void {
    $this->actingAs(User::factory()->create());

    $event = TournamentEvent::factory()->create(['slug' => 'delete-match-cup']);
    $blue = Team::factory()->create(['tournament_event_id' => $event->id, 'name' => 'Alpha', 'tag' => 'ALP']);
    $red = Team::factory()->create(['tournament_event_id' => $event->id, 'name' => 'Bravo', 'tag' => 'BRV']);

    $m1 = $this->postJson(route('studio.matches.store', $event), [
        'label' => 'Match 1',
        'blue_team_id' => $blue->id,
        'red_team_id' => $red->id,
        'series_format' => 'BO3',
    ])->assertCreated()->json('match');

    $m2 = $this->postJson(route('studio.matches.store', $event), [
        'label' => 'Match 2',
        'blue_team_id' => $red->id,
        'red_team_id' => $blue->id,
        'series_format' => 'BO3',
    ])->assertCreated()->json('match');

    // Deleting active match (m2) switches active_match_id to remaining match (m1).
    $afterDelete = $this->deleteJson(route('studio.matches.destroy', $m2['slug']))
        ->assertOk();

    expect($afterDelete->json('match.id'))->toBe($m1['id'])
        ->and($afterDelete->json('activeEvent.active_match_id'))->toBe($m1['id'])
        ->and(count($afterDelete->json('matches')))->toBe(1);

    $this->assertDatabaseMissing('overlay_matches', ['id' => $m2['id']]);

    // Deleting the last remaining match clears matches list and active_match_id without recreating a dummy match.
    $afterLastDelete = $this->deleteJson(route('studio.matches.destroy', $m1['slug']))
        ->assertOk();

    expect($afterLastDelete->json('activeEvent.active_match_id'))->toBeNull()
        ->and($afterLastDelete->json('matches'))->toBe([])
        ->and($afterLastDelete->json('match.id'))->toBeNull();

    $this->assertDatabaseMissing('overlay_matches', ['id' => $m1['id']]);
    expect(OverlayMatch::query()->where('tournament_event_id', $event->id)->count())->toBe(0);
});

test('studio events can be deleted with cascading cleanup and database seeder only creates operator user', function (): void {
    $this->seed(DatabaseSeeder::class);

    expect(User::query()->where('email', 'operator@studio.local')->exists())->toBeTrue()
        ->and(TournamentEvent::query()->count())->toBe(0);

    $this->actingAs(User::query()->where('email', 'operator@studio.local')->firstOrFail());

    $event1 = TournamentEvent::factory()->create(['slug' => 'event-satu']);
    $event2 = TournamentEvent::factory()->create(['slug' => 'event-dua']);
    Team::factory()->create(['tournament_event_id' => $event1->id]);
    $event1->resolveActiveMatch();
    $event2->resolveActiveMatch();

    $res = $this->deleteJson(route('studio.events.destroy', $event1->id))
        ->assertOk();

    expect($res->json('activeEvent.id'))->toBe($event2->id)
        ->and(count($res->json('events')))->toBe(1);

    $this->assertDatabaseMissing('events', ['id' => $event1->id]);
    $this->assertDatabaseMissing('teams', ['tournament_event_id' => $event1->id]);
    $this->assertDatabaseMissing('overlay_matches', ['tournament_event_id' => $event1->id]);

    // Deleting the last remaining event is rejected with 422.
    $this->deleteJson(route('studio.events.destroy', $event2->id))
        ->assertStatus(422);
});
