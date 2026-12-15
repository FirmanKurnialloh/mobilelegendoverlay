import { useEffect, useState } from 'react';
import { TournamentBracketView } from './BracketOverlayCanvas';
import LogoImage from './LogoImage';
import TeamCrestBadge from './TeamCrestBadge';

function computeLoopSnapshot(periodMs) {
    const now = Date.now();
    const slot = Math.floor(now / periodMs);
    const offsetMs = now % periodMs;

    return {
        panel: slot % 2 === 0 ? 'bracket' : 'match',
        slot,
        offsetMs,
        remainingMs: periodMs - offsetMs,
    };
}

export default function StandbyOverlayCanvas({
    match,
    backdrop = 'studio',
    transparent = false,
}) {
    const logos = match.logos || {};
    const bracketRounds = Array.isArray(match.bracket?.rounds) ? match.bracket.rounds : [];
    const hasBracket = bracketRounds.length > 0;
    const standbyView = match.draft_state?.standby_view || 'loop';
    const standbyLoopSeconds = Math.max(3, Math.min(120, Number(match.draft_state?.standby_loop_seconds ?? 10)));
    const isLooping = standbyView === 'loop' && hasBracket;
    const periodMs = standbyLoopSeconds * 1000;

    const [loopState, setLoopState] = useState(() => computeLoopSnapshot(periodMs));

    useEffect(() => {
        if (!isLooping) {
            return undefined;
        }

        let timerId = null;

        const syncAndSchedule = (isInitial) => {
            const snap = computeLoopSnapshot(periodMs);
            setLoopState(isInitial ? snap : { ...snap, offsetMs: 0 });
            timerId = setTimeout(() => syncAndSchedule(false), snap.remainingMs + 25);
        };

        syncAndSchedule(true);

        return () => {
            if (timerId) {
                clearTimeout(timerId);
            }
        };
    }, [isLooping, periodMs]);

    const activeLeftPanel =
        standbyView === 'bracket'
            ? 'bracket'
            : standbyView === 'match'
              ? 'match'
              : hasBracket
                ? loopState.panel
                : 'match';

    const schedule =
        Array.isArray(match.event_schedule) && match.event_schedule.length > 0
            ? match.event_schedule
            : [
                  {
                      id: match.id,
                      label: match.label || 'Live Match',
                      series_format: match.series_format,
                      game_number: match.game_number,
                      status: match.status,
                      is_active: true,
                      is_finished: Boolean(match.is_series_finished),
                      blue_team_name: match.blue_team_name,
                      red_team_name: match.red_team_name,
                      blue_tag: match.blue_tag,
                      red_tag: match.red_tag,
                      blue_logo_url: logos.blue,
                      red_logo_url: logos.red,
                      blue_series_score: match.blue_series_score,
                      red_series_score: match.red_series_score,
                  },
              ];

    const shouldLoop = schedule.length > 4;
    const scheduleRows = shouldLoop ? [...schedule, ...schedule] : schedule;

    const canvasBgStyle = transparent
        ? { backgroundColor: 'transparent' }
        : backdrop === 'chroma'
          ? { backgroundColor: 'var(--chroma)' }
          : backdrop === 'arena'
            ? { backgroundColor: 'var(--arena-bg)' }
            : { backgroundColor: '#040B18' };

    return (
        <div
            className="relative flex aspect-video w-full min-w-[780px] flex-col justify-between overflow-hidden px-[2.8cqw] py-[2cqw] text-[#F8FAFC] [container-type:inline-size]"
            style={canvasBgStyle}
        >
            {/* Atmospheric Broadcast Backdrop */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden"
                style={{
                    background:
                        'radial-gradient(ellipse at 25% 30%, rgba(37, 99, 235, 0.25) 0%, transparent 55%), radial-gradient(ellipse at 78% 70%, rgba(220, 38, 38, 0.22) 0%, transparent 55%), linear-gradient(135deg, #040B18 0%, #071932 50%, #040D18 100%)',
                }}
            >
                <div className="anim-cloud-cw absolute left-1/2 top-1/2 aspect-square w-[170%]">
                    <div
                        className="absolute left-[15%] top-[10%] h-[50%] w-[50%] rounded-full opacity-35 blur-3xl"
                        style={{
                            background: 'radial-gradient(circle, rgba(56, 189, 248, 0.45) 0%, transparent 70%)',
                        }}
                    />
                    <div
                        className="absolute bottom-[12%] right-[12%] h-[48%] w-[48%] rounded-full opacity-35 blur-3xl"
                        style={{
                            background: 'radial-gradient(circle, rgba(94, 234, 212, 0.35) 0%, transparent 70%)',
                        }}
                    />
                </div>
            </div>

            {/* Top Header with Centered Event Logo */}
            <div className="anim-analysis-slide-down relative z-10 grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-4">
                <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-2 rounded-full border border-[#5EEAD4]/50 bg-[#061826]/85 px-[0.9cqw] py-[0.25cqw] text-[clamp(9px,0.78cqw,14px)] font-extrabold uppercase tracking-[0.18em] text-[#5EEAD4]">
                        <span className="h-[0.55cqw] w-[0.55cqw] animate-pulse rounded-full bg-[#5EEAD4]" />
                        PRE-MATCH SCHEDULE
                    </span>
                </div>

                <div className="flex flex-col items-center text-center">
                    {logos.event ? (
                        <LogoImage
                            src={logos.event}
                            alt={match.tournament_name}
                            className="anim-event-logo h-[5.6cqw] w-auto max-w-[22cqw] min-h-[46px]"
                            imgClassName="h-full w-auto max-w-full object-contain"
                        />
                    ) : (
                        <div className="text-[clamp(16px,1.8cqw,34px)] font-black uppercase tracking-wider text-[#5EEAD4]">
                            {match.tournament_name}
                        </div>
                    )}
                </div>

                <div className="flex justify-end">
                    <LogoImage
                        src={logos.sponsor}
                        alt="Official Partner"
                        className="h-[3cqw] w-auto max-w-[14cqw] min-h-[26px]"
                        imgClassName="h-full w-auto max-w-full object-contain"
                        placeholderClassName="hidden"
                    />
                </div>
            </div>

            {/* Main Content: Left Bracket / Active Match Spotlight + Right Event Schedule */}
            <div className="relative z-10 my-[1.2cqw] grid min-h-0 flex-1 grid-cols-[1.22fr_0.78fr] items-stretch gap-[1.6cqw]">
                {/* Left: Tournament Bracket & Active Match Spotlight (with optional auto-loop) */}
                <div className="anim-analysis-slide-left relative flex min-h-0 flex-col justify-between overflow-hidden rounded-lg border border-[#2DD4BF]/45 bg-[#061826]/90 p-[1.5cqw] shadow-2xl">
                    {isLooping && (
                        <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[2.5px] bg-white/10"
                        >
                            <div
                                key={`loop-bar-${loopState.slot}-${standbyLoopSeconds}`}
                                className="anim-standby-loop-bar h-full w-full bg-gradient-to-r from-[#2DD4BF] via-[#5EEAD4] to-[#FBBF24]"
                                style={{
                                    '--standby-loop-duration': `${standbyLoopSeconds}s`,
                                    animationDelay: `-${loopState.offsetMs}ms`,
                                }}
                            />
                        </div>
                    )}

                    <div
                        aria-hidden="true"
                        className="anim-pick-ambient-sheen pointer-events-none absolute inset-y-0 left-0 z-0 w-[45%]"
                        style={{
                            background:
                                'linear-gradient(90deg, transparent 0%, rgba(94, 234, 212, 0.12) 50%, transparent 100%)',
                        }}
                    />

                    {activeLeftPanel === 'bracket' ? (
                        <div
                            key="standby-left-bracket"
                            className="anim-standby-panel-swap relative z-10 flex min-h-0 flex-1 flex-col"
                        >
                            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 pb-[0.55cqw]">
                                <span className="inline-flex items-center gap-1.5 rounded bg-[#2DD4BF]/15 px-2.5 py-1 text-[clamp(9px,0.78cqw,14px)] font-black uppercase tracking-widest text-[#5EEAD4] ring-1 ring-[#2DD4BF]/45">
                                    <span className="h-2 w-2 animate-pulse rounded-full bg-[#5EEAD4]" />
                                    BAGAN TURNAMEN
                                </span>

                                <div className="flex items-center gap-2">
                                    {isLooping && (
                                        <div className="flex items-center gap-1 rounded-full border border-white/15 bg-[#040B18]/80 px-2 py-0.5 text-[clamp(7px,0.62cqw,11px)] font-extrabold uppercase tracking-wider">
                                            <span className="text-[#5EEAD4]">● BAGAN</span>
                                            <span className="text-white/25">/</span>
                                            <span className="text-[#64748B]">MATCH</span>
                                        </div>
                                    )}
                                    {hasBracket && (
                                        <span className="text-[clamp(9px,0.75cqw,13px)] font-bold uppercase tracking-wider text-[#94A3B8]">
                                            {bracketRounds.length} BABAK
                                        </span>
                                    )}
                                </div>
                            </div>

                            <div className="mt-[0.8cqw] flex min-h-0 flex-1">
                                <TournamentBracketView bracket={match.bracket} compact />
                            </div>
                        </div>
                    ) : (
                        <div
                            key="standby-left-match"
                            className="anim-standby-panel-swap relative z-10 flex min-h-0 flex-1 flex-col justify-between"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 rounded bg-[#EF4444]/20 px-2.5 py-1 text-[clamp(9px,0.78cqw,14px)] font-black uppercase tracking-widest text-[#FCA5A5] ring-1 ring-[#EF4444]/50">
                                    <span className="h-2 w-2 animate-ping rounded-full bg-[#EF4444]" />
                                    {match.is_series_finished ? 'HASIL AKHIR MATCH' : 'PERTANDINGAN AKAN DATANG'}
                                </span>

                                <div className="flex items-center gap-2">
                                    {isLooping && (
                                        <div className="flex items-center gap-1 rounded-full border border-white/15 bg-[#040B18]/80 px-2 py-0.5 text-[clamp(7px,0.62cqw,11px)] font-extrabold uppercase tracking-wider">
                                            <span className="text-[#64748B]">BAGAN</span>
                                            <span className="text-white/25">/</span>
                                            <span className="text-[#FBBF24]">● MATCH</span>
                                        </div>
                                    )}
                                    <span className="text-[clamp(10px,0.85cqw,16px)] font-extrabold uppercase tracking-wider text-[#5EEAD4]">
                                        {match.label || 'LIVE MATCH'} • {match.series_format} • GAME {match.game_number}
                                    </span>
                                </div>
                            </div>

                            <div className="my-auto grid grid-cols-[1fr_auto_1fr] items-center gap-[1.2cqw] py-[1.4cqw] text-center">
                                <div className="flex flex-col items-center gap-[0.6cqw]">
                                    <TeamCrestBadge
                                        src={logos.blue}
                                        teamName={match.blue_team_name}
                                        teamTag={match.blue_tag}
                                        side="blue"
                                        className="h-[6.4cqw] w-[6.4cqw] min-h-[56px] min-w-[56px] rounded-lg p-1.5"
                                        textClassName="text-[clamp(20px,2.2cqw,40px)]"
                                    />
                                    <div className="text-[clamp(14px,1.5cqw,28px)] font-black uppercase leading-tight text-[#93C5FD]">
                                        {match.blue_team_name}
                                    </div>
                                </div>

                                <div className="flex flex-col items-center">
                                    <div className="tabular flex items-center gap-[0.7cqw] rounded-lg border border-[#2DD4BF]/40 bg-[#0A2236] px-[1.4cqw] py-[0.55cqw] shadow-lg">
                                        <span className="text-[clamp(24px,3cqw,56px)] font-black leading-none text-[#60A5FA]">
                                            {match.blue_series_score}
                                        </span>
                                        <span className="text-[clamp(14px,1.6cqw,30px)] font-bold text-[#64748B]">:</span>
                                        <span className="text-[clamp(24px,3cqw,56px)] font-black leading-none text-[#F87171]">
                                            {match.red_series_score}
                                        </span>
                                    </div>
                                    <span className="mt-[0.45cqw] text-[clamp(9px,0.75cqw,13px)] font-bold uppercase tracking-[0.2em] text-[#FBBF24]">
                                        SKOR SEMENTARA
                                    </span>
                                </div>

                                <div className="flex flex-col items-center gap-[0.6cqw]">
                                    <TeamCrestBadge
                                        src={logos.red}
                                        teamName={match.red_team_name}
                                        teamTag={match.red_tag}
                                        side="red"
                                        className="h-[6.4cqw] w-[6.4cqw] min-h-[56px] min-w-[56px] rounded-lg p-1.5"
                                        textClassName="text-[clamp(20px,2.2cqw,40px)]"
                                    />
                                    <div className="text-[clamp(14px,1.5cqw,28px)] font-black uppercase leading-tight text-[#FCA5A5]">
                                        {match.red_team_name}
                                    </div>
                                </div>
                            </div>

                            <div className="border-t border-white/10 pt-[0.65cqw] text-center text-[clamp(10px,0.85cqw,16px)] font-bold uppercase tracking-[0.18em] text-[#CBD5E1]">
                                {match.is_series_finished
                                    ? 'PERTANDINGAN TELAH SELESAI'
                                    : 'DRAFT PICK AKAN SEGERA DIMULAI'}
                            </div>
                        </div>
                    )}
                </div>

                {/* Right: Match Schedule & Interim Results */}
                <div className="anim-analysis-slide-right flex min-h-0 flex-col gap-[0.65cqw] rounded-lg border border-[#2DD4BF]/35 bg-[#061826]/90 p-[1.4cqw] shadow-2xl">
                    <div className="flex shrink-0 items-center justify-between border-b border-white/10 pb-[0.5cqw]">
                        <span className="text-[clamp(11px,1cqw,19px)] font-black uppercase tracking-wider text-[#5EEAD4]">
                            JADWAL &amp; HASIL SEMENTARA
                        </span>
                        <span className="text-[clamp(9px,0.75cqw,13px)] font-bold uppercase text-[#94A3B8]">
                            {schedule.length} MATCH
                        </span>
                    </div>

                    <div
                        className="min-h-0 flex-1 overflow-hidden"
                        style={
                            shouldLoop
                                ? {
                                      maskImage:
                                          'linear-gradient(to bottom, transparent 0, #000 4%, #000 96%, transparent 100%)',
                                  }
                                : undefined
                        }
                    >
                        <div
                            className={`flex flex-col ${shouldLoop ? 'anim-schedule-loop' : 'gap-[0.55cqw]'}`}
                            style={shouldLoop ? { '--schedule-loop-duration': `${schedule.length * 3.5}s` } : undefined}
                        >
                            {scheduleRows.map((item, idx) => {
                                const isLive = Boolean(item.is_active) && !item.is_finished;
                                const isDone = Boolean(item.is_finished) || item.status === 'finished';

                                return (
                                    <div
                                        key={`sched-${item.id}-${idx}`}
                                        style={shouldLoop ? undefined : { animationDelay: `${120 + idx * 75}ms` }}
                                        className={`${shouldLoop ? 'mb-[0.55cqw]' : 'anim-analysis-metric-row'} flex flex-col gap-[0.3cqw] rounded border px-[0.8cqw] py-[0.5cqw] ${
                                            isLive
                                                ? 'border-[#FBBF24]/75 bg-[#FBBF24]/10 shadow-[0_0_16px_rgba(251,191,36,0.18)]'
                                                : 'border-white/10 bg-[#0A2236]/75'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2 text-[clamp(8px,0.65cqw,12px)] font-extrabold uppercase tracking-wider">
                                            <span className="truncate text-[#94A3B8]">
                                                {item.label} • {item.series_format}
                                            </span>
                                            <span
                                                className={`shrink-0 ${
                                                    isLive
                                                        ? 'text-[#FBBF24]'
                                                        : isDone
                                                          ? 'text-[#4ADE80]'
                                                          : 'text-[#38BDF8]'
                                                }`}
                                            >
                                                {isLive ? '● AKAN DATANG' : isDone ? 'SELESAI' : 'BERIKUTNYA'}
                                            </span>
                                        </div>

                                        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-[0.5cqw]">
                                            <div className="flex min-w-0 items-center gap-[0.4cqw]">
                                                <TeamCrestBadge
                                                    src={item.blue_logo_url}
                                                    teamName={item.blue_team_name}
                                                    teamTag={item.blue_tag}
                                                    side="blue"
                                                    className="h-[1.6cqw] w-[1.6cqw] min-h-[16px] min-w-[16px] shrink-0"
                                                    textClassName="text-[clamp(7px,0.65cqw,11px)]"
                                                />
                                                <span className="truncate text-[clamp(9px,0.85cqw,16px)] font-extrabold text-[#93C5FD]">
                                                    {item.blue_team_name}
                                                </span>
                                            </div>

                                            <span className="tabular rounded bg-[#040B18] px-1.5 py-[1px] text-[clamp(10px,0.92cqw,17px)] font-black text-white">
                                                {item.blue_series_score} - {item.red_series_score}
                                            </span>

                                            <div className="flex min-w-0 items-center justify-end gap-[0.4cqw]">
                                                <span className="truncate text-[clamp(9px,0.85cqw,16px)] font-extrabold text-[#FCA5A5]">
                                                    {item.red_team_name}
                                                </span>
                                                <TeamCrestBadge
                                                    src={item.red_logo_url}
                                                    teamName={item.red_team_name}
                                                    teamTag={item.red_tag}
                                                    side="red"
                                                    className="h-[1.6cqw] w-[1.6cqw] min-h-[16px] min-w-[16px] shrink-0"
                                                    textClassName="text-[clamp(7px,0.65cqw,11px)]"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            </div>

            {/* Bottom Ticker Strip */}
            <div className="anim-analysis-slide-up relative z-10 flex shrink-0 items-center justify-between border-t border-white/10 pt-[0.55cqw] text-[clamp(9px,0.75cqw,14px)] font-bold uppercase tracking-[0.15em] text-[#94A3B8]">
                <span>{match.tournament_name}</span>
                <span className="text-[#5EEAD4]">OFFICIAL TOURNAMENT BROADCAST</span>
            </div>
        </div>
    );
}
