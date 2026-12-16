import { useEffect, useState } from 'react';
import { Badge } from './../ui/Badge';
import { Button } from './../ui/Button';
import { Dialog } from './../ui/Dialog';
import { Input, Label, Select } from './../ui/Input';

function normalizeEditablePlayer(player, idx, fallbackName, fallbackHeroId) {
    return {
        name: String(player?.name || fallbackName || `Player ${idx + 1}`),
        local_hero_id: player?.local_hero_id ? String(player.local_hero_id) : fallbackHeroId ? String(fallbackHeroId) : '',
        kill_num: Number(player?.kill_num ?? 0),
        dead_num: Number(player?.dead_num ?? 0),
        assist_num: Number(player?.assist_num ?? 0),
        gold_total: Number(player?.gold_total ?? 0),
        max_level: Math.max(1, Math.min(15, Number(player?.max_level ?? 15))),
        score: Number(player?.score ?? 0),
        is_mvp: Boolean(player?.is_mvp),
        hero_hurt_rate: Number(player?.hero_hurt_rate ?? 0),
        fight_rate: Number(player?.fight_rate ?? 0),
    };
}

function buildInitialForm(initialData, blueDefaults, redDefaults) {
    const gameTime = Math.max(0, Number(initialData?.game_time ?? 0));
    const bluePlayers = [0, 1, 2, 3, 4].map((idx) =>
        normalizeEditablePlayer(
            initialData?.blue_players?.[idx],
            idx,
            blueDefaults.players?.[idx],
            blueDefaults.picks?.[idx],
        ),
    );
    const redPlayers = [0, 1, 2, 3, 4].map((idx) =>
        normalizeEditablePlayer(
            initialData?.red_players?.[idx],
            idx,
            redDefaults.players?.[idx],
            redDefaults.picks?.[idx],
        ),
    );

    return {
        battle_id: String(initialData?.battle_id ?? ''),
        winner_side: initialData?.winner_side === 'red' ? 'red' : 'blue',
        minutes: Math.floor(gameTime / 60),
        seconds: gameTime % 60,
        blue_kills: Number(initialData?.blue_kills ?? bluePlayers.reduce((s, p) => s + p.kill_num, 0)),
        red_kills: Number(initialData?.red_kills ?? redPlayers.reduce((s, p) => s + p.kill_num, 0)),
        blue_players: bluePlayers,
        red_players: redPlayers,
    };
}

export default function ScreenshotStatsModal({
    open,
    onClose,
    gameNumber,
    blueTeamName,
    redTeamName,
    blueDefaults,
    redDefaults,
    heroes,
    initialData,
    previewUrl,
    detectedKdaCount = null,
    submitting = false,
    onSave,
}) {
    const [form, setForm] = useState(() => buildInitialForm(initialData, blueDefaults, redDefaults));
    const [zoomPreview, setZoomPreview] = useState(false);
    const [heroesEdited, setHeroesEdited] = useState(false);
    const [swappedCount, setSwappedCount] = useState(0);

    useEffect(() => {
        if (open) {
            setForm(buildInitialForm(initialData, blueDefaults, redDefaults));
            setZoomPreview(false);
            setHeroesEdited(false);
            setSwappedCount(0);
        }
        // Only reset form when modal opens or receives a new game/OCR snapshot.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, gameNumber, initialData]);

    const updatePlayer = (side, index, field, value) => {
        if (field === 'local_hero_id') {
            setHeroesEdited(true);
        }
        const key = side === 'blue' ? 'blue_players' : 'red_players';
        setForm((prev) => {
            const list = [...prev[key]];
            if (field === 'is_mvp' && value === true) {
                return {
                    ...prev,
                    blue_players: prev.blue_players.map((p, i) => ({
                        ...p,
                        is_mvp: side === 'blue' && i === index,
                    })),
                    red_players: prev.red_players.map((p, i) => ({
                        ...p,
                        is_mvp: side === 'red' && i === index,
                    })),
                };
            }
            list[index] = { ...list[index], [field]: value };
            return { ...prev, [key]: list };
        });
    };

    const handleRecalculateDerived = () => {
        setForm((prev) => {
            const blueKills = prev.blue_players.reduce((sum, p) => sum + Math.max(0, Number(p.kill_num || 0)), 0);
            const redKills = prev.red_players.reduce((sum, p) => sum + Math.max(0, Number(p.kill_num || 0)), 0);
            const computeTf = (p, teamKills) =>
                teamKills > 0
                    ? Math.min(100, Math.round(((Number(p.kill_num || 0) + Number(p.assist_num || 0)) / teamKills) * 100))
                    : 0;

            return {
                ...prev,
                blue_kills: blueKills,
                red_kills: redKills,
                blue_players: prev.blue_players.map((p) => ({ ...p, fight_rate: computeTf(p, blueKills) })),
                red_players: prev.red_players.map((p) => ({ ...p, fight_rate: computeTf(p, redKills) })),
            };
        });
    };

    const handleSwapTeams = () => {
        const keepDraftPicksBySide = detectedKdaCount !== null && !heroesEdited;
        setSwappedCount((prev) => prev + 1);
        setForm((prev) => ({
            ...prev,
            winner_side: prev.winner_side === 'blue' ? 'red' : 'blue',
            blue_kills: prev.red_kills,
            red_kills: prev.blue_kills,
            blue_players: prev.red_players.map((p, idx) => ({
                ...p,
                local_hero_id:
                    keepDraftPicksBySide && blueDefaults.picks?.[idx]
                        ? String(blueDefaults.picks[idx])
                        : p.local_hero_id,
            })),
            red_players: prev.blue_players.map((p, idx) => ({
                ...p,
                local_hero_id:
                    keepDraftPicksBySide && redDefaults.picks?.[idx]
                        ? String(redDefaults.picks[idx])
                        : p.local_hero_id,
            })),
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const mins = Math.max(0, Math.min(120, Math.round(Number(form.minutes || 0))));
        const secs = Math.max(0, Math.min(59, Math.round(Number(form.seconds || 0))));

        const serializePlayer = (p) => ({
            name: String(p.name || '').trim() || 'Player',
            local_hero_id: p.local_hero_id ? Number(p.local_hero_id) : null,
            kill_num: Math.max(0, Math.min(100, Math.round(Number(p.kill_num || 0)))),
            dead_num: Math.max(0, Math.min(100, Math.round(Number(p.dead_num || 0)))),
            assist_num: Math.max(0, Math.min(100, Math.round(Number(p.assist_num || 0)))),
            gold_total: Math.max(0, Math.min(200000, Math.round(Number(p.gold_total || 0)))),
            max_level: Math.max(1, Math.min(15, Math.round(Number(p.max_level || 15)))),
            score: Math.max(0, Math.min(30, Number(p.score || 0))),
            is_mvp: Boolean(p.is_mvp),
            hero_hurt_rate: Math.max(0, Math.min(100, Math.round(Number(p.hero_hurt_rate || 0)))),
            fight_rate: Math.max(0, Math.min(100, Math.round(Number(p.fight_rate || 0)))),
        });

        await onSave(gameNumber, {
            battle_id: form.battle_id.trim(),
            winner_side: form.winner_side,
            game_time: mins * 60 + secs,
            blue_kills: Math.max(0, Math.min(200, Math.round(Number(form.blue_kills || 0)))),
            red_kills: Math.max(0, Math.min(200, Math.round(Number(form.red_kills || 0)))),
            blue_players: form.blue_players.map(serializePlayer),
            red_players: form.red_players.map(serializePlayer),
        });
    };

    const renderTeamTable = (side, teamName, players) => {
        const isBlue = side === 'blue';
        return (
            <div className="flex flex-col gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg)] p-3">
                <div className="flex items-center justify-between gap-2">
                    <span className={`text-xs font-bold uppercase tracking-wider ${isBlue ? 'text-[var(--blue)]' : 'text-[var(--red)]'}`}>
                        {isBlue ? 'Blue Side' : 'Red Side'} — {teamName}
                    </span>
                    <Badge variant={isBlue ? 'blue' : 'red'}>
                        {isBlue ? form.blue_kills : form.red_kills} Kills
                    </Badge>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-xs">
                        <thead>
                            <tr className="border-b border-[var(--border-subtle)] text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                                <th className="py-1 pr-1.5 text-left">Hero</th>
                                <th className="py-1 pr-1.5 text-left">IGN</th>
                                <th className="py-1 px-1 text-center">Lv</th>
                                <th className="py-1 px-1 text-center">K</th>
                                <th className="py-1 px-1 text-center">D</th>
                                <th className="py-1 px-1 text-center">A</th>
                                <th className="py-1 px-1 text-center">Gold</th>
                                <th className="py-1 px-1 text-center">Rating</th>
                                <th className="py-1 px-1 text-center">DMG%</th>
                                <th className="py-1 px-1 text-center">TF%</th>
                                <th className="py-1 pl-1 text-center">MVP</th>
                            </tr>
                        </thead>
                        <tbody>
                            {players.map((player, idx) => (
                                <tr key={`${side}-p-${idx}`} className="border-b border-[var(--border-subtle)]/50 last:border-b-0">
                                    <td className="py-1 pr-1.5">
                                        <Select
                                            small
                                            value={player.local_hero_id}
                                            onChange={(e) => updatePlayer(side, idx, 'local_hero_id', e.target.value)}
                                            aria-label={`Hero ${side} ${idx + 1}`}
                                            className="min-w-[110px]"
                                        >
                                            <option value="">-- Hero --</option>
                                            {(heroes || []).map((hero) => (
                                                <option key={hero.id} value={hero.id}>
                                                    {hero.name}
                                                </option>
                                            ))}
                                        </Select>
                                    </td>
                                    <td className="py-1 pr-1.5">
                                        <Input
                                            small
                                            value={player.name}
                                            onChange={(e) => updatePlayer(side, idx, 'name', e.target.value)}
                                            aria-label={`Nama pemain ${side} ${idx + 1}`}
                                            className="min-w-[100px]"
                                        />
                                    </td>
                                    <td className="py-1 px-0.5">
                                        <Input
                                            small
                                            type="number"
                                            min="1"
                                            max="15"
                                            value={player.max_level}
                                            onChange={(e) => updatePlayer(side, idx, 'max_level', e.target.value)}
                                            className="tabular w-[46px] px-1 text-center"
                                        />
                                    </td>
                                    <td className="py-1 px-0.5">
                                        <Input
                                            small
                                            type="number"
                                            min="0"
                                            max="100"
                                            value={player.kill_num}
                                            onChange={(e) => updatePlayer(side, idx, 'kill_num', e.target.value)}
                                            className="tabular w-[46px] px-1 text-center"
                                        />
                                    </td>
                                    <td className="py-1 px-0.5">
                                        <Input
                                            small
                                            type="number"
                                            min="0"
                                            max="100"
                                            value={player.dead_num}
                                            onChange={(e) => updatePlayer(side, idx, 'dead_num', e.target.value)}
                                            className="tabular w-[46px] px-1 text-center"
                                        />
                                    </td>
                                    <td className="py-1 px-0.5">
                                        <Input
                                            small
                                            type="number"
                                            min="0"
                                            max="100"
                                            value={player.assist_num}
                                            onChange={(e) => updatePlayer(side, idx, 'assist_num', e.target.value)}
                                            className="tabular w-[46px] px-1 text-center"
                                        />
                                    </td>
                                    <td className="py-1 px-0.5">
                                        <Input
                                            small
                                            type="number"
                                            min="0"
                                            max="200000"
                                            value={player.gold_total}
                                            onChange={(e) => updatePlayer(side, idx, 'gold_total', e.target.value)}
                                            className="tabular w-[68px] px-1 text-center"
                                        />
                                    </td>
                                    <td className="py-1 px-0.5">
                                        <Input
                                            small
                                            type="number"
                                            step="0.1"
                                            min="0"
                                            max="30"
                                            value={player.score}
                                            onChange={(e) => updatePlayer(side, idx, 'score', e.target.value)}
                                            className="tabular w-[52px] px-1 text-center"
                                        />
                                    </td>
                                    <td className="py-1 px-0.5">
                                        <Input
                                            small
                                            type="number"
                                            min="0"
                                            max="100"
                                            value={player.hero_hurt_rate}
                                            onChange={(e) => updatePlayer(side, idx, 'hero_hurt_rate', e.target.value)}
                                            className="tabular w-[50px] px-1 text-center"
                                        />
                                    </td>
                                    <td className="py-1 px-0.5">
                                        <Input
                                            small
                                            type="number"
                                            min="0"
                                            max="100"
                                            value={player.fight_rate}
                                            onChange={(e) => updatePlayer(side, idx, 'fight_rate', e.target.value)}
                                            className="tabular w-[50px] px-1 text-center"
                                        />
                                    </td>
                                    <td className="py-1 pl-1 text-center">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={player.is_mvp ? 'primary' : 'default'}
                                            onClick={() => updatePlayer(side, idx, 'is_mvp', !player.is_mvp)}
                                            className="h-7 px-2 text-[10px]"
                                        >
                                            MVP
                                        </Button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        );
    };

    return (
        <Dialog
            open={open}
            onClose={onClose}
            wide
            title={`Statistik Post-Match Game ${gameNumber}`}
            subtitle={
                detectedKdaCount !== null
                    ? `Hasil OCR screenshot (${detectedKdaCount}/10 baris K/D/A terbaca otomatis). Periksa atau koreksi angka jika perlu sebelum menyimpan ke overlay Victory.`
                    : 'Isi atau perbarui statistik post-match untuk ditampilkan di overlay Victory OBS.'
            }
            footer={
                <>
                    <Button type="button" size="sm" onClick={handleSwapTeams}>
                        ⇄ Tukar Tim (Blue ↔ Red)
                    </Button>
                    <Button type="button" size="sm" onClick={handleRecalculateDerived}>
                        Hitung Ulang Kill &amp; TF%
                    </Button>
                    <Button type="button" size="sm" onClick={onClose}>
                        Batal
                    </Button>
                    <Button
                        type="submit"
                        form="screenshot-stats-form"
                        size="sm"
                        variant="primary"
                        disabled={submitting}
                    >
                        {submitting ? 'Menyimpan...' : `Simpan Statistik Game ${gameNumber}`}
                    </Button>
                </>
            }
        >
            <form id="screenshot-stats-form" onSubmit={handleSubmit} className="flex flex-col gap-3">
                {/* Top Summary + Screenshot Preview */}
                <div className={`grid gap-3 ${previewUrl && !zoomPreview ? 'grid-cols-1 lg:grid-cols-[260px_1fr]' : 'grid-cols-1'}`}>
                    {previewUrl && (
                        <div className="flex flex-col gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg)] p-2">
                            <button
                                type="button"
                                onClick={() => setZoomPreview((prev) => !prev)}
                                className="group relative overflow-hidden rounded border border-[var(--border-subtle)] bg-black/60 text-left"
                                title={zoomPreview ? 'Perkecil screenshot' : 'Perbesar screenshot'}
                            >
                                <img
                                    src={previewUrl}
                                    alt="Preview screenshot post-match"
                                    className={`w-full object-contain transition-all ${
                                        zoomPreview ? 'max-h-[420px]' : 'max-h-[140px]'
                                    }`}
                                />
                            </button>
                            <span className="text-center text-[10px] text-[var(--text-muted)]">
                                Klik gambar untuk {zoomPreview ? 'perkecil' : 'perbesar'} referensi screenshot
                            </span>
                        </div>
                    )}

                    <div className="grid grid-cols-2 gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg)] p-3 sm:grid-cols-4">
                        <div className="col-span-2 flex flex-col gap-1">
                            <Label>Pemenang Game {gameNumber}</Label>
                            <div className="flex gap-1.5">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant={form.winner_side === 'blue' ? 'blue' : 'default'}
                                    onClick={() => setForm((prev) => ({ ...prev, winner_side: 'blue' }))}
                                    className="flex-1"
                                >
                                    {blueTeamName} (Blue)
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant={form.winner_side === 'red' ? 'red' : 'default'}
                                    onClick={() => setForm((prev) => ({ ...prev, winner_side: 'red' }))}
                                    className="flex-1"
                                >
                                    {redTeamName} (Red)
                                </Button>
                            </div>
                        </div>

                        <div className="flex flex-col gap-1">
                            <Label>Durasi (MM : SS)</Label>
                            <div className="flex items-center gap-1">
                                <Input
                                    small
                                    type="number"
                                    min="0"
                                    max="120"
                                    value={form.minutes}
                                    onChange={(e) => setForm((prev) => ({ ...prev, minutes: e.target.value }))}
                                    aria-label="Menit durasi"
                                    className="tabular w-14 text-center"
                                />
                                <span className="font-bold text-[var(--text-muted)]">:</span>
                                <Input
                                    small
                                    type="number"
                                    min="0"
                                    max="59"
                                    value={form.seconds}
                                    onChange={(e) => setForm((prev) => ({ ...prev, seconds: e.target.value }))}
                                    aria-label="Detik durasi"
                                    className="tabular w-14 text-center"
                                />
                            </div>
                        </div>

                        <div className="flex flex-col gap-1">
                            <Label>Skor Kill (Blue - Red)</Label>
                            <div className="flex items-center gap-1">
                                <Input
                                    small
                                    type="number"
                                    min="0"
                                    max="200"
                                    value={form.blue_kills}
                                    onChange={(e) => setForm((prev) => ({ ...prev, blue_kills: e.target.value }))}
                                    aria-label="Total Kill Blue"
                                    className="tabular w-14 text-center text-[var(--blue)]"
                                />
                                <span className="font-bold text-[var(--text-muted)]">-</span>
                                <Input
                                    small
                                    type="number"
                                    min="0"
                                    max="200"
                                    value={form.red_kills}
                                    onChange={(e) => setForm((prev) => ({ ...prev, red_kills: e.target.value }))}
                                    aria-label="Total Kill Red"
                                    className="tabular w-14 text-center text-[var(--red)]"
                                />
                            </div>
                        </div>

                        <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2 sm:col-span-4">
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                                {form.battle_id && (
                                    <>
                                        <span>Battle ID:</span>
                                        <code className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[var(--text)]">
                                            {form.battle_id}
                                        </code>
                                    </>
                                )}
                                {swappedCount % 2 === 1 && (
                                    <Badge variant="live">Tim Blue ↔ Red ditukar</Badge>
                                )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                                <Button type="button" size="sm" onClick={handleSwapTeams}>
                                    ⇄ Tukar Tim (Blue ↔ Red)
                                </Button>
                                <Button type="button" size="sm" onClick={handleRecalculateDerived}>
                                    Hitung Ulang Kill &amp; TF%
                                </Button>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Blue & Red Team Player Stat Tables */}
                {renderTeamTable('blue', blueTeamName, form.blue_players)}
                {renderTeamTable('red', redTeamName, form.red_players)}
            </form>
        </Dialog>
    );
}
