<?php

namespace App\Services;

use App\Models\OverlayMatch;
use App\Models\Team;
use App\Models\TournamentEvent;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class BracketGeneratorService
{
    /**
     * Create a single-elimination bracket as scheduled matches. Teams are placed by seed (list order);
     * when the team count is not a power of two the top seeds skip round one.
     *
     * @param  Collection<int, Team>  $teams
     * @param  list<string>  $roundFormats  Series format per round, first round first.
     * @return int Number of matches created.
     */
    public function generate(TournamentEvent $event, Collection $teams, array $roundFormats): int
    {
        $teams = $teams->values();
        $size = 2;
        while ($size < $teams->count()) {
            $size *= 2;
        }
        $totalRounds = (int) log($size, 2);

        return DB::transaction(function () use ($event, $teams, $size, $totalRounds, $roundFormats): int {
            $this->clear($event);

            $nextVersion = (int) ($event->matches()->max('state_version') ?? 0);
            $seedOrder = $this->seedOrder($size);
            $matches = [];
            $created = 0;

            for ($round = 1; $round <= $totalRounds; $round++) {
                $count = intdiv($size, 2 ** $round);
                for ($position = 0; $position < $count; $position++) {
                    $blue = $round === 1 ? $teams->get($seedOrder[$position * 2] - 1) : null;
                    $red = $round === 1 ? $teams->get($seedOrder[$position * 2 + 1] - 1) : null;

                    if ($round === 1 && ($blue === null || $red === null)) {
                        continue;
                    }

                    $match = new OverlayMatch([
                        'tournament_event_id' => $event->id,
                        'slug' => Str::slug($event->slug.'-r'.$round.'-m'.($position + 1).'-'.Str::lower(Str::random(5))),
                        'series_key' => (string) Str::uuid(),
                        'tournament_name' => $event->name,
                        'label' => $this->label($round, $totalRounds, $position, $count),
                        'bracket_round' => $round,
                        'bracket_position' => $position,
                        'event_logo_path' => $event->event_logo_path,
                        'sponsor_logo_path' => $event->sponsor_logo_path,
                        'series_format' => $roundFormats[$round - 1] ?? end($roundFormats),
                        'game_number' => 1,
                        'status' => 'scheduled',
                        'active_scene' => 'draft',
                        'draft_state' => OverlayMatch::defaultDraftState(),
                        'ingame_state' => OverlayMatch::defaultInGameState(),
                        'analysis_state' => OverlayMatch::defaultAnalysisState(),
                        'last_action' => null,
                        'blue_series_score' => 0,
                        'red_series_score' => 0,
                        'blue_team_name' => 'TBD',
                        'red_team_name' => 'TBD',
                        'blue_players' => OverlayMatch::defaultPlayers(),
                        'red_players' => OverlayMatch::defaultPlayers(),
                        'state_version' => ++$nextVersion,
                    ]);

                    if ($blue !== null) {
                        $this->placeTeam($match, 'blue', $blue);
                    }
                    if ($red !== null) {
                        $this->placeTeam($match, 'red', $red);
                    }

                    $match->save();
                    $matches[$round][$position] = $match;
                    $created++;
                }
            }

            // Top seeds without an opponent go straight into round two.
            for ($position = 0; $position < intdiv($size, 2); $position++) {
                $blue = $teams->get($seedOrder[$position * 2] - 1);
                $red = $teams->get($seedOrder[$position * 2 + 1] - 1);
                $bye = $blue !== null && $red === null ? $blue : ($blue === null && $red !== null ? $red : null);

                if ($bye !== null && isset($matches[2][intdiv($position, 2)])) {
                    $next = $matches[2][intdiv($position, 2)];
                    $this->placeTeam($next, $position % 2 === 0 ? 'blue' : 'red', $bye);
                    $next->save();
                }
            }

            return $created;
        });
    }

    public function clear(TournamentEvent $event): int
    {
        $ids = OverlayMatch::query()
            ->where('tournament_event_id', $event->id)
            ->whereNotNull('bracket_round')
            ->pluck('id');

        if ($ids->contains((int) $event->active_match_id)) {
            $event->active_match_id = null;
            $event->save();
        }

        return OverlayMatch::query()->whereIn('id', $ids)->delete();
    }

    /**
     * Put the winner of a finished bracket match into its slot in the next round.
     */
    public function advanceWinner(OverlayMatch $match): void
    {
        if ($match->bracket_round === null || $match->bracket_position === null) {
            return;
        }

        $blueWon = (int) $match->blue_series_score > (int) $match->red_series_score;
        $winnerId = $blueWon ? $match->blue_team_id : $match->red_team_id;
        $winner = $winnerId ? Team::query()->find($winnerId) : null;

        if ($winner === null) {
            return;
        }

        $next = OverlayMatch::query()
            ->where('tournament_event_id', $match->tournament_event_id)
            ->where('bracket_round', $match->bracket_round + 1)
            ->where('bracket_position', intdiv((int) $match->bracket_position, 2))
            ->first();

        if ($next === null || $next->status === 'finished' || (int) $next->blue_series_score + (int) $next->red_series_score > 0) {
            return;
        }

        $this->placeTeam($next, $match->bracket_position % 2 === 0 ? 'blue' : 'red', $winner);
        $next->save();

        $event = $match->event;
        if ($event?->active_match_id) {
            OverlayMatch::query()->whereKey($event->active_match_id)->increment('state_version');
        }
    }

    private function placeTeam(OverlayMatch $match, string $side, Team $team): void
    {
        $match->{$side.'_team_id'} = $team->id;
        $match->{$side.'_team_name'} = $team->name;
        $match->{$side.'_logo_path'} = $team->logo_path;
        $match->{$side.'_players'} = $team->normalizedPlayers();

        $draft = $match->draft_state ?? OverlayMatch::defaultDraftState();
        $draft[$side.'_coach_name'] = $team->coach_name ?: ($side === 'blue' ? '[COACH A]' : '[COACH B]');
        $match->draft_state = $draft;
    }

    /**
     * Standard bracket seed order, so seed 1 and 2 can only meet in the final.
     *
     * @return list<int>
     */
    private function seedOrder(int $size): array
    {
        $order = [1, 2];
        while (count($order) < $size) {
            $total = count($order) * 2 + 1;
            $next = [];
            foreach ($order as $seed) {
                $next[] = $seed;
                $next[] = $total - $seed;
            }
            $order = $next;
        }

        return $order;
    }

    private function label(int $round, int $totalRounds, int $position, int $count): string
    {
        $name = match ($totalRounds - $round) {
            0 => 'Final',
            1 => 'Semifinal',
            2 => 'Quarterfinal',
            default => 'Round of '.($count * 2),
        };

        return $count > 1 ? $name.' Match '.($position + 1) : $name;
    }
}
