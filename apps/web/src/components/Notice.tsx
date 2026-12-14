import type { ReactNode } from 'react';

type Tone = 'neutral' | 'success' | 'danger';

/** A bordered box with a punched mark: `danger` for failures, `success` for good news, `neutral` for things to know. */
export function Notice({ tone = 'neutral', title, children, role }: { tone?: Tone; title?: string; children?: ReactNode; role?: 'alert' | 'status' }) {
  return (
    <div className={`notice notice-${tone}`} role={role}>
      <span className="notice-mark" aria-hidden="true" />
      {title ? <p className="notice-title">{title}</p> : null}
      {children ? <div className="notice-body">{children}</div> : null}
    </div>
  );
}
