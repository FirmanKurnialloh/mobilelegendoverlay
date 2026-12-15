export default function TeamCrestBadge({
    src,
    teamName,
    className = 'h-[1.8cqw] w-[1.8cqw] min-h-[20px] min-w-[20px]',
    imgClassName = 'h-full w-full object-contain p-0.5',
}) {
    if (src) {
        return (
            <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded bg-[#0A2236] ${className}`}>
                <img src={src} alt={teamName || 'Team'} className={imgClassName} />
            </div>
        );
    }

    return null;
}
