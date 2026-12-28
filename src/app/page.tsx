import type { CSSProperties, ReactNode } from "react";
import { Stage } from "@/components/Stage";
import { Still } from "@/components/Still";
import { companies, links, person, tools, words, works, type Link } from "@/content/story";
import { planFor, type Beat } from "@/world/plan";

const plan = planFor(companies, works);

/** The words of one chapter, over the part of the page that is scrolled while they are on screen. */
function Chapter({ beat, heading, children, title }: { beat: Beat; heading: string; children: ReactNode; title?: boolean }) {
  const last = beat.kind === "end";
  const Heading = title ? "h1" : "h2";
  return (
    <section
      className={`chapter ${beat.kind}`}
      data-chapter={beat.id}
      data-words={beat.side === -1 ? "right" : "left"}
      aria-labelledby={`${beat.id}-heading`}
      style={{ "--span": beat.end - beat.start + (last ? 1 : beat.travel), "--rest": (beat.end - beat.start) * beat.rest } as CSSProperties}
    >
      <div className="stage">
        <Still chapter={beat.id} kind={beat.kind} first={title} />
        <div className="words">
          <Heading id={`${beat.id}-heading`} className={title ? "unseen" : "lit"}>{heading}</Heading>
          {children}
        </div>
      </div>
      <span id={beat.id} className="stop" />
    </section>
  );
}

const Links = ({ list }: { list: Link[] }) => (
  <ul className="links">
    {list.map(({ label, href }) => (
      <li key={href}><a href={href} target="_blank" rel="noreferrer">{label}</a></li>
    ))}
  </ul>
);

export default function Page() {
  const beat = (id: string) => plan.beats.find((b) => b.id === id)!;
  const names: Record<string, string> = {
    title: person.name, name: words.name.heading, light: words.light.heading, tools: words.tools.heading, contact: words.contact.heading,
    ...Object.fromEntries([...companies, ...works].map(({ id, name }) => [id, name])),
  };
  const next = plan.beats[1].id;

  return (
    <Stage
      plan={plan}
      name={person.name.toUpperCase()}
      chapters={plan.beats.map(({ id }) => ({ id, name: names[id] }))}
      fires={[{ mark: person.name[0], cloth: "#b3261f", ink: "#f6d28a" }, ...companies.map(({ mark, cloth, ink, sight }) => ({ mark, cloth, ink, sight }))]}
      works={works.map(({ id, tint }) => ({ id, tint }))}
      stars={tools.length}
    >
      <main>
        <Chapter beat={beat("title")} heading={person.name} title>
          <p className="lit line">{words.title.line}</p>
          <div className="start">
            <button type="button" className="play" data-play>{words.title.play}</button>
            <a href={`#${next}`} data-walk={next}>{words.title.hint}</a>
          </div>
        </Chapter>

        <Chapter beat={beat("name")} heading={words.name.heading}>
          <p className="lit">{words.name.text}</p>
        </Chapter>

        <Chapter beat={beat("light")} heading={words.light.heading}>
          <p className="lit">{words.light.text}</p>
        </Chapter>

        {companies.map((company) => (
          <Chapter key={company.id} beat={beat(company.id)} heading={company.name}>
            <p className="lit role">{company.role}, <span>{company.years}</span></p>
            <p className="lit">{company.text}</p>
            {company.link && <Links list={[company.link]} />}
          </Chapter>
        ))}

        {works.map((work) => (
          <Chapter key={work.id} beat={beat(work.id)} heading={work.name}>
            <p className="lit">{work.text}</p>
            {work.facts.map((fact) => <p key={fact} className="lit fact">{fact}</p>)}
            <Links list={work.links} />
          </Chapter>
        ))}

        <Chapter beat={beat("tools")} heading={words.tools.heading}>
          <p className="lit">{words.tools.text}</p>
          <ul className="stars">{tools.map((tool) => <li key={tool} data-star>{tool}</li>)}</ul>
        </Chapter>

        <Chapter beat={beat("contact")} heading={words.contact.heading}>
          <p className="lit">{words.contact.text}</p>
          <Links list={links} />
          <a className="again" href="#title" data-walk="title">{words.contact.again}</a>
        </Chapter>
      </main>
    </Stage>
  );
}
