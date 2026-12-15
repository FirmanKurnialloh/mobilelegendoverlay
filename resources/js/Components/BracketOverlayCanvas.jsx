import LogoImage from './LogoImage';
import TeamCrestBadge from './TeamCrestBadge';

function BracketSlot({ slot, side, compact = false }) {
    const team = slot.team;
    const hasResult = slot.score !== null;

    if (slot.is_bye) {
        return (
            <div
                className={`flex flex-1 items-center justify-center bg-[#040B18]/70 font-bold uppercase tracking-widest text-[#475569] ${
                    compact ? 'text-[clamp(6px,0.52cqw,10px)]' : 'text-[clamp(7px,0.6cqw,11px)]'
                }`}
            >
                BYE
            </div>
        );
    }

    return (
        <div
            className={`flex min-h-0 flex-1 items-center ${
                compact ? 'gap-[0.3cqw] px-[0.38cqw]' : 'gap-[0.4cqw] px-[0.5cqw]'
            } ${slot.is_winner ? 'bg-[#FBBF24]/15' : 'bg-[#0A2236]/85'}`}
        >
            {team ? (
                <>
                    <TeamCrestBadge
                        src={team.logo_url}
                        teamName={team.name}
                        teamTag={team.tag}
                        side={side}
                        className={
                            compact
                                ? 'h-[1.2cqw] w-[1.2cqw] min-h-[12px] min-w-[12px] shrink-0'
                                : 'h-[1.5cqw] w-[1.5cqw] min-h-[14px] min-w-[14px] shrink-0'
                        }
                        textClassName={compact ? 'text-[clamp(6px,0.52cqw,10px)]' : 'text-[clamp(7px,0.6cqw,11px)]'}
                    />
                    <span
                        className={`min-w-0 flex-1 truncate font-extrabold ${
                            compact ? 'text-[clamp(7px,0.72cqw,14px)]' : 'text-[clamp(8px,0.85cqw,16px)]'
                        } ${slot.is_winner ? 'text-[#FDE68A]' : hasResult ? 'text-[#94A3B8]' : 'text-[#E2E8F0]'}`}
                    >
                        {team.name}
                    </span>
                </>
            ) : (
                <span
                    className={`flex-1 font-bold uppercase tracking-widest text-[#475569] ${
                        compact ? 'text-[clamp(6px,0.55cqw,10px)]' : 'text-[clamp(7px,0.65cqw,12px)]'
                    }`}
                >
                    TBD
                </span>
            )}
            <span
                className={`tabular shrink-0 text-center font-black ${
                    compact
                        ? 'w-[1.2cqw] text-[clamp(8px,0.78cqw,14px)]'
                        : 'w-[1.6cqw] text-[clamp(9px,0.95cqw,18px)]'
                } ${slot.is_winner ? 'text-[#FBBF24]' : 'text-[#94A3B8]'}`}
            >
                {hasResult ? slot.score : ''}
            </span>
        </div>
    );
}

function BracketNode({ node, isFirstRound, isLastRound, compact = false }) {
    const isLive = Boolean(node.match?.is_live);
    const isPairTop = node.position % 2 === 0;

    return (
        <div className={`relative flex min-h-0 flex-1 items-center ${compact ? 'py-[0.2cqw]' : 'py-[0.3cqw]'}`}>
            <div
                className={`relative flex w-full flex-col gap-px overflow-hidden rounded border ${
                    compact ? 'h-[min(100%,3.7cqw)] min-h-[24px]' : 'h-[min(100%,4.6cqw)] min-h-[28px]'
                } ${
                    isLive ? 'border-[#FBBF24]/80 shadow-[0_0_14px_rgba(251,191,36,0.3)]' : 'border-[#2DD4BF]/35'
                } bg-[#2DD4BF]/20`}
            >
                <BracketSlot slot={node.slots[0]} side="blue" compact={compact} />
                <BracketSlot slot={node.slots[1]} side="red" compact={compact} />
            </div>

            {!isFirstRound && (
                <span
                    aria-hidden="true"
                    className={`absolute top-1/2 border-t border-[#2DD4BF]/45 ${
                        compact ? '-left-[0.65cqw] w-[0.65cqw]' : '-left-[1.2cqw] w-[1.2cqw]'
                    }`}
                />
            )}
            {!isLastRound && (
                <>
                    <span
                        aria-hidden="true"
                        className={`absolute top-1/2 border-t border-[#2DD4BF]/45 ${
                            compact ? '-right-[0.65cqw] w-[0.65cqw]' : '-right-[1.2cqw] w-[1.2cqw]'
                        }`}
                    />
                    <span
                        aria-hidden="true"
                        className={`absolute border-r border-[#2DD4BF]/45 ${
                            compact ? '-right-[0.65cqw]' : '-right-[1.2cqw]'
                        } ${isPairTop ? 'bottom-0 top-1/2' : 'bottom-1/2 top-0'}`}
                    />
                </>
            )}
        </div>
    );
}

export function TournamentBracketView({ bracket, compact = false }) {
    const rounds = Array.isArray(bracket?.rounds) ? bracket.rounds : [];
    const champion = bracket?.champion || null;

    if (rounds.length === 0) {
        return (
            <div
                className={`flex flex-1 items-center justify-center px-4 text-center font-bold uppercase tracking-widest text-[#94A3B8] ${
                    compact ? 'text-[clamp(10px,0.95cqw,18px)]' : 'text-[clamp(12px,1.3cqw,24px)]'
                }`}
            >
                Bagan belum tersedia - buat atau import jadwal match pada event
            </div>
        );
    }

    return (
        <div className={`flex min-h-0 w-full flex-1 ${compact ? 'gap-[1.3cqw]' : 'gap-[2.4cqw]'}`}>
            {rounds.map((round, roundIndex) => (
                <div key={round.name} className="flex min-w-0 flex-1 flex-col">
                    <div
                        className={`text-center font-black uppercase tracking-[0.18em] text-[#5EEAD4] ${
                            compact ? 'mb-[0.35cqw] text-[clamp(7px,0.66cqw,12px)]' : 'mb-[0.5cqw] text-[clamp(8px,0.78cqw,14px)]'
                        }`}
                    >
                        {round.name}
                    </div>
                    <div className="flex min-h-0 flex-1 flex-col">
                        {round.nodes.map((node) => (
                            <BracketNode
                                key={`${node.round}-${node.position}`}
                                node={node}
                                isFirstRound={roundIndex === 0}
                                isLastRound={roundIndex === rounds.length - 1}
                                compact={compact}
                            />
                        ))}
                    </div>
                </div>
            ))}

            <div
                className={`flex shrink-0 flex-col items-center justify-center rounded-lg border border-[#FBBF24]/50 bg-[#0A2236]/80 text-center ${
                    compact ? 'w-[8.8cqw] gap-[0.4cqw] p-[0.6cqw]' : 'w-[14cqw] gap-[0.6cqw] p-[1cqw]'
                }`}
            >
                <span
                    className={`font-black uppercase tracking-[0.18em] text-[#FBBF24] ${
                        compact ? 'text-[clamp(7px,0.62cqw,11px)]' : 'text-[clamp(8px,0.78cqw,14px)]'
                    }`}
                >
                    CHAMPION
                </span>
                {champion ? (
                    <>
                        <TeamCrestBadge
                            src={champion.logo_url}
                            teamName={champion.name}
                            teamTag={champion.tag}
                            side="blue"
                            className={
                                compact
                                    ? 'h-[3.2cqw] w-[3.2cqw] min-h-[28px] min-w-[28px]'
                                    : 'h-[5cqw] w-[5cqw] min-h-[40px] min-w-[40px]'
                            }
                            textClassName={compact ? 'text-[clamp(10px,1.1cqw,20px)]' : 'text-[clamp(14px,1.6cqw,30px)]'}
                        />
                        <span
                            className={`w-full truncate font-black uppercase leading-tight text-[#FDE68A] ${
                                compact ? 'text-[clamp(8px,0.82cqw,15px)]' : 'text-[clamp(11px,1.2cqw,22px)]'
                            }`}
                        >
                            {champion.name}
                        </span>
                    </>
                ) : (
                    <span
                        className={`font-black text-[#475569] ${
                            compact ? 'text-[clamp(14px,1.7cqw,32px)]' : 'text-[clamp(18px,2.4cqw,44px)]'
                        }`}
                    >
                        ?
                    </span>
                )}
            </div>
        </div>
    );
}

export default function BracketOverlayCanvas({ match, backdrop = 'studio', transparent = false }) {
    const logos = match.logos || {};

    const canvasBgStyle = transparent
        ? { backgroundColor: 'transparent' }
        : backdrop === 'chroma'
          ? { backgroundColor: 'var(--chroma)' }
          : backdrop === 'arena'
            ? { backgroundColor: 'var(--arena-bg)' }
            : { backgroundColor: '#040B18' };

    return (
        <div
            className="relative flex aspect-video w-full min-w-[780px] flex-col overflow-hidden px-[2.8cqw] py-[2cqw] text-[#F8FAFC] [container-type:inline-size]"
            style={canvasBgStyle}
        >
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                    background:
                        'radial-gradient(ellipse at 25% 30%, rgba(37, 99, 235, 0.25) 0%, transparent 55%), radial-gradient(ellipse at 78% 70%, rgba(220, 38, 38, 0.22) 0%, transparent 55%), linear-gradient(135deg, #040B18 0%, #071932 50%, #040D18 100%)',
                }}
            />

            <div className="anim-analysis-slide-down relative z-10 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
                <span className="inline-flex w-fit items-center gap-2 rounded-full border border-[#5EEAD4]/50 bg-[#061826]/85 px-[0.9cqw] py-[0.25cqw] text-[clamp(9px,0.78cqw,14px)] font-extrabold uppercase tracking-[0.18em] text-[#5EEAD4]">
                    <span className="h-[0.55cqw] w-[0.55cqw] animate-pulse rounded-full bg-[#5EEAD4]" />
                    TOURNAMENT BRACKET
                </span>

                <div className="flex flex-col items-center text-center">
                    {logos.event ? (
                        <LogoImage
                            src={logos.event}
                            alt={match.tournament_name}
                            className="anim-event-logo h-[5.2cqw] w-auto max-w-[20cqw] min-h-[44px]"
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

            <div className="relative z-10 mt-[1.4cqw] flex min-h-0 flex-1">
                <TournamentBracketView bracket={match.bracket} />
            </div>
        </div>
    );
}
