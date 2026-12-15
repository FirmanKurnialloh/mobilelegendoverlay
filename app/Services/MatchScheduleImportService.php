<?php

namespace App\Services;

use App\Models\OverlayMatch;
use App\Models\Team;
use App\Models\TournamentEvent;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;

class MatchScheduleImportService
{
    public function __construct(private TeamExcelImportService $sheets) {}

    /**
     * Import scheduled matches from an .xlsx/.csv file. Teams are matched by name or tag.
     *
     * @return array{created: int, skipped: int, errors: list<string>}
     */
    public function import(UploadedFile $file, TournamentEvent $event): array
    {
        $rows = $this->sheets->readRows($file);

        if (count($rows) < 2) {
            throw new InvalidArgumentException('File kosong atau hanya berisi header tanpa baris match.');
        }

        $headers = array_map(fn (mixed $cell): string => $this->normalizeHeader((string) $cell), $rows[0]);
        $columns = [
            'label' => $this->findColumn($headers, ['label', 'match', 'babak', 'round', 'stage']),
            'blue' => $this->findColumn($headers, ['blue', 'blue_team', 'tim_blue', 'team_a', 'home', 'tim_1']),
            'red' => $this->findColumn($headers, ['red', 'red_team', 'tim_red', 'team_b', 'away', 'tim_2']),
            'format' => $this->findColumn($headers, ['format', 'series_format', 'seri', 'bo']),
            'blue_score' => $this->findColumn($headers, ['blue_score', 'skor_blue', 'score_a', 'skor_1']),
            'red_score' => $this->findColumn($headers, ['red_score', 'skor_red', 'score_b', 'skor_2']),
        ];

        if ($columns['blue'] === null || $columns['red'] === null) {
            throw new InvalidArgumentException('Kolom tim tidak ditemukan. Gunakan header "blue_team" dan "red_team".');
        }

        $teams = Team::query()->where('tournament_event_id', $event->id)->get();
        $created = 0;
        $skipped = 0;
        $errors = [];

        DB::transaction(function () use ($rows, $columns, $teams, $event, &$created, &$skipped, &$errors): void {
            $nextVersion = (int) ($event->matches()->max('state_version') ?? 0);

            foreach (array_slice($rows, 1) as $rowIndex => $row) {
                $line = $rowIndex + 2;
                $cell = static fn (?int $column): string => $column === null ? '' : trim((string) ($row[$column] ?? ''));

                if (implode('', array_map('trim', $row)) === '') {
                    $skipped++;

                    continue;
                }

                $blueName = $cell($columns['blue']);
                $redName = $cell($columns['red']);
                $blue = $this->findTeam($teams, $blueName);
                $red = $this->findTeam($teams, $redName);

                if ($blue === null || $red === null) {
                    $errors[] = "Baris {$line}: tim '{$blueName}' atau '{$redName}' tidak terdaftar di event.";
                    $skipped++;

                    continue;
                }

                if ($blue->id === $red->id) {
                    $errors[] = "Baris {$line}: tim Blue dan Red tidak boleh sama.";
                    $skipped++;

                    continue;
                }

                $label = $cell($columns['label']) !== '' ? Str::limit($cell($columns['label']), 120, '') : 'Match';
                $alreadyScheduled = OverlayMatch::query()
                    ->where('tournament_event_id', $event->id)
                    ->where('label', $label)
                    ->where(function ($query) use ($blue, $red): void {
                        $query->where(fn ($q) => $q->where('blue_team_id', $blue->id)->where('red_team_id', $red->id))
                            ->orWhere(fn ($q) => $q->where('blue_team_id', $red->id)->where('red_team_id', $blue->id));
                    })
                    ->exists();

                if ($alreadyScheduled) {
                    $skipped++;

                    continue;
                }

                $format = Str::upper(str_replace(' ', '', $cell($columns['format'])));
                $format = preg_match('/^\d$/', $format) === 1 ? 'BO'.$format : $format;
                $format = in_array($format, ['BO1', 'BO3', 'BO5', 'BO7'], true) ? $format : 'BO3';

                $blueScore = min(4, max(0, (int) $cell($columns['blue_score'])));
                $redScore = min(4, max(0, (int) $cell($columns['red_score'])));

                $draft = OverlayMatch::defaultDraftState();
                $draft['blue_coach_name'] = $blue->coach_name ?: '[COACH A]';
                $draft['red_coach_name'] = $red->coach_name ?: '[COACH B]';

                $match = new OverlayMatch([
                    'tournament_event_id' => $event->id,
                    'slug' => Str::slug($event->slug.'-'.$blue->tag.'-vs-'.$red->tag.'-'.Str::lower(Str::random(4))),
                    'series_key' => (string) Str::uuid(),
                    'tournament_name' => $event->name,
                    'label' => $label,
                    'event_logo_path' => $event->event_logo_path,
                    'sponsor_logo_path' => $event->sponsor_logo_path,
                    'series_format' => $format,
                    'game_number' => max(1, min(7, $blueScore + $redScore + 1)),
                    'status' => 'scheduled',
                    'active_scene' => 'draft',
                    'blue_team_id' => $blue->id,
                    'red_team_id' => $red->id,
                    'blue_team_name' => $blue->name,
                    'red_team_name' => $red->name,
                    'blue_logo_path' => $blue->logo_path,
                    'red_logo_path' => $red->logo_path,
                    'blue_series_score' => $blueScore,
                    'red_series_score' => $redScore,
                    'blue_players' => $blue->normalizedPlayers(),
                    'red_players' => $red->normalizedPlayers(),
                    'draft_state' => $draft,
                    'ingame_state' => OverlayMatch::defaultInGameState(),
                    'analysis_state' => OverlayMatch::defaultAnalysisState(),
                    'last_action' => null,
                    'state_version' => ++$nextVersion,
                ]);

                if ($match->isSeriesFinished()) {
                    $match->status = 'finished';
                    $match->game_number = max(1, $blueScore + $redScore);
                }

                $match->save();
                $created++;
            }
        });

        return ['created' => $created, 'skipped' => $skipped, 'errors' => $errors];
    }

    /**
     * Generate an .xlsx template; when the event already has scheduled matches, they are exported as the rows.
     *
     * @param  iterable<OverlayMatch>  $matches
     */
    public function generateTemplateXlsx(iterable $matches = []): string
    {
        $rows = [['label', 'blue_team', 'red_team', 'format', 'blue_score', 'red_score']];

        foreach ($matches as $match) {
            if ($match->blue_team_id === null || $match->red_team_id === null) {
                continue;
            }

            $rows[] = [
                (string) $match->label,
                $match->blue_team_name,
                $match->red_team_name,
                $match->series_format,
                (string) $match->blue_series_score,
                (string) $match->red_series_score,
            ];
        }

        if (count($rows) === 1) {
            $rows[] = ['Quarterfinal Match 1', 'ONIC Esports', 'EVOS Glory', 'BO3', '', ''];
            $rows[] = ['Quarterfinal Match 2', 'RRQ Hoshi', 'Alter Ego', 'BO3', '2', '1'];
        }

        return $this->sheets->buildXlsx($rows);
    }

    private function normalizeHeader(string $header): string
    {
        $clean = preg_replace('/[\s\-]+/', '_', strtolower(trim($header))) ?? $header;

        return trim($clean, '_');
    }

    /**
     * @param  list<string>  $headers
     * @param  list<string>  $aliases
     */
    private function findColumn(array $headers, array $aliases): ?int
    {
        foreach ($aliases as $alias) {
            $index = array_search($alias, $headers, true);
            if ($index !== false) {
                return (int) $index;
            }
        }

        return null;
    }

    /**
     * @param  Collection<int, Team>  $teams
     */
    private function findTeam(Collection $teams, string $needle): ?Team
    {
        if ($needle === '') {
            return null;
        }

        return $teams->first(fn (Team $team): bool => strcasecmp($team->name, $needle) === 0)
            ?? $teams->first(fn (Team $team): bool => strcasecmp($team->tag, $needle) === 0);
    }
}
