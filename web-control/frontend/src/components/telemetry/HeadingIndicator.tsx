interface Props {
  degrees: number | null;
  estimated?: boolean;
}

export function HeadingIndicator({ degrees, estimated = false }: Props) {
  return (
    <svg
      className={`heading-dial${estimated ? ' heading-dial--estimated' : ''}`}
      viewBox="0 0 64 64"
      aria-hidden="true"
    >
      <circle className="heading-dial__ring" cx="32" cy="32" r="27" />
      {Array.from({ length: 12 }, (_, index) => (
        <line
          key={index}
          className={`heading-dial__tick${index % 3 === 0 ? ' heading-dial__tick--major' : ''}`}
          x1="32"
          y1="5"
          x2="32"
          y2={index % 3 === 0 ? 9 : 7.5}
          transform={`rotate(${index * 30} 32 32)`}
        />
      ))}
      {degrees !== null && (
        <g className="heading-dial__robot" transform={`rotate(${-degrees} 32 32)`}>
          <line className="heading-dial__wheel" x1="25" y1="21" x2="34" y2="21" />
          <line className="heading-dial__wheel" x1="25" y1="43" x2="34" y2="43" />
          <rect className="heading-dial__body" x="20" y="24.5" width="24" height="15" rx="4" />
          <path className="heading-dial__nose" d="M45 32 L37.5 26.5 V37.5 Z" />
        </g>
      )}
    </svg>
  );
}
