import { formatDate, type DateKey } from "../lib/dates.ts";
import { physioText, type PainAdvice } from "../lib/training/pain.ts";
import { answerPain, skipSession } from "../server/training-actions.ts";
import type { PlanSession } from "../server/queries.ts";
import { TapButton } from "./day-controls.tsx";

export function PainCard(props: { advice: PainAdvice<PlanSession>; today: DateKey }) {
  const { advice, today } = props;
  const { since, hard } = advice;
  const physio = physioText(advice.state);
  const when = since.date === today ? "today" : `on ${formatDate(since.date)}`;
  const name = hard && `${hard.session.title} on ${formatDate(hard.session.date)}`;
  return (
    <section className="pain" aria-labelledby="leg-advice">
      <h2 id="leg-advice">
        Leg pain {since.pain} out of 10 {when}
      </h2>
      {physio && <p className="strong">{physio}</p>}
      {hard?.status === "ask" && (
        <>
          <p>
            Skip your next hard session: <strong>{name}</strong>. Rest or walk that day instead.
          </p>
          <div className="meal-buttons">
            <TapButton
              action={answerPain}
              values={{ id: hard.session.id, skip: "true" }}
              className="ate"
            >
              Skip it
            </TapButton>
            <TapButton
              action={answerPain}
              values={{ id: hard.session.id, skip: "false" }}
              className="secondary"
            >
              Keep it
            </TapButton>
          </div>
        </>
      )}
      {hard?.status === "skipped" && (
        <div className="row">
          <p>Skipped: {name}. Rest or walk that day.</p>
          <TapButton action={skipSession} values={{ id: hard.session.id, skipped: "false" }}>
            Undo
          </TapButton>
        </div>
      )}
      {hard?.status === "kept" && (
        <div className="row">
          <p>You&apos;re keeping {name}. Stop if your leg hurts.</p>
          <TapButton action={answerPain} values={{ id: hard.session.id, skip: "true" }}>
            Skip it
          </TapButton>
        </div>
      )}
    </section>
  );
}
