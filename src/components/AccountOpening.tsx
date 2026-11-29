import { useRef, useState } from 'react';
import Button from '@atlaskit/button/new';
import Lozenge from '@atlaskit/lozenge';
import SectionMessage from '@atlaskit/section-message';
import { LockKeyhole } from 'lucide-react';
import {
  ACCOUNT_PRODUCTS,
  CUSTOMER_COPY,
  createApplication,
  runIdentityCheck,
  supportCause,
  type AccountApplication,
  type AccountProduct,
  type IdentityScenario,
} from '../domain/account-opening';

export function AccountOpening({
  application,
  scenario,
  warning,
  onCommit,
}: {
  application: AccountApplication | null;
  scenario: IdentityScenario;
  warning: string | null;
  onCommit: (next: AccountApplication | null) => void;
}) {
  const [product, setProduct] = useState<AccountProduct>(application?.product ?? 'everyday');
  const [notice, setNotice] = useState('');
  const pending = useRef(false);
  const selected = application?.product ?? product;
  const locked = application !== null && application.phase !== 'draft';
  const diagnostic = application?.lastDiagnostic ?? null;

  function run(nextProduct: AccountProduct, current: AccountApplication | null) {
    if (pending.current) return;
    pending.current = true;
    try {
      const now = new Date().toISOString();
      const base = current ?? createApplication(nextProduct, crypto.randomUUID(), now);
      if (!base) return;
      const result = runIdentityCheck(base, scenario, now);
      onCommit(result.application);
      setNotice(
        result.reason === 'attempt_limit'
          ? 'This check has been tried many times. The application is still saved, and it has not been declined.'
          : '',
      );
    } finally {
      pending.current = false;
    }
  }

  return (
    <section className="panel apply-panel" data-testid="account-opening">
      <div className="form-intro">
        <h2>Before we open anything</h2>
        <p>
          Pick an account type and run the identity check. This demo does not ask for real
          documents. If the check times out, your place is saved and you can resume it.
        </p>
      </div>
      {warning && (
        <div className="message" role="status">
          <SectionMessage appearance="warning" title="Saved application">
            <p>{warning}</p>
          </SectionMessage>
        </div>
      )}
      {application?.phase === 'timed_out' && (
        <div className="message" role="alert">
          <SectionMessage appearance="warning" title={CUSTOMER_COPY.timeoutTitle}>
            <p>{CUSTOMER_COPY.timeoutBody}</p>
            {notice && <p>{notice}</p>}
          </SectionMessage>
        </div>
      )}
      {application?.phase === 'rejected' && (
        <div className="message" role="alert">
          <SectionMessage appearance="error" title={CUSTOMER_COPY.rejectionTitle}>
            <p>{CUSTOMER_COPY.rejectionBody}</p>
          </SectionMessage>
        </div>
      )}
      {application?.phase === 'verified' && (
        <div className="message" role="status">
          <SectionMessage appearance="success" title={CUSTOMER_COPY.readyTitle}>
            <p>{CUSTOMER_COPY.readyBody}</p>
          </SectionMessage>
        </div>
      )}
      <fieldset className="method-fieldset" disabled={locked}>
        <legend>Account type</legend>
        <p>This choice is saved with the application reference. It is not identity data.</p>
        {ACCOUNT_PRODUCTS.map((item) => (
          <label key={item.id} className={`method-card ${selected === item.id ? 'selected' : ''}`}>
            <input
              type="radio"
              name="account-product"
              value={item.id}
              checked={selected === item.id}
              onChange={() => setProduct(item.id)}
            />
            <span className="method-copy">
              <strong>{item.title}</strong>
              <span>{item.detail}</span>
            </span>
            {application?.product === item.id && application.phase === 'timed_out' && (
              <Lozenge appearance="inprogress">Saved</Lozenge>
            )}
          </label>
        ))}
      </fieldset>
      {!locked && (
        <>
          <p className="apply-retention">{CUSTOMER_COPY.retention}</p>
          <div className="form-footer">
            <span>
              <LockKeyhole size={14} />
              Identity check required. This demo cannot skip it.
            </span>
            <Button appearance="primary" onClick={() => run(selected, application)}>
              Start identity check
            </Button>
          </div>
        </>
      )}
      {application?.phase === 'timed_out' && (
        <div className="form-footer">
          <span>
            <LockKeyhole size={14} />
            Resume runs the identity check again.
          </span>
          <Button appearance="primary" onClick={() => run(selected, application)}>
            Resume identity check
          </Button>
        </div>
      )}
      {(application?.phase === 'rejected' || application?.phase === 'verified') && (
        <div className="form-footer">
          <span>A new application gets a new reference and its own identity check.</span>
          <Button onClick={() => onCommit(null)}>Start a new application</Button>
        </div>
      )}
      {diagnostic && (
        <div>
          <h2>Support reference</h2>
          <p className="muted">For triage. This reference has no name or identity details.</p>
          <dl className="detail-list">
            <div>
              <dt>Outcome</dt>
              <dd data-testid="identity-outcome-code">{diagnostic.code}</dd>
            </div>
            <div>
              <dt>Cause</dt>
              <dd>{supportCause(diagnostic.code)}</dd>
            </div>
            <div>
              <dt>Application reference</dt>
              <dd data-testid="application-ref">{diagnostic.applicationRef}</dd>
            </div>
            <div>
              <dt>Attempt</dt>
              <dd>{diagnostic.attempt}</dd>
            </div>
          </dl>
        </div>
      )}
    </section>
  );
}
