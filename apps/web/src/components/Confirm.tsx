import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from './Button';

/**
 * An inline "are you sure" in place of the row's actions: no modal, nothing covers the list.
 * Focus goes to the confirming button, which is described by the question.
 */
export function Confirm({ question, confirmLabel, busy, onConfirm, onCancel }: { question: string; confirmLabel: string; busy?: boolean; onConfirm: () => void; onCancel: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => confirmRef.current?.focus(), []);
  return (
    <div className="confirm" onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
      <p id={id}>{question}</p>
      <div className="actions">
        <Button ref={confirmRef} variant="danger" busy={busy} aria-describedby={id} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button variant="quiet" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  );
}
