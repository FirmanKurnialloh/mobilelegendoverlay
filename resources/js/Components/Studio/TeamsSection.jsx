import { useMemo, useRef, useState } from 'react';
import LogoImage from '../LogoImage';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card, CardContent } from '../ui/Card';
import { Input } from '../ui/Input';

const LANE_SLOTS = ['EXP Lane', 'Jungler', 'Mid Lane', 'Gold Lane', 'Roamer'];

export default function TeamsSection({ teams, onAddTeam, onEditTeam, onDeleteTeam, onImportTeams, onResetTeams }) {
    const [search, setSearch] = useState('');
    const [importing, setImporting] = useState(false);
    const fileInputRef = useRef(null);

    const handleFileChange = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file || !onImportTeams) {
            return;
        }
        setImporting(true);
        try {
            await onImportTeams(file);
        } finally {
            setImporting(false);
        }
    };

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) {
            return teams || [];
        }
        return (teams || []).filter(
            (t) =>
                t.name.toLowerCase().includes(q) ||
                t.tag.toLowerCase().includes(q) ||
                (t.coach_name || '').toLowerCase().includes(q),
        );
    }, [teams, search]);

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="m-0 text-[22px] font-bold tracking-tight">Tim &amp; Daftar Pemain</h1>
                    <p className="m-0 mt-0.5 text-[13px] text-[var(--text-muted)]">
                        Daftarkan tim, logo, coach, dan 5 pemain utama sekali saja untuk dipakai di seluruh Jadwal Match.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Input
                        small
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Cari tim atau tag..."
                        className="w-[210px]"
                    />
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".xlsx,.csv"
                        onChange={handleFileChange}
                        className="hidden"
                    />
                    <a
                        href="/studio/teams/import-template"
                        className="inline-flex h-8 items-center rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-3 text-xs font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface)]"
                    >
                        Template .xlsx
                    </a>
                    <Button
                        disabled={importing}
                        onClick={() => fileInputRef.current?.click()}
                    >
                        {importing ? 'Mengimpor...' : 'Import Excel / CSV'}
                    </Button>
                    <Button variant="danger" disabled={(teams || []).length === 0} onClick={() => onResetTeams?.()}>
                        Reset Tim
                    </Button>
                    <Button variant="primary" onClick={onAddTeam}>
                        + Tambah Tim
                    </Button>
                </div>
            </div>

            {filtered.length === 0 ? (
                <Card>
                    <CardContent className="py-10 text-center">
                        <p className="m-0 mb-3 text-sm text-[var(--text-muted)]">
                            Belum ada tim yang terdaftar atau cocok pada pencarian ini.
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-2">
                            <Button
                                disabled={importing}
                                onClick={() => fileInputRef.current?.click()}
                            >
                                {importing ? 'Mengimpor...' : 'Import Excel / CSV'}
                            </Button>
                            <Button variant="primary" onClick={onAddTeam}>
                                + Tambah Tim Pertama
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            ) : (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    {filtered.map((team) => (
                        <Card key={team.id} className="flex flex-col gap-3 p-4">
                            <div className="flex items-start justify-between gap-3">
                                <div className="flex min-w-0 items-center gap-3">
                                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface-2)]">
                                        <LogoImage
                                            src={team.logo_url}
                                            alt={team.name}
                                            className="h-full w-full object-contain p-1"
                                            placeholder={team.tag}
                                            placeholderClassName="text-xs font-bold text-[var(--text-muted)]"
                                        />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h2 className="m-0 truncate text-[15px] font-bold">{team.name}</h2>
                                            <Badge className="font-mono">{team.tag}</Badge>
                                        </div>
                                        <div className="text-xs text-[var(--text-muted)]">
                                            Coach: {team.coach_name || '[COACH]'}
                                        </div>
                                    </div>
                                </div>
                                <div className="flex shrink-0 gap-1.5">
                                    <Button size="sm" onClick={() => onEditTeam(team)}>
                                        Edit
                                    </Button>
                                    <Button size="sm" variant="danger" onClick={() => onDeleteTeam(team)}>
                                        Hapus
                                    </Button>
                                </div>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                {LANE_SLOTS.map((laneLabel, idx) => (
                                    <div
                                        key={laneLabel}
                                        className="flex items-center justify-between rounded border border-[var(--border-subtle)] bg-[var(--bg)] px-2.5 py-1.5 text-xs"
                                    >
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                                            {laneLabel}
                                        </span>
                                        <span className="font-semibold">{team.players?.[idx] || '-'}</span>
                                    </div>
                                ))}
                            </div>
                        </Card>
                    ))}
                </div>
            )}
        </div>
    );
}
