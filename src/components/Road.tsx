const STEP = 34;
const WIDTH = 28;

/** The road through the story, with a light for each chapter. Lights stay on once Nur has passed. */
export function Road({ chapters, current }: { chapters: { id: string; name: string }[]; current: string }) {
  const at = chapters.map((_, i) => ({ x: WIDTH / 2 + Math.sin(i * 1.85 + 0.4) * 7, y: STEP / 2 + i * STEP }));
  const path = at.slice(1).reduce((d, p, i) => `${d}C${at[i].x} ${at[i].y + STEP / 2} ${p.x} ${p.y - STEP / 2} ${p.x} ${p.y}`, `M${at[0].x} ${at[0].y}`);
  const index = chapters.findIndex(({ id }) => id === current);
  return (
    <nav className="road" aria-label="Chapters">
      <svg width={WIDTH} height={chapters.length * STEP} aria-hidden="true">
        <path d={path} className="way" />
        <path d={path} className="walked" pathLength={1} />
      </svg>
      <ol>
        {chapters.map(({ id, name }, i) => (
          <li key={id}>
            <a href={`#${id}`} data-walk={id} aria-current={id === current ? "step" : undefined} data-passed={i <= index || undefined} style={{ paddingLeft: at[i].x - 7 }}>
              <span className="light" />
              <span className="label">{name}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
