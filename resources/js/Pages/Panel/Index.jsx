import { Head, usePage } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import CreateMatchModal from '../../Components/Studio/CreateMatchModal';
import AudioSection from '../../Components/Studio/AudioSection';
import EventModal from '../../Components/Studio/EventModal';
import EventsSection from '../../Components/Studio/EventsSection';
import EventStatsSection from '../../Components/Studio/EventStatsSection';
import LiveConsoleSection from '../../Components/Studio/LiveConsoleSection';
import MatchesSection from '../../Components/Studio/MatchesSection';
import ObsUrlModal from '../../Components/Studio/ObsUrlModal';
import OverviewSection from '../../Components/Studio/OverviewSection';
import StudioShell from '../../Components/Studio/StudioShell';
import SubRosterModal from '../../Components/Studio/SubRosterModal';
import TeamModal from '../../Components/Studio/TeamModal';
import TeamsSection from '../../Components/Studio/TeamsSection';
import { apiRequest, apiUpload, broadcastOverlayState } from '../../lib/overlayHelpers';

function buildAnalysisForm(analysisState) {
    return {
        blue: {
            counter_index: analysisState?.blue?.counter_index ?? 0.9,
            lineup_rating: analysisState?.blue?.lineup_rating ?? 7.6,
            draft_identity: analysisState?.blue?.draft_identity ?? 'SUSTAIN & TEAMFIGHT',
            total_used: analysisState?.blue?.total_used ?? '12X',
            winrate: analysisState?.blue?.winrate ?? '58.3%',
            spells: [
                ...(analysisState?.blue?.spells || ['flicker', 'retribution', 'revitalize', 'revitalize', 'flicker']),
            ],
            lanes: [...(analysisState?.blue?.lanes || ['EXP', 'JGL', 'MID', 'ROAM', 'GOLD'])],
            metrics: {
                early_mid: analysisState?.blue?.metrics?.early_mid ?? 8.0,
                late_game: analysisState?.blue?.metrics?.late_game ?? 6.4,
                damage: analysisState?.blue?.metrics?.damage ?? 5.2,
                survivability: analysisState?.blue?.metrics?.survivability ?? 6.4,
                control: analysisState?.blue?.metrics?.control ?? 6.0,
                push: analysisState?.blue?.metrics?.push ?? 5.6,
            },
        },
        red: {
            counter_index: analysisState?.red?.counter_index ?? -0.9,
            lineup_rating: analysisState?.red?.lineup_rating ?? 5.9,
            draft_identity: analysisState?.red?.draft_identity ?? 'SUSTAIN & TEAMFIGHT',
            total_used: analysisState?.red?.total_used ?? '11X',
            winrate: analysisState?.red?.winrate ?? '45.5%',
            spells: [...(analysisState?.red?.spells || ['flicker', 'retribution', 'purify', 'flicker', 'flicker'])],
            lanes: [...(analysisState?.red?.lanes || ['EXP', 'JGL', 'MID', 'ROAM', 'GOLD'])],
            metrics: {
                early_mid: analysisState?.red?.metrics?.early_mid ?? 8.4,
                late_game: analysisState?.red?.metrics?.late_game ?? 6.4,
                damage: analysisState?.red?.metrics?.damage ?? 4.8,
                survivability: analysisState?.red?.metrics?.survivability ?? 7.6,
                control: analysisState?.red?.metrics?.control ?? 8.4,
                push: analysisState?.red?.metrics?.push ?? 4.8,
            },
        },
    };
}

export default function Index({
    match: initialMatch,
    heroes: initialHeroes,
    draftSequence,
    overlayUrls: initialOverlayUrls,
    heroStats,
    allEventStats: initialAllEventStats = {},
    studio: initialStudio = {},
}) {
    const { props: pageProps } = usePage();
    const user = pageProps?.auth?.user || null;

    const [match, setMatch] = useState(initialMatch);
    const [heroes, setHeroes] = useState(initialHeroes);
    const [allEventStats, setAllEventStats] = useState(initialAllEventStats);
    const [overlayUrls, setOverlayUrls] = useState(initialOverlayUrls);
    const [studio, setStudio] = useState(initialStudio);

    const [currentView, setCurrentView] = useState('overview');
    const [theme, setTheme] = useState('dark');
    const [backdrop, setBackdrop] = useState('studio');
    const [scene, setScene] = useState(initialMatch.active_scene || 'draft');

    const [manualTarget, setManualTarget] = useState(null);
    const [swapMode, setSwapMode] = useState(false);
    const [swapSource, setSwapSource] = useState(null);

    const [artworkMap, setArtworkMap] = useState({});
    const [statsMap, setStatsMap] = useState({});
    const matchVersionRef = useRef(initialMatch.state_version);
    const isAssigningRef = useRef(false);
    const [analysisForm, setAnalysisForm] = useState(() => buildAnalysisForm(initialMatch.analysis_state));

    const [syncingHeroes, setSyncingHeroes] = useState(false);
    const [syncError, setSyncError] = useState(null);
    const [syncMessage, setSyncMessage] = useState(
        heroStats?.hasCacheFile
            ? `${heroStats.count} hero dimuat dari cache lokal.`
            : `${heroStats?.count || initialHeroes.length} hero tersedia di database.`,
    );

    const [toasts, setToasts] = useState([]);
    const [eventModalState, setEventModalState] = useState({ open: false, item: null });
    const [teamModalState, setTeamModalState] = useState({ open: false, item: null });
    const [matchModalOpen, setMatchModalOpen] = useState(false);
    const [obsModalOpen, setObsModalOpen] = useState(false);
    const [subModalOpen, setSubModalOpen] = useState(false);
    const [submittingModal, setSubmittingModal] = useState(false);

    useEffect(() => {
        if (theme === 'light') {
            document.documentElement.setAttribute('data-theme', 'light');
        } else {
            document.documentElement.removeAttribute('data-theme');
        }
    }, [theme]);

    const pushToast = (text, tone = 'live') => {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
        setTimeout(() => {
            setToasts((prev) => prev.filter((t) => t.id !== id));
        }, 3800);
    };

    const activeEvent = studio?.activeEvent || null;

    const emitBroadcast = (updatedMatch, nextArtworkMap, nextStatsMap) => {
        const payload = {
            state_version: updatedMatch.state_version,
            match: updatedMatch,
            artwork_map: nextArtworkMap,
            stats_map: nextStatsMap,
        };
        broadcastOverlayState(updatedMatch.slug, payload);
        if (activeEvent?.slug && activeEvent.slug !== updatedMatch.slug) {
            broadcastOverlayState(activeEvent.slug, payload);
        }
    };

    const applyMatchUpdate = (updatedMatch, extraArtwork = null, forceReplace = false) => {
        if (!updatedMatch) {
            return;
        }
        if (!forceReplace && updatedMatch.state_version && updatedMatch.state_version < matchVersionRef.current) {
            return;
        }
        if (updatedMatch.state_version) {
            matchVersionRef.current = updatedMatch.state_version;
        }
        setMatch(updatedMatch);
        setStudio((prev) =>
            prev && Array.isArray(prev.matches)
                ? {
                      ...prev,
                      matches: prev.matches.map((item) => {
                          if (Number(item.id) === Number(updatedMatch.id)) {
                              return {
                                  ...item,
                                  blue_series_score: updatedMatch.blue_series_score,
                                  red_series_score: updatedMatch.red_series_score,
                                  game_number: updatedMatch.game_number,
                                  status: updatedMatch.status ?? item.status,
                              };
                          }
                          const synced = Array.isArray(updatedMatch.event_schedule)
                              ? updatedMatch.event_schedule.find((entry) => Number(entry.id) === Number(item.id))
                              : null;
                          // Bracket advancement fills TBD slots of other matches.
                          return synced && item.bracket_round
                              ? {
                                    ...item,
                                    blue_team_name: synced.blue_team_name,
                                    red_team_name: synced.red_team_name,
                                    blue_tag: synced.blue_tag || item.blue_tag,
                                    red_tag: synced.red_tag || item.red_tag,
                                    blue_logo_url: synced.blue_logo_url,
                                    red_logo_url: synced.red_logo_url,
                                }
                              : item;
                      }),
                  }
                : prev,
        );
        setScene(updatedMatch.active_scene || 'draft');

        let nextArtworkMap = artworkMap;
        if (updatedMatch.last_action?.hero_id && updatedMatch.last_action?.hero_artwork_url) {
            nextArtworkMap = {
                ...nextArtworkMap,
                [updatedMatch.last_action.hero_id]: updatedMatch.last_action.hero_artwork_url,
            };
        }
        if (extraArtwork) {
            nextArtworkMap = { ...nextArtworkMap, ...extraArtwork };
        }
        if (nextArtworkMap !== artworkMap) {
            setArtworkMap(nextArtworkMap);
        }

        let nextStatsMap = statsMap;
        if (updatedMatch.last_action?.hero_id && updatedMatch.last_action?.hero_stats_payload) {
            nextStatsMap = {
                ...nextStatsMap,
                [updatedMatch.last_action.hero_id]: {
                    specialty: updatedMatch.last_action.hero_specialty || null,
                    stats_payload: updatedMatch.last_action.hero_stats_payload,
                },
            };
        }
        if (nextStatsMap !== statsMap) {
            setStatsMap(nextStatsMap);
        }

        emitBroadcast(updatedMatch, nextArtworkMap, nextStatsMap);
        setAnalysisForm(buildAnalysisForm(updatedMatch.analysis_state));
    };

    const applyStudioPayload = (payload) => {
        if (!payload) {
            return;
        }
        setStudio({
            events: payload.events || [],
            activeEvent: payload.activeEvent || null,
            teams: payload.teams || [],
            matches: payload.matches || [],
            eventGamesCount: payload.eventGamesCount || 0,
            eventPlayerStats: payload.eventPlayerStats || [],
        });
        if (payload.allEventStats) {
            setAllEventStats(payload.allEventStats);
        }
        if (payload.overlayUrls) {
            setOverlayUrls(payload.overlayUrls);
        }
        if (payload.match) {
            setManualTarget(null);
            setSwapMode(false);
            setSwapSource(null);
            applyMatchUpdate(payload.match, null, true);
        }
    };

    const draft = match.draft_state || {};
    const activeStep = Math.max(0, Math.min(draftSequence.length - 1, Number(draft.active_step ?? 0)));
    const activeTarget = useMemo(
        () =>
            manualTarget || {
                team: draftSequence[activeStep].team,
                slot_type: draftSequence[activeStep].type,
                slot_index: draftSequence[activeStep].index,
            },
        [manualTarget, draftSequence, activeStep],
    );

    const handleCopyUrl = async (url, label) => {
        try {
            await navigator.clipboard.writeText(url);
            pushToast(`${label} berhasil disalin.`);
        } catch {
            pushToast(`Salin URL secara manual: ${url}`, 'error');
        }
    };

    /* Studio CRUD Handlers */
    const handleSwitchEvent = async (eventId) => {
        try {
            const payload = await apiRequest(`/studio/events/${eventId}/activate`, 'POST');
            applyStudioPayload(payload);
            pushToast(`Event aktif: ${payload.activeEvent?.name || 'Event'}`);
        } catch (err) {
            pushToast(err.message, 'error');
        }
    };

    const handleDeleteEvent = async (evt) => {
        if (
            typeof window !== 'undefined' &&
            !window.confirm(`Hapus event "${evt.name}" beserta seluruh tim dan match di dalamnya?`)
        ) {
            return;
        }
        try {
            const payload = await apiRequest(`/studio/events/${evt.id}`, 'DELETE');
            applyStudioPayload(payload);
            pushToast(`Event ${evt.name} dihapus.`);
        } catch (err) {
            pushToast(err.message, 'error');
        }
    };

    const [audioSlots, setAudioSlots] = useState([]);
    const [loadingAudio, setLoadingAudio] = useState(false);

    useEffect(() => {
        if (currentView !== 'audio' || audioSlots.length > 0) {
            return;
        }
        setLoadingAudio(true);
        apiRequest('/studio/audio', 'GET')
            .then((data) => {
                if (Array.isArray(data?.slots)) {
                    setAudioSlots(data.slots);
                }
            })
            .catch(() => {})
            .finally(() => setLoadingAudio(false));
    }, [currentView, audioSlots.length]);

    const handleUploadAudioSlot = async (slotKey, file) => {
        const formData = new FormData();
        formData.append('file', file);
        try {
            const data = await apiUpload(`/studio/audio/${slotKey}`, formData);
            if (Array.isArray(data?.slots)) {
                setAudioSlots(data.slots);
            }
            pushToast('File audio berhasil diupload.');
        } catch (err) {
            pushToast(err.message, 'error');
        }
    };

    const handleDeleteAudioSlot = async (slotKey) => {
        try {
            const data = await apiRequest(`/studio/audio/${slotKey}`, 'DELETE');
            if (Array.isArray(data?.slots)) {
                setAudioSlots(data.slots);
            }
            pushToast('File audio custom dihapus (kembali ke synth bawaan).');
        } catch (err) {
            pushToast(err.message, 'error');
        }
    };

    const handleSaveEvent = async (formData, eventId = null) => {
        setSubmittingModal(true);
        try {
            const url = eventId ? `/studio/events/${eventId}` : '/studio/events';
            const payload = await apiUpload(url, formData);
            applyStudioPayload(payload);
            setEventModalState({ open: false, item: null });
            pushToast(eventId ? 'Event diperbarui.' : 'Event baru berhasil digenerate.');
            return null;
        } catch (err) {
            return err.message;
        } finally {
            setSubmittingModal(false);
        }
    };

    const handleSaveTeam = async (formData, teamId = null) => {
        if (!activeEvent?.id) {
            return 'Event aktif tidak ditemukan.';
        }
        setSubmittingModal(true);
        try {
            const url = teamId ? `/studio/teams/${teamId}` : `/studio/events/${activeEvent.id}/teams`;
            const payload = await apiUpload(url, formData);
            applyStudioPayload(payload);
            setTeamModalState({ open: false, item: null });
            pushToast(teamId ? 'Data tim diperbarui.' : 'Tim baru berhasil disimpan.');
            return null;
        } catch (err) {
            return err.message;
        } finally {
            setSubmittingModal(false);
        }
    };

    const handleDeleteTeam = async (team) => {
        try {
            const payload = await apiRequest(`/studio/teams/${team.id}`, 'DELETE');
            applyStudioPayload(payload);
            pushToast(`Tim ${team.name} dihapus.`);
        } catch (err) {
            pushToast(err.message, 'error');
        }
    };

    const handleImportTeams = async (file) => {
        if (!activeEvent?.id || !file) {
            return;
        }
        const formData = new FormData();
        formData.append('file', file);
        try {
            const payload = await apiUpload(`/studio/events/${activeEvent.id}/teams/import`, formData);
            applyStudioPayload(payload);
            const summary = payload.import_summary || {};
            const created = Number(summary.created || 0);
            const updated = Number(summary.updated || 0);
            const skipped = Number(summary.skipped || 0);
            const parts = [`${created} tim baru`, `${updated} tim diperbarui`];
            if (skipped > 0) {
                parts.push(`${skipped} dilewati`);
            }
            pushToast(`Import selesai: ${parts.join(', ')}.`);
        } catch (err) {
            pushToast(err.message, 'error');
        }
    };

    const handleImportMatches = async (file) => {
        if (!activeEvent?.id || !file) {
            return;
        }
        const formData = new FormData();
        formData.append('file', file);
        try {
            const payload = await apiUpload(`/studio/events/${activeEvent.id}/matches/import`, formData);
            applyStudioPayload(payload);
            const summary = payload.import_summary || {};
            const parts = [`${Number(summary.created || 0)} match baru`];
            if (Number(summary.skipped || 0) > 0) {
                parts.push(`${Number(summary.skipped)} dilewati`);
            }
            const firstError = (summary.errors || [])[0];
            pushToast(`Import jadwal selesai: ${parts.join(', ')}.${firstError ? ` ${firstError}` : ''}`);
        } catch (err) {
            pushToast(err.message, 'error');
        }
    };

    const handleGenerateBracket = async (body) => {
        if (!activeEvent?.id) {
            return;
        }
        try {
            const payload = await apiRequest(`/studio/events/${activeEvent.id}/bracket`, 'POST', body);
            applyStudioPayload(payload);
            pushToast(`Bagan dibuat: ${Number(payload.bracket_summary?.created || 0)} match masuk ke jadwal.`);
        } catch (err) {
            pushToast(err.message, 'error');
        }
    };

    const handleClearBracket = async () => {
        if (!activeEvent?.id) {
            return;
        }
        try {
            const payload = await apiRequest(`/studio/events/${activeEvent.id}/bracket`, 'DELETE');
            applyStudioPayload(payload);
            pushToast('Match bagan dihapus dari jadwal.');
        } catch (err) {
            pushToast(err.message, 'error');
        }
    };

    const handleCreateMatch = async (body) => {
        if (!activeEvent?.id) {
            return 'Event aktif tidak ditemukan.';
        }
        setSubmittingModal(true);
        try {
            const payload = await apiRequest(`/studio/events/${activeEvent.id}/matches`, 'POST', body);
            applyStudioPayload(payload);
            setMatchModalOpen(false);
            setCurrentView('live');
            pushToast('Match dibuat & roster tim otomatis terpasang.');
            return null;
        } catch (err) {
            return err.message;
        } finally {
            setSubmittingModal(false);
        }
    };

    const handleActivateMatch = async (matchSlugOrId) => {
        try {
            const payload = await apiRequest(`/studio/matches/${matchSlugOrId}/activate`, 'POST');
            applyStudioPayload(payload);
            setCurrentView('live');
            pushToast(`Match aktif di OBS: ${payload.match?.blue_team_name} vs ${payload.match?.red_team_name}`);
        } catch (err) {
            pushToast(err.message, 'error');
        }
    };

    const handleDeleteMatch = async (item) => {
        if (
            typeof window !== 'undefined' &&
            !window.confirm(`Hapus match "${item.label}" (${item.blue_team_name} vs ${item.red_team_name})?`)
        ) {
            return;
        }
        try {
            const payload = await apiRequest(`/studio/matches/${item.slug || item.id}`, 'DELETE');
            applyStudioPayload(payload);
            pushToast(`Match ${item.label} dihapus.`);
        } catch (err) {
            pushToast(err.message, 'error');
        }
    };

    const handleUpdateMatchScore = async (item, blueScore, redScore) => {
        if (!item?.id) {
            return false;
        }
        try {
            const payload = await apiRequest(`/studio/matches/${item.slug || item.id}/score`, 'PATCH', {
                blue_series_score: blueScore,
                red_series_score: redScore,
            });
            applyStudioPayload(payload);
            pushToast(`Skor ${item.label} diperbarui menjadi ${blueScore} - ${redScore}.`);
            return true;
        } catch (err) {
            pushToast(err.message, 'error');
            return false;
        }
    };

    const handleResetMatches = async () => {
        if (!activeEvent?.id || !window.confirm('Reset jadwal? Semua match pada event ini (termasuk bagan) akan dihapus.')) {
            return;
        }
        try {
            const payload = await apiRequest(`/studio/events/${activeEvent.id}/matches`, 'DELETE');
            applyStudioPayload(payload);
            pushToast('Jadwal match direset.');
        } catch (err) {
            pushToast(err.message, 'error');
        }
    };

    const handleResetTeams = async () => {
        if (!activeEvent?.id || !window.confirm('Reset daftar tim? Semua tim pada event ini akan dihapus.')) {
            return;
        }
        try {
            const payload = await apiRequest(`/studio/events/${activeEvent.id}/teams`, 'DELETE');
            applyStudioPayload(payload);
            pushToast('Daftar tim direset.');
        } catch (err) {
            pushToast(err.message, 'error');
        }
    };

    const handleResetStats = async () => {
        if (
            !activeEvent?.id ||
            !window.confirm(
                'Reset semua statistik event? Seluruh statistik pemain, hero, dan riwayat game pada event ini akan dihapus (tim & jadwal match tetap aman).',
            )
        ) {
            return;
        }
        try {
            const payload = await apiRequest(`/studio/events/${activeEvent.id}/stats`, 'DELETE');
            applyStudioPayload(payload);
            pushToast('Statistik event berhasil direset.');
        } catch (err) {
            pushToast(err.message, 'error');
        }
    };

    /* Live Console Handlers */
    const handleSyncHeroes = async () => {
        setSyncingHeroes(true);
        setSyncError(null);
        try {
            const data = await apiRequest('/heroes/sync', 'POST');
            setHeroes(data.heroes || []);
            setSyncMessage(`Berhasil sinkron ${data.synced} hero dari ${data.source}.`);
            pushToast(`Sinkronisasi selesai: ${data.synced} hero.`);
        } catch (err) {
            setSyncError(err.message);
            pushToast(`Gagal sinkron API: ${err.message}`, 'error');
        } finally {
            setSyncingHeroes(false);
        }
    };

    const ensureScheduledMatch = () => {
        if (match?.id) {
            return true;
        }
        pushToast('Belum ada match aktif. Buat match terlebih dahulu di Jadwal Match.', 'error');
        return false;
    };

    const handleAssignHero = async (hero) => {
        if (!ensureScheduledMatch() || isAssigningRef.current) {
            return;
        }
        isAssigningRef.current = true;
        try {
            const payload = manualTarget
                ? {
                      hero_id: hero.id,
                      team: manualTarget.team,
                      slot_type: manualTarget.slot_type,
                      slot_index: manualTarget.slot_index,
                  }
                : { hero_id: hero.id };

            const data = await apiRequest(`/matches/${match.slug}/draft/assign`, 'POST', payload);
            applyMatchUpdate(data.match);
            setManualTarget(null);
            pushToast(
                `${hero.name} masuk ke ${activeTarget.team.toUpperCase()} ${activeTarget.slot_type.toUpperCase()} ${activeTarget.slot_index + 1}.`,
            );

            if (data.needs_artwork) {
                apiRequest(`/heroes/${hero.id}/artwork`, 'POST', { match_slug: match.slug })
                    .then((artData) => {
                        if (artData?.wallpaper_url) {
                            setHeroes((prev) =>
                                prev.map((item) =>
                                    Number(item.id) === Number(hero.id)
                                        ? { ...item, wallpaper_url: artData.wallpaper_url }
                                        : item,
                                ),
                            );
                            setArtworkMap((prev) => {
                                const merged = { ...prev, [hero.id]: artData.wallpaper_url };
                                const artPayload = {
                                    state_version: artData.state_version || data.state_version,
                                    artwork_map: merged,
                                };
                                broadcastOverlayState(match.slug, artPayload);
                                if (activeEvent?.slug && activeEvent.slug !== match.slug) {
                                    broadcastOverlayState(activeEvent.slug, artPayload);
                                }
                                return merged;
                            });
                        }
                    })
                    .catch(() => {});
            }

            if (data.needs_voice) {
                apiRequest(`/heroes/${hero.id}/voice`, 'POST', { match_slug: match.slug })
                    .then((voiceData) => {
                        if (voiceData?.voice_pick_url || voiceData?.voice_ban_url) {
                            setHeroes((prev) =>
                                prev.map((item) =>
                                    Number(item.id) === Number(hero.id)
                                        ? {
                                              ...item,
                                              voice_pick_url: voiceData.voice_pick_url,
                                              voice_ban_url: voiceData.voice_ban_url,
                                          }
                                        : item,
                                ),
                            );
                            const voicePayload = {
                                state_version: voiceData.state_version || data.state_version,
                                voice_map: {
                                    [hero.id]: {
                                        pick: voiceData.voice_pick_url,
                                        ban: voiceData.voice_ban_url,
                                    },
                                },
                            };
                            broadcastOverlayState(match.slug, voicePayload);
                            if (activeEvent?.slug && activeEvent.slug !== match.slug) {
                                broadcastOverlayState(activeEvent.slug, voicePayload);
                            }
                        }
                    })
                    .catch(() => {});
            }
        } catch (err) {
            pushToast(err.message, 'error');
        } finally {
            isAssigningRef.current = false;
        }
    };

    const handleDraftAction = async (actionPayload, note = '') => {
        if (!ensureScheduledMatch()) {
            return;
        }
        try {
            const data = await apiRequest(`/matches/${match.slug}/draft/action`, 'POST', actionPayload);
            applyMatchUpdate(data.match);
            if (note) {
                pushToast(note);
            }
        } catch (err) {
            pushToast(err.message, 'error');
        }
    };

    const handleSlotClick = async (team, slotType, slotIndex) => {
        if (swapMode) {
            if (slotType !== 'pick') {
                pushToast('Mode Tukar hanya berlaku untuk slot Pick pada tim yang sama.', 'error');
                return;
            }
            if (!swapSource) {
                setSwapSource({ team, slot_type: slotType, slot_index: slotIndex });
                pushToast(`Pilih slot Pick kedua di ${team.toUpperCase()} untuk ditukar.`);
                return;
            }
            if (swapSource.team !== team) {
                pushToast('Tukar posisi hanya bisa di dalam tim yang sama.', 'error');
                return;
            }
            await handleDraftAction(
                {
                    action: 'swap',
                    team,
                    from_index: swapSource.slot_index,
                    to_index: slotIndex,
                },
                `Posisi hero ${team.toUpperCase()} berhasil ditukar.`,
            );
            setSwapMode(false);
            setSwapSource(null);
            return;
        }

        setManualTarget({ team, slot_type: slotType, slot_index: slotIndex });
        pushToast(`Target slot manual: ${team.toUpperCase()} ${slotType.toUpperCase()} ${slotIndex + 1}`);
    };

    const handleInGameAction = async (payload, note = '') => {
        if (!ensureScheduledMatch()) {
            return;
        }
        try {
            const data = await apiRequest(`/matches/${match.slug}/ingame`, 'POST', payload);
            applyMatchUpdate(data.match);
            if (note) {
                pushToast(note);
            }
        } catch (err) {
            pushToast(err.message, 'error');
        }
    };

    const handleAnalysisAction = async (payload, note = '') => {
        if (!ensureScheduledMatch()) {
            return;
        }
        try {
            const data = await apiRequest(`/matches/${match.slug}/analysis`, 'POST', payload);
            applyMatchUpdate(data.match);
            if (note) {
                pushToast(note);
            }
        } catch (err) {
            pushToast(err.message, 'error');
        }
    };

    const handleGameFlow = async (payload, note) => {
        if (!ensureScheduledMatch()) {
            return;
        }
        try {
            const data = await apiRequest(`/matches/${match.slug}/game`, 'POST', payload);
            setManualTarget(null);
            setSwapSource(null);
            applyMatchUpdate(data.match);
            pushToast(note);
        } catch (err) {
            pushToast(err.message, 'error');
        }
    };

    const handleSaveMlbbMatchResult = async (gameNumber, matchId, postMatchData = null) => {
        if (!ensureScheduledMatch()) {
            return false;
        }
        try {
            const body = postMatchData
                ? {
                      game_number: gameNumber,
                      post_match_data: postMatchData,
                  }
                : {
                      game_number: gameNumber,
                      match_id: matchId,
                  };
            const data = await apiRequest(`/matches/${match.slug}/games/mlbb-result`, 'POST', body);
            applyMatchUpdate(data.match);
            if (data.allEventStats) {
                setAllEventStats(data.allEventStats);
            }
            setStudio((prev) => ({
                ...(prev || {}),
                eventGamesCount: data.eventGamesCount ?? prev?.eventGamesCount ?? 0,
                eventPlayerStats: Array.isArray(data.eventPlayerStats)
                    ? data.eventPlayerStats
                    : prev?.eventPlayerStats || [],
                teams: Array.isArray(data.teams) ? data.teams : prev?.teams || [],
            }));
            pushToast(
                postMatchData
                    ? `Statistik Game ${gameNumber} masuk ke Statistik Event & nama pemain diperbarui.`
                    : `Hasil MLBB Game ${gameNumber} (${data.mlbb_match_id}) tersimpan ke Statistik Event & nama pemain diperbarui.`,
            );
            return true;
        } catch (err) {
            pushToast(err.message, 'error');
            return false;
        }
    };

    const handleSwapSides = async () => {
        if (!ensureScheduledMatch()) {
            return;
        }
        try {
            const data = await apiRequest(`/matches/${match.slug}/info`, 'PATCH', { swap_sides: true });
            applyMatchUpdate(data.match);
            pushToast('Posisi Blue Side dan Red Side ditukar.');
        } catch (err) {
            pushToast(err.message, 'error');
        }
    };

    const handleSaveSubRoster = async (patchPayload) => {
        setSubmittingModal(true);
        try {
            const data = await apiRequest(`/matches/${match.slug}/info`, 'PATCH', patchPayload);
            applyMatchUpdate(data.match);
            setSubModalOpen(false);
            pushToast('Roster cadangan berhasil diterapkan untuk match ini.');
        } catch (err) {
            pushToast(err.message, 'error');
        } finally {
            setSubmittingModal(false);
        }
    };

    const updateAnalysisSideField = (side, field, value) => {
        setAnalysisForm((prev) => ({
            ...prev,
            [side]: { ...prev[side], [field]: value },
        }));
    };

    const updateAnalysisArrayField = (side, key, idx, value) => {
        setAnalysisForm((prev) => {
            const next = [...prev[side][key]];
            next[idx] = value;
            return { ...prev, [side]: { ...prev[side], [key]: next } };
        });
    };

    const updateAnalysisMetricField = (side, metricKey, value) => {
        setAnalysisForm((prev) => ({
            ...prev,
            [side]: {
                ...prev[side],
                metrics: { ...prev[side].metrics, [metricKey]: value },
            },
        }));
    };

    const openMatchModalWithGuard = () => {
        if ((studio?.teams || []).length < 2) {
            pushToast('Daftarkan minimal 2 tim di Tim & Daftar Pemain terlebih dahulu.', 'error');
            setCurrentView('teams');
            setTeamModalState({ open: true, item: null });
            return;
        }
        setMatchModalOpen(true);
    };

    return (
        <>
            <Head title={`${activeEvent?.name || 'Broadcast Studio'} - MLBB Overlay`} />

            <StudioShell
                user={user}
                events={studio?.events || []}
                activeEvent={activeEvent}
                teamsCount={(studio?.teams || []).length}
                matchesCount={(studio?.matches || []).length}
                currentView={currentView}
                onNavigate={setCurrentView}
                onSwitchEvent={handleSwitchEvent}
                onOpenNewEvent={() => setEventModalState({ open: true, item: null })}
                onOpenObsModal={() => setObsModalOpen(true)}
                theme={theme}
                onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            >
                {currentView === 'overview' && (
                    <OverviewSection
                        activeEvent={activeEvent}
                        activeMatch={match}
                        teamsCount={(studio?.teams || []).length}
                        matchesCount={(studio?.matches || []).length}
                        eventGamesCount={match.event_games_count ?? studio?.eventGamesCount ?? 0}
                        overlayUrls={overlayUrls}
                        onCopyUrl={handleCopyUrl}
                        onEditEvent={(evt) => setEventModalState({ open: true, item: evt })}
                        onOpenTeamModal={() => setTeamModalState({ open: true, item: null })}
                        onOpenMatchModal={openMatchModalWithGuard}
                        onNavigateLive={() => setCurrentView('live')}
                    />
                )}

                {currentView === 'events' && (
                    <EventsSection
                        events={studio?.events || []}
                        activeEvent={activeEvent}
                        onOpenNewEvent={() => setEventModalState({ open: true, item: null })}
                        onEditEvent={(evt) => setEventModalState({ open: true, item: evt })}
                        onActivateEvent={handleSwitchEvent}
                        onDeleteEvent={handleDeleteEvent}
                    />
                )}

                {currentView === 'teams' && (
                    <TeamsSection
                        teams={studio?.teams || []}
                        onAddTeam={() => setTeamModalState({ open: true, item: null })}
                        onEditTeam={(team) => setTeamModalState({ open: true, item: team })}
                        onDeleteTeam={handleDeleteTeam}
                        onImportTeams={handleImportTeams}
                        onResetTeams={handleResetTeams}
                    />
                )}

                {currentView === 'matches' && (
                    <MatchesSection
                        matches={studio?.matches || []}
                        teams={studio?.teams || []}
                        activeMatchId={match.id}
                        onGenerateBracket={handleGenerateBracket}
                        onClearBracket={handleClearBracket}
                        onResetMatches={handleResetMatches}
                        onNewMatch={openMatchModalWithGuard}
                        onImportMatches={handleImportMatches}
                        onActivateMatch={handleActivateMatch}
                        onUpdateMatchScore={handleUpdateMatchScore}
                        onDeleteMatch={handleDeleteMatch}
                    />
                )}

                {currentView === 'stats' && (
                    <EventStatsSection
                        activeEvent={activeEvent}
                        heroes={heroes}
                        eventStats={{ ...(allEventStats || {}), ...(match.event_stats || {}) }}
                        playerStats={studio?.eventPlayerStats || []}
                        eventGamesCount={studio?.eventGamesCount ?? match.event_games_count ?? 0}
                        onResetStats={handleResetStats}
                    />
                )}

                {currentView === 'audio' && (
                    <AudioSection
                        slots={audioSlots}
                        loading={loadingAudio}
                        onUploadSlot={handleUploadAudioSlot}
                        onDeleteSlot={handleDeleteAudioSlot}
                    />
                )}

                {currentView === 'live' && (
                    <LiveConsoleSection
                        match={match}
                        heroes={heroes}
                        draftSequence={draftSequence}
                        artworkMap={artworkMap}
                        statsMap={statsMap}
                        allEventStats={allEventStats}
                        scene={scene}
                        backdrop={backdrop}
                        onChangeBackdrop={setBackdrop}
                        manualTarget={manualTarget}
                        setManualTarget={setManualTarget}
                        swapMode={swapMode}
                        setSwapMode={setSwapMode}
                        swapSource={swapSource}
                        setSwapSource={setSwapSource}
                        syncingHeroes={syncingHeroes}
                        syncError={syncError}
                        syncMessage={syncMessage}
                        onSyncHeroes={handleSyncHeroes}
                        onAssignHero={handleAssignHero}
                        onDraftAction={handleDraftAction}
                        onSlotClick={handleSlotClick}
                        onAnalysisAction={handleAnalysisAction}
                        onInGameAction={handleInGameAction}
                        onGameFlow={handleGameFlow}
                        onSaveMlbbMatchResult={handleSaveMlbbMatchResult}
                        onSwapSides={handleSwapSides}
                        onOpenSubModal={() => setSubModalOpen(true)}
                        analysisForm={analysisForm}
                        updateAnalysisSideField={updateAnalysisSideField}
                        updateAnalysisArrayField={updateAnalysisArrayField}
                        updateAnalysisMetricField={updateAnalysisMetricField}
                    />
                )}
            </StudioShell>

            {/* Studio Modals */}
            <EventModal
                open={eventModalState.open}
                onClose={() => setEventModalState({ open: false, item: null })}
                existingEvent={eventModalState.item}
                activeEvent={activeEvent}
                onSubmit={handleSaveEvent}
                submitting={submittingModal}
            />

            <TeamModal
                open={teamModalState.open}
                onClose={() => setTeamModalState({ open: false, item: null })}
                existingTeam={teamModalState.item}
                onSubmit={handleSaveTeam}
                submitting={submittingModal}
            />

            <CreateMatchModal
                open={matchModalOpen}
                onClose={() => setMatchModalOpen(false)}
                activeEvent={activeEvent}
                teams={studio?.teams || []}
                matchesCount={(studio?.matches || []).length}
                onSubmit={handleCreateMatch}
                submitting={submittingModal}
            />

            <SubRosterModal
                open={subModalOpen}
                onClose={() => setSubModalOpen(false)}
                match={match}
                onSave={handleSaveSubRoster}
                submitting={submittingModal}
            />

            <ObsUrlModal
                open={obsModalOpen}
                onClose={() => setObsModalOpen(false)}
                activeEvent={activeEvent}
                overlayUrls={overlayUrls}
                onCopyUrl={handleCopyUrl}
            />

            {/* Toast Stack */}
            <div aria-live="polite" className="fixed bottom-4 right-4 z-50 flex max-w-[360px] flex-col gap-2">
                {toasts.map((toast) => (
                    <div
                        key={toast.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs shadow-2xl"
                    >
                        <div className="flex items-center gap-2">
                            <span
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                    toast.tone === 'error' ? 'bg-[var(--red)]' : 'bg-[var(--emerald)]'
                                }`}
                            />
                            <span>{toast.text}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setToasts((prev) => prev.filter((item) => item.id !== toast.id))}
                            className="text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--text)]"
                        >
                            OK
                        </button>
                    </div>
                ))}
            </div>
        </>
    );
}
