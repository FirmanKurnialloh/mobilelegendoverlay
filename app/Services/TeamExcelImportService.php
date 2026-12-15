<?php

namespace App\Services;

use App\Models\OverlayMatch;
use App\Models\Team;
use App\Models\TournamentEvent;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;
use RuntimeException;
use SimpleXMLElement;
use ZipArchive;

class TeamExcelImportService
{
    /**
     * Parse an uploaded .xlsx or .csv file and upsert teams into the given event.
     *
     * @return array{created: int, updated: int, skipped: int, errors: list<string>}
     */
    public function import(UploadedFile $file, TournamentEvent $event): array
    {
        $rows = $this->readRows($file);

        if (count($rows) < 2) {
            throw new InvalidArgumentException('File kosong atau hanya berisi header tanpa baris data tim.');
        }

        $headerRow = array_map(
            fn (mixed $cell): string => $this->normalizeHeader((string) $cell),
            $rows[0],
        );

        $colMap = $this->resolveColumnMap($headerRow);
        if ($colMap['name'] === null) {
            throw new InvalidArgumentException('Kolom nama tim tidak ditemukan. Gunakan header "name" atau "nama_tim".');
        }

        $created = 0;
        $updated = 0;
        $skipped = 0;
        $errors = [];

        DB::transaction(function () use ($rows, $colMap, $event, &$created, &$updated, &$skipped, &$errors): void {
            $existingTeams = Team::query()
                ->where('tournament_event_id', $event->id)
                ->get();

            foreach (array_slice($rows, 1) as $rowIndex => $row) {
                $lineNumber = $rowIndex + 2;
                $name = trim((string) ($row[$colMap['name']] ?? ''));

                if ($name === '') {
                    $hasAnyContent = implode('', array_map(static fn (mixed $v): string => trim((string) $v), $row)) !== '';
                    if ($hasAnyContent) {
                        $errors[] = "Baris {$lineNumber}: nama tim kosong.";
                    }
                    $skipped++;

                    continue;
                }

                $rawTag = $colMap['tag'] !== null ? trim((string) ($row[$colMap['tag']] ?? '')) : '';
                $tag = $this->normalizeTag($rawTag, $name);
                $coach = $colMap['coach'] !== null ? trim((string) ($row[$colMap['coach']] ?? '')) : '';
                $coach = $coach !== '' ? $coach : '[COACH]';

                $players = [];
                foreach ($colMap['players'] as $slotIdx => $colIdx) {
                    $val = $colIdx !== null ? trim((string) ($row[$colIdx] ?? '')) : '';
                    $players[] = $val !== '' ? $val : '[Player '.($slotIdx + 1).']';
                }

                $existing = $existingTeams->first(
                    static fn (Team $t): bool => strcasecmp($t->name, $name) === 0
                );

                if ($existing !== null) {
                    $existing->name = $name;
                    $existing->tag = $tag;
                    $existing->coach_name = $coach;
                    $existing->players = $players;
                    $existing->save();

                    $this->syncLinkedMatches($existing, $players);
                    $updated++;
                } else {
                    $team = Team::query()->create([
                        'tournament_event_id' => $event->id,
                        'name' => $name,
                        'tag' => $tag,
                        'coach_name' => $coach,
                        'players' => $players,
                    ]);
                    $existingTeams->push($team);
                    $created++;
                }
            }
        });

        return [
            'created' => $created,
            'updated' => $updated,
            'skipped' => $skipped,
            'errors' => $errors,
        ];
    }

    /**
     * Read all rows (including the header) from an uploaded .xlsx or .csv file.
     *
     * @return list<list<string>>
     */
    public function readRows(UploadedFile $file): array
    {
        $extension = strtolower((string) $file->getClientOriginalExtension());
        $path = $file->getRealPath();

        if (! is_string($path) || $path === '') {
            throw new InvalidArgumentException('File upload tidak valid.');
        }

        return match ($extension) {
            'xlsx' => $this->parseXlsx($path),
            'csv', 'txt' => $this->parseCsv($path),
            default => throw new InvalidArgumentException('Format file harus .xlsx atau .csv.'),
        };
    }

    /**
     * Build a minimal single-sheet .xlsx binary string from rows.
     *
     * @param  list<list<string>>  $rows
     */
    public function buildXlsx(array $rows): string
    {
        return $this->renderXlsx($rows);
    }

    /**
     * Generate an .xlsx template; when the event already has teams, they are exported as the rows.
     *
     * @param  iterable<Team>  $teams
     */
    public function generateTemplateXlsx(iterable $teams = []): string
    {
        $rows = [['name', 'tag', 'coach_name', 'player_1', 'player_2', 'player_3', 'player_4', 'player_5']];

        foreach ($teams as $team) {
            $rows[] = [$team->name, $team->tag, $team->coach_name, ...array_slice(array_pad($team->normalizedPlayers(), 5, ''), 0, 5)];
        }

        if (count($rows) === 1) {
            $rows[] = ['ONIC Esports', 'ONIC', 'Coach Yeb', 'Lutpiii', 'Kairi', 'Sanz', 'CW', 'Kiboy'];
            $rows[] = ['EVOS Glory', 'EVOS', 'Age', 'Fluffy', 'Anavel', 'Clover', 'Branz', 'DreamS'];
        }

        return $this->renderXlsx($rows);
    }

    /**
     * @param  list<list<string>>  $rows
     */
    private function renderXlsx(array $rows): string
    {
        $tmpFile = tempnam(sys_get_temp_dir(), 'mlbb_tpl_');
        if ($tmpFile === false) {
            throw new RuntimeException('Gagal membuat file temporary template.');
        }

        $zip = new ZipArchive;
        if ($zip->open($tmpFile, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
            @unlink($tmpFile);
            throw new RuntimeException('Gagal membuat arsip XLSX.');
        }

        $zip->addFromString('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            .'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            .'<Default Extension="xml" ContentType="application/xml"/>'
            .'<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            .'<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            .'</Types>');

        $zip->addFromString('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            .'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            .'</Relationships>');

        $zip->addFromString('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            .'<sheets><sheet name="Teams" sheetId="1" r:id="rId1"/></sheets>'
            .'</workbook>');

        $zip->addFromString('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            .'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
            .'</Relationships>');

        $sheetRowsXml = '';
        foreach ($rows as $rIdx => $row) {
            $rowNum = $rIdx + 1;
            $cellsXml = '';
            foreach ($row as $cIdx => $value) {
                $colLetter = chr(ord('A') + $cIdx);
                $escaped = htmlspecialchars((string) $value, ENT_XML1 | ENT_QUOTES, 'UTF-8');
                $cellsXml .= "<c r=\"{$colLetter}{$rowNum}\" t=\"inlineStr\"><is><t>{$escaped}</t></is></c>";
            }
            $sheetRowsXml .= "<row r=\"{$rowNum}\">{$cellsXml}</row>";
        }

        $zip->addFromString('xl/worksheets/sheet1.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            ."<sheetData>{$sheetRowsXml}</sheetData>"
            .'</worksheet>');

        $zip->close();

        $binary = file_get_contents($tmpFile);
        @unlink($tmpFile);

        if ($binary === false) {
            throw new RuntimeException('Gagal membaca file template XLSX.');
        }

        return $binary;
    }

    /**
     * @return list<list<string>>
     */
    private function parseXlsx(string $path): array
    {
        $zip = new ZipArchive;
        if ($zip->open($path) !== true) {
            throw new InvalidArgumentException('File .xlsx tidak dapat dibuka atau rusak.');
        }

        try {
            $sharedStrings = [];
            $sharedXml = $zip->getFromName('xl/sharedStrings.xml');
            if (is_string($sharedXml)) {
                $sx = @simplexml_load_string($sharedXml);
                if ($sx instanceof SimpleXMLElement) {
                    foreach ($sx->si as $si) {
                        if (isset($si->t)) {
                            $sharedStrings[] = (string) $si->t;
                        } else {
                            $text = '';
                            foreach ($si->r as $run) {
                                $text .= (string) ($run->t ?? '');
                            }
                            $sharedStrings[] = $text;
                        }
                    }
                }
            }

            $sheetXml = $zip->getFromName('xl/worksheets/sheet1.xml');
            if (! is_string($sheetXml)) {
                throw new InvalidArgumentException('Worksheet pertama tidak ditemukan di dalam file .xlsx.');
            }

            $sheet = @simplexml_load_string($sheetXml);
            if (! $sheet instanceof SimpleXMLElement || ! isset($sheet->sheetData)) {
                throw new InvalidArgumentException('Struktur XML worksheet tidak valid.');
            }

            $rows = [];
            foreach ($sheet->sheetData->row as $rowNode) {
                $rowValues = [];
                $maxCol = -1;

                foreach ($rowNode->c as $cell) {
                    $ref = (string) ($cell['r'] ?? '');
                    $colIdx = $ref !== '' ? $this->columnIndexFromRef($ref) : ($maxCol + 1);
                    $maxCol = max($maxCol, $colIdx);

                    $type = (string) ($cell['t'] ?? '');
                    $val = '';
                    if ($type === 's') {
                        $idx = (int) ($cell->v ?? 0);
                        $val = $sharedStrings[$idx] ?? '';
                    } elseif ($type === 'inlineStr') {
                        if (isset($cell->is->t)) {
                            $val = (string) $cell->is->t;
                        } else {
                            foreach ($cell->is->r ?? [] as $run) {
                                $val .= (string) ($run->t ?? '');
                            }
                        }
                    } else {
                        $val = (string) ($cell->v ?? '');
                    }

                    $rowValues[$colIdx] = $val;
                }

                if ($maxCol >= 0) {
                    $dense = [];
                    for ($i = 0; $i <= $maxCol; $i++) {
                        $dense[] = $rowValues[$i] ?? '';
                    }
                    $rows[] = $dense;
                }
            }

            return $rows;
        } finally {
            $zip->close();
        }
    }

    /**
     * @return list<list<string>>
     */
    private function parseCsv(string $path): array
    {
        $content = file_get_contents($path);
        if (! is_string($content)) {
            throw new InvalidArgumentException('File CSV tidak dapat dibaca.');
        }

        // Strip UTF-8 BOM if present.
        $content = preg_replace('/^\xEF\xBB\xBF/', '', $content) ?? $content;
        $firstLine = strtok($content, "\r\n") ?: '';
        $delimiter = ',';
        if (substr_count($firstLine, ';') > substr_count($firstLine, ',')) {
            $delimiter = ';';
        } elseif (substr_count($firstLine, "\t") > substr_count($firstLine, ',')) {
            $delimiter = "\t";
        }

        $handle = fopen('php://temp', 'r+');
        if ($handle === false) {
            throw new RuntimeException('Gagal membuka stream CSV.');
        }
        fwrite($handle, $content);
        rewind($handle);

        $rows = [];
        while (($data = fgetcsv($handle, 0, $delimiter)) !== false) {
            if ($data === [null]) {
                continue;
            }
            $rows[] = array_map(static fn (mixed $v): string => (string) $v, $data);
        }
        fclose($handle);

        return $rows;
    }

    private function columnIndexFromRef(string $ref): int
    {
        if (! preg_match('/^([A-Z]+)/i', $ref, $matches)) {
            return 0;
        }

        $letters = strtoupper($matches[1]);
        $index = 0;
        for ($i = 0; $i < strlen($letters); $i++) {
            $index = $index * 26 + (ord($letters[$i]) - ord('A') + 1);
        }

        return max(0, $index - 1);
    }

    private function normalizeHeader(string $header): string
    {
        $clean = strtolower(trim($header));
        $clean = preg_replace('/[\s\-]+/', '_', $clean) ?? $clean;

        return trim($clean, '_');
    }

    /**
     * @param  list<string>  $headers
     * @return array{name: ?int, tag: ?int, coach: ?int, players: list<?int>}
     */
    private function resolveColumnMap(array $headers): array
    {
        $find = static function (array $aliases) use ($headers): ?int {
            foreach ($aliases as $alias) {
                $idx = array_search($alias, $headers, true);
                if ($idx !== false) {
                    return (int) $idx;
                }
            }

            return null;
        };

        return [
            'name' => $find(['name', 'team_name', 'nama_tim', 'tim', 'team']),
            'tag' => $find(['tag', 'team_tag', 'singkatan', 'kode']),
            'coach' => $find(['coach_name', 'coach', 'pelatih', 'nama_coach']),
            'players' => [
                $find(['player_1', 'p1', 'exp', 'exp_lane', 'explane', 'pemain_1']),
                $find(['player_2', 'p2', 'jungler', 'jgl', 'jungle', 'pemain_2']),
                $find(['player_3', 'p3', 'mid', 'mid_lane', 'midlane', 'pemain_3']),
                $find(['player_4', 'p4', 'gold', 'gold_lane', 'goldlane', 'pemain_4']),
                $find(['player_5', 'p5', 'roam', 'roamer', 'pemain_5']),
            ],
        ];
    }

    private function normalizeTag(string $rawTag, string $teamName): string
    {
        $clean = Str::upper(preg_replace('/[^A-Za-z0-9]/', '', $rawTag) ?? '');
        if ($clean !== '') {
            return substr($clean, 0, 8);
        }

        $fallback = Str::upper(preg_replace('/[^A-Za-z0-9]/', '', $teamName) ?? '');

        return substr($fallback !== '' ? $fallback : 'TEAM', 0, 4);
    }

    /**
     * @param  list<string>  $players
     */
    private function syncLinkedMatches(Team $team, array $players): void
    {
        $linkedMatches = OverlayMatch::query()
            ->where(function ($query) use ($team): void {
                $query->where('blue_team_id', $team->id)
                    ->orWhere('red_team_id', $team->id);
            })
            ->get();

        foreach ($linkedMatches as $linkedMatch) {
            $draft = $linkedMatch->draft_state ?? OverlayMatch::defaultDraftState();
            if ((int) $linkedMatch->blue_team_id === (int) $team->id) {
                $linkedMatch->blue_team_name = $team->name;
                $linkedMatch->blue_logo_path = $team->logo_path;
                $linkedMatch->blue_players = $players;
                $draft['blue_coach_name'] = $team->coach_name;
            }
            if ((int) $linkedMatch->red_team_id === (int) $team->id) {
                $linkedMatch->red_team_name = $team->name;
                $linkedMatch->red_logo_path = $team->logo_path;
                $linkedMatch->red_players = $players;
                $draft['red_coach_name'] = $team->coach_name;
            }
            $linkedMatch->draft_state = $draft;
            $linkedMatch->state_version = (int) $linkedMatch->state_version + 1;
            $linkedMatch->save();
        }
    }
}
