import { useId, type ComponentProps, type ReactNode } from 'react';

interface FieldProps {
  label: string;
  /** A unit shown inside the control's end ("MDL", "%"); screen readers hear it with the label. */
  unit?: string;
  hint?: string;
  error?: string | null;
  children: (control: { id: string; 'aria-invalid': boolean | undefined; 'aria-describedby': string | undefined }) => ReactNode;
}

/** Label above, hint below it, the control, then the error; the control is described by both. */
export function Field({ label, unit, hint, error, children }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {unit ? <span className="visually-hidden"> ({unit})</span> : null}
      </label>
      {hint ? (
        <p id={hintId} className="field-hint">
          {hint}
        </p>
      ) : null}
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      {/* Always present, so a new error is announced as it appears. */}
      <p id={errorId} className="field-error" aria-live="polite">
        {error}
      </p>
    </div>
  );
}

type InputProps = Omit<ComponentProps<'input'>, 'id'> & { label: string; unit?: string; hint?: string; error?: string | null };

export function TextField({ label, unit, hint, error, className, ...input }: InputProps) {
  return (
    <Field label={label} unit={unit} hint={hint} error={error}>
      {(control) =>
        unit ? (
          <div className={unit.length <= 1 ? 'affix affix-short' : 'affix'}>
            <input className={`input ${className ?? ''}`.trim()} {...control} {...input} />
            <span className="affix-unit" aria-hidden="true">
              {unit}
            </span>
          </div>
        ) : (
          <input className={`input ${className ?? ''}`.trim()} {...control} {...input} />
        )
      }
    </Field>
  );
}

type SelectProps = Omit<ComponentProps<'select'>, 'id'> & { label: string; hint?: string; error?: string | null };

export function SelectField({ label, hint, error, children, ...select }: SelectProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(control) => (
        <select className="input" {...control} {...select}>
          {children}
        </select>
      )}
    </Field>
  );
}

type TextAreaProps = Omit<ComponentProps<'textarea'>, 'id'> & { label: string; hint?: string; error?: string | null };

/** For text that runs to a sentence (rewards): wraps instead of scrolling sideways. Enter still submits. */
export function TextAreaField({ label, hint, error, onKeyDown, ...area }: TextAreaProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(control) => (
        <textarea
          className="input input-area"
          rows={2}
          {...control}
          {...area}
          onKeyDown={(event) => {
            onKeyDown?.(event);
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
      )}
    </Field>
  );
}
