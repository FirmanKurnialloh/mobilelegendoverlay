import { Head } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import SceneTransitionStage from '../../Components/SceneTransitionStage';
import {
    listAllCaptureDevices,
    readCaptureSettings,
    writeCaptureSettings,
} from '../../Components/VideoCaptureLayer';
import { unlockDraftAudio } from '../../lib/draftSfx';
import { subscribeOverlayChannel } from '../../lib/overlayHelpers';

export default function Master({
    match: initialMatch,
    roomSlug = null,
    heroes,
    draftSequence,
    stateUrl,
    initialArtworkMap = {},
}) {
    const [match, setMatch] = useState(initialMatch);
    const [artworkMap, setArtworkMap] = useState(initialArtworkMap);
    const [statsMap, setStatsMap] = useState({});
    const [voiceMap, setVoiceMap] = useState({});
    const hasLoadedStats = (heroes || []).some((hero) => hero.stats_payload);
    const versionRef = useRef(hasLoadedStats ? initialMatch.state_version : 0);

    const previewParam =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('preview') : null;
    const isMuted =
        typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('mute') === '1';
    const isExtendMode =
        typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('extend') === '1';
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [captureDevices, setCaptureDevices] = useState([]);
    const [captureAudioDevices, setCaptureAudioDevices] = useState([]);
    const [captureSettings, setCaptureSettings] = useState(() => readCaptureSettings());
    const isTransparent = !previewParam || previewParam === 'transparent';
    const backdrop = previewParam === 'chroma' ? 'chroma' : previewParam === 'arena' ? 'arena' : 'studio';

    useEffect(() => {
        if (!isExtendMode) {
            return undefined;
        }
        listAllCaptureDevices().then(({ videoDevices, audioDevices }) => {
            setCaptureDevices(videoDevices);
            setCaptureAudioDevices(audioDevices);
        });
        const sync = () => setCaptureSettings(readCaptureSettings());
        window.addEventListener('mlbb:capture-settings-changed', sync);
        return () => window.removeEventListener('mlbb:capture-settings-changed', sync);
    }, [isExtendMode]);

    useEffect(() => {
        if (!isExtendMode || typeof document === 'undefined') {
            return undefined;
        }
        const handleFsChange = () => {
            setIsFullscreen(Boolean(document.fullscreenElement));
        };
        const handleKeyDown = (e) => {
            if (e.key === 'f' || e.key === 'F') {
                if (document.fullscreenElement) {
                    document.exitFullscreen().catch(() => {});
                } else {
                    unlockDraftAudio();
                    document.documentElement.requestFullscreen().catch(() => {});
                }
            }
        };
        document.addEventListener('fullscreenchange', handleFsChange);
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('fullscreenchange', handleFsChange);
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [isExtendMode]);

    const enterExtendFullscreen = () => {
        unlockDraftAudio();
        if (typeof document !== 'undefined' && !document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(() => {});
        }
    };

    useEffect(() => {
        if (isTransparent) {
            document.body.classList.add('obs-transparent');
        }
        return () => {
            document.body.classList.remove('obs-transparent');
        };
    }, [isTransparent]);

    useEffect(() => {
        const applyIncoming = (payload) => {
            if (!payload || payload.unchanged) {
                return;
            }
            if (payload.state_version && payload.state_version > versionRef.current) {
                versionRef.current = payload.state_version;
                if (payload.match) {
                    setMatch(payload.match);
                }
            }
            if (payload.artwork_map) {
                setArtworkMap((prev) => ({ ...prev, ...payload.artwork_map }));
            }
            if (payload.stats_map) {
                setStatsMap((prev) => ({ ...prev, ...payload.stats_map }));
            }
            if (payload.voice_map) {
                setVoiceMap((prev) => ({ ...prev, ...payload.voice_map }));
            }
            if (payload.match?.last_action?.hero_id && payload.match?.last_action?.hero_stats_payload) {
                setStatsMap((prev) => ({
                    ...prev,
                    [payload.match.last_action.hero_id]: {
                        specialty: payload.match.last_action.hero_specialty || null,
                        stats_payload: payload.match.last_action.hero_stats_payload,
                    },
                }));
            }
        };

        const unsubscribePrimary = subscribeOverlayChannel(roomSlug || initialMatch.slug, applyIncoming);
        const unsubscribeRoom =
            roomSlug && roomSlug !== initialMatch.slug
                ? subscribeOverlayChannel(initialMatch.slug, applyIncoming)
                : null;

        let active = true;
        let timeoutId = null;
        let inFlightController = null;

        const pollState = async () => {
            if (!active) {
                return;
            }

            const controller = new AbortController();
            inFlightController = controller;
            const abortGuard = setTimeout(() => controller.abort(), 4000);

            try {
                const separator = stateUrl.includes('?') ? '&' : '?';
                const response = await fetch(`${stateUrl}${separator}v=${versionRef.current}`, {
                    headers: { Accept: 'application/json' },
                    cache: 'no-store',
                    signal: controller.signal,
                });

                if (response.ok && active) {
                    const payload = await response.json();
                    applyIncoming(payload);
                }
            } catch {
                // Ignore aborted or transient polling errors so OBS stream stays uninterrupted.
            } finally {
                clearTimeout(abortGuard);
                if (inFlightController === controller) {
                    inFlightController = null;
                }
                if (active) {
                    timeoutId = setTimeout(pollState, 180);
                }
            }
        };

        const triggerImmediatePoll = () => {
            if (!inFlightController && active) {
                if (timeoutId) {
                    clearTimeout(timeoutId);
                    timeoutId = null;
                }
                pollState();
            }
        };

        pollState();
        window.addEventListener('focus', triggerImmediatePoll);
        document.addEventListener('visibilitychange', triggerImmediatePoll);

        return () => {
            active = false;
            unsubscribePrimary();
            if (unsubscribeRoom) {
                unsubscribeRoom();
            }
            if (timeoutId) {
                clearTimeout(timeoutId);
            }
            if (inFlightController) {
                inFlightController.abort();
            }
            window.removeEventListener('focus', triggerImmediatePoll);
            document.removeEventListener('visibilitychange', triggerImmediatePoll);
        };
    }, [initialMatch.slug, roomSlug, stateUrl]);

    return (
        <>
            <Head title={`OBS Master Overlay - ${match.tournament_name}`} />
            <main
                onDoubleClick={isExtendMode ? enterExtendFullscreen : undefined}
                className={`relative flex min-h-screen w-full items-center justify-center ${
                    isTransparent ? '' : 'bg-[#040B18]'
                }`}
            >
                {isExtendMode && !isFullscreen && (
                    <div className="fixed right-4 top-4 z-50 flex flex-wrap items-center gap-2 rounded-full border border-[#5EEAD4]/60 bg-[#061826]/92 px-3 py-1.5 text-xs shadow-2xl backdrop-blur">
                        <select
                            value={captureSettings.deviceId}
                            onChange={(e) => {
                                const nextId = e.target.value;
                                writeCaptureSettings(nextId, captureSettings.audioEnabled);
                            }}
                            aria-label="Pilih Video Capture Card"
                            className="max-w-[200px] cursor-pointer rounded-full border border-white/20 bg-[#0A2236] px-2.5 py-1 text-xs font-semibold text-[#F8FAFC]"
                        >
                            <option value="">Capture Card: Mati</option>
                            {captureDevices.map((d, i) => (
                                <option key={d.deviceId || i} value={d.deviceId}>
                                    {d.label || `Kamera / Capture ${i + 1}`}
                                </option>
                            ))}
                        </select>
                        {captureSettings.deviceId && (
                            <>
                                <select
                                    value={captureSettings.audioDeviceId}
                                    onChange={(e) => {
                                        writeCaptureSettings(
                                            captureSettings.deviceId,
                                            captureSettings.audioEnabled,
                                            e.target.value,
                                        );
                                    }}
                                    aria-label="Pilih Audio Capture Card"
                                    className="max-w-[200px] cursor-pointer rounded-full border border-white/20 bg-[#0A2236] px-2.5 py-1 text-xs font-semibold text-[#F8FAFC]"
                                >
                                    <option value="">Audio: Otomatis (Capture)</option>
                                    {captureAudioDevices.map((d, i) => (
                                        <option key={d.deviceId || i} value={d.deviceId}>
                                            {d.label || `Audio Input ${i + 1}`}
                                        </option>
                                    ))}
                                </select>
                                <button
                                    type="button"
                                    onClick={() =>
                                        writeCaptureSettings(captureSettings.deviceId, !captureSettings.audioEnabled)
                                    }
                                    className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                                        captureSettings.audioEnabled
                                            ? 'border-[#4ADE80]/60 bg-[#16A34A]/30 text-[#86EFAC]'
                                            : 'border-white/20 bg-white/5 text-[#94A3B8]'
                                    }`}
                                >
                                    {captureSettings.audioEnabled ? 'Audio Game: ON' : 'Audio Game: MUTE'}
                                </button>
                            </>
                        )}
                        <button
                            type="button"
                            onClick={enterExtendFullscreen}
                            className="cursor-pointer rounded-full bg-[#0E7490] px-3 py-1 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#0891B2]"
                        >
                            Fullscreen &amp; Audio (F)
                        </button>
                    </div>
                )}
                <div className="w-full max-w-[1920px]">
                    <SceneTransitionStage
                        match={match}
                        heroes={heroes}
                        draftSequence={draftSequence}
                        artworkMap={artworkMap}
                        statsMap={statsMap}
                        voiceMap={voiceMap}
                        backdrop={backdrop}
                        transparent={isTransparent}
                        allowedScenes={['standby', 'bracket', 'draft', 'analysis', 'ingame', 'victory']}
                        enableSfx={!isMuted}
                        allowCapture={isExtendMode || !isTransparent}
                    />
                </div>
            </main>
        </>
    );
}
