import { useEffect, useMemo, useRef, useState } from 'react';
import {
    claimSfxAction,
    playBanSfx,
    playHeroVoice,
    playLockDraftSfx,
    playPickSfx,
    playTimerTickSfx,
    preloadHeroVoice,
    stopCountdownSfx,
    unlockDraftAudio,
} from '../lib/draftSfx';
import {
    computeDraftTimer,
    getHeroMonogram,
    getHeroNameSizeClass,
    getPreviousStatusMeta,
    LANE_LABELS,
} from '../lib/overlayHelpers';
import ActivePickSlotCanvas from './ActivePickSlotCanvas';
import LaneIcon from './LaneIcon';
import LogoImage from './LogoImage';
import TeamCrestBadge from './TeamCrestBadge';

function SwirlingCloudBg({ tone = 'teal' }) {
    const palette =
        tone === 'red'
            ? {
                  primary: 'rgba(239, 68, 68, 0.42)',
                  secondary: 'rgba(251, 113, 133, 0.30)',
                  tertiary: 'rgba(20, 184, 166, 0.24)',
              }
            : tone === 'blue'
              ? {
                    primary: 'rgba(59, 130, 246, 0.42)',
                    secondary: 'rgba(45, 212, 191, 0.32)',
                    tertiary: 'rgba(94, 234, 212, 0.24)',
                }
              : {
                    primary: 'rgba(45, 212, 191, 0.36)',
                    secondary: 'rgba(56, 189, 248, 0.30)',
                    tertiary: 'rgba(14, 165, 233, 0.26)',
                };

    return (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="anim-cloud-cw absolute left-1/2 top-1/2 aspect-square w-[180%]">
                <div
                    className="absolute left-[18%] top-[6%] h-[56%] w-[56%] rounded-full blur-2xl"
                    style={{ background: `radial-gradient(circle, ${palette.primary} 0%, transparent 70%)` }}
                />
                <div
                    className="absolute bottom-[10%] right-[8%] h-[52%] w-[52%] rounded-full blur-2xl"
                    style={{ background: `radial-gradient(circle, ${palette.secondary} 0%, transparent 70%)` }}
                />
                <div
                    className="absolute bottom-[12%] left-[6%] h-[46%] w-[46%] rounded-full blur-xl"
                    style={{ background: `radial-gradient(circle, ${palette.tertiary} 0%, transparent 72%)` }}
                />
            </div>

            <div className="anim-cloud-ccw absolute left-1/2 top-1/2 aspect-square w-[140%]">
                <div
                    className="absolute right-[14%] top-[12%] h-[52%] w-[52%] rounded-full blur-xl"
                    style={{ background: `radial-gradient(circle, ${palette.secondary} 0%, transparent 70%)` }}
                />
                <div
                    className="absolute bottom-[14%] left-[16%] h-[48%] w-[48%] rounded-full blur-xl"
                    style={{ background: `radial-gradient(circle, ${palette.primary} 0%, transparent 72%)` }}
                />
            </div>

            <div className="absolute inset-0 bg-[#061826]/32" />
        </div>
    );
}

function BanCircleIcon() {
    return (
        <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-[1.5cqw] w-[1.5cqw] min-h-[16px] min-w-[16px] text-[#5EEAD4]/85"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
        >
            <circle cx="12" cy="12" r="8" />
            <line x1="6.5" y1="17.5" x2="17.5" y2="6.5" />
        </svg>
    );
}

function BanTile({ team, hero, isTarget, index }) {
    const [imgFailed, setImgFailed] = useState(false);
    const [animatedHeroId, setAnimatedHeroId] = useState(null);
    const [sweepKey, setSweepKey] = useState(null);
    const prevHeroIdRef = useRef(hero?.id ?? null);
    const primarySrc = hero?.portrait_url || hero?.wallpaper_url || null;
    const fallbackSrc = hero?.wallpaper_url || null;
    const src = !imgFailed ? primarySrc : fallbackSrc !== primarySrc ? fallbackSrc : null;

    useEffect(() => {
        setImgFailed(false);
    }, [primarySrc]);

    useEffect(() => {
        const nextHeroId = hero?.id ?? null;
        if (!nextHeroId) {
            prevHeroIdRef.current = null;
            setAnimatedHeroId(null);
            setSweepKey(null);
            return undefined;
        }
        if (nextHeroId !== prevHeroIdRef.current) {
            prevHeroIdRef.current = nextHeroId;
            setAnimatedHeroId(nextHeroId);
            setSweepKey(`${nextHeroId}-${Date.now()}`);
            const timeoutId = setTimeout(() => setSweepKey(null), 780);
            return () => clearTimeout(timeoutId);
        }
        return undefined;
    }, [hero?.id]);

    const shouldAnimateHero = Boolean(hero && hero.id === animatedHeroId);

    return (
        <div
            className={`relative flex h-[4.9cqw] min-h-[54px] flex-col items-center justify-center overflow-hidden border bg-[#071E30] ${
                isTarget ? 'border-2 border-[#FBBF24]' : 'border-[#2DD4BF]/40'
            }`}
        >
            {isTarget && <ActivePickSlotCanvas team={team} />}
            {hero ? (
                <div
                    key={hero.id}
                    className="absolute inset-0 z-10 flex items-center justify-center overflow-hidden"
                >
                    {src ? (
                        <img
                            src={src}
                            alt={hero.name}
                            width={96}
                            height={56}
                            onError={() => setImgFailed(true)}
                            className={`${shouldAnimateHero ? 'anim-ban-lock-reveal' : ''} absolute inset-0 h-full w-full scale-[1.22] object-cover object-center grayscale contrast-115`}
                        />
                    ) : (
                        <span
                            className={`${shouldAnimateHero ? 'anim-ban-lock-reveal' : ''} relative z-10 text-[clamp(12px,1.05cqw,20px)] font-extrabold text-[#CBD5E1]`}
                        >
                            {getHeroMonogram(hero.name)}
                        </span>
                    )}
                    <div
                        className={`${shouldAnimateHero ? 'anim-ban-label-rise' : ''} absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-[#061826]/95 via-[#061826]/65 to-transparent px-1 pb-1 pt-2.5 text-center font-extrabold uppercase leading-none text-[#F1F5F9] ${getHeroNameSizeClass(
                            hero.name,
                            'ban',
                        )}`}
                    >
                        <span className="block truncate">{hero.name}</span>
                    </div>

                    {sweepKey && (
                        <>
                            <div
                                key={`ban-slash-${sweepKey}`}
                                aria-hidden="true"
                                className="anim-ban-lock-slash pointer-events-none absolute -inset-4 z-20"
                                style={{
                                    background:
                                        'linear-gradient(180deg, transparent 30%, rgba(239, 68, 68, 0.72) 50%, rgba(251, 191, 36, 0.55) 56%, transparent 72%)',
                                }}
                            />
                            <div
                                key={`ban-ring-${sweepKey}`}
                                aria-hidden="true"
                                className="anim-pick-lock-ring pointer-events-none absolute inset-0 z-20"
                                style={{
                                    '--lock-ring-color': '#EF4444',
                                    '--lock-ring-glow': 'rgba(239, 68, 68, 0.72)',
                                }}
                            />
                        </>
                    )}
                </div>
            ) : (
                <div
                    className={`relative z-10 flex flex-col items-center justify-center gap-0.5 ${
                        isTarget ? 'anim-active-pick-breath' : ''
                    }`}
                    title={`Ban ${index + 1}`}
                >
                    <BanCircleIcon />
                    {isTarget && (
                        <span className="rounded bg-[#FBBF24] px-1.5 py-0.5 text-[clamp(9px,0.75cqw,14px)] font-extrabold leading-none text-[#061826]">
                            BAN
                        </span>
                    )}
                </div>
            )}
        </div>
    );
}

function PickCard({ team, hero, artworkUrl, eventStat = null, isTarget, index, playerName }) {
    const [imgFailed, setImgFailed] = useState(false);
    const [animatedHeroId, setAnimatedHeroId] = useState(null);
    const [sweepKey, setSweepKey] = useState(null);
    const [bannerKey, setBannerKey] = useState(null);
    const prevHeroIdRef = useRef(hero?.id ?? null);
    const bigSrc = artworkUrl || hero?.wallpaper_url || null;
    const src = !imgFailed ? bigSrc : null;

    useEffect(() => {
        setImgFailed(false);
    }, [bigSrc, hero?.id]);

    useEffect(() => {
        const nextHeroId = hero?.id ?? null;
        if (!nextHeroId) {
            prevHeroIdRef.current = null;
            setAnimatedHeroId(null);
            setSweepKey(null);
            setBannerKey(null);
            return undefined;
        }
        if (nextHeroId !== prevHeroIdRef.current) {
            prevHeroIdRef.current = nextHeroId;
            setAnimatedHeroId(nextHeroId);
            const ts = Date.now();
            setSweepKey(`${nextHeroId}-${ts}`);
            setBannerKey(`${nextHeroId}-${ts}`);
            const sweepTimeoutId = setTimeout(() => setSweepKey(null), 820);
            const bannerTimeoutId = setTimeout(() => setBannerKey(null), 4600);
            return () => {
                clearTimeout(sweepTimeoutId);
                clearTimeout(bannerTimeoutId);
            };
        }
        return undefined;
    }, [hero?.id]);

    const shouldAnimateHero = Boolean(hero && hero.id === animatedHeroId);
    const lockSweepGradient =
        team === 'red'
            ? 'linear-gradient(180deg, transparent 0%, rgba(251, 113, 133, 0.55) 45%, rgba(251, 191, 36, 0.7) 58%, transparent 100%)'
            : 'linear-gradient(180deg, transparent 0%, rgba(56, 189, 248, 0.55) 45%, rgba(94, 234, 212, 0.72) 58%, transparent 100%)';
    const lockRingVars =
        team === 'red'
            ? { '--lock-ring-color': '#FB7185', '--lock-ring-glow': 'rgba(251, 113, 133, 0.65)' }
            : { '--lock-ring-color': '#5EEAD4', '--lock-ring-glow': 'rgba(94, 234, 212, 0.65)' };

    return (
        <div
            className={`relative flex h-full min-h-0 flex-col justify-between overflow-hidden bg-[#061826] ${
                isTarget ? 'ring-2 ring-inset ring-[#FBBF24]' : ''
            }`}
        >
            {isTarget && <ActivePickSlotCanvas team={team} />}
            {isTarget && (
                <div
                    className={`relative z-20 h-1 w-full shrink-0 ${
                        team === 'blue' ? 'bg-[#5EEAD4]' : 'bg-[#FB7185]'
                    }`}
                />
            )}

            {/* Top Hero Name Header (shown when picked) */}
            {hero && (
                <div
                    key={`lbl-${hero.id}`}
                    className={`${shouldAnimateHero ? 'anim-pick-label-drop' : ''} relative z-10 shrink-0 bg-[#061826]/92 px-1 py-[0.35cqw] text-center font-extrabold uppercase leading-tight text-[#F1F5F9] ${getHeroNameSizeClass(
                        hero.name,
                        'pick',
                    )}`}
                >
                    <span className="block truncate">{hero.name}</span>
                </div>
            )}

            {/* Middle Full-Bleed Artwork or Lane Emblem */}
            <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center overflow-hidden">
                {hero ? (
                    <>
                        <div
                            key={`reveal-${hero.id}`}
                            className={`${shouldAnimateHero ? 'anim-pick-lock-reveal' : ''} absolute inset-0 h-full w-full overflow-hidden`}
                        >
                            {src ? (
                                <img
                                    key={`art-${hero.id}`}
                                    src={src}
                                    alt={hero.name}
                                    width={180}
                                    height={240}
                                    onError={() => setImgFailed(true)}
                                    style={{ animationDelay: `${index * 0.65}s` }}
                                    className="anim-pick-idle-zoom h-full w-full object-cover object-top"
                                />
                            ) : (
                                <div
                                    key={`mono-${hero.id}`}
                                    style={{ animationDelay: `${index * 0.65}s` }}
                                    className="anim-pick-idle-zoom flex h-full w-full flex-col items-center justify-center text-[#F1F5F9]"
                                >
                                    <span className="text-[clamp(24px,2.2cqw,40px)] font-extrabold">
                                        {getHeroMonogram(hero.name)}
                                    </span>
                                    <span className="text-[clamp(11px,0.95cqw,18px)] font-semibold text-[#5EEAD4]">
                                        {hero.role}
                                    </span>
                                </div>
                            )}
                        </div>

                        {/* Continuous Team Aura & Shimmer Effect on Picked Slot */}
                        <div
                            aria-hidden="true"
                            className="anim-pick-ambient-aura pointer-events-none absolute inset-0 z-10"
                            style={{
                                animationDelay: `${index * 0.5}s`,
                                background:
                                    team === 'red'
                                        ? 'linear-gradient(180deg, rgba(239, 68, 68, 0.14) 0%, transparent 34%, transparent 62%, rgba(220, 38, 38, 0.42) 100%)'
                                        : 'linear-gradient(180deg, rgba(45, 212, 191, 0.14) 0%, transparent 34%, transparent 62%, rgba(37, 99, 235, 0.42) 100%)',
                                boxShadow:
                                    team === 'red'
                                        ? 'inset 0 0 18px rgba(251, 113, 133, 0.28)'
                                        : 'inset 0 0 18px rgba(94, 234, 212, 0.28)',
                            }}
                        />
                        <div
                            aria-hidden="true"
                            className="anim-pick-ambient-sheen pointer-events-none absolute inset-y-0 left-0 z-10 w-[55%]"
                            style={{
                                animationDelay: `${index * 0.85}s`,
                                background:
                                    team === 'red'
                                        ? 'linear-gradient(90deg, transparent 0%, rgba(251, 113, 133, 0.18) 50%, transparent 100%)'
                                        : 'linear-gradient(90deg, transparent 0%, rgba(94, 234, 212, 0.18) 50%, transparent 100%)',
                            }}
                        />

                        {bannerKey && (
                            <div
                                key={`debut-wr-${bannerKey}`}
                                className="anim-pick-debut-banner pointer-events-none absolute inset-x-1.5 bottom-1.5 z-20 flex justify-center"
                            >
                                {eventStat && Number(eventStat.picks || 0) > 0 ? (
                                    <span className="tabular rounded border border-[#34D399]/70 bg-[#042F2E]/95 px-2 py-0.5 text-[clamp(9px,0.75cqw,13px)] font-extrabold uppercase tracking-wide text-[#5EEAD4] shadow-lg">
                                        WR {eventStat.win_rate ?? 0}% ({eventStat.picks}P)
                                    </span>
                                ) : (
                                    <span className="rounded border border-[#FBBF24]/80 bg-[#061826]/95 px-2 py-0.5 text-[clamp(9px,0.75cqw,13px)] font-extrabold uppercase tracking-wider text-[#FBBF24] shadow-lg">
                                        DEBUT PICK
                                    </span>
                                )}
                            </div>
                        )}
                    </>
                ) : (
                    <div
                        className={`flex flex-col items-center justify-center gap-1 text-center ${
                            isTarget ? 'anim-active-pick-breath rounded bg-[#061826]/75 px-2.5 py-2' : ''
                        }`}
                    >
                        <LaneIcon
                            lane={LANE_LABELS[index] || 'EXP'}
                            className="h-[2.6cqw] w-[2.6cqw] min-h-[26px] min-w-[26px]"
                            color="#5EEAD4"
                        />
                        <span className="text-[clamp(11px,0.95cqw,18px)] font-bold tracking-wider text-[#F1F5F9]">
                            {LANE_LABELS[index]}
                        </span>
                        {isTarget && (
                            <span className="mt-0.5 rounded bg-[#FBBF24] px-2 py-0.5 text-[clamp(10px,0.85cqw,16px)] font-extrabold text-[#061826]">
                                AKTIF
                            </span>
                        )}
                    </div>
                )}

                {hero && sweepKey && (
                    <>
                        <div
                            key={`sweep-${sweepKey}`}
                            aria-hidden="true"
                            className="anim-pick-lock-sweep pointer-events-none absolute inset-0 z-20"
                            style={{ background: lockSweepGradient }}
                        />
                        <div
                            key={`ring-${sweepKey}`}
                            aria-hidden="true"
                            className="anim-pick-lock-ring pointer-events-none absolute inset-0 z-20"
                            style={lockRingVars}
                        />
                    </>
                )}
            </div>

            {/* Bottom Player Nameplate Bar */}
            <div className="relative z-10 shrink-0 border-t border-[#061826] bg-[#5EEAD4] px-1.5 py-[0.45cqw] text-center text-[clamp(13px,1.25cqw,24px)] font-extrabold leading-tight text-[#061826]">
                <span className="block truncate">{playerName || `[Player ${index + 1}]`}</span>
            </div>
        </div>
    );
}

function HeroStatSpotlightCard({
    spotlight,
    match,
    externalHeroMap,
    pickedHeroIds,
    artworkUrl,
    resolvedStats = null,
    resolvedSpecialty = null,
    eventStats = {},
    eventGamesCount = 0,
    compact = false,
}) {
    const logos = match.logos || {};

    if (!spotlight || !spotlight.hero) {
        return (
            <div
                className={`relative my-auto mx-auto overflow-hidden rounded border border-[#2DD4BF]/50 bg-[#061826]/90 px-[2cqw] py-[1.4cqw] text-center shadow-2xl ${
                    compact ? 'w-full' : 'w-[62%] max-w-[1160px]'
                }`}
            >
                <SwirlingCloudBg tone="teal" />
                <div className="relative z-10 flex flex-col items-center gap-[0.45cqw]">
                    <div className="flex items-center gap-2 rounded border border-[#2DD4BF]/45 bg-[#0A2236] px-2.5 py-1">
                        {logos.event && (
                            <LogoImage
                                src={logos.event}
                                alt={match.tournament_name}
                                className="h-[1.35cqw] w-[1.35cqw] min-h-[16px] min-w-[16px] object-contain"
                                placeholderClassName="hidden"
                            />
                        )}
                        <span className="text-[clamp(10px,0.82cqw,15px)] font-extrabold uppercase tracking-widest text-[#5EEAD4]">
                            {match.tournament_name}
                        </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-[0.8cqw] text-[clamp(18px,2.05cqw,38px)] font-extrabold uppercase tracking-wide text-[#F8FAFC]">
                        <span className="flex items-center gap-[0.5cqw]">
                            <TeamCrestBadge
                                src={logos.blue}
                                teamName={match.blue_team_name}
                                teamTag={match.blue_tag}
                                side="blue"
                                className="h-[2.2cqw] w-[2.2cqw] min-h-[24px] min-w-[24px]"
                                textClassName="text-[clamp(13px,1.25cqw,24px)]"
                            />
                            <span>{match.blue_team_name}</span>
                        </span>
                        <span className="text-[#5EEAD4]">VS</span>
                        <span className="flex items-center gap-[0.5cqw]">
                            <span>{match.red_team_name}</span>
                            <TeamCrestBadge
                                src={logos.red}
                                teamName={match.red_team_name}
                                teamTag={match.red_tag}
                                side="red"
                                className="h-[2.2cqw] w-[2.2cqw] min-h-[24px] min-w-[24px]"
                                textClassName="text-[clamp(13px,1.25cqw,24px)]"
                            />
                        </span>
                    </div>
                </div>
            </div>
        );
    }

    const { hero, team, slotType } = spotlight;
    const stats = hero.stats_payload || resolvedStats || {};
    const bigSrc = artworkUrl || hero.wallpaper_url || hero.portrait_url;
    const isRed = team === 'red';
    const actionBadgeText = `${team === 'red' ? 'RED' : 'BLUE'} ${slotType === 'ban' ? 'BAN' : 'PICK'}`;
    const specialties = (hero.specialty || resolvedSpecialty || '')
        .split('/')
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 2);

    const attributeBars = [
        { label: 'DURABILITY', value: stats.durability, color: '#22C55E' },
        { label: 'OFFENSE', value: stats.offense, color: '#F59E0B' },
        { label: 'CONTROL', value: stats.control, color: '#38BDF8' },
        { label: 'DIFFICULTY', value: stats.difficulty, color: '#A855F7' },
    ];

    const relationGroups = [
        { label: 'STRONG AGAINST', ids: stats.strong_ids || [], badgeClass: 'text-[#4ADE80]' },
        { label: 'WEAK AGAINST', ids: stats.weak_ids || [], badgeClass: 'text-[#FB7185]' },
        { label: 'BEST SYNERGY', ids: stats.assist_ids || [], badgeClass: 'text-[#5EEAD4]' },
    ];

    const formatPct = (val, decimals = 1) => {
        if (val === undefined || val === null || Number.isNaN(Number(val))) {
            return '--';
        }
        return `${Number(val).toFixed(decimals)}%`;
    };

    const heroEventStat = eventStats[String(hero.id)] || eventStats[hero.id] || null;

    return (
        <div
            key={`spotlight-${hero.id}`}
            className={`anim-stage-hero relative my-auto mx-auto overflow-hidden rounded border bg-[#061826]/92 px-[1.35cqw] py-[1.05cqw] shadow-2xl ${
                compact ? 'w-full' : 'w-[80%] max-w-[1440px]'
            } ${isRed ? 'border-[#FB7185]/60' : 'border-[#2DD4BF]/60'}`}
        >
            <SwirlingCloudBg tone={isRed ? 'red' : 'blue'} />

            <div className="relative z-10 grid grid-cols-[1.12fr_1.12fr_1fr] items-center gap-[1.4cqw]">
                {/* Left Column: Hero Portrait + Identity */}
                <div className="flex min-w-0 items-center gap-[1.1cqw]">
                    <div
                        className={`relative aspect-square w-[9.6cqw] min-w-[88px] shrink-0 overflow-hidden rounded-sm border-2 bg-[#0A2236] shadow-lg ${
                            isRed ? 'border-[#EF4444]' : 'border-[#3B82F6]'
                        }`}
                    >
                        {bigSrc ? (
                            <img
                                src={bigSrc}
                                alt={hero.name}
                                className="h-full w-full object-cover object-top"
                            />
                        ) : (
                            <div className="flex h-full w-full items-center justify-center text-[clamp(22px,2cqw,36px)] font-extrabold text-[#CBD5E1]">
                                {getHeroMonogram(hero.name)}
                            </div>
                        )}
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col gap-[0.3cqw]">
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span
                                className={`rounded px-2 py-0.5 text-[clamp(9px,0.75cqw,14px)] font-extrabold uppercase tracking-wider ${
                                    slotType === 'ban'
                                        ? 'bg-[#DC2626] text-white'
                                        : isRed
                                          ? 'bg-[#FB7185] text-[#061826]'
                                          : 'bg-[#5EEAD4] text-[#061826]'
                                }`}
                            >
                                {actionBadgeText}
                            </span>
                            {hero.lane && (
                                <span className="rounded border border-[#2DD4BF]/40 bg-[#0A2236] px-1.5 py-0.5 text-[clamp(9px,0.72cqw,13px)] font-bold uppercase text-[#CBD5E1]">
                                    {hero.lane}
                                </span>
                            )}
                        </div>

                        <div className="truncate text-[clamp(18px,1.85cqw,34px)] font-extrabold uppercase leading-tight text-[#F8FAFC]">
                            {hero.name}
                        </div>

                        <div className="truncate text-[clamp(10px,0.86cqw,16px)] font-semibold text-[#5EEAD4]">
                            {hero.role}
                            {hero.secondary_role ? ` / ${hero.secondary_role}` : ''}
                        </div>

                        {specialties.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                                {specialties.map((spec) => (
                                    <span
                                        key={spec}
                                        className="rounded border border-[#64748B]/60 bg-[#0A2236]/90 px-1.5 py-0.5 text-[clamp(9px,0.72cqw,13px)] font-semibold text-[#E2E8F0]"
                                    >
                                        {spec}
                                    </span>
                                ))}
                            </div>
                        )}

                        {stats.tagline && (
                            <p className="m-0 line-clamp-2 text-[clamp(9px,0.74cqw,14px)] leading-snug text-[#CBD5E1]/90">
                                {stats.tagline}
                            </p>
                        )}
                    </div>
                </div>

                {/* Center Column: Meta Win/Pick/Ban + Ability Bars */}
                <div className="flex flex-col gap-[0.65cqw] border-x border-[#2DD4BF]/25 px-[1.2cqw]">
                    <div className="grid grid-cols-3 gap-[0.55cqw]">
                        <div className="rounded border border-[#2DD4BF]/35 bg-[#071B2E]/90 px-[0.6cqw] py-[0.45cqw] text-center">
                            <div className="text-[clamp(8px,0.68cqw,12px)] font-bold uppercase tracking-wider text-[#94A3B8]">
                                WIN RATE
                            </div>
                            <div
                                className={`tabular text-[clamp(13px,1.3cqw,24px)] font-extrabold leading-tight ${
                                    Number(stats.win_rate ?? 0) >= 50 ? 'text-[#4ADE80]' : 'text-[#FBBF24]'
                                }`}
                            >
                                {formatPct(stats.win_rate, 1)}
                            </div>
                        </div>
                        <div className="rounded border border-[#2DD4BF]/35 bg-[#071B2E]/90 px-[0.6cqw] py-[0.45cqw] text-center">
                            <div className="text-[clamp(8px,0.68cqw,12px)] font-bold uppercase tracking-wider text-[#94A3B8]">
                                PICK RATE
                            </div>
                            <div className="tabular text-[clamp(13px,1.3cqw,24px)] font-extrabold leading-tight text-[#5EEAD4]">
                                {formatPct(stats.pick_rate, 2)}
                            </div>
                        </div>
                        <div className="rounded border border-[#2DD4BF]/35 bg-[#071B2E]/90 px-[0.6cqw] py-[0.45cqw] text-center">
                            <div className="text-[clamp(8px,0.68cqw,12px)] font-bold uppercase tracking-wider text-[#94A3B8]">
                                BAN RATE
                            </div>
                            <div className="tabular text-[clamp(13px,1.3cqw,24px)] font-extrabold leading-tight text-[#FB7185]">
                                {formatPct(stats.ban_rate, 2)}
                            </div>
                        </div>
                    </div>

                    {eventGamesCount > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-1.5 rounded border border-[#2DD4BF]/30 bg-[#04111D]/90 px-[0.65cqw] py-[0.3cqw]">
                            <span className="text-[clamp(8px,0.66cqw,12px)] font-extrabold uppercase tracking-wider text-[#5EEAD4]">
                                DI EVENT INI ({eventGamesCount}G)
                            </span>
                            {heroEventStat ? (
                                <div className="tabular flex items-center gap-[0.55cqw] text-[clamp(9px,0.74cqw,13px)] font-extrabold text-[#F8FAFC]">
                                    <span className="text-[#5EEAD4]">P {heroEventStat.picks}</span>
                                    <span className="text-[#FB7185]">B {heroEventStat.bans}</span>
                                    <span className="text-[#4ADE80]">
                                        W {heroEventStat.wins}
                                        {heroEventStat.win_rate !== null && heroEventStat.win_rate !== undefined
                                            ? ` (${heroEventStat.win_rate}%)`
                                            : ''}
                                    </span>
                                </div>
                            ) : (
                                <span className="text-[clamp(9px,0.72cqw,13px)] font-semibold text-[#94A3B8]">
                                    BELUM TAMPIL
                                </span>
                            )}
                        </div>
                    )}

                    <div className="flex flex-col gap-[0.35cqw]">
                        {attributeBars.map((bar) => {
                            const val = Math.max(0, Math.min(100, Number(bar.value ?? 0)));
                            return (
                                <div
                                    key={bar.label}
                                    className="grid grid-cols-[5.8cqw_1fr_2.4cqw] items-center gap-[0.55cqw]"
                                >
                                    <span className="text-[clamp(8px,0.7cqw,13px)] font-bold tracking-wider text-[#CBD5E1]">
                                        {bar.label}
                                    </span>
                                    <div className="h-[clamp(6px,0.55cqw,10px)] overflow-hidden rounded-full bg-[#040D18]">
                                        <div
                                            className="h-full rounded-full transition-all duration-500"
                                            style={{ width: `${val}%`, backgroundColor: bar.color }}
                                        />
                                    </div>
                                    <span className="tabular text-right text-[clamp(9px,0.78cqw,14px)] font-extrabold text-[#F8FAFC]">
                                        {bar.value !== undefined && bar.value !== null ? val : '--'}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* Right Column: Strong / Weak / Synergy Hero Matchups */}
                <div className="flex min-w-0 flex-col gap-[0.55cqw]">
                    {relationGroups.map((group) => {
                        const relatedHeroes = group.ids
                            .map((extId) => externalHeroMap.get(Number(extId)))
                            .filter(Boolean)
                            .slice(0, 3);

                        return (
                            <div key={group.label} className="flex flex-col gap-[0.25cqw]">
                                <div
                                    className={`text-[clamp(8px,0.68cqw,12px)] font-extrabold uppercase tracking-wider ${group.badgeClass}`}
                                >
                                    {group.label}
                                </div>
                                {relatedHeroes.length > 0 ? (
                                    <div className="flex flex-wrap gap-[0.4cqw]">
                                        {relatedHeroes.map((relHero) => {
                                            const inDraft = pickedHeroIds.has(Number(relHero.id));
                                            return (
                                                <div
                                                    key={`${group.label}-${relHero.id}`}
                                                    className={`flex items-center gap-1 rounded border px-1.5 py-0.5 ${
                                                        inDraft
                                                            ? 'border-[#FBBF24] bg-[#FBBF24]/15'
                                                            : 'border-[#2DD4BF]/30 bg-[#0A2236]/90'
                                                    }`}
                                                >
                                                    {relHero.portrait_url ? (
                                                        <img
                                                            src={relHero.portrait_url}
                                                            alt={relHero.name}
                                                            className="h-[1.35cqw] w-[1.35cqw] min-h-[16px] min-w-[16px] rounded-full object-cover"
                                                        />
                                                    ) : (
                                                        <span className="flex h-[1.35cqw] w-[1.35cqw] min-h-[16px] min-w-[16px] items-center justify-center rounded-full bg-[#1E293B] text-[9px] font-bold">
                                                            {getHeroMonogram(relHero.name)}
                                                        </span>
                                                    )}
                                                    <span className="max-w-[5.8cqw] truncate text-[clamp(9px,0.76cqw,14px)] font-bold text-[#F1F5F9]">
                                                        {relHero.name}
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <span className="text-[clamp(9px,0.72cqw,13px)] text-[#64748B]">-</span>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

function PreviousGameColumn({ side, entries, prevGameNumber, teamName, heroMap }) {
    const isRed = side === 'red';
    const items = Array.isArray(entries) ? entries : [];

    return (
        <div
            className={`relative my-auto flex flex-col gap-[0.35cqw] overflow-hidden rounded border bg-[#061826]/92 px-[0.65cqw] py-[0.6cqw] shadow-xl ${
                isRed ? 'border-[#EF4444]/55 border-r-4 border-r-[#DC2626]' : 'border-[#3B82F6]/55 border-l-4 border-l-[#3B82F6]'
            }`}
        >
            <div className="flex items-center justify-between gap-1 border-b border-[#2DD4BF]/25 pb-[0.25cqw]">
                <span
                    className={`truncate text-[clamp(8px,0.68cqw,12px)] font-extrabold uppercase tracking-wider ${
                        isRed ? 'text-[#FCA5A5]' : 'text-[#93C5FD]'
                    }`}
                >
                    {teamName}
                </span>
                <span className="shrink-0 rounded bg-[#0A2236] px-1.5 py-0.5 text-[clamp(8px,0.65cqw,11px)] font-extrabold text-[#5EEAD4]">
                    GAME {prevGameNumber}
                </span>
            </div>

            {items.length === 0 ? (
                <div className="py-2 text-center text-[clamp(9px,0.72cqw,12px)] text-[#94A3B8]">Belum ada pick</div>
            ) : (
                <div className="flex flex-col gap-[0.28cqw]">
                    {items.map((entry, idx) => {
                        const hero = heroMap.get(Number(entry.hero_id));
                        const heroName = hero?.name || entry.hero_name || `Hero #${entry.hero_id}`;
                        const meta = getPreviousStatusMeta(entry.status);
                        return (
                            <div
                                key={`${side}-prev-${entry.hero_id}-${idx}`}
                                className="flex items-center justify-between gap-1.5 rounded border border-[#2DD4BF]/20 bg-[#0A2236]/90 px-1.5 py-1"
                            >
                                <div className="flex min-w-0 items-center gap-1.5">
                                    {hero?.portrait_url ? (
                                        <img
                                            src={hero.portrait_url}
                                            alt={heroName}
                                            className={`h-[1.55cqw] w-[1.55cqw] min-h-[18px] min-w-[18px] shrink-0 rounded-full object-cover ${
                                                entry.status === 'banned' ? 'grayscale' : ''
                                            }`}
                                        />
                                    ) : (
                                        <span className="flex h-[1.55cqw] w-[1.55cqw] min-h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-[#1E293B] text-[9px] font-bold">
                                            {getHeroMonogram(heroName)}
                                        </span>
                                    )}
                                    <span className="truncate text-[clamp(9px,0.74cqw,13px)] font-bold text-[#F1F5F9]">
                                        {heroName}
                                    </span>
                                </div>
                                <span
                                    className={`shrink-0 rounded border px-1.5 py-0.5 text-[clamp(8px,0.65cqw,11px)] font-extrabold uppercase tracking-wide ${meta.badgeClass}`}
                                >
                                    {meta.shortLabel || meta.label}
                                </span>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

export default function DraftOverlayCanvas({
    match,
    heroes,
    draftSequence,
    artworkMap = {},
    statsMap = {},
    voiceMap = {},
    backdrop = 'studio',
    transparent = false,
    manualTarget = null,
    enableSfx = false,
}) {
    const [nowMs, setNowMs] = useState(() => Date.now());

    const { heroMap, externalHeroMap } = useMemo(() => {
        const byId = new Map();
        const byExternalId = new Map();
        for (const hero of heroes) {
            byId.set(Number(hero.id), hero);
            if (hero.external_id !== null && hero.external_id !== undefined) {
                byExternalId.set(Number(hero.external_id), hero);
            }
        }
        return { heroMap: byId, externalHeroMap: byExternalId };
    }, [heroes]);

    const draft = match.draft_state || {};
    const activeStep = Math.max(0, Math.min(draftSequence.length - 1, Number(draft.active_step ?? 0)));
    const isDraftLocked = Boolean(draft.draft_locked) && !manualTarget;
    const activeTarget = isDraftLocked ? null : manualTarget || draftSequence[activeStep];
    const lastAction = match.last_action;

    useEffect(() => {
        if (!draft.timer_running) {
            return undefined;
        }
        const id = setInterval(() => setNowMs(Date.now()), 250);
        return () => clearInterval(id);
    }, [draft.timer_running]);

    const timerSeconds = computeDraftTimer(draft, nowMs);
    const prevLockedRef = useRef(isDraftLocked);
    const prevTimerRef = useRef(timerSeconds);
    const lastSfxActionIdRef = useRef(lastAction?.action_id ?? null);
    const playedVoiceActionIdsRef = useRef(new Set());
    const [pendingVoice, setPendingVoice] = useState(null);

    const resolveVoice = (heroId, slotType) => {
        if (!heroId) return null;
        const hero = heroMap.get(Number(heroId));
        const mapped = voiceMap[heroId] || voiceMap[String(heroId)] || null;
        if (slotType === 'ban') {
            return (
                mapped?.ban ||
                hero?.voice_ban_url ||
                (lastAction && Number(lastAction.hero_id) === Number(heroId) ? lastAction.hero_voice_ban_url : null) ||
                mapped?.pick ||
                hero?.voice_pick_url ||
                (lastAction && Number(lastAction.hero_id) === Number(heroId) ? lastAction.hero_voice_pick_url : null)
            );
        }
        return (
            mapped?.pick ||
            hero?.voice_pick_url ||
            (lastAction && Number(lastAction.hero_id) === Number(heroId) ? lastAction.hero_voice_pick_url : null)
        );
    };

    useEffect(() => {
        if (!enableSfx || !lastAction?.action_id || lastAction.kind !== 'draft_assign') {
            return;
        }
        if (lastSfxActionIdRef.current === lastAction.action_id) {
            return;
        }
        lastSfxActionIdRef.current = lastAction.action_id;

        if (!claimSfxAction(lastAction.action_id)) {
            return;
        }

        const isBan = lastAction.slot_type === 'ban';
        if (isBan) {
            playBanSfx();
        } else {
            playPickSfx(lastAction.team === 'red' ? 'red' : 'blue');
        }

        setPendingVoice({
            actionId: lastAction.action_id,
            heroId: lastAction.hero_id,
            slotType: isBan ? 'ban' : 'pick',
            readyAt: Date.now() + (isBan ? 420 : 220),
        });
    }, [enableSfx, lastAction?.action_id, lastAction?.kind, lastAction?.slot_type, lastAction?.team, lastAction?.hero_id]);

    const pendingVoiceUrl = pendingVoice ? resolveVoice(pendingVoice.heroId, pendingVoice.slotType) : null;

    useEffect(() => {
        if (!enableSfx || !pendingVoice || !pendingVoiceUrl) {
            return undefined;
        }
        if (playedVoiceActionIdsRef.current.has(pendingVoice.actionId)) {
            return undefined;
        }
        playedVoiceActionIdsRef.current.add(pendingVoice.actionId);
        // If voice URL arrived way too late (e.g. downloaded on-demand >1.8s later), skip playing stale audio.
        if (Date.now() - pendingVoice.readyAt > 1800) {
            return undefined;
        }
        // Start fetching & decoding immediately during the SFX impact window so playback is instant at readyAt.
        preloadHeroVoice(pendingVoiceUrl);
        const delayMs = Math.max(0, pendingVoice.readyAt - Date.now());
        const timerId = setTimeout(() => {
            playHeroVoice(pendingVoiceUrl);
        }, delayMs);
        return () => clearTimeout(timerId);
    }, [enableSfx, pendingVoice, pendingVoiceUrl]);

    useEffect(() => {
        if (!enableSfx || typeof window === 'undefined') {
            return undefined;
        }
        const handleUnlock = () => unlockDraftAudio();
        window.addEventListener('pointerdown', handleUnlock, { once: true, passive: true });
        window.addEventListener('keydown', handleUnlock, { once: true, passive: true });
        return () => {
            window.removeEventListener('pointerdown', handleUnlock);
            window.removeEventListener('keydown', handleUnlock);
        };
    }, [enableSfx]);

    useEffect(() => {
        if (!enableSfx || !heroes || heroes.length === 0) {
            return undefined;
        }
        let cancelled = false;
        // Preload only core draft SFX immediately; avoid flooding the network with 250+ hero voices at once.
        const coreSfxUrls = ['/sfx/ban.mp3', '/sfx/pick.wav', '/sfx/countdown.wav'];
        Promise.all(coreSfxUrls.map((u) => preloadHeroVoice(u))).catch(() => {});

        return () => {
            cancelled = true;
        };
    }, [enableSfx, heroes]);

    useEffect(() => {
        if (enableSfx && !prevLockedRef.current && isDraftLocked) {
            playLockDraftSfx();
        }
        prevLockedRef.current = isDraftLocked;
    }, [isDraftLocked, enableSfx]);

    useEffect(() => {
        stopCountdownSfx();
    }, [activeStep]);

    useEffect(() => {
        if (!draft.timer_running || timerSeconds <= 0) {
            stopCountdownSfx();
            prevTimerRef.current = timerSeconds;
            return;
        }
        if (enableSfx && timerSeconds <= 10 && timerSeconds !== prevTimerRef.current) {
            playTimerTickSfx(timerSeconds);
        }
        prevTimerRef.current = timerSeconds;
    }, [timerSeconds, draft.timer_running, enableSfx]);
    const blueBans = draft.blue_bans || [null, null, null, null, null];
    const redBans = draft.red_bans || [null, null, null, null, null];
    const bluePicks = draft.blue_picks || [null, null, null, null, null];
    const redPicks = draft.red_picks || [null, null, null, null, null];
    const cleanCoach = (name) => {
        const value = String(name ?? '').trim();
        return value === '' || /^\[COACH[^\]]*\]$/i.test(value) ? '' : value;
    };
    const blueCoach = cleanCoach(draft.blue_coach_name);
    const redCoach = cleanCoach(draft.red_coach_name);
    const bluePlayers = match.blue_players || [];
    const redPlayers = match.red_players || [];
    const stageMode = draft.stage_mode || 'spotlight';
    const draftLayout = draft.draft_layout || 'classic';
    const logos = match.logos || {};
    const previousGame = match.previous_game || null;
    const eventStats = match.event_stats || {};
    const eventGamesCount = Number(match.event_games_count || 0);
    const showPreviousTracker = Number(match.game_number || 1) > 1 && Boolean(previousGame);

    const pickedHeroIds = useMemo(() => {
        const ids = new Set();
        for (const id of [...bluePicks, ...redPicks]) {
            if (id) {
                ids.add(Number(id));
            }
        }
        return ids;
    }, [bluePicks, redPicks]);

    const spotlightTarget = useMemo(() => {
        if (lastAction?.kind === 'draft_assign' && lastAction?.hero_id) {
            const hero = heroMap.get(Number(lastAction.hero_id));
            if (hero) {
                return {
                    hero,
                    team: lastAction.team === 'red' ? 'red' : 'blue',
                    slotType: lastAction.slot_type === 'ban' ? 'ban' : 'pick',
                };
            }
        }

        const groups = [
            { list: redPicks, team: 'red', slotType: 'pick' },
            { list: bluePicks, team: 'blue', slotType: 'pick' },
            { list: redBans, team: 'red', slotType: 'ban' },
            { list: blueBans, team: 'blue', slotType: 'ban' },
        ];

        for (const group of groups) {
            for (let i = group.list.length - 1; i >= 0; i--) {
                const heroId = group.list[i];
                if (heroId) {
                    const hero = heroMap.get(Number(heroId));
                    if (hero) {
                        return { hero, team: group.team, slotType: group.slotType };
                    }
                }
            }
        }

        return null;
    }, [lastAction, heroMap, redPicks, bluePicks, redBans, blueBans]);

    const canvasBgStyle = transparent
        ? { backgroundColor: 'transparent' }
        : backdrop === 'chroma'
          ? { backgroundColor: 'var(--chroma)' }
          : backdrop === 'arena'
            ? { backgroundColor: 'var(--arena-bg)' }
            : { backgroundColor: 'var(--bg)' };

    const activeSide = manualTarget ? manualTarget.team : isDraftLocked ? null : activeTarget?.team || 'blue';
    const activeActionWord = (activeTarget?.type || activeTarget?.slot_type) === 'ban' ? 'BAN' : 'PICK';
    const isLowTimer = timerSeconds <= 10;
    const phaseLabel = isDraftLocked
        ? draft.timer_running && timerSeconds > 0
            ? 'SETUP PHASE • PERSIAPAN'
            : 'DRAFT SELESAI'
        : manualTarget
          ? `SLOT MANUAL: ${manualTarget.team.toUpperCase()} ${manualTarget.slot_type.toUpperCase()} ${manualTarget.slot_index + 1}`
          : activeTarget?.label || 'BAN 1 - BLUE SIDE';

    const isSlotAnimated = (team, type, index) => {
        if (!lastAction || !lastAction.action_id) {
            return false;
        }
        return lastAction.team === team && lastAction.slot_type === type && Number(lastAction.slot_index) === index;
    };

    const resolveArtwork = (heroId) => {
        if (!heroId) return null;
        if (artworkMap[heroId]) return artworkMap[heroId];
        if (lastAction && Number(lastAction.hero_id) === Number(heroId) && lastAction.hero_artwork_url) {
            return lastAction.hero_artwork_url;
        }
        return null;
    };

    if (draftLayout === 'bottom_dock') {
        const formatDockTimer = (sec) => {
            const s = Math.max(0, Number(sec || 0));
            return `0:${String(s).padStart(2, '0')}`;
        };

        const renderVerticalPickWing = (side) => {
            const isRed = side === 'red';
            const picks = isRed ? redPicks : bluePicks;
            const players = isRed ? redPlayers : bluePlayers;
            const defaultLanes = ['EXP', 'JGL', 'MID', 'GOLD', 'ROAM'];
            const sideLanes = match.analysis_state?.[side]?.lanes || defaultLanes;
            const slotOrder = isRed ? [4, 3, 2, 1, 0] : [0, 1, 2, 3, 4];

            return (
                <div className="grid grid-cols-5 gap-[0.4cqw]">
                    {slotOrder.map((idx) => {
                        const heroId = picks[idx];
                        const hero = heroId ? heroMap.get(Number(heroId)) : null;
                        const artSrc = resolveArtwork(heroId) || hero?.wallpaper_url || hero?.portrait_url || null;
                        const playerName = players[idx] || `[Player ${idx + 1}]`;
                        const slotLane = sideLanes[idx] || defaultLanes[idx];
                        const isTarget =
                            !isDraftLocked &&
                            activeTarget?.team === side &&
                            (activeTarget?.type || activeTarget?.slot_type) === 'pick' &&
                            Number(activeTarget?.index ?? activeTarget?.slot_index) === idx;
                        const animNow = isSlotAnimated(side, 'pick', idx);

                        return (
                            <div
                                key={`dock-pick-${side}-${idx}`}
                                style={{ animationDelay: `${110 + idx * 80}ms` }}
                                className={`anim-analysis-slide-up relative flex h-[28cqw] min-h-[215px] flex-col justify-between overflow-hidden bg-[#060D1A]/90 shadow-2xl transition-all ${
                                    isTarget
                                        ? 'border-t-2 border-t-[#FBBF24]'
                                        : isRed
                                          ? 'border-t-2 border-t-[#F43F5E]/80'
                                          : 'border-t-2 border-t-[#38BDF8]/80'
                                }`}
                            >
                                {isTarget && <ActivePickSlotCanvas team={side} />}
                                {hero && artSrc ? (
                                    <div
                                        className={`${animNow ? 'anim-pick-lock-reveal' : ''} absolute inset-0 overflow-hidden`}
                                    >
                                        <img
                                            src={artSrc}
                                            alt={hero.name}
                                            style={{ animationDelay: `${idx * 0.45}s` }}
                                            className="anim-pick-idle-zoom h-full w-full object-cover object-top"
                                        />
                                    </div>
                                ) : (
                                    <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-[0.4cqw]">
                                        {hero ? (
                                            <span className="text-[clamp(14px,1.4cqw,24px)] font-extrabold text-[#64748B]/60">
                                                {getHeroMonogram(hero.name)}
                                            </span>
                                        ) : (
                                            <div
                                                className={`flex flex-col items-center gap-[0.4cqw] ${
                                                    isTarget ? 'anim-active-pick-breath' : ''
                                                }`}
                                            >
                                                <LaneIcon
                                                    lane={slotLane}
                                                    color={isTarget ? '#FBBF24' : isRed ? '#FB7185' : '#38BDF8'}
                                                    className="h-[3.2cqw] w-[3.2cqw] min-h-[28px] min-w-[28px] opacity-85"
                                                />
                                                <span className="text-[clamp(8px,0.72cqw,13px)] font-extrabold uppercase tracking-widest text-[#94A3B8]">
                                                    {slotLane}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {hero && (
                                    <>
                                        <div
                                            aria-hidden="true"
                                            className="anim-pick-ambient-aura pointer-events-none absolute inset-0 z-10"
                                            style={{
                                                animationDelay: `${idx * 0.5}s`,
                                                background: isRed
                                                    ? 'linear-gradient(180deg, rgba(244,63,94,0.14) 0%, transparent 45%, rgba(159,18,57,0.52) 100%)'
                                                    : 'linear-gradient(180deg, rgba(56,189,248,0.14) 0%, transparent 45%, rgba(3,105,161,0.52) 100%)',
                                            }}
                                        />
                                        <div
                                            aria-hidden="true"
                                            className="anim-pick-ambient-sheen pointer-events-none absolute inset-y-0 left-0 z-10 w-[55%]"
                                            style={{
                                                animationDelay: `${idx * 0.85}s`,
                                                background: isRed
                                                    ? 'linear-gradient(90deg, transparent 0%, rgba(251,113,133,0.18) 50%, transparent 100%)'
                                                    : 'linear-gradient(90deg, transparent 0%, rgba(94,234,212,0.18) 50%, transparent 100%)',
                                            }}
                                        />
                                    </>
                                )}

                                <div
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-b from-[#04060D]/85 via-transparent to-[#04060D]/95"
                                />

                                {/* Top Player Name (Matches Reference) */}
                                <div className="relative z-20 px-[0.4cqw] pt-[0.55cqw] text-center">
                                    <div className="truncate text-[clamp(10px,0.95cqw,17px)] font-bold text-[#F8FAFC] drop-shadow">
                                        {playerName}
                                    </div>
                                </div>

                                {/* Bottom Hero Name & Role */}
                                <div
                                    className={`${animNow ? 'anim-pick-label-drop' : ''} relative z-20 px-[0.35cqw] pb-[0.65cqw] text-center`}
                                >
                                    <div className="truncate text-[clamp(10px,0.95cqw,18px)] font-black uppercase leading-tight text-[#FBBF24]">
                                        {hero ? hero.name : `PICK ${idx + 1}`}
                                    </div>
                                    {hero?.role && (
                                        <div className="truncate text-[clamp(8px,0.7cqw,12px)] font-bold uppercase tracking-wider text-[#CBD5E1]">
                                            {hero.role}
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            );
        };

        const renderVerticalBanWing = (side) => {
            const isRed = side === 'red';
            const bans = isRed ? redBans : blueBans;
            const slotOrder = isRed ? [4, 3, 2, 1, 0] : [0, 1, 2, 3, 4];

            return (
                <div className="grid grid-cols-5 gap-[0.4cqw]">
                    {slotOrder.map((idx) => {
                        const heroId = bans[idx];
                        const hero = heroId ? heroMap.get(Number(heroId)) : null;
                        const banArt = resolveArtwork(heroId) || hero?.wallpaper_url || hero?.portrait_url || null;
                        const animNow = isSlotAnimated(side, 'ban', idx);
                        const isTarget =
                            !isDraftLocked &&
                            activeTarget?.team === side &&
                            (activeTarget?.type || activeTarget?.slot_type) === 'ban' &&
                            Number(activeTarget?.index ?? activeTarget?.slot_index) === idx;

                        return (
                            <div
                                key={`dock-ban-${side}-${idx}`}
                                style={{ animationDelay: `${420 + idx * 70}ms` }}
                                className={`anim-analysis-metric-row relative flex h-[4.2cqw] min-h-[38px] items-center justify-center overflow-hidden bg-[#0B101D]/90 ${
                                    isTarget ? 'border-t-2 border-t-[#FBBF24]' : ''
                                }`}
                            >
                                {isTarget && <ActivePickSlotCanvas team={side} />}
                                {hero && banArt ? (
                                    <img
                                        src={banArt}
                                        alt={hero.name}
                                        className={`${animNow ? 'anim-ban-lock-reveal' : ''} h-full w-full object-cover object-[50%_20%] grayscale contrast-115`}
                                    />
                                ) : (
                                    <span
                                        className={`relative z-20 text-[clamp(8px,0.72cqw,12px)] font-bold uppercase ${
                                            isTarget ? 'anim-active-pick-breath text-[#FBBF24]' : 'text-[#64748B]'
                                        }`}
                                    >
                                        {hero ? hero.name : `BAN ${idx + 1}`}
                                    </span>
                                )}
                                {hero && (
                                    <>
                                        <div
                                            aria-hidden="true"
                                            className="pointer-events-none absolute inset-0 bg-[linear-gradient(135deg,transparent_47%,rgba(239,68,68,0.68)_50%,transparent_53%)]"
                                        />
                                        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-[#04060D] via-[#04060D]/80 to-transparent px-[0.25cqw] pb-[0.2cqw] pt-[0.45cqw] text-center">
                                            <div className="truncate text-[clamp(8px,0.72cqw,13px)] font-extrabold uppercase leading-none text-[#F8FAFC]">
                                                {hero.name}
                                            </div>
                                        </div>
                                    </>
                                )}
                            </div>
                        );
                    })}
                </div>
            );
        };

        return (
            <div
                className="relative flex aspect-video w-full min-w-[780px] flex-col justify-between overflow-hidden px-[2.4cqw] py-[1.8cqw] text-[#F8FAFC] [container-type:inline-size]"
                style={canvasBgStyle}
            >
                <SwirlingCloudBg tone="teal" />

                {/* Top Center Match Header (Dota 2 End-Game / Draft Reference Style) */}
                <div className="relative z-20 grid grid-cols-[1fr_auto_1fr] items-center gap-[1.5cqw]">
                    <div
                        style={{ animationDelay: '60ms' }}
                        className="anim-analysis-slide-left flex items-center justify-end gap-[0.8cqw]"
                    >
                        <span className="truncate text-[clamp(14px,1.5cqw,28px)] font-extrabold uppercase tracking-wide text-[#93C5FD]">
                            {match.blue_team_name}
                        </span>
                        <TeamCrestBadge
                            src={logos.blue}
                            teamName={match.blue_team_name}
                            teamTag={match.blue_tag}
                            side="blue"
                            className="h-[2.6cqw] w-[2.6cqw] min-h-[26px] min-w-[26px]"
                            textClassName="text-[clamp(10px,0.95cqw,18px)]"
                        />
                        <span className="tabular text-[clamp(22px,2.6cqw,48px)] font-light leading-none text-[#60A5FA]">
                            {match.blue_series_score}
                        </span>
                    </div>

                    <div className="anim-analysis-slide-down flex flex-col items-center text-center">
                        {logos.event ? (
                            <LogoImage
                                src={logos.event}
                                alt={match.tournament_name}
                                className="anim-event-logo mb-[0.3cqw] h-[5.8cqw] w-auto max-w-[20cqw] min-h-[48px]"
                                imgClassName="h-full w-auto max-w-full object-contain"
                            />
                        ) : (
                            <span className="text-[clamp(9px,0.78cqw,14px)] font-extrabold uppercase tracking-[0.2em] text-[#5EEAD4]">
                                {match.tournament_name}
                            </span>
                        )}
                        <span className="text-[clamp(9px,0.78cqw,14px)] font-extrabold uppercase tracking-[0.2em] text-[#5EEAD4]">
                            {match.series_format} • GAME {match.game_number}
                        </span>
                        <span className="text-[clamp(9px,0.72cqw,13px)] font-bold uppercase tracking-[0.16em] text-[#CBD5E1]">
                            {phaseLabel}
                        </span>
                        <span
                            className={`tabular text-[clamp(16px,1.8cqw,34px)] font-black leading-tight ${
                                (isLowTimer && !isDraftLocked) || (isDraftLocked && draft.timer_running)
                                    ? 'text-[#FBBF24]'
                                    : 'text-[#F8FAFC]'
                            }`}
                        >
                            {isDraftLocked
                                ? draft.timer_running && timerSeconds > 0
                                    ? formatDockTimer(timerSeconds)
                                    : 'LOCKED'
                                : formatDockTimer(timerSeconds)}
                        </span>
                    </div>

                    <div
                        style={{ animationDelay: '60ms' }}
                        className="anim-analysis-slide-right flex items-center justify-start gap-[0.8cqw]"
                    >
                        <span className="tabular text-[clamp(22px,2.6cqw,48px)] font-light leading-none text-[#F87171]">
                            {match.red_series_score}
                        </span>
                        <TeamCrestBadge
                            src={logos.red}
                            teamName={match.red_team_name}
                            teamTag={match.red_tag}
                            side="red"
                            className="h-[2.6cqw] w-[2.6cqw] min-h-[26px] min-w-[26px]"
                            textClassName="text-[clamp(10px,0.95cqw,18px)]"
                        />
                        <span className="truncate text-[clamp(14px,1.5cqw,28px)] font-extrabold uppercase tracking-wide text-[#FCA5A5]">
                            {match.red_team_name}
                        </span>
                    </div>
                </div>

                {/* Main 10-Column Tall Vertical Hero Lineup */}
                <div className="relative z-20 my-auto flex flex-col gap-[0.75cqw]">
                    <div className="grid grid-cols-[1fr_1.6cqw_1fr] items-stretch">
                        {renderVerticalPickWing('blue')}
                        <div aria-hidden="true" />
                        {renderVerticalPickWing('red')}
                    </div>

                    {/* Aligned 5+5 Grayscale Bans Underneath */}
                    <div className="grid grid-cols-[1fr_1.6cqw_1fr] items-stretch">
                        {renderVerticalBanWing('blue')}
                        <div aria-hidden="true" />
                        {renderVerticalBanWing('red')}
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div
            className="relative flex aspect-video w-full min-w-[780px] flex-col justify-between overflow-hidden px-3 pb-2.5 pt-2 text-[#F1F5F9] [container-type:inline-size]"
            style={canvasBgStyle}
        >
            {/* Top Slim Broadcast Header (Keeps Upper Camera Area Open) */}
            <div className="relative flex items-start justify-center">
                <div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-3 overflow-hidden rounded border border-[#2DD4BF]/50 bg-[#061826]/92 px-3.5 py-1.5 shadow-lg">
                    <SwirlingCloudBg tone="teal" />
                    <div className="relative z-10 flex items-center gap-2 border-b-2 border-[#3B82F6] pb-0.5">
                        <TeamCrestBadge
                            src={logos.blue}
                            teamName={match.blue_team_name}
                            teamTag={match.blue_tag}
                            side="blue"
                            className="h-[1.8cqw] w-[1.8cqw] min-h-[20px] min-w-[20px]"
                            textClassName="text-[clamp(11px,1.05cqw,20px)]"
                        />
                        <span className="max-w-[160px] truncate text-[clamp(13px,1.2cqw,23px)] font-extrabold">
                            {match.blue_team_name}
                        </span>
                        <span className="tabular ml-1 rounded bg-[#0A2236] px-2 py-0.5 text-[clamp(15px,1.4cqw,26px)] font-extrabold text-[#F1F5F9]">
                            {match.blue_series_score}
                        </span>
                    </div>

                    <div className="relative z-10 flex flex-col items-center justify-center px-3 text-center">
                        {logos.event ? (
                            <LogoImage
                                src={logos.event}
                                alt={match.tournament_name}
                                className="anim-event-logo mb-1 h-[4.2cqw] w-auto max-w-[16cqw] min-h-[38px]"
                                imgClassName="h-full w-auto max-w-full object-contain"
                                placeholderClassName="hidden"
                            />
                        ) : (
                            <div className="text-[clamp(11px,0.95cqw,18px)] font-bold uppercase tracking-wider text-[#5EEAD4]">
                                {match.tournament_name}
                            </div>
                        )}
                        <div className="text-[clamp(10px,0.82cqw,15px)] font-semibold text-[#CBD5E1]">
                            {match.series_format} - GAME {match.game_number}
                        </div>
                    </div>

                    <div className="relative z-10 flex items-center justify-end gap-2 border-b-2 border-[#DC2626] pb-0.5">
                        <span className="tabular mr-1 rounded bg-[#0A2236] px-2 py-0.5 text-[clamp(15px,1.4cqw,26px)] font-extrabold text-[#F1F5F9]">
                            {match.red_series_score}
                        </span>
                        <span className="max-w-[160px] truncate text-[clamp(13px,1.2cqw,23px)] font-extrabold">
                            {match.red_team_name}
                        </span>
                        <TeamCrestBadge
                            src={logos.red}
                            teamName={match.red_team_name}
                            teamTag={match.red_tag}
                            side="red"
                            className="h-[1.8cqw] w-[1.8cqw] min-h-[20px] min-w-[20px]"
                            textClassName="text-[clamp(11px,1.05cqw,20px)]"
                        />
                    </div>
                </div>

                {/* Top-Right Sponsor Placeholder */}
                <div className="absolute right-0 top-0 flex flex-col items-center rounded border border-[#2DD4BF]/40 bg-[#061826]/85 px-3 py-1.5 text-center">
                    <div className="text-[clamp(10px,0.8cqw,15px)] font-semibold text-[#CBD5E1]">Official Partner</div>
                    <LogoImage
                        src={logos.sponsor}
                        alt="Official Partner"
                        className="mt-0.5 h-[1.9cqw] max-w-[120px] min-h-[20px] object-contain"
                        placeholder="[SPONSOR]"
                        placeholderClassName="text-[clamp(13px,1.2cqw,22px)] font-extrabold tracking-wide text-[#F1F5F9]"
                    />
                </div>
            </div>

            {/* Upper Stage: Cached Hero Stat Spotlight (+ Game N-1 Sidebars) OR Transparent OBS Camera Area */}
            {stageMode === 'spotlight' ? (
                showPreviousTracker ? (
                    <div className="my-auto grid w-full grid-cols-[14.2cqw_1fr_14.2cqw] items-center gap-[0.9cqw]">
                        <PreviousGameColumn
                            side="blue"
                            entries={previousGame.blue}
                            prevGameNumber={previousGame.game_number}
                            teamName={match.blue_team_name}
                            heroMap={heroMap}
                        />
                        <HeroStatSpotlightCard
                            spotlight={spotlightTarget}
                            match={match}
                            externalHeroMap={externalHeroMap}
                            pickedHeroIds={pickedHeroIds}
                            artworkUrl={spotlightTarget ? resolveArtwork(spotlightTarget.hero.id) : null}
                            resolvedStats={
                                spotlightTarget
                                    ? statsMap[spotlightTarget.hero.id]?.stats_payload ||
                                      statsMap[String(spotlightTarget.hero.id)]?.stats_payload ||
                                      (Number(lastAction?.hero_id) === Number(spotlightTarget.hero.id)
                                          ? lastAction?.hero_stats_payload
                                          : null)
                                    : null
                            }
                            resolvedSpecialty={
                                spotlightTarget
                                    ? statsMap[spotlightTarget.hero.id]?.specialty ||
                                      statsMap[String(spotlightTarget.hero.id)]?.specialty ||
                                      (Number(lastAction?.hero_id) === Number(spotlightTarget.hero.id)
                                          ? lastAction?.hero_specialty
                                          : null)
                                    : null
                            }
                            eventStats={eventStats}
                            eventGamesCount={eventGamesCount}
                            compact
                        />
                        <PreviousGameColumn
                            side="red"
                            entries={previousGame.red}
                            prevGameNumber={previousGame.game_number}
                            teamName={match.red_team_name}
                            heroMap={heroMap}
                        />
                    </div>
                ) : (
                    <HeroStatSpotlightCard
                        spotlight={spotlightTarget}
                        match={match}
                        externalHeroMap={externalHeroMap}
                        pickedHeroIds={pickedHeroIds}
                        artworkUrl={spotlightTarget ? resolveArtwork(spotlightTarget.hero.id) : null}
                        resolvedStats={
                            spotlightTarget
                                ? statsMap[spotlightTarget.hero.id]?.stats_payload ||
                                  statsMap[String(spotlightTarget.hero.id)]?.stats_payload ||
                                  (Number(lastAction?.hero_id) === Number(spotlightTarget.hero.id)
                                      ? lastAction?.hero_stats_payload
                                      : null)
                                : null
                        }
                        resolvedSpecialty={
                            spotlightTarget
                                ? statsMap[spotlightTarget.hero.id]?.specialty ||
                                  statsMap[String(spotlightTarget.hero.id)]?.specialty ||
                                  (Number(lastAction?.hero_id) === Number(spotlightTarget.hero.id)
                                      ? lastAction?.hero_specialty
                                      : null)
                                : null
                        }
                        eventStats={eventStats}
                        eventGamesCount={eventGamesCount}
                    />
                )
            ) : !transparent ? (
                <div className="pointer-events-none my-auto flex flex-col items-center justify-center text-center">
                    <span className="rounded border border-dashed border-[#64748B] bg-[#061826]/75 px-3 py-1 text-xs font-bold text-[#CBD5E1]">
                        [AREA KAMERA PEMAIN / STAGE OBS - TRANSPARAN SAAT LIVE]
                    </span>
                </div>
            ) : null}

            {/* Bottom-Docked MPL/MSC Broadcast Draft Deck */}
            <div className="mt-auto flex flex-col gap-1.5">
                {/* Row 1: Coach + 5 Bans | Active Phase Strip | 5 Bans + Coach */}
                <div className="grid grid-cols-[1fr_0.58fr_1fr] items-stretch gap-2">
                    {/* Blue Coach + 5 Blue Bans */}
                    <div
                        className={`grid items-stretch gap-1 ${
                            blueCoach ? 'grid-cols-[1.18fr_repeat(5,minmax(0,1fr))]' : 'grid-cols-5'
                        }`}
                    >
                        {blueCoach && (
                            <div className="flex flex-col justify-center border border-[#2DD4BF]/45 border-l-4 border-l-[#3B82F6] bg-[#0A2236] px-2.5 py-1">
                                <div className="truncate text-[clamp(13px,1.2cqw,23px)] font-extrabold leading-tight text-[#F1F5F9]">
                                    {blueCoach}
                                </div>
                                <div className="text-[clamp(10px,0.8cqw,15px)] font-bold tracking-wider text-[#CBD5E1]">
                                    COACH
                                </div>
                            </div>
                        )}
                        {blueBans.map((heroId, idx) => {
                            const hero = heroId ? heroMap.get(Number(heroId)) : null;
                            const isTarget =
                                activeTarget &&
                                activeTarget.team === 'blue' &&
                                (activeTarget.type === 'ban' || activeTarget.slot_type === 'ban') &&
                                Number(activeTarget.index ?? activeTarget.slot_index) === idx;

                            return (
                                <BanTile
                                    key={`blue-ban-${idx}`}
                                    team="blue"
                                    hero={hero}
                                    isTarget={isTarget}
                                    index={idx}
                                />
                            );
                        })}
                    </div>

                    {/* Center Phase Strip */}
                    <div className="relative flex flex-col items-center justify-center overflow-hidden border border-[#2DD4BF]/50 bg-[#071E30] px-2.5 py-1 text-center">
                        <SwirlingCloudBg tone={isDraftLocked ? 'teal' : activeSide === 'red' ? 'red' : 'blue'} />
                        <div
                            className={`relative z-10 text-[clamp(11px,1.0cqw,19px)] font-extrabold uppercase tracking-wide text-[#5EEAD4] ${
                                !isDraftLocked ? 'anim-turn-pulse' : ''
                            }`}
                        >
                            {phaseLabel}
                        </div>
                        <div className="relative z-10 text-[clamp(10px,0.82cqw,16px)] font-semibold text-[#CBD5E1]">
                            {match.series_format} - GAME {match.game_number}
                        </div>
                    </div>

                    {/* 5 Red Bans (Right-to-Left) + Red Coach */}
                    <div
                        className={`grid items-stretch gap-1 ${
                            redCoach ? 'grid-cols-[repeat(5,minmax(0,1fr))_1.18fr]' : 'grid-cols-5'
                        }`}
                    >
                        {[4, 3, 2, 1, 0].map((idx) => {
                            const heroId = redBans[idx];
                            const hero = heroId ? heroMap.get(Number(heroId)) : null;
                            const isTarget =
                                activeTarget &&
                                activeTarget.team === 'red' &&
                                (activeTarget.type === 'ban' || activeTarget.slot_type === 'ban') &&
                                Number(activeTarget.index ?? activeTarget.slot_index) === idx;

                            return (
                                <BanTile
                                    key={`red-ban-${idx}`}
                                    team="red"
                                    hero={hero}
                                    isTarget={isTarget}
                                    index={idx}
                                />
                            );
                        })}
                        {redCoach && (
                            <div className="flex flex-col justify-center border border-[#2DD4BF]/45 border-r-4 border-r-[#DC2626] bg-[#0A2236] px-2.5 py-1 text-right">
                                <div className="truncate text-[clamp(13px,1.2cqw,23px)] font-extrabold leading-tight text-[#F1F5F9]">
                                    {redCoach}
                                </div>
                                <div className="text-[clamp(10px,0.8cqw,15px)] font-bold tracking-wider text-[#CBD5E1]">
                                    COACH
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* Row 2: 5 Tall Vertical Blue Picks | Center Match Crest & Timer | 5 Tall Vertical Red Picks */}
                <div className="grid h-[20.5cqw] min-h-[180px] grid-cols-[1fr_0.58fr_1fr] items-stretch gap-2 overflow-hidden">
                    {/* Blue Picks */}
                    <div className="grid h-full grid-cols-5 divide-x divide-[#2DD4BF]/35 overflow-hidden rounded-sm border border-[#2DD4BF]/60 bg-[#061826]">
                        {bluePicks.map((heroId, idx) => {
                            const hero = heroId ? heroMap.get(Number(heroId)) : null;
                            const isTarget =
                                activeTarget &&
                                activeTarget.team === 'blue' &&
                                (activeTarget.type === 'pick' || activeTarget.slot_type === 'pick') &&
                                Number(activeTarget.index ?? activeTarget.slot_index) === idx;

                            return (
                                <PickCard
                                    key={`blue-pick-${idx}`}
                                    team="blue"
                                    hero={hero}
                                    artworkUrl={resolveArtwork(heroId)}
                                    eventStat={
                                        heroId ? eventStats[String(heroId)] || eventStats[heroId] || null : null
                                    }
                                    isTarget={isTarget}
                                    index={idx}
                                    playerName={bluePlayers[idx]}
                                />
                            );
                        })}
                    </div>

                    {/* Center Match Crest & Countdown Box */}
                    <div className="relative flex flex-col items-center justify-between overflow-hidden border border-[#2DD4BF]/60 bg-[#061826] px-2.5 py-2 text-center">
                        <SwirlingCloudBg tone={isDraftLocked ? 'teal' : activeSide === 'red' ? 'red' : 'blue'} />
                        <div className="relative z-10 w-full border-b border-[#2DD4BF]/30 pb-1 text-[clamp(11px,0.95cqw,18px)] font-extrabold uppercase tracking-wider text-[#5EEAD4]">
                            {match.tournament_name}
                        </div>

                        <div className="relative z-10 grid w-full grid-cols-[1fr_auto_1fr] items-center gap-1.5 py-1">
                            <div className="flex flex-col items-center gap-1">
                                <TeamCrestBadge
                                    src={logos.blue}
                                    teamName={match.blue_team_name}
                                    teamTag={match.blue_tag}
                                    side="blue"
                                    className="h-[1.85cqw] w-[1.85cqw] min-h-[20px] min-w-[20px]"
                                    textClassName="text-[clamp(11px,1.02cqw,19px)]"
                                />
                                <span className="w-full truncate text-[clamp(13px,1.2cqw,23px)] font-extrabold text-[#F1F5F9]">
                                    {match.blue_team_name}
                                </span>
                            </div>

                            <div className="flex flex-col items-center">
                                <span className="text-[clamp(11px,0.95cqw,18px)] font-extrabold text-[#F1F5F9]">
                                    {match.series_format}
                                </span>
                                <span className="text-[clamp(10px,0.82cqw,15px)] font-semibold text-[#CBD5E1]">
                                    GAME {match.game_number}
                                </span>
                            </div>

                            <div className="flex flex-col items-center gap-1">
                                <TeamCrestBadge
                                    src={logos.red}
                                    teamName={match.red_team_name}
                                    teamTag={match.red_tag}
                                    side="red"
                                    className="h-[1.85cqw] w-[1.85cqw] min-h-[20px] min-w-[20px]"
                                    textClassName="text-[clamp(11px,1.02cqw,19px)]"
                                />
                                <span className="w-full truncate text-[clamp(13px,1.2cqw,23px)] font-extrabold text-[#F1F5F9]">
                                    {match.red_team_name}
                                </span>
                            </div>
                        </div>

                        <div className="relative z-10 flex w-full items-center justify-center border-t border-[#2DD4BF]/30 pt-1">
                            {isDraftLocked ? (
                                <span className="text-[clamp(14px,1.5cqw,28px)] font-extrabold uppercase tracking-wider text-[#5EEAD4]">
                                    LOCKED
                                </span>
                            ) : (
                                <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-1.5">
                                    <div
                                        className={`flex items-center justify-start gap-1 text-[clamp(9px,0.72cqw,13px)] font-extrabold uppercase tracking-wider ${
                                            activeSide === 'blue'
                                                ? 'anim-turn-pulse text-[#60A5FA] drop-shadow-[0_0_8px_rgba(96,165,250,0.65)]'
                                                : 'text-[#CBD5E1]/25'
                                        }`}
                                    >
                                        <span aria-hidden="true" className="text-[clamp(13px,1.15cqw,22px)] leading-none">
                                            &lt;
                                        </span>
                                        {activeSide === 'blue' && (
                                            <span className="truncate">BLUE TEAM {activeActionWord}</span>
                                        )}
                                    </div>

                                    <span
                                        className={`tabular text-[clamp(24px,2.5cqw,48px)] font-extrabold leading-none transition-colors ${
                                            isLowTimer
                                                ? 'anim-turn-pulse text-[#EF4444] drop-shadow-[0_0_10px_rgba(239,68,68,0.55)]'
                                                : 'text-[#5EEAD4]'
                                        }`}
                                    >
                                        {timerSeconds}
                                    </span>

                                    <div
                                        className={`flex items-center justify-end gap-1 text-[clamp(9px,0.72cqw,13px)] font-extrabold uppercase tracking-wider ${
                                            activeSide === 'red'
                                                ? 'anim-turn-pulse text-[#FB7185] drop-shadow-[0_0_8px_rgba(251,113,133,0.65)]'
                                                : 'text-[#CBD5E1]/25'
                                        }`}
                                    >
                                        {activeSide === 'red' && (
                                            <span className="truncate">RED TEAM {activeActionWord}</span>
                                        )}
                                        <span aria-hidden="true" className="text-[clamp(13px,1.15cqw,22px)] leading-none">
                                            &gt;
                                        </span>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Red Picks (Right-to-Left) */}
                    <div className="grid h-full grid-cols-5 divide-x divide-[#2DD4BF]/35 overflow-hidden rounded-sm border border-[#2DD4BF]/60 bg-[#061826]">
                        {[4, 3, 2, 1, 0].map((idx) => {
                            const heroId = redPicks[idx];
                            const hero = heroId ? heroMap.get(Number(heroId)) : null;
                            const isTarget =
                                activeTarget &&
                                activeTarget.team === 'red' &&
                                (activeTarget.type === 'pick' || activeTarget.slot_type === 'pick') &&
                                Number(activeTarget.index ?? activeTarget.slot_index) === idx;

                            return (
                                <PickCard
                                    key={`red-pick-${idx}`}
                                    team="red"
                                    hero={hero}
                                    artworkUrl={resolveArtwork(heroId)}
                                    eventStat={
                                        heroId ? eventStats[String(heroId)] || eventStats[heroId] || null : null
                                    }
                                    isTarget={isTarget}
                                    index={idx}
                                    playerName={redPlayers[idx]}
                                />
                            );
                        })}
                    </div>
                </div>
            </div>
        </div>
    );
}
