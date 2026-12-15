<?php

namespace App\Services;

use App\Models\OverlayMatch;
use App\Models\TournamentEvent;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Storage;

class TournamentBracketService
{
    /**
     * Build an elimination bracket from the event's match schedule.
     * Rounds come from the match labels (Final, Semifinal, Quarterfinal, Round of 16); when labels are
     * not recognisable, the schedule order is split into rounds that halve until a single final.
     *
     * @return array{rounds: list<array{name: string, nodes: list<array<string, mixed>>}>, champion: array<string, mixed>|null}
     */
    public function build(TournamentEvent $event): array
    {
        $structured = OverlayMatch::query()
            ->with(['blueTeam', 'redTeam'])
            ->where('tournament_event_id', $event->id)
            ->whereNotNull('bracket_round')
            ->get();

        if ($structured->isNotEmpty()) {
            return $this->buildStructured($structured);
        }

        $matches = OverlayMatch::query()
            ->with(['blueTeam', 'redTeam'])
            ->where('tournament_event_id', $event->id)
            ->whereNotNull('blue_team_id')
            ->whereNotNull('red_team_id')
            ->orderBy('id')
            ->get();

        if ($matches->isEmpty()) {
            return ['rounds' => [], 'champion' => null];
        }

        $groups = $this->groupIntoRounds($matches);
        $totalRounds = count($groups);

        $rounds = [];
        foreach ($groups as $index => $group) {
            $nodes = [];
            foreach ($group as $position => $match) {
                $nodes[] = $this->matchNode($index + 1, $position, $match);
            }

            $rounds[] = ['name' => '', 'nodes' => $nodes];
        }

        $lastNodes = count($rounds[$totalRounds - 1]['nodes']);
        while ($lastNodes > 1) {
            $lastNodes = (int) ceil($lastNodes / 2);
            $roundNumber = count($rounds) + 1;
            $rounds[] = [
                'name' => '',
                'nodes' => array_map(
                    fn (int $position): array => $this->emptyNode($roundNumber, $position),
                    range(0, $lastNodes - 1),
                ),
            ];
        }

        foreach ($rounds as $index => $round) {
            $rounds[$index]['name'] = $this->roundName($index + 1, count($rounds));
        }

        return $this->withChampion($rounds);
    }

    /**
     * Bracket generated from the settings: rounds and positions are stored on the scheduled matches.
     *
     * @param  Collection<int, OverlayMatch>  $matches
     * @return array{rounds: list<array{name: string, nodes: list<array<string, mixed>>}>, champion: array<string, mixed>|null}
     */
    private function buildStructured(Collection $matches): array
    {
        $totalRounds = (int) $matches->max('bracket_round');
        $byCell = $matches->keyBy(fn (OverlayMatch $match): string => $match->bracket_round.'-'.$match->bracket_position);

        $rounds = [];
        for ($round = 1; $round <= $totalRounds; $round++) {
            $nodes = [];
            for ($position = 0; $position < 2 ** ($totalRounds - $round); $position++) {
                $match = $byCell->get($round.'-'.$position);
                $nodes[] = $match !== null
                    ? $this->matchNode($round, $position, $match)
                    : $this->emptyNode($round, $position);
            }

            $rounds[] = ['name' => $this->roundName($round, $totalRounds), 'nodes' => $nodes];
        }

        return $this->withChampion($rounds);
    }

    /**
     * @param  list<array{name: string, nodes: list<array<string, mixed>>}>  $rounds
     * @return array{rounds: list<array{name: string, nodes: list<array<string, mixed>>}>, champion: array<string, mixed>|null}
     */
    private function withChampion(array $rounds): array
    {
        $finalNodes = $rounds[count($rounds) - 1]['nodes'];
        $champion = null;
        if (count($finalNodes) === 1) {
            foreach ($finalNodes[0]['slots'] as $slot) {
                if ($slot['is_winner']) {
                    $champion = $slot['team'];
                }
            }
        }

        return ['rounds' => $rounds, 'champion' => $champion];
    }

    /**
     * @param  Collection<int, OverlayMatch>  $matches
     * @return list<list<OverlayMatch>>
     */
    private function groupIntoRounds(Collection $matches): array
    {
        $ranks = $matches->map(fn (OverlayMatch $match): ?int => $this->roundRankFromLabel((string) $match->label));

        if ($ranks->every(fn (?int $rank): bool => $rank !== null)) {
            return $matches->groupBy(fn (OverlayMatch $match, int $key): int => $ranks[$key])
                ->sortKeysDesc()
                ->map(fn (Collection $group): array => $group->values()->all())
                ->values()
                ->all();
        }

        $ordered = $matches->values()->all();
        $laterRoundSizes = [];
        $laterTotal = 0;
        for ($size = 1; $laterTotal + $size < count($ordered); $size *= 2) {
            array_unshift($laterRoundSizes, $size);
            $laterTotal += $size;
        }

        $groups = [array_slice($ordered, 0, count($ordered) - $laterTotal)];
        $offset = count($groups[0]);
        foreach ($laterRoundSizes as $size) {
            $groups[] = array_slice($ordered, $offset, $size);
            $offset += $size;
        }

        return array_values(array_filter($groups, fn (array $group): bool => $group !== []));
    }

    /**
     * Lower rank means closer to the final (0 = final).
     */
    private function roundRankFromLabel(string $label): ?int
    {
        $text = strtolower($label);

        return match (true) {
            (bool) preg_match('/semi/', $text) => 1,
            (bool) preg_match('/quarter|perempat/', $text) => 2,
            (bool) preg_match('/round of 16|r16|babak 16|16 besar/', $text) => 3,
            (bool) preg_match('/round of 32|r32|babak 32|32 besar/', $text) => 4,
            (bool) preg_match('/final|grand/', $text) => 0,
            default => null,
        };
    }

    /**
     * @return array<string, mixed>
     */
    private function matchNode(int $round, int $position, OverlayMatch $match): array
    {
        $isFinished = $match->isSeriesFinished();
        $blueScore = (int) $match->blue_series_score;
        $redScore = (int) $match->red_series_score;

        $slot = fn (string $side, int $score, bool $won): array => $match->{$side.'_team_id'} === null
            ? ['team' => null, 'score' => null, 'is_winner' => false, 'is_bye' => false]
            : [
                'team' => [
                    'id' => (int) $match->{$side.'_team_id'},
                    'name' => $match->{$side.'_team_name'},
                    'tag' => $match->{$side.'Team'}?->tag,
                    'logo_url' => $this->logoUrl($match->{$side.'_logo_path'}),
                ],
                'score' => $score,
                'is_winner' => $isFinished && $won,
                'is_bye' => false,
            ];

        return [
            'round' => $round,
            'position' => $position,
            'slots' => [
                $slot('blue', $blueScore, $blueScore > $redScore),
                $slot('red', $redScore, $redScore > $blueScore),
            ],
            'match' => [
                'slug' => $match->slug,
                'label' => $match->label,
                'series_format' => $match->series_format,
                'is_live' => $match->status === 'live' && ! $isFinished,
                'is_finished' => $isFinished,
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function emptyNode(int $round, int $position): array
    {
        $slot = ['team' => null, 'score' => null, 'is_winner' => false, 'is_bye' => false];

        return ['round' => $round, 'position' => $position, 'slots' => [$slot, $slot], 'match' => null];
    }

    private function logoUrl(mixed $path): ?string
    {
        return is_string($path) && trim($path) !== '' ? Storage::disk('logos')->url($path) : null;
    }

    private function roundName(int $round, int $totalRounds): string
    {
        return match ($totalRounds - $round) {
            0 => 'Final',
            1 => 'Semifinal',
            2 => 'Quarterfinal',
            default => 'Round of '.(2 ** ($totalRounds - $round + 1)),
        };
    }
}
