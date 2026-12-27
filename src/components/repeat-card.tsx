import { addDays, formatDate, type DateKey } from "../lib/dates.ts";
import type { RepeatOffer, RepeatOption } from "../lib/training/repeat.ts";
import { acceptMiss, acceptRepeat, undoRepeat } from "../server/training-actions.ts";
import type { Shift } from "../server/training.ts";
import { TapButton } from "./day-controls.tsx";

const day = (date: DateKey) => formatDate(date, "long").replace(/ \d{4}$/, "");

/** What a missed week could do to the plan, before I choose anything. */
export function RepeatCard({ offer }: { offer: RepeatOffer }) {
  const { missed, source, startDate, clashes, options, isLengthened } = offer;
  const isSame = missed.id === source.id;
  return (
    <section className="repeat" id="repeat" aria-labelledby="repeat-title">
      <h2 id="repeat-title">You didn&apos;t run last week</h2>
      <p>
        That&apos;s fine, and there&apos;s nothing to catch up on.{" "}
        {isSame
          ? `Do that week again, from ${day(startDate)}.`
          : `Repeat week ${source.number}, “${source.focus}”, the last one you finished, from ${day(startDate)}.`}
        {isLengthened && " Its 4 km runs become 5 km, the shortest run from January on."}
      </p>
      {clashes.length > 0 && (
        <p className="notice">
          {clashes.map((one) => `${one.title} is fixed on ${day(one.date)}`).join(", and ")}. Moving
          the other weeks back clashes with that, so choose what to do.
        </p>
      )}
      {options.map((option) => (
        <Option key={option.id} option={option} offer={offer} />
      ))}
      <TapButton action={acceptMiss} values={{ id: missed.id, accepted: "true" }} className="quiet">
        Leave the plan as it is
      </TapButton>
    </section>
  );
}

function Option({ option, offer }: { option: RepeatOption; offer: RepeatOffer }) {
  const isMove = option.id === "move";
  const moved = option.milestones.filter((one) => one.from !== one.to);
  const kept = option.milestones.filter((one) => one.from === one.to);
  return (
    <article className="session">
      <h3>{isMove ? "Move the later weeks back 7 days" : "Keep every later date"}</h3>
      {!isMove && (
        <p>
          The repeat takes the place of this week&apos;s plan. The jump to the week after it is
          bigger.
        </p>
      )}
      {moved.length > 0 && (
        <ul className="date-changes">
          {moved.map((one) => (
            <li key={one.label}>
              <strong>{one.label}</strong>
              <span>
                {formatDate(one.from)} → {one.to ? <b>{formatDate(one.to)}</b> : <b>dropped</b>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {kept.length > 0 && (
        <p className="muted">
          Stays: {kept.map((one) => `${one.label}, ${formatDate(one.from)}`).join("; ")}.
        </p>
      )}
      {option.leftOut.length > 0 && (
        <details>
          <summary>
            {option.leftOut.length} {option.leftOut.length === 1 ? "session is" : "sessions are"}{" "}
            left out
          </summary>
          <ul>
            {option.leftOut.map((one) => (
              <li key={`${one.date} ${one.title}`}>
                {formatDate(one.date)}: {one.title}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="meal-buttons">
        <TapButton
          action={acceptRepeat}
          values={{ missed: offer.missed.id, option: option.id }}
          className={isMove ? "ate" : "secondary"}
        >
          {isMove ? "Repeat and move back" : "Repeat and keep dates"}
        </TapButton>
      </div>
    </article>
  );
}

export function ShiftNote({ shift }: { shift: Shift }) {
  const start = formatDate(shift.startDate);
  return (
    <div className="notice row">
      <p>
        {shift.option === "move"
          ? `A repeated week was added on ${start}. Later weeks moved back 7 days.`
          : `The week from ${start} to ${formatDate(addDays(shift.startDate, 6))} was replaced by a repeat.`}
      </p>
      <TapButton action={undoRepeat} values={{ id: shift.id }}>
        Undo
      </TapButton>
    </div>
  );
}
