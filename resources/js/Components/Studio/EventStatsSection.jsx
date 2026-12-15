import { useMemo, useState } from 'react';
import { HERO_ROLES } from '../../lib/overlayHelpers';
import HeroAvatar from '../HeroAvatar';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';
import { Table, TableCell, TableHead, TableWrapper } from '../ui/Table';
import { TabsList, TabsTrigger } from '../ui/Tabs';

export default function EventStatsSection({
    activeEvent,
    heroes,
    eventStats,
    playerStats = [],
    eventGamesCount,
    onResetStats,
}) {
    const [activeTab, setActiveTab] = useState(() => (playerStats.length > 0 ? 'players' : 'heroes'));
    const [search, setSearch] = useState('');
    const [roleFilter, setRoleFilter] = useState('All');
    const [playerSort, setPlayerSort] = useState('rating');

    const heroById = useMemo(() => {
        const map = new Map();
        for (const hero of heroes || []) {
            map.set(Number(hero.id), hero);
        }
        return map;
    }, [heroes]);

    const heroRows = useMemo(() => {
        const q = search.trim().toLowerCase();
        const statsMap = eventStats || {};

        return (heroes || [])
            .filter((hero) => {
                const roleMatch =
                    roleFilter === 'All' || hero.role === roleFilter || hero.secondary_role === roleFilter;
                const searchMatch =
                    !q ||
                    hero.name.toLowerCase().includes(q) ||
                    (hero.lane || '').toLowerCase().includes(q);
                return roleMatch && searchMatch;
            })
            .map((hero) => {
                const st = statsMap[String(hero.id)] || statsMap[hero.id] || { picks: 0, bans: 0, wins: 0 };
                const picks = Number(st.picks || 0);
                const bans = Number(st.bans || 0);
                const wins = Number(st.wins || 0);
                const winRate = picks > 0 ? `${((wins / picks) * 100).toFixed(1)}%` : '-';
                const presence =
                    eventGamesCount > 0 ? `${Math.min(100, ((picks + bans) / eventGamesCount) * 100).toFixed(0)}%` : '0%';
                const kda = st.kda !== null && st.kda !== undefined ? Number(st.kda).toFixed(2) : '-';
                return { hero, picks, bans, wins, winRate, presence, kda };
            })
            .sort((a, b) => b.picks + b.bans - (a.picks + a.bans) || a.hero.name.localeCompare(b.hero.name));
    }, [heroes, eventStats, eventGamesCount, search, roleFilter]);

    const filteredPlayers = useMemo(() => {
        const q = search.trim().toLowerCase();
        const list = (playerStats || []).filter((p) => {
            if (!q) {
                return true;
            }
            return (
                String(p.name || '')
                    .toLowerCase()
                    .includes(q) ||
                String(p.team_name || '')
                    .toLowerCase()
                    .includes(q)
            );
        });

        return [...list].sort((a, b) => {
            if (playerSort === 'kda') {
                return b.kda - a.kda || b.kills - a.kills;
            }
            if (playerSort === 'kills') {
                return b.kills - a.kills || b.kda - a.kda;
            }
            if (playerSort === 'gold') {
                return b.avg_gold - a.avg_gold || b.kda - a.kda;
            }
            return b.mvp_count - a.mvp_count || b.avg_rating - a.avg_rating || b.kda - a.kda || b.kills - a.kills;
        });
    }, [playerStats, search, playerSort]);

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="m-0 text-[22px] font-bold tracking-tight">Statistik Event</h1>
                    <p className="m-0 mt-0.5 text-[13px] text-[var(--text-muted)]">
                        Akumulasi statistik pemain, hero pick/ban, K/D/A, dan win rate untuk{' '}
                        {activeEvent?.name || 'Event'} ({eventGamesCount || 0} game tercatat).
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Input
                        small
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={
                            activeTab === 'players' ? 'Cari nama pemain atau tim...' : 'Cari nama hero atau lane...'
                        }
                        className="w-[240px]"
                    />
                    <Button
                        variant="danger"
                        disabled={!eventGamesCount && (playerStats || []).length === 0}
                        onClick={() => onResetStats?.()}
                    >
                        Reset Statistik
                    </Button>
                </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
                <TabsList label="Jenis Statistik Event">
                    <TabsTrigger active={activeTab === 'players'} onClick={() => setActiveTab('players')}>
                        Statistik Pemain ({(playerStats || []).length})
                    </TabsTrigger>
                    <TabsTrigger active={activeTab === 'heroes'} onClick={() => setActiveTab('heroes')}>
                        Statistik Hero
                    </TabsTrigger>
                </TabsList>

                {activeTab === 'players' && (
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-[var(--text-muted)]">Urutkan:</span>
                        {[
                            { key: 'rating', label: 'MVP & Rating' },
                            { key: 'kda', label: 'KDA' },
                            { key: 'kills', label: 'Kill' },
                            { key: 'gold', label: 'Avg Gold' },
                        ].map((opt) => (
                            <Button
                                key={opt.key}
                                size="sm"
                                variant={playerSort === opt.key ? 'primary' : 'default'}
                                onClick={() => setPlayerSort(opt.key)}
                            >
                                {opt.label}
                            </Button>
                        ))}
                    </div>
                )}
            </div>

            {activeTab === 'players' ? (
                <Card>
                    {filteredPlayers.length === 0 ? (
                        <div className="px-5 py-10 text-center text-sm text-[var(--text-muted)]">
                            Belum ada statistik pemain tercatat di event ini. Upload screenshot skor akhir atau ambil
                            hasil Match ID di Live Control Panel untuk mengisi statistik pemain otomatis.
                        </div>
                    ) : (
                        <TableWrapper className="max-h-[560px] overflow-y-auto">
                            <Table>
                                <thead>
                                    <tr>
                                        <TableHead>#</TableHead>
                                        <TableHead>Pemain &amp; Tim</TableHead>
                                        <TableHead>Hero</TableHead>
                                        <TableHead>Game</TableHead>
                                        <TableHead>Win</TableHead>
                                        <TableHead>K / D / A</TableHead>
                                        <TableHead>KDA</TableHead>
                                        <TableHead>Avg Gold</TableHead>
                                        <TableHead>Rating</TableHead>
                                        <TableHead>TF%</TableHead>
                                        <TableHead>DMG%</TableHead>
                                        <TableHead>MVP</TableHead>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredPlayers.map((player, idx) => (
                                        <tr
                                            key={`${player.team_name}-${player.name}-${idx}`}
                                            className="hover:bg-[var(--surface-2)]/60"
                                        >
                                            <TableCell className="tabular font-bold text-[var(--text-muted)]">
                                                {idx + 1}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex flex-col">
                                                    <span className="font-semibold">{player.name}</span>
                                                    <span className="text-[11px] text-[var(--text-muted)]">
                                                        {player.team_name}
                                                    </span>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-1">
                                                    {(player.hero_ids || []).slice(0, 4).map((heroId) => {
                                                        const hero = heroById.get(Number(heroId));
                                                        if (!hero) {
                                                            return null;
                                                        }
                                                        return (
                                                            <HeroAvatar
                                                                key={`ph-${player.name}-${heroId}`}
                                                                hero={hero}
                                                                size={24}
                                                            />
                                                        );
                                                    })}
                                                    {(!player.hero_ids || player.hero_ids.length === 0) && (
                                                        <span className="text-xs text-[var(--text-muted)]">-</span>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell className="tabular">{player.games}</TableCell>
                                            <TableCell className="tabular text-[var(--emerald)]">
                                                {player.wins} ({player.win_rate}%)
                                            </TableCell>
                                            <TableCell className="tabular font-semibold">
                                                {player.kills} / {player.deaths} / {player.assists}
                                            </TableCell>
                                            <TableCell className="tabular font-bold text-[var(--blue)]">
                                                {Number(player.kda || 0).toFixed(2)}
                                            </TableCell>
                                            <TableCell className="tabular text-[var(--gold)]">
                                                {Number(player.avg_gold || 0).toLocaleString('en-US')}
                                            </TableCell>
                                            <TableCell className="tabular font-semibold">
                                                {player.avg_rating > 0 ? Number(player.avg_rating).toFixed(1) : '-'}
                                            </TableCell>
                                            <TableCell className="tabular">{player.avg_fight_rate}%</TableCell>
                                            <TableCell className="tabular">
                                                {player.avg_dmg_rate > 0 ? `${player.avg_dmg_rate}%` : '-'}
                                            </TableCell>
                                            <TableCell>
                                                {player.mvp_count > 0 ? (
                                                    <Badge variant="live" className="tabular">
                                                        {player.mvp_count}x MVP
                                                    </Badge>
                                                ) : (
                                                    <span className="text-xs text-[var(--text-muted)]">-</span>
                                                )}
                                            </TableCell>
                                        </tr>
                                    ))}
                                </tbody>
                            </Table>
                        </TableWrapper>
                    )}
                </Card>
            ) : (
                <>
                    <TabsList label="Filter Role Statistik Hero">
                        {HERO_ROLES.map((role) => (
                            <TabsTrigger key={role} active={roleFilter === role} onClick={() => setRoleFilter(role)}>
                                {role === 'All' ? 'Semua Role' : role}
                            </TabsTrigger>
                        ))}
                    </TabsList>

                    <Card>
                        <TableWrapper className="max-h-[540px] overflow-y-auto">
                            <Table>
                                <thead>
                                    <tr>
                                        <TableHead>Hero</TableHead>
                                        <TableHead>Role / Lane</TableHead>
                                        <TableHead>Pick</TableHead>
                                        <TableHead>Ban</TableHead>
                                        <TableHead>Win</TableHead>
                                        <TableHead>Win Rate Event</TableHead>
                                        <TableHead>KDA</TableHead>
                                        <TableHead>Presence</TableHead>
                                    </tr>
                                </thead>
                                <tbody>
                                    {heroRows.map((row) => (
                                        <tr key={row.hero.id} className="hover:bg-[var(--surface-2)]/60">
                                            <TableCell>
                                                <div className="flex items-center gap-2.5">
                                                    <HeroAvatar hero={row.hero} size={28} />
                                                    <span className="font-semibold">{row.hero.name}</span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-xs text-[var(--text-muted)]">
                                                {row.hero.role}
                                                {row.hero.lane ? ` - ${row.hero.lane}` : ''}
                                            </TableCell>
                                            <TableCell className="tabular font-semibold">{row.picks}</TableCell>
                                            <TableCell className="tabular text-[var(--red)]">{row.bans}</TableCell>
                                            <TableCell className="tabular text-[var(--emerald)]">{row.wins}</TableCell>
                                            <TableCell className="tabular">{row.winRate}</TableCell>
                                            <TableCell className="tabular font-semibold text-[var(--blue)]">
                                                {row.kda}
                                            </TableCell>
                                            <TableCell className="tabular">{row.presence}</TableCell>
                                        </tr>
                                    ))}
                                </tbody>
                            </Table>
                        </TableWrapper>
                    </Card>
                </>
            )}
        </div>
    );
}
