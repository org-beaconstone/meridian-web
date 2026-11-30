import { useState } from 'react';
import Button from '@atlaskit/button/new';
import Lozenge from '@atlaskit/lozenge';
import SectionMessage from '@atlaskit/section-message';
import {
  presentLandingRequest,
  type LandingCustomerMessage,
  type LandingRequestResult,
} from '../domain/landing-message';

const RETRY_NOTE = 'This page is still paused. You can resume later.';

function TemporaryMessage({ message }: { message: LandingCustomerMessage }) {
  return (
    <div
      role="alert"
      className="landing-outcome"
      data-testid="landing-customer-message"
      data-outcome="temporary_error"
      data-appearance="warning"
    >
      <Lozenge appearance="inprogress">Temporary pause</Lozenge>
      <SectionMessage appearance="warning" title={message.title}>
        <p>{message.body}</p>
        {message.detail ? <p>{message.detail}</p> : null}
        {message.guidance ? <p>{message.guidance}</p> : null}
      </SectionMessage>
    </div>
  );
}

function RejectionMessage({ message }: { message: LandingCustomerMessage }) {
  return (
    <div
      role="alert"
      className="landing-outcome"
      data-testid="landing-customer-message"
      data-outcome="rejected"
      data-appearance="error"
    >
      <Lozenge appearance="removed">Declined</Lozenge>
      <SectionMessage appearance="error" title={message.title}>
        <p>{message.body}</p>
      </SectionMessage>
    </div>
  );
}

export function LandingPage({ request }: { request: LandingRequestResult }) {
  const message = presentLandingRequest(request);
  const [trackedRequest, setTrackedRequest] = useState(request);
  const [retryNote, setRetryNote] = useState('');
  if (trackedRequest !== request) {
    setTrackedRequest(request);
    setRetryNote('');
  }

  function retry() {
    const next = presentLandingRequest(request);
    if (next.outcome !== 'temporary_error') return;
    setRetryNote(RETRY_NOTE);
  }

  return (
    <section className="panel" aria-labelledby="landing-heading">
      <div className="section-heading">
        <div>
          <h2 id="landing-heading">Landing page</h2>
          <p>What happened when this page was requested.</p>
        </div>
      </div>

      {message.outcome === 'ready' && (
        <div
          role="status"
          className="landing-outcome"
          data-testid="landing-customer-message"
          data-outcome="ready"
          data-appearance="success"
        >
          <Lozenge appearance="success">Available</Lozenge>
          <SectionMessage appearance="success" title={message.title}>
            <p>{message.body}</p>
          </SectionMessage>
        </div>
      )}

      {message.outcome === 'temporary_error' && <TemporaryMessage message={message} />}
      {message.outcome === 'rejected' && <RejectionMessage message={message} />}

      {message.outcome === 'temporary_error' && retryNote && (
        <div role="status" className="message" data-testid="landing-retry-status">
          <SectionMessage appearance="information" title="Tried again">
            <p>{retryNote}</p>
          </SectionMessage>
        </div>
      )}

      {message.outcome === 'temporary_error' && (
        <div className="landing-actions">
          <Button appearance="primary" onClick={retry}>
            Try again
          </Button>
        </div>
      )}
    </section>
  );
}
