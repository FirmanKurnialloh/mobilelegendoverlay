import { useEffect, useMemo, useRef, useState } from 'react';
import {
    ANALYSIS_METRICS,
    BATTLE_SPELLS,
    getPreviousStatusMeta,
    HERO_ROLES,
    openExtendScreenOverlay,
} from '../../lib/overlayHelpers';
import BattleSpellIcon from '../BattleSpellIcon';
import BracketOverlayCanvas from '../BracketOverlayCanvas';
import DraftAnalysisOverlayCanvas from '../DraftAnalysisOverlayCanvas';
import DraftOverlayCanvas from '../DraftOverlayCanvas';
import HeroAvatar from '../HeroAvatar';
import InGameOverlayCanvas from '../InGameOverlayCanvas';
import LaneIcon from '../LaneIcon';
import LogoImage from '../LogoImage';
import StandbyOverlayCanvas from '../StandbyOverlayCanvas';
import VictoryOverlayCanvas from '../VictoryOverlayCanvas';
import {
    listAllCaptureDevices,
    readCaptureSettings,
    writeCaptureSettings,
} from '../VideoCaptureLayer';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/Card';
import { scanMlbbScreenshot } from '../../lib/matchIdOcr';
import { Input, Label, Select } from '../ui/Input';
import { TabsList, TabsTrigger } from '../ui/Tabs';
import ScreenshotStatsModal from './ScreenshotStatsModal';

export default function LiveConsoleSection({
    match,
    heroes,
    draftSequence,
    artworkMap,
    statsMap,
    allEventStats,
    scene,
    backdrop,
    onChangeBackdrop,
    manualTarget,
    setManualTarget,
    swapMode,
    setSwapMode,
    swapSource,
    setSwapSource,
    syncingHeroes,
    syncError,
    syncMessage,
    onSyncHeroes,
    onAssignHero,
    onDraftAction,
    onSlotClick,
    onAnalysisAction,
    onInGameAction,
    onGameFlow,
    onSaveMlbbMatchResult,
    onSwapSides,
    onOpenSubModal,
    analysisForm,
    updateAnalysisSideField,
    updateAnalysisArrayField,
    updateAnalysisMetricField,
}) {
    const [showPreview, setShowPreview] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [roleFilter, setRoleFilter] = useState('All');
    const [swapOnNextGame, setSwapOnNextGame] = useState(false);
    const [confirmNewSeries, setConfirmNewSeries] = useState(false);
    const [eventTeam, setEventTeam] = useState('blue');
    const [blueGoldInput, setBlueGoldInput] = useState(() => String(match.ingame_state?.blue?.gold ?? 0));
    const [redGoldInput, setRedGoldInput] = useState(() => String(match.ingame_state?.red?.gold ?? 0));
    const [matchIdInputs, setMatchIdInputs] = useState(() => {
        const init = {};
        for (const g of match.series_games || []) {
            if (g.mlbb_match_id) {
                init[g.game_number] = g.mlbb_match_id;
            }
        }
        return init;
    });
    const [fetchingMatchGame, setFetchingMatchGame] = useState(null);
    const [scanningGame, setScanningGame] = useState(null);
    const [scanProgress, setScanProgress] = useState('');
    const [screenshotError, setScreenshotError] = useState('');
    const [savingScreenshotStats, setSavingScreenshotStats] = useState(false);
    const [screenshotModal, setScreenshotModal] = useState({
        open: false,
        gameNumber: 1,
        initialData: null,
        previewUrl: null,
        detectedKdaCount: null,
    });
    const screenshotInputRef = useRef(null);
    const screenshotTargetGameRef = useRef(Number(match.game_number || 1));
    const [captureDevices, setCaptureDevices] = useState([]);
    const [captureAudioDevices, setCaptureAudioDevices] = useState([]);
    const [captureSettings, setCaptureSettings] = useState(() => readCaptureSettings());

    const closeScreenshotModal = () => {
        setScreenshotModal((prev) => {
            if (prev.previewUrl) {
                URL.revokeObjectURL(prev.previewUrl);
            }
            return {
                open: false,
                gameNumber: prev.gameNumber,
                initialData: null,
                previewUrl: null,
                detectedKdaCount: null,
            };
        });
    };

    useEffect(() => {
        return () => {
            if (screenshotModal.previewUrl) {
                URL.revokeObjectURL(screenshotModal.previewUrl);
            }
        };
    }, [screenshotModal.previewUrl]);

    const handleRefreshCaptureDevices = async () => {
        const { videoDevices, audioDevices } = await listAllCaptureDevices();
        setCaptureDevices(videoDevices);
        setCaptureAudioDevices(audioDevices);
    };

    const seriesGamesMap = useMemo(() => {
        const map = new Map();
        for (const g of match.series_games || []) {
            map.set(Number(g.game_number), g);
        }
        return map;
    }, [match.series_games]);

    const maxSeriesGames = useMemo(() => {
        const fmt = String(match.series_format || 'BO3').toUpperCase();
        const byFormat = fmt === 'BO1' ? 1 : fmt === 'BO5' ? 5 : fmt === 'BO7' ? 7 : 3;
        const maxSaved = (match.series_games || []).reduce(
            (acc, g) => Math.max(acc, Number(g.game_number || 1)),
            1,
        );
        return Math.max(byFormat, Number(match.game_number || 1), maxSaved);
    }, [match.series_format, match.game_number, match.series_games]);

    const getGameRosterContext = (gameNumber) => {
        const saved = seriesGamesMap.get(Number(gameNumber));
        const hasSavedBluePicks = Array.isArray(saved?.blue_picks) && saved.blue_picks.some(Boolean);
        const hasSavedRedPicks = Array.isArray(saved?.red_picks) && saved.red_picks.some(Boolean);

        return {
            bluePlayers:
                Array.isArray(saved?.blue_players) && saved.blue_players.length > 0
                    ? saved.blue_players
                    : match.blue_players || [],
            redPlayers:
                Array.isArray(saved?.red_players) && saved.red_players.length > 0
                    ? saved.red_players
                    : match.red_players || [],
            bluePicks: hasSavedBluePicks ? saved.blue_picks : match.draft_state?.blue_picks || [],
            redPicks: hasSavedRedPicks ? saved.red_picks : match.draft_state?.red_picks || [],
        };
    };

    const openStatsModalForGame = (gameNumber, initialData = null, previewUrl = null, detectedKdaCount = null) => {
        setScreenshotModal((prev) => {
            if (prev.previewUrl && prev.previewUrl !== previewUrl) {
                URL.revokeObjectURL(prev.previewUrl);
            }
            return {
                open: true,
                gameNumber: Number(gameNumber),
                initialData,
                previewUrl,
                detectedKdaCount,
            };
        });
    };

    const scanScreenshotFile = async (file, gameNumber) => {
        if (!file || !onSaveMlbbMatchResult) {
            return;
        }
        const targetGame = Number(gameNumber);
        setScanningGame(targetGame);
        setScanProgress('Memulai OCR screenshot...');
        setScreenshotError('');

        let previewUrl = null;
        try {
            previewUrl = URL.createObjectURL(file);
            const rosterContext = getGameRosterContext(targetGame);
            const result = await scanMlbbScreenshot(file, rosterContext, setScanProgress);

            if (result.mode === 'match_id' && result.matchId) {
                URL.revokeObjectURL(previewUrl);
                previewUrl = null;
                setMatchIdInputs((prev) => ({ ...prev, [targetGame]: result.matchId }));
                setFetchingMatchGame(targetGame);
                try {
                    await onSaveMlbbMatchResult(targetGame, result.matchId);
                } finally {
                    setFetchingMatchGame(null);
                }
                return;
            }

            if (result.postMatchData) {
                openStatsModalForGame(targetGame, result.postMatchData, previewUrl, result.detectedKdaCount ?? 0);
                previewUrl = null;
                return;
            }

            setScreenshotError('Statistik maupun Match ID tidak terbaca dari screenshot. Coba gambar yang lebih jelas.');
        } catch {
            setScreenshotError('Gagal membaca screenshot. Coba lagi atau gunakan tombol Input / Edit Statistik.');
        } finally {
            if (previewUrl) {
                URL.revokeObjectURL(previewUrl);
            }
            setScanningGame(null);
            setScanProgress('');
        }
    };

    const triggerScreenshotPicker = (gameNumber) => {
        screenshotTargetGameRef.current = Number(gameNumber);
        screenshotInputRef.current?.click();
    };

    const handleScreenshotUpload = (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        scanScreenshotFile(file, screenshotTargetGameRef.current);
    };

    const handleScreenshotPaste = (event, gameNumber) => {
        const imageItem = [...(event.clipboardData?.items || [])].find((item) => item.type.startsWith('image/'));
        const file = imageItem?.getAsFile();
        if (file) {
            event.preventDefault();
            scanScreenshotFile(file, gameNumber);
        }
    };

    const handleSaveScreenshotStats = async (gameNumber, postMatchData) => {
        if (!onSaveMlbbMatchResult) {
            return;
        }
        setSavingScreenshotStats(true);
        try {
            const ok = await onSaveMlbbMatchResult(gameNumber, null, postMatchData);
            if (ok) {
                closeScreenshotModal();
            }
        } finally {
            setSavingScreenshotStats(false);
        }
    };

    const handleSwapPostMatchTeams = async (gameNumber, postData) => {
        if (!postData || !onSaveMlbbMatchResult) {
            return;
        }
        const sanitizePlayer = (p, idx) => ({
            name: String(p?.name || '').trim() || `Player ${idx + 1}`,
            local_hero_id: p?.local_hero_id ? Number(p.local_hero_id) : null,
            kill_num: Math.max(0, Math.min(100, Math.round(Number(p?.kill_num || 0)))),
            dead_num: Math.max(0, Math.min(100, Math.round(Number(p?.dead_num || 0)))),
            assist_num: Math.max(0, Math.min(100, Math.round(Number(p?.assist_num || 0)))),
            gold_total: Math.max(0, Math.min(200000, Math.round(Number(p?.gold_total || 0)))),
            max_level: Math.max(1, Math.min(15, Math.round(Number(p?.max_level || 15)))),
            score: Math.max(0, Math.min(30, Number(p?.score || 0))),
            is_mvp: Boolean(p?.is_mvp),
            hero_hurt_rate: Math.max(0, Math.min(100, Math.round(Number(p?.hero_hurt_rate || 0)))),
            fight_rate: Math.max(0, Math.min(100, Math.round(Number(p?.fight_rate || 0)))),
        });

        setFetchingMatchGame(gameNumber);
        try {
            await onSaveMlbbMatchResult(gameNumber, null, {
                battle_id: String(postData.battle_id || ''),
                winner_side:
                    postData.winner_side === 'blue'
                        ? 'red'
                        : postData.winner_side === 'red'
                          ? 'blue'
                          : null,
                game_time: Math.max(0, Math.round(Number(postData.game_time || 0))),
                blue_kills: Math.max(0, Math.round(Number(postData.red_kills || 0))),
                red_kills: Math.max(0, Math.round(Number(postData.blue_kills || 0))),
                blue_players: (postData.red_players || []).slice(0, 5).map(sanitizePlayer),
                red_players: (postData.blue_players || []).slice(0, 5).map(sanitizePlayer),
            });
        } finally {
            setFetchingMatchGame(null);
        }
    };

    const handleFetchMatchResult = async (gameNumber) => {
        const raw = (matchIdInputs[gameNumber] ?? seriesGamesMap.get(gameNumber)?.mlbb_match_id ?? '').trim();
        if (!raw || !onSaveMlbbMatchResult) {
            return;
        }
        setFetchingMatchGame(gameNumber);
        try {
            await onSaveMlbbMatchResult(gameNumber, raw);
        } finally {
            setFetchingMatchGame(null);
        }
    };

    const draft = match.draft_state || {};
    const bgmVolumePct = Math.round(Number(draft.bgm_volume ?? 0.25) * 100);
    const standbyView = draft.standby_view || 'loop';
    const standbyLoopSeconds = Math.max(3, Math.min(120, Number(draft.standby_loop_seconds ?? 10)));
    const hasBracket = Array.isArray(match.bracket?.rounds) && match.bracket.rounds.length > 0;
    const [loopSecondsInput, setLoopSecondsInput] = useState(() => String(standbyLoopSeconds));

    useEffect(() => {
        setLoopSecondsInput(String(standbyLoopSeconds));
    }, [standbyLoopSeconds, match.id]);

    const handleStandbyViewChange = async (nextView, nextSeconds = standbyLoopSeconds, note = '') => {
        const clampedSeconds = Math.max(3, Math.min(120, Math.round(Number(nextSeconds) || 10)));
        setLoopSecondsInput(String(clampedSeconds));
        await onDraftAction(
            {
                action: 'set_standby_view',
                standby_view: nextView,
                standby_loop_seconds: clampedSeconds,
            },
            note,
        );
        if (scene === 'bracket') {
            handleSceneSwitch('standby');
        }
    };

    const handleApplyLoopSeconds = () => {
        const parsed = Number(loopSecondsInput);
        const clamped = Number.isFinite(parsed) ? Math.max(3, Math.min(120, Math.round(parsed))) : standbyLoopSeconds;
        handleStandbyViewChange('loop', clamped, `Durasi looping Standby diatur ke ${clamped} detik.`);
    };
    const ingame = match.ingame_state || {};
    const activeStep = Math.max(0, Math.min(draftSequence.length - 1, Number(draft.active_step ?? 0)));
    const isDraftLocked = Boolean(draft.draft_locked);
    const allPicksFilled = (draft.blue_picks || []).every(Boolean) && (draft.red_picks || []).every(Boolean);
    const activeTarget = manualTarget || {
        team: draftSequence[activeStep].team,
        slot_type: draftSequence[activeStep].type,
        slot_index: draftSequence[activeStep].index,
    };

    const heroMap = useMemo(() => {
        const map = new Map();
        for (const hero of heroes || []) {
            map.set(Number(hero.id), hero);
        }
        return map;
    }, [heroes]);

    const usedHeroMap = useMemo(() => {
        const map = new Map();
        for (const id of draft.blue_bans || []) if (id) map.set(Number(id), 'BANNED');
        for (const id of draft.red_bans || []) if (id) map.set(Number(id), 'BANNED');
        for (const id of draft.blue_picks || []) if (id) map.set(Number(id), 'PICKED');
        for (const id of draft.red_picks || []) if (id) map.set(Number(id), 'PICKED');
        return map;
    }, [draft]);

    const previousHeroMap = useMemo(() => {
        const map = new Map();
        const prev = match.previous_game;
        if (!prev) {
            return map;
        }
        for (const entry of [...(prev.blue || []), ...(prev.red || [])]) {
            if (entry?.hero_id) {
                map.set(Number(entry.hero_id), { ...entry, gameNumber: prev.game_number });
            }
        }
        return map;
    }, [match.previous_game]);

    const currentEventStats = useMemo(
        () => ({
            ...(allEventStats || {}),
            ...(match.event_stats || {}),
        }),
        [allEventStats, match.event_stats],
    );

    const filteredHeroes = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return (heroes || []).filter((hero) => {
            const matchesRole =
                roleFilter === 'All' ||
                hero.role?.toLowerCase() === roleFilter.toLowerCase() ||
                hero.secondary_role?.toLowerCase() === roleFilter.toLowerCase();
            const matchesQuery =
                !q ||
                hero.name.toLowerCase().includes(q) ||
                (hero.lane && hero.lane.toLowerCase().includes(q)) ||
                (hero.specialty && hero.specialty.toLowerCase().includes(q));
            return matchesRole && matchesQuery;
        });
    }, [heroes, roleFilter, searchQuery]);

    const handleSceneSwitch = (nextScene, note) => {
        onDraftAction({ action: 'set_scene', scene: nextScene }, note);
    };

    const renderSlotSelectorRow = (team, slotType) => {
        const key = `${team === 'blue' ? 'blue' : 'red'}_${slotType === 'ban' ? 'bans' : 'picks'}`;
        const slots = draft[key] || [null, null, null, null, null];
        const order = team === 'red' ? [4, 3, 2, 1, 0] : [0, 1, 2, 3, 4];

        return (
            <div className="grid grid-cols-5 gap-1.5">
                {order.map((idx) => {
                    const heroId = slots[idx];
                    const hero = heroId ? heroMap.get(Number(heroId)) : null;
                    const isTarget =
                        (!isDraftLocked || Boolean(manualTarget)) &&
                        activeTarget.team === team &&
                        activeTarget.slot_type === slotType &&
                        Number(activeTarget.slot_index) === idx;
                    const isSwapSource =
                        swapSource &&
                        swapSource.team === team &&
                        swapSource.slot_type === slotType &&
                        swapSource.slot_index === idx;

                    return (
                        <button
                            key={`${team}-${slotType}-${idx}`}
                            type="button"
                            aria-pressed={isTarget}
                            onClick={() => onSlotClick(team, slotType, idx)}
                            className={`flex min-h-[46px] flex-col items-center justify-center rounded-md border px-1 py-1 text-center text-xs transition-colors ${
                                isSwapSource
                                    ? 'border-2 border-dashed border-[var(--blue)] bg-[var(--surface-2)]'
                                    : isTarget
                                      ? 'border-2 border-[var(--gold)] bg-[var(--surface-2)]'
                                      : 'border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--surface-2)]'
                            }`}
                        >
                            <span className="text-[10px] font-medium text-[var(--text-muted)]">
                                {slotType === 'ban' ? 'B' : 'P'}
                                {idx + 1}
                            </span>
                            <span className="w-full truncate font-semibold">{hero ? hero.name : 'Kosong'}</span>
                        </button>
                    );
                })}
            </div>
        );
    };

    return (
        <div className="flex flex-col gap-4">
            {/* Match Header Strip */}
            <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                    <div className="flex flex-wrap items-center gap-3">
                        <Badge variant="live">
                            <span className="h-1.5 w-1.5 rounded-full bg-current" />
                            {match.label || 'Live Match'}
                        </Badge>
                        <div className="flex items-center gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded border border-[var(--border)] bg-[var(--surface-2)]">
                                <LogoImage
                                    src={match.logos?.blue}
                                    alt={match.blue_team_name}
                                    className="h-full w-full object-contain p-0.5"
                                    placeholder="BLU"
                                    placeholderClassName="text-[9px] font-bold text-[var(--text-muted)]"
                                />
                            </div>
                            <span className="text-sm font-bold text-[var(--blue)]">{match.blue_team_name}</span>
                            <Badge className="tabular px-2.5 py-0.5 text-sm font-bold">
                                {match.blue_series_score} - {match.red_series_score}
                            </Badge>
                            <span className="text-sm font-bold text-[var(--red)]">{match.red_team_name}</span>
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded border border-[var(--border)] bg-[var(--surface-2)]">
                                <LogoImage
                                    src={match.logos?.red}
                                    alt={match.red_team_name}
                                    className="h-full w-full object-contain p-0.5"
                                    placeholder="RED"
                                    placeholderClassName="text-[9px] font-bold text-[var(--text-muted)]"
                                />
                            </div>
                        </div>
                        <Badge className="font-mono">
                            {match.series_format} | GAME {match.game_number}
                        </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs">
                            <button
                                type="button"
                                title={bgmVolumePct === 0 ? 'Unmute Backsound' : 'Mute Backsound'}
                                onClick={() =>
                                    onDraftAction(
                                        { action: 'set_bgm_volume', bgm_volume: bgmVolumePct === 0 ? 0.25 : 0 },
                                        bgmVolumePct === 0 ? 'Backsound diaktifkan.' : 'Backsound di-mute.',
                                    )
                                }
                                className="cursor-pointer font-bold text-[var(--text-muted)] hover:text-[var(--text)]"
                            >
                                {bgmVolumePct === 0 ? 'BGM MUTE' : 'BGM'}
                            </button>
                            <input
                                type="range"
                                min={0}
                                max={100}
                                step={5}
                                value={bgmVolumePct}
                                onChange={(e) =>
                                    onDraftAction({
                                        action: 'set_bgm_volume',
                                        bgm_volume: Number(e.target.value) / 100,
                                    })
                                }
                                className="h-1.5 w-20 cursor-pointer accent-[var(--gold)]"
                                aria-label="Volume Backsound"
                            />
                            <span className="tabular w-8 text-right text-[11px] font-semibold text-[var(--text-muted)]">
                                {bgmVolumePct}%
                            </span>
                        </div>
                        <Button
                            size="sm"
                            variant="primary"
                            onClick={() => openExtendScreenOverlay(`/overlay/${match.slug}?preview=arena&extend=1`)}
                        >
                            Extend Layar ke-2
                        </Button>
                        <Button size="sm" onClick={onSwapSides}>
                            Tukar Side
                        </Button>
                        <Button size="sm" onClick={onOpenSubModal}>
                            Ganti Sub / Roster
                        </Button>
                        <Button size="sm" onClick={() => setShowPreview((prev) => !prev)}>
                            {showPreview ? 'Sembunyikan Preview' : 'Tampilkan Preview'}
                        </Button>
                    </div>
                </CardContent>
            </Card>

            {/* Collapsible Live OBS Preview */}
            {showPreview && (
                <Card>
                    <CardHeader className="py-2.5">
                        <div className="flex items-center gap-2">
                            <CardTitle className="text-xs uppercase tracking-wider text-[var(--text-muted)]">
                                Preview Live OBS (
                                {scene === 'standby'
                                    ? 'Jadwal / Standby'
                                    : scene === 'bracket'
                                      ? 'Bagan Turnamen'
                                      : scene === 'draft'
                                      ? 'Draft Pick'
                                      : scene === 'analysis'
                                        ? 'Draft Analysis'
                                        : scene === 'victory'
                                          ? 'Victory'
                                          : 'In-Game HUD'}
                                )
                            </CardTitle>
                        </div>
                        <div className="flex items-center gap-1.5">
                            {['studio', 'arena', 'chroma'].map((mode) => (
                                <Button
                                    key={mode}
                                    size="sm"
                                    variant={backdrop === mode ? 'primary' : 'default'}
                                    onClick={() => onChangeBackdrop(mode)}
                                >
                                    {mode === 'studio' ? 'Studio' : mode === 'arena' ? 'Arena' : 'Chroma'}
                                </Button>
                            ))}
                        </div>
                    </CardHeader>
                    <CardContent className="p-2.5">
                        <div className="overflow-x-auto rounded-md border border-[var(--border-subtle)] bg-black/40">
                            {scene === 'standby' && (
                                <StandbyOverlayCanvas match={match} backdrop={backdrop} />
                            )}
                            {scene === 'bracket' && (
                                <BracketOverlayCanvas match={match} backdrop={backdrop} />
                            )}
                            {scene === 'draft' && (
                                <DraftOverlayCanvas
                                    match={match}
                                    heroes={heroes}
                                    draftSequence={draftSequence}
                                    artworkMap={artworkMap}
                                    statsMap={statsMap}
                                    backdrop={backdrop}
                                    manualTarget={manualTarget}
                                    enableSfx={false}
                                />
                            )}
                            {scene === 'analysis' && (
                                <DraftAnalysisOverlayCanvas
                                    match={match}
                                    heroes={heroes}
                                    artworkMap={artworkMap}
                                    backdrop={backdrop}
                                />
                            )}
                            {scene === 'ingame' && (
                                <InGameOverlayCanvas
                                    match={match}
                                    heroes={heroes}
                                    backdrop={backdrop}
                                    enableSfx={false}
                                    allowCapture={true}
                                    muteCaptureAudio={true}
                                />
                            )}
                            {scene === 'victory' && (
                                <VictoryOverlayCanvas
                                    match={match}
                                    heroes={heroes}
                                    artworkMap={artworkMap}
                                    backdrop={backdrop}
                                />
                            )}
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* Scene Switcher Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <TabsList label="Scene OBS Overlay">
                    <TabsTrigger
                        active={scene === 'standby' || scene === 'bracket'}
                        onClick={() => handleSceneSwitch('standby', 'OBS beralih ke scene Jadwal / Standby.')}
                    >
                        Jadwal / Standby
                    </TabsTrigger>
                    <TabsTrigger
                        active={scene === 'draft'}
                        onClick={() => handleSceneSwitch('draft', 'OBS beralih ke scene Draft Pick.')}
                    >
                        Draft Pick
                    </TabsTrigger>
                    <TabsTrigger
                        active={scene === 'analysis'}
                        onClick={() => handleSceneSwitch('analysis', 'OBS beralih ke scene Draft Analysis.')}
                    >
                        Draft Analysis
                    </TabsTrigger>
                    <TabsTrigger
                        active={scene === 'ingame'}
                        onClick={() => handleSceneSwitch('ingame', 'OBS beralih ke scene In-Game HUD.')}
                    >
                        In-Game HUD
                    </TabsTrigger>
                    <TabsTrigger
                        active={scene === 'victory'}
                        onClick={() => handleSceneSwitch('victory', 'OBS beralih ke scene Victory.')}
                    >
                        Victory
                    </TabsTrigger>
                </TabsList>
                <span className="text-xs text-[var(--text-muted)]">
                    Roster &amp; logo otomatis diambil dari tim terdaftar. Klik Ganti Sub jika ada pemain pengganti.
                </span>
            </div>

            {/* SCENE 0: STANDBY / SCHEDULE + BRACKET */}
            {(scene === 'standby' || scene === 'bracket') && (
                <Card>
                    <CardHeader>
                        <div>
                            <CardTitle>Scene Jadwal &amp; Standby Aktif di OBS</CardTitle>
                            <CardDescription>
                                Panel kiri menampilkan Bagan Turnamen dan/atau Pertandingan Akan Datang (
                                {match.blue_team_name} vs {match.red_team_name}), sedangkan panel kanan menampilkan
                                daftar jadwal &amp; hasil sementara event.
                            </CardDescription>
                        </div>
                        <Button
                            size="sm"
                            variant="primary"
                            onClick={() =>
                                handleSceneSwitch('draft', `OBS masuk ke Draft Pick Game ${match.game_number}.`)
                            }
                        >
                            Mulai Draft Pick →
                        </Button>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="mr-1 text-xs font-semibold text-[var(--text-muted)]">
                                    Panel Kiri Standby:
                                </span>
                                <Button
                                    size="sm"
                                    variant={standbyView === 'loop' ? 'primary' : 'default'}
                                    onClick={() =>
                                        handleStandbyViewChange(
                                            'loop',
                                            standbyLoopSeconds,
                                            `Standby diatur looping Bagan & Pertandingan setiap ${standbyLoopSeconds} detik.`,
                                        )
                                    }
                                >
                                    Loop Keduanya
                                </Button>
                                <Button
                                    size="sm"
                                    variant={standbyView === 'bracket' ? 'primary' : 'default'}
                                    onClick={() =>
                                        handleStandbyViewChange(
                                            'bracket',
                                            standbyLoopSeconds,
                                            'Panel kiri Standby menampilkan Bagan Turnamen.',
                                        )
                                    }
                                >
                                    Bagan Turnamen
                                </Button>
                                <Button
                                    size="sm"
                                    variant={standbyView === 'match' ? 'primary' : 'default'}
                                    onClick={() =>
                                        handleStandbyViewChange(
                                            'match',
                                            standbyLoopSeconds,
                                            'Panel kiri Standby menampilkan Pertandingan Akan Datang.',
                                        )
                                    }
                                >
                                    Pertandingan
                                </Button>
                            </div>

                            {standbyView === 'loop' && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-xs font-semibold text-[var(--text-muted)]">
                                        Interval Loop:
                                    </span>
                                    {[5, 10, 15, 20, 30].map((sec) => (
                                        <Button
                                            key={`loop-preset-${sec}`}
                                            size="sm"
                                            variant={standbyLoopSeconds === sec ? 'primary' : 'default'}
                                            onClick={() =>
                                                handleStandbyViewChange(
                                                    'loop',
                                                    sec,
                                                    `Durasi looping Standby diatur ke ${sec} detik.`,
                                                )
                                            }
                                        >
                                            {sec}d
                                        </Button>
                                    ))}
                                    <div className="flex items-center gap-1">
                                        <Input
                                            type="number"
                                            min={3}
                                            max={120}
                                            value={loopSecondsInput}
                                            onChange={(e) => setLoopSecondsInput(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                    e.preventDefault();
                                                    handleApplyLoopSeconds();
                                                }
                                            }}
                                            aria-label="Durasi Loop Standby (detik)"
                                            className="h-8 w-16 px-2 text-center text-xs tabular"
                                        />
                                        <span className="text-xs text-[var(--text-muted)]">detik</span>
                                        <Button size="sm" onClick={handleApplyLoopSeconds}>
                                            Terapkan
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {!hasBracket && (
                            <p className="text-xs text-[var(--text-muted)]">
                                Belum ada bagan turnamen pada event ini. Buat bagan atau import jadwal di tab Jadwal
                                Match agar mode Bagan Turnamen dan Loop Keduanya menampilkan bagan.
                            </p>
                        )}
                    </CardContent>
                </Card>
            )}

            {/* SCENE 1: DRAFT PICK */}
            {scene === 'draft' && (
                <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[1.02fr_0.98fr]">
                    {/* Left Column: Draft Controls + Match Flow */}
                    <div className="flex flex-col gap-4">
                        <Card>
                            <CardHeader>
                                <div>
                                    <CardTitle>
                                        {isDraftLocked
                                            ? 'Draft Terkunci'
                                            : `Fase Aktif: ${draftSequence[activeStep]?.label || 'DRAFT'}`}
                                    </CardTitle>
                                    <CardDescription>
                                        Coach: {draft.blue_coach_name || '[COACH A]'} vs{' '}
                                        {draft.red_coach_name || '[COACH B]'}
                                    </CardDescription>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <Button
                                        size="sm"
                                        variant={draft.timer_running ? 'primary' : 'default'}
                                        onClick={() =>
                                            onDraftAction(
                                                { action: draft.timer_running ? 'timer_pause' : 'timer_start' },
                                                draft.timer_running ? 'Timer dijeda.' : 'Timer draft berjalan.',
                                            )
                                        }
                                    >
                                        {draft.timer_running ? 'Pause Timer' : 'Start Timer'}
                                    </Button>
                                    <Button
                                        size="sm"
                                        onClick={() => onDraftAction({ action: 'timer_reset' }, 'Timer direset 30s.')}
                                    >
                                        Reset 30s
                                    </Button>
                                </div>
                            </CardHeader>
                            <CardContent className="flex flex-col gap-3">
                                <div className="flex flex-col gap-2">
                                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--blue)]">
                                        {match.blue_team_name} (Ban &amp; Pick)
                                    </div>
                                    {renderSlotSelectorRow('blue', 'ban')}
                                    {renderSlotSelectorRow('blue', 'pick')}
                                </div>
                                <div className="flex flex-col gap-2">
                                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--red)]">
                                        {match.red_team_name} (Ban &amp; Pick)
                                    </div>
                                    {renderSlotSelectorRow('red', 'ban')}
                                    {renderSlotSelectorRow('red', 'pick')}
                                </div>

                                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
                                    <Button size="sm" onClick={() => onDraftAction({ action: 'prev' })}>
                                        Step Sebelumnya
                                    </Button>
                                    <Button size="sm" onClick={() => onDraftAction({ action: 'next' })}>
                                        Step Berikutnya
                                    </Button>
                                    <Button size="sm" onClick={() => onDraftAction({ action: 'undo' }, 'Undo slot.')}>
                                        Undo
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant={swapMode ? 'primary' : 'default'}
                                        onClick={() => {
                                            setSwapMode((prev) => !prev);
                                            setSwapSource(null);
                                        }}
                                    >
                                        {swapMode ? 'Mode Tukar Aktif' : 'Tukar Slot Pick'}
                                    </Button>
                                    {manualTarget && (
                                        <Button
                                            size="sm"
                                            variant="danger"
                                            onClick={() => {
                                                onDraftAction({
                                                    action: 'clear_slot',
                                                    team: manualTarget.team,
                                                    slot_type: manualTarget.slot_type,
                                                    slot_index: manualTarget.slot_index,
                                                });
                                                setManualTarget(null);
                                            }}
                                        >
                                            Kosongkan Slot
                                        </Button>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
                                    <div className="flex items-center gap-1.5">
                                        <Button
                                            size="sm"
                                            variant={(draft.stage_mode || 'spotlight') === 'spotlight' ? 'primary' : 'default'}
                                            onClick={() =>
                                                onDraftAction({ action: 'set_stage_mode', stage_mode: 'spotlight' })
                                            }
                                        >
                                            Stage: Stat Hero
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant={(draft.stage_mode || 'spotlight') === 'camera' ? 'primary' : 'default'}
                                            onClick={() =>
                                                onDraftAction({ action: 'set_stage_mode', stage_mode: 'camera' })
                                            }
                                        >
                                            Stage: Kamera OBS
                                        </Button>
                                        <span className="mx-1 h-4 w-px bg-[var(--border)]" />
                                        <Button
                                            size="sm"
                                            variant={(draft.draft_layout || 'classic') === 'classic' ? 'primary' : 'default'}
                                            onClick={() =>
                                                onDraftAction(
                                                    { action: 'set_draft_layout', draft_layout: 'classic' },
                                                    'Tampilan Draft beralih ke Mode Klasik.',
                                                )
                                            }
                                        >
                                            Draft: Klasik
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant={
                                                (draft.draft_layout || 'classic') === 'bottom_dock' ? 'primary' : 'default'
                                            }
                                            onClick={() =>
                                                onDraftAction(
                                                    { action: 'set_draft_layout', draft_layout: 'bottom_dock' },
                                                    'Tampilan Draft beralih ke Mode Bottom Dock.',
                                                )
                                            }
                                        >
                                            Draft: Bottom Dock
                                        </Button>
                                    </div>
                                    <div className="ml-auto flex flex-wrap gap-2">
                                        <Button
                                            size="sm"
                                            variant="danger"
                                            onClick={() => {
                                                setManualTarget(null);
                                                onDraftAction({ action: 'reset' }, 'Semua slot draft direset.');
                                            }}
                                        >
                                            Reset Draft
                                        </Button>
                                        {!isDraftLocked ? (
                                            <Button
                                                size="sm"
                                                variant={allPicksFilled ? 'primary' : 'default'}
                                                onClick={() => {
                                                    setManualTarget(null);
                                                    onDraftAction(
                                                        { action: 'complete_draft' },
                                                        'Draft dikunci dan otomatis bertransisi ke Draft Analysis.',
                                                    );
                                                }}
                                            >
                                                Simpan &amp; Kunci Draft
                                            </Button>
                                        ) : (
                                            <Button
                                                size="sm"
                                                variant="primary"
                                                onClick={() =>
                                                    onDraftAction(
                                                        { action: 'reopen_draft' },
                                                        'Kunci Draft dibuka kembali.',
                                                    )
                                                }
                                            >
                                                Buka Edit Draft
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            </CardContent>
                        </Card>

                        {/* Alur Game & Riwayat Series */}
                        <Card>
                            <CardHeader>
                                <div>
                                    <CardTitle>Alur Game &amp; Riwayat Series</CardTitle>
                                    <CardDescription>
                                        {match.series_format} - Game {match.game_number} | Total Game Event:{' '}
                                        {match.event_games_count || 0}
                                    </CardDescription>
                                </div>
                                {match.series_games && match.series_games.length > 0 && (
                                    <div className="flex flex-wrap gap-1">
                                        {match.series_games.map((g) => (
                                            <Badge
                                                key={`sg-${g.game_number}`}
                                                variant={
                                                    g.winner === 'blue'
                                                        ? 'blue'
                                                        : g.winner === 'red'
                                                          ? 'red'
                                                          : 'default'
                                                }
                                            >
                                                G{g.game_number}:{' '}
                                                {g.winner
                                                    ? `${g.winner === 'blue' ? g.blue_team_name : g.red_team_name} WIN`
                                                    : 'DRAFT'}
                                            </Badge>
                                        ))}
                                    </div>
                                )}
                            </CardHeader>
                            <CardContent className="flex flex-wrap items-center gap-2">
                                <Button
                                    size="sm"
                                    variant="blue"
                                    onClick={() =>
                                        onGameFlow(
                                            { action: 'winner', side: 'blue', auto_next: true, swap_sides: swapOnNextGame },
                                            `${match.blue_team_name} menang! Pindah ke scene Victory dan Game ${Number(match.game_number) + 1} siap.`,
                                        )
                                    }
                                >
                                    Blue Menang
                                </Button>
                                <Button
                                    size="sm"
                                    variant="red"
                                    onClick={() =>
                                        onGameFlow(
                                            { action: 'winner', side: 'red', auto_next: true, swap_sides: swapOnNextGame },
                                            `${match.red_team_name} menang! Pindah ke scene Victory dan Game ${Number(match.game_number) + 1} siap.`,
                                        )
                                    }
                                >
                                    Red Menang
                                </Button>
                                <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-medium">
                                    <input
                                        type="checkbox"
                                        checked={swapOnNextGame}
                                        onChange={(e) => setSwapOnNextGame(e.target.checked)}
                                    />
                                    Tukar Side di Game Berikutnya
                                </label>
                                <Button
                                    size="sm"
                                    variant="primary"
                                    disabled={Boolean(match.is_series_finished)}
                                    onClick={() =>
                                        onGameFlow(
                                            { action: 'next_game', swap_sides: swapOnNextGame },
                                            `Masuk ke Game ${Number(match.game_number) + 1}.`,
                                        )
                                    }
                                >
                                    {match.is_series_finished
                                        ? `Series ${match.series_format} Selesai`
                                        : `Game Berikutnya (Game ${Number(match.game_number) + 1})`}
                                </Button>

                                {!confirmNewSeries ? (
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        className="ml-auto text-[var(--text-muted)]"
                                        onClick={() => setConfirmNewSeries(true)}
                                    >
                                        Reset Series
                                    </Button>
                                ) : (
                                    <div className="ml-auto flex gap-1.5">
                                        <Button
                                            size="sm"
                                            variant="danger"
                                            onClick={() => {
                                                setConfirmNewSeries(false);
                                                onGameFlow(
                                                    { action: 'new_series' },
                                                    'Series baru dimulai dari Game 1 (0 - 0).',
                                                );
                                            }}
                                        >
                                            Konfirmasi Reset Series
                                        </Button>
                                        <Button size="sm" onClick={() => setConfirmNewSeries(false)}>
                                            Batal
                                        </Button>
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    </div>

                    {/* Right Column: Hero Picker */}
                    <Card>
                        <CardHeader>
                            <div>
                                <CardTitle>Pemilih Hero ({heroes.length} Hero)</CardTitle>
                                <CardDescription>{syncMessage}</CardDescription>
                            </div>
                            <Button size="sm" disabled={syncingHeroes} onClick={onSyncHeroes}>
                                {syncingHeroes ? 'Sinkronisasi...' : 'Sinkron JSON Hero'}
                            </Button>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-3">
                            <Input
                                id="live-hero-search"
                                small
                                type="search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Cari nama hero atau lane (contoh: Fanny, Gold Lane)..."
                            />

                            <TabsList label="Filter Role Hero Picker">
                                {HERO_ROLES.map((role) => (
                                    <TabsTrigger
                                        key={role}
                                        active={roleFilter === role}
                                        onClick={() => setRoleFilter(role)}
                                    >
                                        {role === 'All' ? 'Semua' : role}
                                    </TabsTrigger>
                                ))}
                            </TabsList>

                            {syncError && (
                                <div className="flex items-center justify-between gap-2 rounded-md border border-[var(--red)]/50 bg-[var(--red-solid)]/10 p-2.5 text-xs">
                                    <span>Gagal sinkron: {syncError}</span>
                                    <Button size="sm" onClick={onSyncHeroes}>
                                        Coba Lagi
                                    </Button>
                                </div>
                            )}

                            {filteredHeroes.length === 0 ? (
                                <div className="rounded-md border border-dashed border-[var(--border)] p-6 text-center text-xs text-[var(--text-muted)]">
                                    {heroes.length === 0
                                        ? 'Database hero kosong. Klik Sinkron JSON Hero di atas.'
                                        : 'Tidak ada hero yang cocok dengan pencarian.'}
                                </div>
                            ) : (
                                <div className="grid max-h-[430px] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                                    {filteredHeroes.map((hero) => {
                                        const usedStatus = usedHeroMap.get(Number(hero.id));
                                        const prevInfo = previousHeroMap.get(Number(hero.id));
                                        const prevMeta = prevInfo ? getPreviousStatusMeta(prevInfo.status) : null;
                                        const evStat = currentEventStats[String(hero.id)] || currentEventStats[hero.id];
                                        return (
                                            <button
                                                key={hero.id}
                                                type="button"
                                                disabled={Boolean(usedStatus)}
                                                onClick={() => onAssignHero(hero)}
                                                className="flex min-h-[72px] flex-col justify-between gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] p-2 text-left transition-colors hover:border-[var(--text)] hover:bg-[var(--surface-2)]"
                                            >
                                                <div className="flex w-full items-center justify-between gap-1">
                                                    <HeroAvatar hero={hero} size={30} />
                                                    <div className="flex flex-wrap items-center justify-end gap-1">
                                                        {prevMeta && (
                                                            <span
                                                                className={`rounded border px-1 py-0.5 text-[9px] font-bold ${prevMeta.badgeClass}`}
                                                            >
                                                                G{prevInfo.gameNumber}: {prevMeta.shortLabel}
                                                            </span>
                                                        )}
                                                        {usedStatus && (
                                                            <Badge variant="amber" className="px-1.5 py-0 text-[9px]">
                                                                {usedStatus}
                                                            </Badge>
                                                        )}
                                                    </div>
                                                </div>
                                                <div>
                                                    <div className="truncate text-xs font-bold">{hero.name}</div>
                                                    <div className="flex items-center justify-between gap-1 text-[11px] text-[var(--text-muted)]">
                                                        <span className="truncate">
                                                            {hero.role}
                                                            {hero.lane ? ` - ${hero.lane}` : ''}
                                                        </span>
                                                        {evStat && (evStat.picks > 0 || evStat.bans > 0) && (
                                                            <span className="tabular shrink-0 text-[10px] font-semibold text-[var(--emerald)]">
                                                                P{evStat.picks}/B{evStat.bans}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>
            )}

            {/* SCENE 2: DRAFT ANALYSIS */}
            {scene === 'analysis' && (
                <div className="flex flex-col gap-4">
                    <Card>
                        <CardHeader>
                            <div>
                                <CardTitle>Kontrol Draft Analysis Overlay</CardTitle>
                                <CardDescription>
                                    Hitung otomatis dari Draft Pick atau sesuaikan rating, lane, dan battle spell.
                                </CardDescription>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <Button
                                    size="sm"
                                    onClick={() =>
                                        onAnalysisAction(
                                            { action: 'auto_calculate' },
                                            'Statistik Draft Analysis dihitung otomatis dari pick.',
                                        )
                                    }
                                >
                                    Auto-Hitung dari Draft
                                </Button>
                                <Button
                                    size="sm"
                                    variant="primary"
                                    onClick={() =>
                                        onAnalysisAction(
                                            {
                                                action: 'update',
                                                blue: analysisForm.blue,
                                                red: analysisForm.red,
                                            },
                                            'Draft Analysis disimpan dan disinkronkan ke overlay.',
                                        )
                                    }
                                >
                                    Simpan ke Overlay
                                </Button>
                                <Button
                                    size="sm"
                                    onClick={() =>
                                        onAnalysisAction(
                                            { action: 'reset' },
                                            'Draft Analysis dikembalikan ke nilai default.',
                                        )
                                    }
                                >
                                    Reset Default
                                </Button>
                            </div>
                        </CardHeader>
                    </Card>

                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        {['blue', 'red'].map((side) => {
                            const picks = side === 'blue' ? draft.blue_picks || [] : draft.red_picks || [];
                            const players = side === 'blue' ? match.blue_players || [] : match.red_players || [];
                            return (
                                <Card key={`ana-${side}`}>
                                    <CardHeader>
                                        <CardTitle
                                            className={side === 'blue' ? 'text-[var(--blue)]' : 'text-[var(--red)]'}
                                        >
                                            {side === 'blue' ? match.blue_team_name : match.red_team_name} - Spell &amp;
                                            Rating
                                        </CardTitle>
                                    </CardHeader>
                                    <CardContent className="flex flex-col gap-3">
                                        <div className="grid grid-cols-2 gap-2.5">
                                            <div>
                                                <Label htmlFor={`${side}-counter`}>Counter Index</Label>
                                                <Input
                                                    id={`${side}-counter`}
                                                    small
                                                    type="number"
                                                    step="0.1"
                                                    value={analysisForm[side].counter_index}
                                                    onChange={(e) =>
                                                        updateAnalysisSideField(side, 'counter_index', e.target.value)
                                                    }
                                                />
                                            </div>
                                            <div>
                                                <Label htmlFor={`${side}-rating`}>Line Up Rating</Label>
                                                <Input
                                                    id={`${side}-rating`}
                                                    small
                                                    type="number"
                                                    step="0.1"
                                                    value={analysisForm[side].lineup_rating}
                                                    onChange={(e) =>
                                                        updateAnalysisSideField(side, 'lineup_rating', e.target.value)
                                                    }
                                                />
                                            </div>
                                            <div className="col-span-2">
                                                <Label htmlFor={`${side}-identity`}>Draft Identity</Label>
                                                <Input
                                                    id={`${side}-identity`}
                                                    small
                                                    value={analysisForm[side].draft_identity}
                                                    onChange={(e) =>
                                                        updateAnalysisSideField(side, 'draft_identity', e.target.value)
                                                    }
                                                />
                                            </div>
                                        </div>

                                        <div className="flex flex-col gap-1.5 border-t border-[var(--border-subtle)] pt-3">
                                            {[0, 1, 2, 3, 4].map((idx) => {
                                                const hero = picks[idx] ? heroMap.get(Number(picks[idx])) : null;
                                                return (
                                                    <div
                                                        key={`${side}-sp-${idx}`}
                                                        className="grid grid-cols-[1fr_auto_auto] items-center gap-2 rounded border border-[var(--border-subtle)] bg-[var(--bg)] px-2.5 py-1.5"
                                                    >
                                                        <div className="flex min-w-0 items-center gap-2">
                                                            <LaneIcon
                                                                lane={analysisForm[side].lanes[idx] || 'EXP'}
                                                                className="h-4 w-4 shrink-0"
                                                                color="var(--gold)"
                                                            />
                                                            <div className="min-w-0">
                                                                <div className="truncate text-xs font-semibold">
                                                                    {players[idx] || `Player ${idx + 1}`}
                                                                </div>
                                                                <div className="truncate text-[11px] text-[var(--text-muted)]">
                                                                    {hero ? hero.name : `Pick ${idx + 1}`}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <Select
                                                            small
                                                            value={analysisForm[side].lanes[idx] || 'EXP'}
                                                            onChange={(e) =>
                                                                updateAnalysisArrayField(
                                                                    side,
                                                                    'lanes',
                                                                    idx,
                                                                    e.target.value,
                                                                )
                                                            }
                                                            className="w-[74px]"
                                                        >
                                                            {['EXP', 'JGL', 'MID', 'ROAM', 'GOLD'].map((ln) => (
                                                                <option key={ln} value={ln}>
                                                                    {ln}
                                                                </option>
                                                            ))}
                                                        </Select>
                                                        <div className="flex items-center gap-1">
                                                            <BattleSpellIcon
                                                                spell={analysisForm[side].spells[idx] || 'flicker'}
                                                                className="h-5 w-5 shrink-0"
                                                            />
                                                            <Select
                                                                small
                                                                value={analysisForm[side].spells[idx] || 'flicker'}
                                                                onChange={(e) =>
                                                                    updateAnalysisArrayField(
                                                                        side,
                                                                        'spells',
                                                                        idx,
                                                                        e.target.value,
                                                                    )
                                                                }
                                                                className="w-[106px]"
                                                            >
                                                                {BATTLE_SPELLS.map((sp) => (
                                                                    <option key={sp.id} value={sp.id}>
                                                                        {sp.label}
                                                                    </option>
                                                                ))}
                                                            </Select>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </CardContent>
                                </Card>
                            );
                        })}
                    </div>

                    <Card>
                        <CardHeader>
                            <CardTitle>6 Parameter Potensi Draft (Skor 0.00 - 10.00)</CardTitle>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-2">
                            {ANALYSIS_METRICS.map((metric) => (
                                <div
                                    key={metric.key}
                                    className="grid grid-cols-[1fr_92px_92px] items-center gap-2 rounded border border-[var(--border-subtle)] bg-[var(--bg)] px-3 py-1.5"
                                >
                                    <span className="text-xs font-semibold">{metric.label}</span>
                                    <Input
                                        small
                                        type="number"
                                        step="0.1"
                                        min="0"
                                        max="10"
                                        value={analysisForm.blue.metrics[metric.key]}
                                        onChange={(e) => updateAnalysisMetricField('blue', metric.key, e.target.value)}
                                        className="tabular border-[var(--blue)]"
                                    />
                                    <Input
                                        small
                                        type="number"
                                        step="0.1"
                                        min="0"
                                        max="10"
                                        value={analysisForm.red.metrics[metric.key]}
                                        onChange={(e) => updateAnalysisMetricField('red', metric.key, e.target.value)}
                                        className="tabular border-[var(--red)]"
                                    />
                                </div>
                            ))}
                        </CardContent>
                    </Card>
                </div>
            )}

            {/* SCENE 3: IN-GAME HUD */}
            {scene === 'ingame' && (
                <div className="flex flex-col gap-4">
                    <Card>
                        <CardHeader>
                            <div>
                                <CardTitle>Video Capture HP / Capture Card (Tanpa OBS)</CardTitle>
                                <CardDescription>
                                    Pilih USB Capture Card / Kamera HP agar tampil penuh di belakang In-Game HUD (tersinkron ke Extend Layar ke-2).
                                </CardDescription>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <Button size="sm" onClick={handleRefreshCaptureDevices}>
                                    Scan Capture Card
                                </Button>
                                <Select
                                    small
                                    value={captureSettings.deviceId}
                                    onChange={(e) => {
                                        const nextId = e.target.value;
                                        writeCaptureSettings(nextId, captureSettings.audioEnabled);
                                        setCaptureSettings(readCaptureSettings());
                                    }}
                                    className="min-w-[220px]"
                                >
                                    <option value="">Capture Card: Nonaktif</option>
                                    {captureDevices.map((d, idx) => (
                                        <option key={d.deviceId || idx} value={d.deviceId}>
                                            {d.label || `Video Capture ${idx + 1}`}
                                        </option>
                                    ))}
                                </Select>
                                {captureSettings.deviceId && (
                                    <>
                                        <Select
                                            small
                                            value={captureSettings.audioDeviceId}
                                            onChange={(e) => {
                                                writeCaptureSettings(
                                                    captureSettings.deviceId,
                                                    captureSettings.audioEnabled,
                                                    e.target.value,
                                                );
                                                setCaptureSettings(readCaptureSettings());
                                            }}
                                            className="min-w-[200px]"
                                        >
                                            <option value="">Audio: Otomatis (Ikuti Capture)</option>
                                            {captureAudioDevices.map((d, idx) => (
                                                <option key={d.deviceId || idx} value={d.deviceId}>
                                                    {d.label || `Audio Input ${idx + 1}`}
                                                </option>
                                            ))}
                                        </Select>
                                        <Button
                                            size="sm"
                                            variant={captureSettings.audioEnabled ? 'primary' : 'default'}
                                            onClick={() => {
                                                writeCaptureSettings(
                                                    captureSettings.deviceId,
                                                    !captureSettings.audioEnabled,
                                                );
                                                setCaptureSettings(readCaptureSettings());
                                            }}
                                        >
                                            {captureSettings.audioEnabled ? 'Audio Game: ON' : 'Audio Game: MUTE'}
                                        </Button>
                                    </>
                                )}
                            </div>
                        </CardHeader>
                    </Card>

                    <Card>
                        <CardHeader>
                            <div>
                                <CardTitle>Waktu Pertandingan &amp; Pemicu Event Banner</CardTitle>
                                <CardDescription>Kontrol timer pertandingan dan lower-third banner OBS.</CardDescription>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <Button
                                    size="sm"
                                    variant="primary"
                                    onClick={() =>
                                        onInGameAction({ action: 'clock', clock_action: 'start' }, 'Match clock jalan.')
                                    }
                                >
                                    Mulai Clock
                                </Button>
                                <Button
                                    size="sm"
                                    onClick={() =>
                                        onInGameAction({ action: 'clock', clock_action: 'pause' }, 'Match clock jeda.')
                                    }
                                >
                                    Jeda
                                </Button>
                                <Button
                                    size="sm"
                                    onClick={() =>
                                        onInGameAction({ action: 'clock', clock_action: 'plus_minute' }, '+1 menit.')
                                    }
                                >
                                    +1 Menit
                                </Button>
                                <Button
                                    size="sm"
                                    onClick={() =>
                                        onInGameAction({ action: 'clock', clock_action: 'reset' }, 'Clock reset 00:00.')
                                    }
                                >
                                    Reset 00:00
                                </Button>
                            </div>
                        </CardHeader>
                        <CardContent className="flex flex-wrap items-center gap-2">
                            <Select
                                small
                                value={eventTeam}
                                onChange={(e) => setEventTeam(e.target.value)}
                                className="w-[130px]"
                            >
                                <option value="blue">Blue Side</option>
                                <option value="red">Red Side</option>
                            </Select>
                            {['FIRST BLOOD', 'TURTLE SLAIN', 'LORD SLAIN', 'WIPE OUT'].map((title) => (
                                <Button
                                    key={title}
                                    size="sm"
                                    onClick={() =>
                                        onInGameAction(
                                            { action: 'event_trigger', team: eventTeam, title },
                                            `Banner ${title} aktif.`,
                                        )
                                    }
                                >
                                    {title}
                                </Button>
                            ))}
                            <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => onInGameAction({ action: 'event_clear' }, 'Banner disembunyikan.')}
                            >
                                Sembunyikan Banner
                            </Button>
                            <div className="ml-auto flex flex-wrap items-center gap-2">
                                <Button
                                    size="sm"
                                    variant="blue"
                                    onClick={() =>
                                        onGameFlow(
                                            { action: 'winner', side: 'blue', auto_next: true, swap_sides: swapOnNextGame },
                                            `${match.blue_team_name} menang! Scene pindah ke Victory & Game ${Number(match.game_number) + 1} siap.`,
                                        )
                                    }
                                >
                                    Blue Menang (Victory)
                                </Button>
                                <Button
                                    size="sm"
                                    variant="red"
                                    onClick={() =>
                                        onGameFlow(
                                            { action: 'winner', side: 'red', auto_next: true, swap_sides: swapOnNextGame },
                                            `${match.red_team_name} menang! Scene pindah ke Victory & Game ${Number(match.game_number) + 1} siap.`,
                                        )
                                    }
                                >
                                    Red Menang (Victory)
                                </Button>
                            </div>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <div>
                                <CardTitle>Hasil &amp; Statistik MLBB (Game {match.game_number})</CardTitle>
                                <CardDescription>
                                    Upload atau paste (Ctrl+V) screenshot skor akhir MLBB untuk mengambil statistik game
                                    otomatis, atau masukkan Match ID / URL getMatchUrl.
                                </CardDescription>
                            </div>
                        </CardHeader>
                        <CardContent
                            className="flex flex-wrap items-center gap-2"
                            onPaste={(e) => handleScreenshotPaste(e, Number(match.game_number))}
                        >
                            <Input
                                value={
                                    matchIdInputs[match.game_number] ??
                                    seriesGamesMap.get(Number(match.game_number))?.mlbb_match_id ??
                                    ''
                                }
                                onChange={(e) =>
                                    setMatchIdInputs((prev) => ({
                                        ...prev,
                                        [match.game_number]: e.target.value,
                                    }))
                                }
                                placeholder="Match ID (cth: 6b1c08e8292f5c4430fe5749) atau paste screenshot (Ctrl+V)..."
                                className="min-w-[260px] flex-1 font-mono text-xs"
                            />
                            <Button
                                size="sm"
                                variant="primary"
                                disabled={fetchingMatchGame === Number(match.game_number)}
                                onClick={() => handleFetchMatchResult(Number(match.game_number))}
                            >
                                {fetchingMatchGame === Number(match.game_number)
                                    ? 'Mengambil...'
                                    : `Ambil via Match ID`}
                            </Button>
                            <Button
                                size="sm"
                                variant="primary"
                                disabled={scanningGame !== null}
                                onClick={() => triggerScreenshotPicker(Number(match.game_number))}
                            >
                                {scanningGame === Number(match.game_number)
                                    ? scanProgress || 'Membaca screenshot...'
                                    : 'Upload / Paste Screenshot (Ctrl+V)'}
                            </Button>
                            <Button
                                size="sm"
                                onClick={() =>
                                    openStatsModalForGame(
                                        Number(match.game_number),
                                        seriesGamesMap.get(Number(match.game_number))?.post_match_data || null,
                                    )
                                }
                            >
                                Input / Edit Statistik
                            </Button>
                            {screenshotError && (
                                <p className="m-0 w-full text-xs text-[var(--red)]">{screenshotError}</p>
                            )}
                        </CardContent>
                    </Card>

                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        {['blue', 'red'].map((side) => {
                            const stats = ingame[side] || {};
                            const teamName = side === 'blue' ? match.blue_team_name : match.red_team_name;
                            const goldVal = side === 'blue' ? blueGoldInput : redGoldInput;
                            const setGoldVal = side === 'blue' ? setBlueGoldInput : setRedGoldInput;
                            return (
                                <Card key={`ig-${side}`}>
                                    <CardHeader>
                                        <CardTitle
                                            className={side === 'blue' ? 'text-[var(--blue)]' : 'text-[var(--red)]'}
                                        >
                                            Statistik {teamName}
                                        </CardTitle>
                                    </CardHeader>
                                    <CardContent className="flex flex-col gap-3">
                                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                                            {[
                                                { key: 'kills', label: 'Kills' },
                                                { key: 'turrets', label: 'Turrets' },
                                                { key: 'turtles', label: 'Turtles' },
                                                { key: 'lords', label: 'Lords' },
                                            ].map((stat) => (
                                                <div
                                                    key={`${side}-${stat.key}`}
                                                    className="rounded border border-[var(--border-subtle)] bg-[var(--bg)] p-2.5 text-center"
                                                >
                                                    <div className="text-[11px] text-[var(--text-muted)]">
                                                        {stat.label}
                                                    </div>
                                                    <div className="tabular my-1 text-lg font-bold">
                                                        {stats[stat.key] ?? 0}
                                                    </div>
                                                    <div className="flex justify-center gap-1">
                                                        <Button
                                                            size="sm"
                                                            onClick={() =>
                                                                onInGameAction({
                                                                    action: 'stat_delta',
                                                                    side,
                                                                    stat: stat.key,
                                                                    delta: -1,
                                                                })
                                                            }
                                                        >
                                                            -1
                                                        </Button>
                                                        <Button
                                                            size="sm"
                                                            variant="primary"
                                                            onClick={() =>
                                                                onInGameAction({
                                                                    action: 'stat_delta',
                                                                    side,
                                                                    stat: stat.key,
                                                                    delta: 1,
                                                                })
                                                            }
                                                        >
                                                            +1
                                                        </Button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>

                                        <div className="flex items-end gap-2">
                                            <div className="flex-1">
                                                <Label htmlFor={`ig-gold-${side}`}>Total Gold ({teamName})</Label>
                                                <Input
                                                    id={`ig-gold-${side}`}
                                                    small
                                                    type="number"
                                                    min="0"
                                                    value={goldVal}
                                                    onChange={(e) => setGoldVal(e.target.value)}
                                                    className="tabular"
                                                />
                                            </div>
                                            <Button
                                                size="sm"
                                                onClick={() =>
                                                    onInGameAction({
                                                        action: 'set_gold',
                                                        side,
                                                        gold: Number(goldVal || 0),
                                                    })
                                                }
                                            >
                                                Update Gold
                                            </Button>
                                        </div>
                                    </CardContent>
                                </Card>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* SCENE 4: VICTORY */}
            {scene === 'victory' && (
                <div className="flex flex-col gap-4">
                    <Card>
                        <CardHeader>
                            <div>
                                <CardTitle>
                                    {match.is_series_finished
                                        ? `Series ${match.series_format} Selesai`
                                        : 'Scene Victory Aktif di OBS'}
                                </CardTitle>
                                <CardDescription>
                                    {match.is_series_finished
                                        ? `Pertandingan telah dimenangkan dengan skor akhir ${match.blue_series_score} - ${match.red_series_score}.`
                                        : `Hasil pertandingan sudah tersimpan ke database dan room sudah siap untuk Game ${match.game_number}.`}
                                </CardDescription>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                {!match.is_series_finished ? (
                                    <Button
                                        size="sm"
                                        variant="primary"
                                        onClick={() =>
                                            handleSceneSwitch(
                                                'draft',
                                                `OBS kembali ke Draft Pick Game ${match.game_number}.`,
                                            )
                                        }
                                    >
                                        Mulai Draft Pick (Game {match.game_number})
                                    </Button>
                                ) : (
                                    <Button
                                        size="sm"
                                        variant="primary"
                                        onClick={() =>
                                            onGameFlow(
                                                { action: 'new_series' },
                                                'Series baru dimulai dari Game 1 (0 - 0).',
                                            )
                                        }
                                    >
                                        Mulai Series Baru (0 - 0)
                                    </Button>
                                )}
                            </div>
                        </CardHeader>
                        <CardContent className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                            <span>
                                Skor Seri Saat Ini: {match.blue_team_name} ({match.blue_series_score}) - (
                                {match.red_series_score}) {match.red_team_name}
                            </span>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <div>
                                <CardTitle>Hasil Post-Match MLBB per Game (1, 2, 3...)</CardTitle>
                                <CardDescription>
                                    Upload/paste (Ctrl+V) screenshot akhir game atau masukkan Match ID MLBB tiap game,
                                    lalu pilih game yang ingin ditampilkan di overlay OBS.
                                </CardDescription>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                                <Button
                                    size="sm"
                                    variant={match.victory_game_number == null ? 'primary' : 'default'}
                                    onClick={() =>
                                        onGameFlow(
                                            { action: 'set_victory_game', game_number: null },
                                            'Overlay Victory kembali ke tampilan Victory Utama.',
                                        )
                                    }
                                >
                                    Victory Utama
                                </Button>
                                {Array.from({ length: maxSeriesGames }, (_, i) => i + 1).map((gNum) => {
                                    const saved = seriesGamesMap.get(gNum);
                                    const hasData = Boolean(saved?.post_match_data);
                                    const isActive = Number(match.victory_game_number) === gNum;

                                    return (
                                        <Button
                                            key={`victory-tab-${gNum}`}
                                            size="sm"
                                            variant={isActive ? 'primary' : 'default'}
                                            disabled={!hasData}
                                            onClick={() =>
                                                onGameFlow(
                                                    { action: 'set_victory_game', game_number: gNum },
                                                    `Overlay OBS menampilkan Post-Match Stats Game ${gNum}.`,
                                                )
                                            }
                                        >
                                            Game {gNum}
                                        </Button>
                                    );
                                })}
                            </div>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-2.5">
                            {Array.from({ length: maxSeriesGames }, (_, i) => i + 1).map((gNum) => {
                                const saved = seriesGamesMap.get(gNum);
                                const postData = saved?.post_match_data;
                                const inputValue = matchIdInputs[gNum] ?? saved?.mlbb_match_id ?? '';
                                const isActive = Number(match.victory_game_number) === gNum;
                                const durationSec = Number(postData?.game_time || 0);
                                const mins = String(Math.floor(durationSec / 60)).padStart(2, '0');
                                const secs = String(durationSec % 60).padStart(2, '0');

                                return (
                                    <div
                                        key={`mlbb-game-row-${gNum}`}
                                        onPaste={(e) => handleScreenshotPaste(e, gNum)}
                                        className={`flex flex-wrap items-center gap-2.5 rounded-md border p-2.5 ${
                                            isActive
                                                ? 'border-[var(--gold)] bg-[var(--surface-2)]'
                                                : 'border-[var(--border)] bg-[var(--bg)]'
                                        }`}
                                    >
                                        <div className="min-w-[140px]">
                                            <div className="flex items-center gap-1.5 text-xs font-bold">
                                                <span>GAME {gNum}</span>
                                                {saved?.winner && (
                                                    <Badge variant={saved.winner === 'blue' ? 'blue' : 'red'}>
                                                        {saved.winner.toUpperCase()} WIN
                                                    </Badge>
                                                )}
                                            </div>
                                            <div className="text-[11px] text-[var(--text-muted)]">
                                                {postData
                                                    ? `Tersimpan • ${mins}:${secs} • ${postData.blue_kills ?? 0} - ${postData.red_kills ?? 0}`
                                                    : 'Belum ada data MLBB'}
                                            </div>
                                        </div>

                                        <Input
                                            value={inputValue}
                                            onChange={(e) =>
                                                setMatchIdInputs((prev) => ({
                                                    ...prev,
                                                    [gNum]: e.target.value,
                                                }))
                                            }
                                            placeholder={`Match ID Game ${gNum} atau paste screenshot (Ctrl+V)...`}
                                            className="min-w-[220px] flex-1 font-mono text-xs"
                                        />

                                        <Button
                                            size="sm"
                                            variant="primary"
                                            disabled={fetchingMatchGame === gNum || !String(inputValue).trim()}
                                            onClick={() => handleFetchMatchResult(gNum)}
                                        >
                                            {fetchingMatchGame === gNum ? 'Mengambil...' : 'Ambil ID'}
                                        </Button>

                                        <Button
                                            size="sm"
                                            disabled={scanningGame !== null}
                                            onClick={() => triggerScreenshotPicker(gNum)}
                                        >
                                            {scanningGame === gNum
                                                ? scanProgress || 'Membaca...'
                                                : 'Upload Screenshot'}
                                        </Button>

                                        <Button
                                            size="sm"
                                            onClick={() => openStatsModalForGame(gNum, postData || null)}
                                        >
                                            {postData ? 'Edit Statistik' : 'Input Manual'}
                                        </Button>

                                        {postData && (
                                            <Button
                                                size="sm"
                                                disabled={fetchingMatchGame === gNum}
                                                onClick={() => handleSwapPostMatchTeams(gNum, postData)}
                                                title="Tukar seluruh statistik pemain, kill & pemenang antara tim Blue dan Red"
                                            >
                                                ⇄ Tukar Tim
                                            </Button>
                                        )}

                                        {postData && (
                                            <Button
                                                size="sm"
                                                variant={isActive ? 'primary' : 'default'}
                                                onClick={() =>
                                                    onGameFlow(
                                                        { action: 'set_victory_game', game_number: gNum },
                                                        `Overlay OBS menampilkan Post-Match Stats Game ${gNum}.`,
                                                    )
                                                }
                                            >
                                                {isActive ? 'Sedang Tampil' : 'Tampilkan'}
                                            </Button>
                                        )}
                                    </div>
                                );
                            })}
                            {screenshotError && (
                                <p className="m-0 text-xs text-[var(--red)]">{screenshotError}</p>
                            )}
                        </CardContent>
                    </Card>
                </div>
            )}

            <input
                ref={screenshotInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleScreenshotUpload}
            />

            <ScreenshotStatsModal
                open={screenshotModal.open}
                onClose={closeScreenshotModal}
                gameNumber={screenshotModal.gameNumber}
                blueTeamName={seriesGamesMap.get(screenshotModal.gameNumber)?.blue_team_name || match.blue_team_name}
                redTeamName={seriesGamesMap.get(screenshotModal.gameNumber)?.red_team_name || match.red_team_name}
                blueDefaults={{
                    players: getGameRosterContext(screenshotModal.gameNumber).bluePlayers,
                    picks: getGameRosterContext(screenshotModal.gameNumber).bluePicks,
                }}
                redDefaults={{
                    players: getGameRosterContext(screenshotModal.gameNumber).redPlayers,
                    picks: getGameRosterContext(screenshotModal.gameNumber).redPicks,
                }}
                heroes={heroes}
                initialData={screenshotModal.initialData}
                previewUrl={screenshotModal.previewUrl}
                detectedKdaCount={screenshotModal.detectedKdaCount}
                submitting={savingScreenshotStats}
                onSave={handleSaveScreenshotStats}
            />
        </div>
    );
}
