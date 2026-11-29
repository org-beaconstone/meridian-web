import { useState } from 'react';
import type { AccountApplication } from '../domain/account-opening';
import { loadAccountApplication, saveAccountApplication } from '../domain/account-opening-storage';

export function useAccountOpening() {
  const [initial] = useState(() => loadAccountApplication());
  const [application, setApplication] = useState<AccountApplication | null>(initial.application);
  const [warning, setWarning] = useState<string | null>(initial.warning);

  function commit(next: AccountApplication | null) {
    setApplication(next);
    if (saveAccountApplication(next)) setWarning(null);
    else {
      setWarning(
        'Application progress is kept for this visit only. Browser storage is unavailable.',
      );
    }
  }

  return { application, warning, commit };
}
