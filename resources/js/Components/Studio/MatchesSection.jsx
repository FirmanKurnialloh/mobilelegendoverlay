import { useRef, useState } from 'react';
import LogoImage from '../LogoImage';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';
import { Table, TableCell, TableHead, TableWrapper } from '../ui/Table';

export default function MatchesSection({
    matches,
    teams = [],
    activeMatchId,
    onNewMatch,
    onImportMatches,
    onGenerateBracket,
    onClearBracket,
    onResetMatches,
    onActivateMatch,
    onUpdateMatchScore,
    onDeleteMatch,
}) {
    const [importing, setImporting] = useState(false);
    const [bracketOpen, setBracketOpen] = useState(false);
    const [selectedTeamIds, setSelectedTeamIds] = useState(null);
    const [seeding, setSeeding] = useState('order');
    const [roundFormats, setRoundFormats] = useState({});
    const [generating, setGenerating] = useState(false);
    const [editingScoreId, setEditingScoreId] = useState(null);
    const [blueScoreInput, setBlueScoreInput] = useState('0');
    const [redScoreInput, setRedScoreInput] = useState('0');
    const [savingScore, setSavingScore] = useState(false);
    const fileInputRef = useRef(null);

    const startEditScore = (item) => {
        setEditingScoreId(item.id);
        setBlueScoreInput(String(item.blue_series_score ?? 0));
        setRedScoreInput(String(item.red_series_score ?? 0));
    };

    const cancelEditScore = () => {
        setEditingScoreId(null);
    };

    const saveEditScore = async (item) => {
        if (!onUpdateMatchScore) {
            return;
        }
        const blue = Math.max(0, Math.min(4, Math.round(Number(blueScoreInput || 0))));
        const red = Math.max(0, Math.min(4, Math.round(Number(redScoreInput || 0))));
        setSavingScore(true);
        try {
            const ok = await onUpdateMatchScore(item, blue, red);
            if (ok) {
                setEditingScoreId(null);
            }
        } finally {
            setSavingScore(false);
        }
    };

    const hasBracket = (matches || []).some((item) => item.bracket_round);
    const teamIds = selectedTeamIds ?? teams.map((team) => team.id);
    const orderedSelected = teams.filter((team) => teamIds.includes(team.id));
    const totalRounds = Math.max(1, Math.ceil(Math.log2(Math.max(2, orderedSelected.length))));
    const roundName = (round) => {
        const diff = totalRounds - round;
        if (diff === 0) return 'Final';
        if (diff === 1) return 'Semifinal';
        if (diff === 2) return 'Quarterfinal';
        return `Round of ${2 ** (diff + 1)}`;
    };
    const formatForRound = (round) => roundFormats[round] ?? (round === totalRounds ? 'BO5' : 'BO3');

    const toggleTeam = (id) => {
        setSelectedTeamIds(teamIds.includes(id) ? teamIds.filter((value) => value !== id) : [...teamIds, id]);
    };

    const moveTeam = (id, delta) => {
        const list = teams.filter((team) => teamIds.includes(team.id)).map((team) => team.id);
        const index = list.indexOf(id);
        const target = index + delta;
        if (index < 0 || target < 0 || target >= list.length) {
            return;
        }
        [list[index], list[target]] = [list[target], list[index]];
        setSelectedTeamIds(list);
    };

    const handleGenerate = async () => {
        if (hasBracket && !window.confirm('Bagan sebelumnya akan diganti dan match bagan lama dihapus dari jadwal. Lanjutkan?')) {
            return;
        }
        setGenerating(true);
        try {
            await onGenerateBracket?.({
                team_ids: orderedSelected.map((team) => team.id),
                seeding,
                round_formats: Array.from({ length: totalRounds }, (_, index) => formatForRound(index + 1)),
            });
        } finally {
            setGenerating(false);
        }
    };

    const selectClass =
        'h-8 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2 text-xs font-semibold text-[var(--text)]';

    const handleFileChange = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file || !onImportMatches) {
            return;
        }
        setImporting(true);
        try {
            await onImportMatches(file);
        } finally {
            setImporting(false);
        }
    };

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="m-0 text-[22px] font-bold tracking-tight">Jadwal Match</h1>
                    <p className="m-0 mt-0.5 text-[13px] text-[var(--text-muted)]">
                        Pilih Tim Blue Side dan Red Side yang sudah terdaftar. Seluruh roster dan logo langsung terpasang.
                        Skor otomatis ter-update dari tombol Menang atau Match ID MLBB.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".xlsx,.csv"
                        onChange={handleFileChange}
                        className="hidden"
                    />
                    <a
                        href="/studio/matches/import-template"
                        className="inline-flex h-8 items-center rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-3 text-xs font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface)]"
                    >
                        Template .xlsx
                    </a>
                    <Button disabled={importing} onClick={() => fileInputRef.current?.click()}>
                        {importing ? 'Mengimpor...' : 'Import Excel / CSV'}
                    </Button>
                    <Button variant="danger" disabled={(matches || []).length === 0} onClick={() => onResetMatches?.()}>
                        Reset Jadwal
                    </Button>
                    <Button onClick={() => setBracketOpen((open) => !open)}>
                        {bracketOpen ? 'Tutup Pengaturan Bagan' : 'Pengaturan Bagan'}
                    </Button>
                    <Button variant="primary" onClick={onNewMatch}>
                        + Buat Match Baru
                    </Button>
                </div>
            </div>

            {bracketOpen && (
                <Card className="flex flex-col gap-4 p-4">
                    <div>
                        <h2 className="m-0 text-[15px] font-bold">Pengaturan Bagan (Single Elimination)</h2>
                        <p className="m-0 mt-0.5 text-xs text-[var(--text-muted)]">
                            Bagan membuat seluruh match ke jadwal. Pemenang tiap match otomatis masuk ke match babak
                            berikutnya. Jumlah tim bukan pangkat dua? Seed teratas langsung lolos (bye).
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                        <label className="flex items-center gap-2">
                            Seeding
                            <select className={selectClass} value={seeding} onChange={(e) => setSeeding(e.target.value)}>
                                <option value="order">Sesuai urutan di bawah</option>
                                <option value="random">Acak</option>
                            </select>
                        </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                        <span className="text-[var(--text-muted)]">Format babak:</span>
                        {Array.from({ length: totalRounds }, (_, index) => index + 1).map((round) => (
                            <label key={round} className="flex items-center gap-2">
                                {roundName(round)}
                                <select
                                    className={selectClass}
                                    value={formatForRound(round)}
                                    onChange={(e) => setRoundFormats((prev) => ({ ...prev, [round]: e.target.value }))}
                                >
                                    {['BO1', 'BO3', 'BO5', 'BO7'].map((f) => (
                                        <option key={f} value={f}>{f}</option>
                                    ))}
                                </select>
                            </label>
                        ))}
                    </div>
                    <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                        {teams.map((team) => {
                            const checked = teamIds.includes(team.id);
                            const seed = orderedSelected.findIndex((item) => item.id === team.id) + 1;
                            return (
                                <div
                                    key={team.id}
                                    className="flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5 text-xs"
                                >
                                    <input type="checkbox" checked={checked} onChange={() => toggleTeam(team.id)} />
                                    <span className="tabular w-6 text-[var(--text-muted)]">{checked ? `#${seed}` : ''}</span>
                                    <span className="flex-1 truncate font-semibold">{team.name}</span>
                                    {checked && (
                                        <>
                                            <button type="button" className="px-1" onClick={() => moveTeam(team.id, -1)}>▲</button>
                                            <button type="button" className="px-1" onClick={() => moveTeam(team.id, 1)}>▼</button>
                                        </>
                                    )}
                                </div>
                            );
                        })}
                        {teams.length === 0 && (
                            <p className="m-0 text-xs text-[var(--text-muted)]">Belum ada tim pada event ini.</p>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button variant="primary" disabled={generating || orderedSelected.length < 2} onClick={handleGenerate}>
                            {generating ? 'Membuat...' : hasBracket ? 'Buat Ulang Bagan' : 'Buat Bagan'} ({orderedSelected.length} tim)
                        </Button>
                        {hasBracket && (
                            <Button variant="danger" onClick={() => onClearBracket?.()}>
                                Hapus Bagan dari Jadwal
                            </Button>
                        )}
                    </div>
                </Card>
            )}

            <Card>
                <TableWrapper>
                    <Table>
                        <thead>
                            <tr>
                                <TableHead>Match / Babak</TableHead>
                                <TableHead>Blue Side</TableHead>
                                <TableHead>Skor</TableHead>
                                <TableHead>Red Side</TableHead>
                                <TableHead>Format &amp; Game</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead className="text-right">Aksi</TableHead>
                            </tr>
                        </thead>
                        <tbody>
                            {(matches || []).length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="px-4 py-8 text-center text-sm text-[var(--text-muted)]">
                                        Belum ada match terjadwal pada event ini.
                                    </td>
                                </tr>
                            ) : (
                                (matches || []).map((item) => {
                                    const isCurrent = Number(item.id) === Number(activeMatchId);
                                    return (
                                        <tr key={item.id} className="hover:bg-[var(--surface-2)]/60">
                                            <TableCell className="font-semibold">{item.label}</TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-2">
                                                    <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded border border-[var(--border)] bg-[var(--surface-2)]">
                                                        <LogoImage
                                                            src={item.blue_logo_url}
                                                            alt={item.blue_team_name}
                                                            className="h-full w-full object-contain p-0.5"
                                                            placeholder={item.blue_tag || 'BLU'}
                                                            placeholderClassName="text-[10px] font-bold text-[var(--text-muted)]"
                                                        />
                                                    </div>
                                                    <span className="font-semibold text-[var(--blue)]">
                                                        {item.blue_team_name}
                                                    </span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="tabular font-bold">
                                                {editingScoreId === item.id ? (
                                                    <div className="inline-flex items-center gap-1">
                                                        <Input
                                                            small
                                                            type="number"
                                                            min="0"
                                                            max="4"
                                                            value={blueScoreInput}
                                                            onChange={(e) => setBlueScoreInput(e.target.value)}
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Enter') {
                                                                    e.preventDefault();
                                                                    saveEditScore(item);
                                                                } else if (e.key === 'Escape') {
                                                                    cancelEditScore();
                                                                }
                                                            }}
                                                            aria-label={`Skor Blue ${item.label}`}
                                                            className="tabular w-12 px-1.5 text-center text-[var(--blue)]"
                                                        />
                                                        <span className="text-[var(--text-muted)]">-</span>
                                                        <Input
                                                            small
                                                            type="number"
                                                            min="0"
                                                            max="4"
                                                            value={redScoreInput}
                                                            onChange={(e) => setRedScoreInput(e.target.value)}
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Enter') {
                                                                    e.preventDefault();
                                                                    saveEditScore(item);
                                                                } else if (e.key === 'Escape') {
                                                                    cancelEditScore();
                                                                }
                                                            }}
                                                            aria-label={`Skor Red ${item.label}`}
                                                            className="tabular w-12 px-1.5 text-center text-[var(--red)]"
                                                        />
                                                    </div>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => startEditScore(item)}
                                                        title="Klik untuk edit skor"
                                                        className="rounded px-1.5 py-0.5 transition-colors hover:bg-[var(--surface-2)]"
                                                    >
                                                        {item.blue_series_score} - {item.red_series_score}
                                                    </button>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-2">
                                                    <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded border border-[var(--border)] bg-[var(--surface-2)]">
                                                        <LogoImage
                                                            src={item.red_logo_url}
                                                            alt={item.red_team_name}
                                                            className="h-full w-full object-contain p-0.5"
                                                            placeholder={item.red_tag || 'RED'}
                                                            placeholderClassName="text-[10px] font-bold text-[var(--text-muted)]"
                                                        />
                                                    </div>
                                                    <span className="font-semibold text-[var(--red)]">
                                                        {item.red_team_name}
                                                    </span>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                {item.series_format} - Game {item.game_number}
                                            </TableCell>
                                            <TableCell>
                                                <Badge variant={isCurrent || item.status === 'live' ? 'live' : 'default'}>
                                                    {isCurrent ? 'Live' : item.status === 'finished' ? 'Selesai' : 'Siap'}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap text-right">
                                                <div className="inline-flex items-center justify-end gap-1.5">
                                                    {editingScoreId === item.id ? (
                                                        <>
                                                            <Button
                                                                size="sm"
                                                                variant="primary"
                                                                disabled={savingScore}
                                                                onClick={() => saveEditScore(item)}
                                                            >
                                                                {savingScore ? 'Menyimpan...' : 'Simpan Skor'}
                                                            </Button>
                                                            <Button
                                                                size="sm"
                                                                disabled={savingScore}
                                                                onClick={cancelEditScore}
                                                            >
                                                                Batal
                                                            </Button>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Button
                                                                size="sm"
                                                                onClick={() => startEditScore(item)}
                                                            >
                                                                Edit Skor
                                                            </Button>
                                                            <Button
                                                                size="sm"
                                                                variant={isCurrent ? 'primary' : 'default'}
                                                                onClick={() => onActivateMatch(item.slug || item.id)}
                                                            >
                                                                {isCurrent ? 'Sedang Live (Buka)' : 'Aktifkan di Live Console'}
                                                            </Button>
                                                            <Button
                                                                size="sm"
                                                                variant="danger"
                                                                onClick={() => onDeleteMatch?.(item)}
                                                            >
                                                                Hapus
                                                            </Button>
                                                        </>
                                                    )}
                                                </div>
                                            </TableCell>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </Table>
                </TableWrapper>
            </Card>
        </div>
    );
}
