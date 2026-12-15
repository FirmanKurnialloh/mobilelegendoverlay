<?php

namespace App\Models;

use App\Services\BracketGeneratorService;
use App\Services\MatchHistoryService;
use App\Services\TournamentBracketService;
use Database\Factories\OverlayMatchFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class OverlayMatch extends Model
{
    /** @use HasFactory<OverlayMatchFactory> */
    use HasFactory;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'tournament_event_id',
        'slug',
        'series_key',
        'tournament_name',
        'label',
        'bracket_round',
        'bracket_position',
        'event_logo_path',
        'sponsor_logo_path',
        'series_format',
        'game_number',
        'status',
        'active_scene',
        'victory_game_number',
        'blue_team_id',
        'red_team_id',
        'blue_team_name',
        'red_team_name',
        'blue_logo_path',
        'red_logo_path',
        'blue_series_score',
        'red_series_score',
        'blue_players',
        'red_players',
        'draft_state',
        'ingame_state',
        'analysis_state',
        'last_action',
        'state_version',
    ];

    protected static function booted(): void
    {
        static::saved(function (self $match): void {
            if ($match->bracket_round !== null && ($match->wasChanged(['blue_series_score', 'red_series_score', 'series_format']) || $match->wasRecentlyCreated) && $match->isSeriesFinished()) {
                app(BracketGeneratorService::class)->advanceWinner($match);
            }
        });
    }

    /**
     * Use slug for route model binding.
     */
    public function getRouteKeyName(): string
    {
        return 'slug';
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'game_number' => 'integer',
            'bracket_round' => 'integer',
            'bracket_position' => 'integer',
            'victory_game_number' => 'integer',
            'blue_series_score' => 'integer',
            'red_series_score' => 'integer',
            'blue_players' => 'array',
            'red_players' => 'array',
            'draft_state' => 'array',
            'ingame_state' => 'array',
            'analysis_state' => 'array',
            'last_action' => 'array',
            'state_version' => 'integer',
        ];
    }

    /**
     * Default 5 player placeholders for a side.
     *
     * @return list<string>
     */
    public static function defaultPlayers(): array
    {
        return ['[Player 1]', '[Player 2]', '[Player 3]', '[Player 4]', '[Player 5]'];
    }

    /**
     * Default draft pick/ban state.
     *
     * @return array{
     *     blue_bans: list<int|null>,
     *     red_bans: list<int|null>,
     *     blue_picks: list<int|null>,
     *     red_picks: list<int|null>,
     *     active_step: int,
     *     auto_advance: bool,
     *     timer_seconds: int,
     *     timer_running: bool,
     *     timer_updated_at: string|null,
     *     blue_coach_name?: string,
     *     red_coach_name?: string,
     *     draft_locked?: bool,
     *     stage_mode?: string,
     *     draft_layout?: string,
     *     standby_view?: string,
     *     standby_loop_seconds?: int,
     *     history: list<array<string, mixed>>
     * }
     */
    public static function defaultDraftState(): array
    {
        return [
            'blue_bans' => [null, null, null, null, null],
            'red_bans' => [null, null, null, null, null],
            'blue_picks' => [null, null, null, null, null],
            'red_picks' => [null, null, null, null, null],
            'blue_coach_name' => '[COACH A]',
            'red_coach_name' => '[COACH B]',
            'draft_locked' => false,
            'stage_mode' => 'spotlight',
            'draft_layout' => 'classic',
            'standby_view' => 'loop',
            'standby_loop_seconds' => 10,
            'active_step' => 0,
            'auto_advance' => true,
            'timer_seconds' => 30,
            'timer_running' => false,
            'timer_updated_at' => null,
            'history' => [],
        ];
    }

    /**
     * Default in-game HUD state.
     *
     * @return array<string, mixed>
     */
    public static function defaultInGameState(): array
    {
        $defaultRosterStatus = [];
        for ($i = 0; $i < 5; $i++) {
            $defaultRosterStatus[] = ['ult' => true, 'ko' => false];
        }

        return [
            'clock_seconds' => 0,
            'clock_running' => false,
            'clock_updated_at' => null,
            'blue' => [
                'kills' => 0,
                'gold' => 0,
                'turrets' => 0,
                'turtles' => 0,
                'lords' => 0,
            ],
            'red' => [
                'kills' => 0,
                'gold' => 0,
                'turrets' => 0,
                'turtles' => 0,
                'lords' => 0,
            ],
            'blue_status' => $defaultRosterStatus,
            'red_status' => $defaultRosterStatus,
            'active_event' => null,
        ];
    }

    /**
     * Default draft analysis comparison state.
     *
     * @return array<string, mixed>
     */
    public static function defaultAnalysisState(): array
    {
        return [
            'blue' => [
                'counter_index' => 0.9,
                'lineup_rating' => 7.6,
                'draft_identity' => 'SUSTAIN & TEAMFIGHT',
                'total_used' => '12X',
                'winrate' => '58.3%',
                'spells' => ['flicker', 'retribution', 'revitalize', 'revitalize', 'flicker'],
                'lanes' => ['EXP', 'JGL', 'MID', 'ROAM', 'GOLD'],
                'metrics' => [
                    'early_mid' => 8.0,
                    'late_game' => 6.4,
                    'damage' => 5.2,
                    'survivability' => 6.4,
                    'control' => 6.0,
                    'push' => 5.6,
                ],
            ],
            'red' => [
                'counter_index' => -0.9,
                'lineup_rating' => 5.9,
                'draft_identity' => 'SUSTAIN & TEAMFIGHT',
                'total_used' => '11X',
                'winrate' => '45.5%',
                'spells' => ['flicker', 'retribution', 'purify', 'flicker', 'flicker'],
                'lanes' => ['EXP', 'JGL', 'MID', 'ROAM', 'GOLD'],
                'metrics' => [
                    'early_mid' => 8.4,
                    'late_game' => 6.4,
                    'damage' => 4.8,
                    'survivability' => 7.6,
                    'control' => 8.4,
                    'push' => 4.8,
                ],
            ],
        ];
    }

    /**
     * Resolve stored analysis state merged safely over defaults.
     *
     * @return array<string, mixed>
     */
    public function resolvedAnalysisState(): array
    {
        $defaults = static::defaultAnalysisState();
        $stored = is_array($this->analysis_state) ? $this->analysis_state : [];
        $resolved = [];

        foreach (['blue', 'red'] as $side) {
            $sideDefaults = $defaults[$side];
            $sideStored = is_array($stored[$side] ?? null) ? $stored[$side] : [];

            $resolved[$side] = [
                'counter_index' => (float) ($sideStored['counter_index'] ?? $sideDefaults['counter_index']),
                'lineup_rating' => (float) ($sideStored['lineup_rating'] ?? $sideDefaults['lineup_rating']),
                'draft_identity' => (string) ($sideStored['draft_identity'] ?? $sideDefaults['draft_identity']),
                'total_used' => (string) ($sideStored['total_used'] ?? $sideDefaults['total_used']),
                'winrate' => (string) ($sideStored['winrate'] ?? $sideDefaults['winrate']),
                'spells' => is_array($sideStored['spells'] ?? null) && count($sideStored['spells']) === 5
                    ? array_values($sideStored['spells'])
                    : $sideDefaults['spells'],
                'lanes' => is_array($sideStored['lanes'] ?? null) && count($sideStored['lanes']) === 5
                    ? array_values($sideStored['lanes'])
                    : $sideDefaults['lanes'],
                'metrics' => array_merge(
                    $sideDefaults['metrics'],
                    is_array($sideStored['metrics'] ?? null) ? $sideStored['metrics'] : [],
                ),
            ];
        }

        return $resolved;
    }

    /**
     * Standard 20-step MLBB tournament draft sequence.
     *
     * @return list<array{team: string, type: string, index: int, label: string}>
     */
    public static function draftSequence(): array
    {
        return [
            ['team' => 'blue', 'type' => 'ban', 'index' => 0, 'label' => 'BAN 1 - BLUE SIDE'],
            ['team' => 'red', 'type' => 'ban', 'index' => 0, 'label' => 'BAN 2 - RED SIDE'],
            ['team' => 'blue', 'type' => 'ban', 'index' => 1, 'label' => 'BAN 3 - BLUE SIDE'],
            ['team' => 'red', 'type' => 'ban', 'index' => 1, 'label' => 'BAN 4 - RED SIDE'],
            ['team' => 'blue', 'type' => 'ban', 'index' => 2, 'label' => 'BAN 5 - BLUE SIDE'],
            ['team' => 'red', 'type' => 'ban', 'index' => 2, 'label' => 'BAN 6 - RED SIDE'],
            ['team' => 'blue', 'type' => 'pick', 'index' => 0, 'label' => 'PICK 1 - BLUE SIDE'],
            ['team' => 'red', 'type' => 'pick', 'index' => 0, 'label' => 'PICK 2 - RED SIDE'],
            ['team' => 'red', 'type' => 'pick', 'index' => 1, 'label' => 'PICK 3 - RED SIDE'],
            ['team' => 'blue', 'type' => 'pick', 'index' => 1, 'label' => 'PICK 4 - BLUE SIDE'],
            ['team' => 'blue', 'type' => 'pick', 'index' => 2, 'label' => 'PICK 5 - BLUE SIDE'],
            ['team' => 'red', 'type' => 'pick', 'index' => 2, 'label' => 'PICK 6 - RED SIDE'],
            ['team' => 'red', 'type' => 'ban', 'index' => 3, 'label' => 'BAN 7 - RED SIDE'],
            ['team' => 'blue', 'type' => 'ban', 'index' => 3, 'label' => 'BAN 8 - BLUE SIDE'],
            ['team' => 'red', 'type' => 'ban', 'index' => 4, 'label' => 'BAN 9 - RED SIDE'],
            ['team' => 'blue', 'type' => 'ban', 'index' => 4, 'label' => 'BAN 10 - BLUE SIDE'],
            ['team' => 'red', 'type' => 'pick', 'index' => 3, 'label' => 'PICK 7 - RED SIDE'],
            ['team' => 'blue', 'type' => 'pick', 'index' => 3, 'label' => 'PICK 8 - BLUE SIDE'],
            ['team' => 'blue', 'type' => 'pick', 'index' => 4, 'label' => 'PICK 9 - BLUE SIDE'],
            ['team' => 'red', 'type' => 'pick', 'index' => 4, 'label' => 'PICK 10 - RED SIDE'],
        ];
    }

    /**
     * Resolve or create the default live match room.
     */
    public static function firstOrCreateDefault(string $slug = 'live'): self
    {
        $match = static::firstOrCreate(
            ['slug' => $slug],
            [
                'series_key' => (string) Str::uuid(),
                'tournament_name' => '[NAMA TURNAMEN]',
                'series_format' => 'BO3',
                'game_number' => 1,
                'active_scene' => 'draft',
                'blue_team_name' => '[TEAM A]',
                'red_team_name' => '[TEAM B]',
                'blue_series_score' => 0,
                'red_series_score' => 0,
                'blue_players' => static::defaultPlayers(),
                'red_players' => static::defaultPlayers(),
                'draft_state' => static::defaultDraftState(),
                'ingame_state' => static::defaultInGameState(),
                'analysis_state' => static::defaultAnalysisState(),
                'last_action' => null,
                'state_version' => 1,
            ]
        );

        if (! is_string($match->series_key) || $match->series_key === '') {
            $match->series_key = (string) Str::uuid();
            $match->saveQuietly();
        }

        return $match;
    }

    /**
     * Archived games belonging to this overlay room.
     *
     * @return HasMany<MatchGame, $this>
     */
    public function games(): HasMany
    {
        return $this->hasMany(MatchGame::class);
    }

    /**
     * Parent tournament event.
     *
     * @return BelongsTo<TournamentEvent, $this>
     */
    public function event(): BelongsTo
    {
        return $this->belongsTo(TournamentEvent::class, 'tournament_event_id');
    }

    /**
     * Registered Blue Side team.
     *
     * @return BelongsTo<Team, $this>
     */
    public function blueTeam(): BelongsTo
    {
        return $this->belongsTo(Team::class, 'blue_team_id');
    }

    /**
     * Registered Red Side team.
     *
     * @return BelongsTo<Team, $this>
     */
    public function redTeam(): BelongsTo
    {
        return $this->belongsTo(Team::class, 'red_team_id');
    }

    /**
     * Resolve an overlay room by either match slug or tournament event slug.
     */
    public static function resolveByRoomSlug(?string $roomSlug): ?self
    {
        $clean = trim((string) $roomSlug);
        if ($clean === '') {
            $event = TournamentEvent::firstOrCreateDefault();

            return $event->findActiveMatch() ?? $event->makePlaceholderMatch();
        }

        $match = static::query()->where('slug', $clean)->first();
        if ($match !== null) {
            return $match;
        }

        $event = TournamentEvent::query()->where('slug', $clean)->first();
        if ($event !== null) {
            return $event->findActiveMatch() ?? $event->makePlaceholderMatch();
        }

        return null;
    }

    /**
     * Number of game wins required to clinch the current series format.
     */
    public function requiredWins(): int
    {
        $bestOf = match (strtoupper((string) $this->series_format)) {
            'BO1' => 1,
            'BO5' => 5,
            'BO7' => 7,
            default => 3,
        };

        return (int) ceil($bestOf / 2);
    }

    /**
     * Determine whether either side has clinched the series.
     */
    public function isSeriesFinished(): bool
    {
        $needed = $this->requiredWins();

        return (int) $this->blue_series_score >= $needed || (int) $this->red_series_score >= $needed;
    }

    /**
     * Swap Blue Side and Red Side team IDs, names, logos, series scores, players, and coaches.
     */
    public function swapSides(): void
    {
        $draft = $this->draft_state ?? static::defaultDraftState();

        $tmpTeamId = $this->blue_team_id;
        $this->blue_team_id = $this->red_team_id;
        $this->red_team_id = $tmpTeamId;

        $tmpName = $this->blue_team_name;
        $this->blue_team_name = $this->red_team_name;
        $this->red_team_name = $tmpName;

        $tmpLogo = $this->blue_logo_path;
        $this->blue_logo_path = $this->red_logo_path;
        $this->red_logo_path = $tmpLogo;

        $tmpScore = $this->blue_series_score;
        $this->blue_series_score = $this->red_series_score;
        $this->red_series_score = $tmpScore;

        $tmpPlayers = $this->blue_players;
        $this->blue_players = $this->red_players;
        $this->red_players = $tmpPlayers;

        $tmpCoach = $draft['blue_coach_name'] ?? '[COACH A]';
        $draft['blue_coach_name'] = $draft['red_coach_name'] ?? '[COACH B]';
        $draft['red_coach_name'] = $tmpCoach;
        $this->draft_state = $draft;
    }

    /**
     * Resolve public URLs for uploaded branding and team logos.
     *
     * @return array{event: ?string, sponsor: ?string, blue: ?string, red: ?string}
     */
    public function logoUrls(): array
    {
        $resolveUrl = static function (?string $path): ?string {
            if (! is_string($path) || trim($path) === '') {
                return null;
            }

            return Storage::disk('logos')->url($path);
        };

        return [
            'event' => $resolveUrl($this->event_logo_path),
            'sponsor' => $resolveUrl($this->sponsor_logo_path),
            'blue' => $resolveUrl($this->blue_logo_path),
            'red' => $resolveUrl($this->red_logo_path),
        ];
    }

    /**
     * Collect unique hero IDs referenced across draft ban and pick slots.
     *
     * @return list<int>
     */
    public function referencedHeroIds(): array
    {
        $draft = $this->draft_state ?? [];
        $ids = [];

        foreach (['blue_bans', 'red_bans', 'blue_picks', 'red_picks'] as $key) {
            foreach ($draft[$key] ?? [] as $id) {
                if (is_numeric($id)) {
                    $ids[] = (int) $id;
                }
            }
        }

        return array_values(array_unique($ids));
    }

    /**
     * Format match state payload for Inertia props and polling endpoint.
     *
     * @return array<string, mixed>
     */
    public function toOverlayPayload(): array
    {
        /** @var MatchHistoryService $history */
        $history = app(MatchHistoryService::class);
        $history->ensureSeriesKey($this);

        $scopedHeroIds = $this->referencedHeroIds();
        $lastHeroId = data_get($this->last_action, 'hero_id');
        if (is_numeric($lastHeroId)) {
            $scopedHeroIds[] = (int) $lastHeroId;
        }
        $scopedHeroIds = array_values(array_unique(array_merge(
            $scopedHeroIds,
            $history->previousGameHeroIds($this),
        )));

        $eventStats = $history->eventStats($this, $scopedHeroIds);

        return [
            'id' => $this->id,
            'tournament_event_id' => $this->tournament_event_id,
            'slug' => $this->slug,
            'series_key' => $this->series_key,
            'tournament_name' => $this->tournament_name,
            'label' => $this->label ?? 'Live Match',
            'series_format' => $this->series_format,
            'game_number' => $this->game_number,
            'is_series_finished' => $this->isSeriesFinished(),
            'status' => $this->status ?? 'live',
            'active_scene' => $this->active_scene,
            'victory_game_number' => $this->victory_game_number !== null ? (int) $this->victory_game_number : null,
            'blue_team_id' => $this->blue_team_id,
            'red_team_id' => $this->red_team_id,
            'blue_team_name' => $this->blue_team_name,
            'red_team_name' => $this->red_team_name,
            'blue_tag' => $this->blueTeam?->tag,
            'red_tag' => $this->redTeam?->tag,
            'blue_series_score' => $this->blue_series_score,
            'red_series_score' => $this->red_series_score,
            'blue_players' => $this->blue_players,
            'red_players' => $this->red_players,
            'draft_state' => $this->draft_state,
            'ingame_state' => $this->ingame_state,
            'analysis_state' => $this->resolvedAnalysisState(),
            'last_action' => $this->last_action,
            'state_version' => $this->state_version,
            'logos' => $this->logoUrls(),
            'previous_game' => $history->previousGame($this),
            'event_stats' => $eventStats['heroes'],
            'event_games_count' => $eventStats['games'],
            'series_games' => $history->seriesSummary($this),
            'event_schedule' => $this->eventScheduleSummary(),
            'bracket' => $this->eventBracket(),
        ];
    }

    /**
     * Single-elimination bracket of the tournament event for the Bracket scene.
     *
     * @return array{rounds: list<array<string, mixed>>, champion: array<string, mixed>|null}
     */
    public function eventBracket(): array
    {
        if (! $this->tournament_event_id || $this->event === null) {
            return ['rounds' => [], 'champion' => null];
        }

        return app(TournamentBracketService::class)->build($this->event);
    }

    /**
     * Summary of all matches in the same tournament event for the Standby / Schedule scene.
     *
     * @return list<array<string, mixed>>
     */
    public function eventScheduleSummary(): array
    {
        if (! $this->tournament_event_id) {
            return [];
        }

        $activeMatchId = $this->event?->active_match_id ?? $this->id;

        return static::query()
            ->with(['blueTeam:id,name,tag', 'redTeam:id,name,tag'])
            ->where('tournament_event_id', $this->tournament_event_id)
            ->orderBy('id')
            ->get()
            ->map(function (self $item) use ($activeMatchId): array {
                $logos = $item->logoUrls();

                return [
                    'id' => $item->id,
                    'slug' => $item->slug,
                    'label' => $item->label ?? 'Match',
                    'series_format' => $item->series_format,
                    'game_number' => (int) $item->game_number,
                    'status' => $item->status ?? 'live',
                    'is_active' => (int) $item->id === (int) $activeMatchId,
                    'is_finished' => $item->isSeriesFinished(),
                    'blue_team_name' => $item->blue_team_name,
                    'red_team_name' => $item->red_team_name,
                    'blue_tag' => $item->blueTeam?->tag,
                    'red_tag' => $item->redTeam?->tag,
                    'blue_logo_url' => $logos['blue'],
                    'red_logo_url' => $logos['red'],
                    'blue_series_score' => (int) $item->blue_series_score,
                    'red_series_score' => (int) $item->red_series_score,
                ];
            })
            ->values()
            ->all();
    }
}
