import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

interface ProgramBlockProps {
  icon: ReactNode;
  title: string;
  description: string;
  enabled: boolean;
  onToggle: (enabled: boolean) => void;
  children: ReactNode;
}

/**
 * One programme: its name, what it does and an on/off switch. The switch is a real checkbox with
 * role="switch", named by the programme's title, so Space toggles it and the state is announced.
 * A programme that is off hides its fields; they keep their values for when it is switched back on.
 */
export function ProgramBlock({ icon, title, description, enabled, onToggle, children }: ProgramBlockProps) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <section className={enabled ? 'section program' : 'section program program-off'} aria-labelledby={`${id}-title`}>
      <div className="program-head">
        <span className="program-icon" aria-hidden="true">
          {icon}
        </span>
        <h2 id={`${id}-title`} className="program-title">
          {title}
        </h2>
        <p id={`${id}-desc`} className="program-desc caption muted">
          {description}
        </p>
        <label className="switch">
          <span className="switch-state" aria-hidden="true">
            {enabled ? t('programs.on') : t('programs.off')}
          </span>
          <input
            type="checkbox"
            role="switch"
            className="switch-input"
            aria-labelledby={`${id}-title`}
            aria-describedby={`${id}-desc`}
            checked={enabled}
            onChange={(e) => onToggle(e.target.checked)}
          />
          <span className="switch-track" aria-hidden="true" />
        </label>
      </div>
      {enabled ? <div className="program-body">{children}</div> : null}
    </section>
  );
}

/** Small line icons for the block heads; decoration only. */
export const icons = {
  stamps: (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 3 3 5-6" />
    </svg>
  ),
  discount: (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M18 6 6 18" />
      <circle cx="7" cy="7" r="2" />
      <circle cx="17" cy="17" r="2" />
    </svg>
  ),
  points: (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="m12 7 1.5 3.1 3.4.5-2.5 2.4.6 3.4-3-1.6-3 1.6.6-3.4-2.5-2.4 3.4-.5z" />
    </svg>
  ),
};
