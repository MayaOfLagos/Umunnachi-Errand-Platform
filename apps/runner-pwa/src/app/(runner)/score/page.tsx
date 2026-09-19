import type { Metadata } from 'next';
import { AwardIcon, InfoIcon, TrendingUpIcon } from 'lucide-react';
import { createServerClient } from '@errand/api-client/server';
import { PageHeader } from '@/components/oso/page-header';
import { HeroCard } from '@/components/oso/hero-card';
import { Card, SectionLabel } from '@/components/oso/surface';
import { ErrorState } from '@/components/oso/states';
import { Medallion } from '@/components/oso/list-card';
import { formatDate, formatNumber } from '@/lib/format';
import { isMissingRelation } from '@/lib/actions';
import { gradeLabel, readScoreState, type ScoreComponent } from '@/lib/money';
import { getRunnerContext } from '@/lib/runner';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'Your score' };

/**
 * The score, as its five components rather than as a number.
 *
 * A rider cannot act on "you are 90 out of 100". They can act on "30 of 40
 * delivered by the time you quoted", which is the same fact said in a way that
 * names the thing to change. So every component shows its own working, its
 * weight and what it earned — and the total is the consequence of the five, not
 * a verdict handed down.
 *
 * Grade is shown as the **effective** grade, which is what dispatch actually
 * ranks on: a new rider whose computed grade is bronze but who is being treated
 * as silver must see silver, or the grace is invisible and does no work at all
 * (pre-mortem 5.3).
 */
export default async function ScorePage() {
  const ctx = await getRunnerContext();
  if (!ctx?.runner) {
    return (
      <>
        <PageHeader title="Your score" />
        <ErrorState
          title="No runner account"
          message="This sign-in is not set up as a runner yet."
        />
      </>
    );
  }

  const sb = await createServerClient();
  const { data, error } = await sb.rpc('runner_score_state');
  const score = readScoreState(data);

  if (!score) {
    return (
      <>
        <PageHeader title="Your score" backHref="/account" backLabel="Account" />
        {isMissingRelation(error) ? (
          <ErrorState
            title="Not switched on yet"
            message="Your score is being worked out but the breakdown is not live on this app yet. Nothing about your trips or your money is affected."
          />
        ) : (
          <ErrorState message="Could not load your score. Refresh to try again." />
        )}
      </>
    );
  }

  const grade = gradeLabel(score.effectiveGrade);
  const next = score.nextGrade;
  const declines = score.components.find((c) => c.key === 'acceptance')?.excludedFastDeclines ?? 0;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Your score"
        backHref="/account"
        backLabel="Account"
        description="What decides how early jobs reach you."
        info={`Your score is worked out over the last ${score.thresholds.windowDays} days and decides your grade. Within the same distance, a higher grade is offered a job first — so this is earned reach, and no plan and no payment can buy it. Five things make it up, and each one shows what it is measuring. Distance always comes first: a nearer rider is always offered a job before a further one, whatever their grade.`}
      />

      <HeroCard
        label={score.enoughData ? `Score · last ${score.windowDays} days` : 'Score'}
        value={score.enoughData ? formatNumber(score.score) : '—'}
        icon={AwardIcon}
        sub={
          score.enoughData
            ? `${grade} · ${formatNumber(score.tripsInWindow)} trip${score.tripsInWindow === 1 ? '' : 's'} in the window`
            : 'Not enough trips yet to work one out'
        }
      />

      {/* The grace has to be visible or it does nothing. Four riders are in this
          state on the live database right now, and without this line every one
          of them reads their own grade as bronze while dispatch treats them as
          silver. */}
      {score.grace.applied && (
        <Card className="flex items-start gap-3">
          <Medallion icon={TrendingUpIcon} tone="go" />
          <div className="min-w-0 flex-1">
            <p className="text-ink text-[15px] font-semibold">
              You rank as {gradeLabel('silver')} while you get started
            </p>
            <p className="text-ink-2 mt-1 text-[14.5px] leading-relaxed">
              {/* Both halves, because the floor lifts only when BOTH are past:
                  `runner__grade_floor` applies while the window is open OR the
                  trip count is short. Telling a rider only about the date would
                  be a lie to whoever is short on trips. */}
              New riders are treated as Silver at dispatch
              {score.grace.byWindow && score.grace.endsAt ? (
                <> until {formatDate(score.grace.endsAt)}</>
              ) : null}
              {score.grace.byWindow && score.grace.endsAt && score.grace.byTrips ? ', and' : ''}
              {score.grace.byTrips ? (
                <>
                  {' '}
                  until you have done {formatNumber(score.grace.minTrips)} trips — you have{' '}
                  {formatNumber(score.tripsCount)}, so {formatNumber(score.grace.tripsToGo)} to go
                </>
              ) : null}
              . After that your own grade takes over.
            </p>
          </div>
        </Card>
      )}

      {score.override && (
        <Card className="flex items-start gap-3">
          <Medallion icon={InfoIcon} tone="signal" />
          <div className="min-w-0 flex-1">
            <p className="text-ink text-[15px] font-semibold">
              Errand has set your grade to {gradeLabel(score.override.grade)}
            </p>
            <p className="text-ink-2 mt-1 text-[14.5px] leading-relaxed">
              {score.override.until
                ? `This holds until ${formatDate(score.override.until)}, whatever your score says.`
                : 'This holds whatever your score says, until support changes it.'}
            </p>
          </div>
        </Card>
      )}

      <section className="flex flex-col gap-2">
        <SectionLabel>What makes it up</SectionLabel>
        <Card className="flex flex-col gap-4">
          {!score.enoughData && (
            <p className="text-ink-2 text-[14.5px] leading-relaxed">
              You have not done enough trips in the last {score.windowDays} days for these to mean
              anything yet. They start filling in as you ride.
            </p>
          )}
          {score.components.map((c) => (
            <ComponentRow key={c.key} component={c} enoughData={score.enoughData} />
          ))}
        </Card>
      </section>

      {declines > 0 && (
        <p className="text-ink-2 px-1 text-[13.5px] leading-relaxed">
          {formatNumber(declines)} quick decline{declines === 1 ? '' : 's'} with a reason did not
          count against you. Saying why, within a few seconds, is what keeps a decline off your
          record.
        </p>
      )}

      {next?.grade && (
        <section className="flex flex-col gap-2">
          <SectionLabel>Next grade</SectionLabel>
          <Card className="flex flex-col gap-2">
            <p className="text-ink text-[17px] font-semibold">{gradeLabel(next.grade)}</p>
            <p className="text-ink-2 text-[14.5px] leading-relaxed">
              {reachNextGrade(score.score, score.tripsInWindow, next, score.thresholds.windowDays)}
            </p>
            <p className="text-ink-3 text-[13.5px] leading-relaxed">
              A higher grade is offered a job first when two riders are the same distance away. It
              cannot be bought — a plan changes what you keep and how fast you are paid, never who
              gets the job.
            </p>
          </Card>
        </section>
      )}

      {score.computedAt && (
        <p className="text-ink-3 px-1 text-[13px]">
          Worked out {formatDate(score.computedAt)}, and again after every delivery.
        </p>
      )}
    </div>
  );
}

/** "18 points more and 10 more trips" — what actually reaches the next grade. */
/**
 * What is still missing for the next grade. Every figure is the server's:
 * `runner_score_state` reports the thresholds it reads LIVE
 * (`score.grade_thresholds`, `score.platinum_min_trips`, `score.window_days`),
 * so an admin moving any of them moves this sentence with them — it used to end
 * "in the last 30 days" whatever the setting said (A-Ri2). The hero card's
 * label is the stored breakdown's own window instead, because that one reports
 * what was measured rather than what the rule now is.
 */
function reachNextGrade(
  score: number,
  tripsInWindow: number,
  next: { grade: string | null; scoreNeeded: number | null; tripsNeeded: number | null },
  windowDays: number,
): string {
  const parts: string[] = [];
  const pointsShort = (next.scoreNeeded ?? 0) - score;
  const tripsShort = (next.tripsNeeded ?? 0) - tripsInWindow;
  if (pointsShort > 0) parts.push(`${formatNumber(pointsShort)} more points`);
  if (tripsShort > 0) parts.push(`${formatNumber(tripsShort)} more trips in the window`);
  if (parts.length === 0) {
    return `You already meet what ${gradeLabel(next.grade)} asks for. It takes effect at the next recount.`;
  }
  return `You need ${parts.join(' and ')} — that is a score of ${formatNumber(next.scoreNeeded ?? 0)} with at least ${formatNumber(next.tripsNeeded ?? 0)} trips in the last ${formatNumber(windowDays)} days.`;
}

const COMPONENT_NAME: Record<string, string> = {
  acceptance: 'Answering offers',
  completion: 'Finishing what you accept',
  on_time: 'Arriving on time',
  rating: 'What customers say',
  activity: 'How much you ride',
};

function ComponentRow({
  component,
  enoughData,
}: {
  component: ScoreComponent;
  enoughData: boolean;
}) {
  const name =
    COMPONENT_NAME[component.key] ??
    component.key.replace(/_/g, ' ').replace(/^./, (m) => m.toUpperCase());
  const pct =
    component.weight > 0
      ? Math.max(0, Math.min(100, Math.round((component.points / component.weight) * 100)))
      : 0;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-ink text-[15px] font-semibold">{name}</span>
        <span className="text-ink-2 shrink-0 text-[14px] font-semibold tabular-nums">
          {component.measured && enoughData
            ? `${round1(component.points)} / ${formatNumber(component.weight)}`
            : `— / ${formatNumber(component.weight)}`}
        </span>
      </div>

      {/* A track, not a badge. The bar is neutral on purpose: amber marks the
          online state, the primary action and the active nav tab, and five
          coloured bars on one screen is five loud things. */}
      <div className="bg-panel-2 h-1.5 w-full overflow-hidden rounded-full">
        <div
          className={cn('bg-ink-2 h-full rounded-full', !component.measured && 'bg-transparent')}
          style={{ width: `${component.measured && enoughData ? pct : 0}%` }}
        />
      </div>

      <p className="text-ink-2 text-[13.5px] leading-snug">
        {component.measured && component.label
          ? component.label
          : 'Nothing to measure yet — this fills in once you have ridden a few jobs.'}
      </p>
    </div>
  );
}

/** 24.39 → "24.4", 25 → "25". Points come back as a numeric with two places. */
function round1(value: number): string {
  return (Math.round(value * 10) / 10).toLocaleString('en-NG');
}
