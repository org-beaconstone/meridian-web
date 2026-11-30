import Button from '@atlaskit/button/new';
import Lozenge from '@atlaskit/lozenge';
import SectionMessage from '@atlaskit/section-message';
import { landingCustomerMessage, type LandingRequestResult } from '../domain/landing-request';

export default function LandingRequestOutcome({
  result,
  attempt,
  onRetry,
}: {
  result: LandingRequestResult;
  attempt: number;
  onRetry: () => void;
}) {
  const message = landingCustomerMessage(result);
  if (!message) return null;
  const temporary = message.kind === 'temporary';

  return (
    <section
      className="panel landing-outcome"
      data-testid="landing-request-outcome"
      data-outcome={message.kind}
      data-cause={result}
      aria-label={message.title}
    >
      <Lozenge appearance={temporary ? 'inprogress' : 'removed'}>
        {temporary ? 'Temporary pause' : 'Declined'}
      </Lozenge>
      <div role="alert" className="message">
        <SectionMessage appearance={temporary ? 'warning' : 'error'} title={message.title}>
          <p>{message.body}</p>
          {message.guidance ? <p>{message.guidance}</p> : null}
          {temporary && attempt > 0 ? (
            <p role="status">Still paused. You can try again, or resume later.</p>
          ) : null}
        </SectionMessage>
      </div>
      {temporary ? (
        <div className="landing-actions">
          <Button appearance="primary" onClick={onRetry}>
            Try again
          </Button>
        </div>
      ) : (
        <p>This decision stands. There is nothing to resume.</p>
      )}
    </section>
  );
}
