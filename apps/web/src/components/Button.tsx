import type { ComponentProps } from 'react';

type Variant = 'primary' | 'secondary' | 'quiet' | 'danger';

type ButtonProps = Omit<ComponentProps<'button'>, 'disabled'> & {
  variant?: Variant;
  /** Sending: looks disabled and shows progress, but keeps keyboard focus where it was. */
  busy?: boolean;
  disabled?: boolean;
  block?: boolean;
};

export function Button({ variant = 'primary', busy = false, disabled = false, block = false, className, children, onClick, type = 'button', ...rest }: ButtonProps) {
  const inactive = busy || disabled;
  const classes = ['btn', `btn-${variant}`, block ? 'btn-block' : '', inactive ? 'is-inactive' : '', className ?? ''].filter(Boolean).join(' ');
  return (
    <button
      {...rest}
      type={type}
      className={classes}
      aria-disabled={inactive || undefined}
      aria-busy={busy || undefined}
      onClick={(event) => {
        if (inactive) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
    >
      {busy ? <span className="spinner" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}
