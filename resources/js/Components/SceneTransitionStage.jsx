import { useEffect, useRef, useState } from 'react';
import {
    playAnalysisEnterSfx,
    playInGameEnterSfx,
    playVictoryFanfareSfx,
    preloadSceneAudio,
    setBacksoundVolume,
    startSceneBacksound,
    stopLoopingBacksound,
    stopSceneBacksound,
} from '../lib/draftSfx';
import DraftAnalysisOverlayCanvas from './DraftAnalysisOverlayCanvas';
import BracketOverlayCanvas from './BracketOverlayCanvas';
import DraftOverlayCanvas from './DraftOverlayCanvas';
import InGameOverlayCanvas from './InGameOverlayCanvas';
import LogoImage from './LogoImage';
import StandbyOverlayCanvas from './StandbyOverlayCanvas';
import TeamCrestBadge from './TeamCrestBadge';
import VictoryOverlayCanvas from './VictoryOverlayCanvas';

const SCENE_TITLES = {
    standby: 'PRE-MATCH SCHEDULE',
    bracket: 'TOURNAMENT BRACKET',
    draft: 'DRAFT PICK STAGE',
    analysis: 'LINEUP & DRAFT ANALYSIS',
    ingame: 'IN-GAME LIVE HUD',
    victory: 'MATCH VICTORY',
};

export default function SceneTransitionStage({
    match,
    heroes,
    draftSequence,
    artworkMap = {},
    statsMap = {},
    voiceMap = {},
    backdrop = 'studio',
    transparent = false,
    allowedScenes = ['draft', 'analysis', 'ingame', 'victory'],
    manualTarget = null,
    onClearEvent = null,
    enableSfx = true,
    allowCapture = false,
}) {
    const incomingScene = match.active_scene || 'draft';
    const initialScene = allowedScenes.includes(incomingScene)
        ? incomingScene
        : allowedScenes[0] || 'draft';

    const [displayedScene, setDisplayedScene] = useState(initialScene);
    const [sceneEnterDelayMs, setSceneEnterDelayMs] = useState(40);
    const [sceneNonce, setSceneNonce] = useState(0);
    const [stingerState, setStingerState] = useState(null);
    const displayedRef = useRef(initialScene);
    const prevActionIdRef = useRef(match.last_action?.action_id ?? null);
    const didMountSceneAudioRef = useRef(false);

    const targetScene = allowedScenes.includes(incomingScene) ? incomingScene : displayedScene;
    const isBottomDock = (match.draft_state?.draft_layout || 'classic') === 'bottom_dock';
    const bgmVolume = match.draft_state?.bgm_volume ?? 0.25;

    useEffect(() => {
        setBacksoundVolume(bgmVolume);
    }, [bgmVolume]);

    useEffect(() => {
        if (!enableSfx) {
            stopSceneBacksound();
            return undefined;
        }

        preloadSceneAudio();
        startSceneBacksound(displayedScene === 'bracket' ? 'standby' : displayedScene);

        return () => {
            stopLoopingBacksound();
        };
    }, [displayedScene, enableSfx]);

    useEffect(() => () => stopSceneBacksound(), []);

    useEffect(() => {
        if (targetScene === displayedRef.current) {
            prevActionIdRef.current = match.last_action?.action_id ?? null;
            return undefined;
        }

        const isAutoLockTransition =
            displayedRef.current === 'draft' &&
            targetScene === 'analysis' &&
            match.last_action?.kind === 'draft_locked' &&
            match.last_action?.action_id !== prevActionIdRef.current;

        const isSeamlessDockMorph =
            isBottomDock &&
            ((displayedRef.current === 'draft' && targetScene === 'analysis') ||
                (displayedRef.current === 'analysis' && targetScene === 'draft'));

        prevActionIdRef.current = match.last_action?.action_id ?? null;

        const triggerTransitionAudio = () => {
            stopSceneBacksound();
            if (!enableSfx) return;
            if (targetScene === 'analysis') {
                playAnalysisEnterSfx();
            } else if (targetScene === 'ingame') {
                playInGameEnterSfx();
            } else if (targetScene === 'victory') {
                playVictoryFanfareSfx();
            }
        };

        if (isSeamlessDockMorph) {
            const morphDelay = isAutoLockTransition ? 10000 : 0;
            if (!isAutoLockTransition) {
                triggerTransitionAudio();
            }
            const morphTimer = setTimeout(() => {
                if (isAutoLockTransition) {
                    triggerTransitionAudio();
                }
                displayedRef.current = targetScene;
                setSceneEnterDelayMs(0);
                setSceneNonce((prev) => prev + 1);
                setDisplayedScene(targetScene);
            }, morphDelay);

            return () => clearTimeout(morphTimer);
        }

        const startDelayMs = isAutoLockTransition ? 10000 : 0;
        if (!isAutoLockTransition) {
            triggerTransitionAudio();
        }

        let swapTimer = null;
        let finishTimer = null;

        const startTimer = setTimeout(() => {
            if (isAutoLockTransition) {
                triggerTransitionAudio();
            }
            const label = SCENE_TITLES[targetScene] || 'BROADCAST STAGE';
            setStingerState({ key: `${targetScene}-${Date.now()}`, label });

            swapTimer = setTimeout(() => {
                displayedRef.current = targetScene;
                setSceneEnterDelayMs(260);
                setSceneNonce((prev) => prev + 1);
                setDisplayedScene(targetScene);
            }, 620);

            finishTimer = setTimeout(() => {
                setStingerState(null);
            }, 1420);
        }, startDelayMs);

        return () => {
            clearTimeout(startTimer);
            if (swapTimer) {
                clearTimeout(swapTimer);
            }
            if (finishTimer) {
                clearTimeout(finishTimer);
            }
        };
    }, [targetScene, isBottomDock, enableSfx, match.last_action?.action_id, match.last_action?.kind]);

    return (
        <div className="relative w-full overflow-hidden [container-type:inline-size]">
            {displayedScene === 'standby' ? (
                <StandbyOverlayCanvas
                    key={`standby-${sceneNonce}`}
                    match={match}
                    backdrop={backdrop}
                    transparent={transparent}
                />
            ) : displayedScene === 'bracket' ? (
                <BracketOverlayCanvas
                    match={match}
                    backdrop={backdrop}
                    transparent={transparent}
                />
            ) : displayedScene === 'analysis' ? (
                <DraftAnalysisOverlayCanvas
                    key={`analysis-${sceneNonce}`}
                    match={match}
                    heroes={heroes}
                    artworkMap={artworkMap}
                    backdrop={backdrop}
                    transparent={transparent}
                    enterDelayMs={sceneEnterDelayMs}
                />
            ) : displayedScene === 'ingame' ? (
                <InGameOverlayCanvas
                    match={match}
                    heroes={heroes}
                    backdrop={backdrop}
                    transparent={transparent}
                    onClearEvent={onClearEvent}
                    enableSfx={enableSfx}
                    allowCapture={allowCapture}
                />
            ) : displayedScene === 'victory' ? (
                <VictoryOverlayCanvas
                    match={match}
                    heroes={heroes}
                    artworkMap={artworkMap}
                    backdrop={backdrop}
                    transparent={transparent}
                />
            ) : (
                <DraftOverlayCanvas
                    match={match}
                    heroes={heroes}
                    draftSequence={draftSequence}
                    artworkMap={artworkMap}
                    statsMap={statsMap}
                    voiceMap={voiceMap}
                    backdrop={backdrop}
                    transparent={transparent}
                    manualTarget={manualTarget}
                    enableSfx={enableSfx}
                />
            )}

            {stingerState && (
                <div
                    key={stingerState.key}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-50 overflow-hidden"
                >
                    {/* Leading Luminous Accent Ribbon */}
                    <div
                        className="anim-stinger-ribbon absolute -inset-y-6 -left-[16%] -right-[16%]"
                        style={{
                            background:
                                'linear-gradient(90deg, transparent 0%, rgba(94, 234, 212, 0.35) 35%, rgba(251, 191, 36, 0.45) 50%, rgba(56, 189, 248, 0.32) 65%, transparent 100%)',
                        }}
                    />

                    {/* Main Broadcast Stinger Curtain */}
                    <div
                        className="anim-stinger-curtain absolute -inset-y-6 -left-[16%] -right-[16%] flex items-center justify-center border-x-[6px] border-[#5EEAD4] shadow-2xl"
                        style={{
                            background:
                                'linear-gradient(125deg, #040B1A 0%, #091E36 38%, #0E7490 50%, #071932 62%, #040B1A 100%)',
                        }}
                    >
                        <div className="anim-stinger-crest flex skew-x-[10deg] flex-col items-center gap-[0.55cqw] px-6 text-center">
                            {match.logos?.event ? (
                                <LogoImage
                                    src={match.logos.event}
                                    alt={match.tournament_name}
                                    className="anim-event-logo h-[7cqw] w-auto max-w-[24cqw] min-h-[60px]"
                                    imgClassName="h-full w-auto max-w-full object-contain"
                                />
                            ) : (
                                <span className="rounded border border-[#5EEAD4]/60 bg-[#061826]/85 px-3 py-0.5 text-[clamp(11px,0.95cqw,18px)] font-extrabold uppercase tracking-widest text-[#5EEAD4]">
                                    {match.tournament_name}
                                </span>
                            )}
                            <div className="flex items-center gap-[1.1cqw] text-[clamp(22px,2.8cqw,52px)] font-extrabold uppercase tracking-wide text-[#F8FAFC]">
                                <TeamCrestBadge
                                    src={match.logos?.blue}
                                    teamName={match.blue_team_name}
                                    teamTag={match.blue_tag}
                                    side="blue"
                                    className="h-[3.4cqw] w-[3.4cqw] min-h-[32px] min-w-[32px]"
                                    textClassName="text-[clamp(18px,2.2cqw,40px)]"
                                />
                                <span>{match.blue_team_name}</span>
                                <span className="text-[#FBBF24]">VS</span>
                                <span>{match.red_team_name}</span>
                                <TeamCrestBadge
                                    src={match.logos?.red}
                                    teamName={match.red_team_name}
                                    teamTag={match.red_tag}
                                    side="red"
                                    className="h-[3.4cqw] w-[3.4cqw] min-h-[32px] min-w-[32px]"
                                    textClassName="text-[clamp(18px,2.2cqw,40px)]"
                                />
                            </div>
                            <div className="text-[clamp(13px,1.25cqw,24px)] font-extrabold uppercase tracking-widest text-[#FBBF24]">
                                {stingerState.label}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
