import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { api, toApiError } from '../api';
import { Button } from '../components/Button';
import { TextField } from '../components/Field';
import { currentLocale, errorMessage } from '../i18n';

const CODE_LENGTH = 6;
const RESEND_AFTER_SECONDS = 30;

type Failure = { message: string; retryAfterSeconds?: number } | null;

function PhoneStep({ onSent }: { onSent: (phone: string) => void }) {
  const { t } = useTranslation();
  const [phone, setPhone] = useState('');
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const inFlight = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    const typed = phone.trim();
    if (!typed) {
      setFailure({ message: t('login.phoneEmpty') });
      inputRef.current?.focus();
      return;
    }
    inFlight.current = true;
    setSending(true);
    setFailure(null);
    try {
      await api('/auth/request-code', { method: 'POST', body: { phone: typed, locale: currentLocale() } });
      onSent(typed);
    } catch (error) {
      const e = toApiError(error);
      setFailure({ message: errorMessage(e.code), retryAfterSeconds: e.retryAfterSeconds });
      inputRef.current?.focus();
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  const error = failure
    ? failure.retryAfterSeconds !== undefined
      ? `${failure.message} ${t('login.retryAfter', { seconds: failure.retryAfterSeconds })}`
      : failure.message
    : null;

  return (
    <form className="form" onSubmit={(e) => void submit(e)} noValidate>
      <div className="page-head">
        <h1>{t('login.phoneTitle')}</h1>
        <p>{t('login.phoneSubtitle')}</p>
      </div>
      <TextField
        ref={inputRef}
        label={t('login.phoneLabel')}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder={t('login.phonePlaceholder')}
        value={phone}
        onChange={(e) => {
          setPhone(e.target.value);
          if (failure) setFailure(null);
        }}
        error={error}
        autoFocus
      />
      <Button type="submit" busy={sending} block>
        {sending ? t('common.sending') : t('login.continue')}
      </Button>
    </form>
  );
}

function CodeStep({ phone, onChangeNumber }: { phone: string; onChangeNumber: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const inFlight = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const [resendAt, setResendAt] = useState(() => Date.now() + RESEND_AFTER_SECONDS * 1000);
  const [now, setNow] = useState(() => Date.now());
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const secondsLeft = Math.max(0, Math.ceil((resendAt - now) / 1000));

  useEffect(() => {
    if (secondsLeft === 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  async function verify(full: string) {
    if (inFlight.current) return;
    if (full.length !== CODE_LENGTH) {
      setError(t('login.codeIncomplete'));
      inputRef.current?.focus();
      return;
    }
    inFlight.current = true;
    setVerifying(true);
    setError(null);
    try {
      // The session arrives as an httpOnly cookie, its only copy; the body carries no token.
      await api('/auth/verify', { method: 'POST', body: { phone, code: full, client: 'web' } });
      queryClient.removeQueries();
      void navigate('/', { replace: true });
    } catch (e) {
      const failure = toApiError(e);
      setError(errorMessage(failure.code));
      // A dropped connection says nothing about the code: keep it so it can be sent again.
      if (failure.code !== 'network') setCode('');
      inFlight.current = false;
      setVerifying(false);
      inputRef.current?.focus();
    }
  }

  function onChange(text: string) {
    if (inFlight.current) return;
    const digits = text.replace(/\D/g, '').slice(0, CODE_LENGTH);
    setCode(digits);
    if (error && digits.length > 0) setError(null);
    if (digits.length === CODE_LENGTH) void verify(digits);
  }

  async function resend() {
    if (resending) return;
    setResending(true);
    setError(null);
    setResent(false);
    try {
      await api('/auth/request-code', { method: 'POST', body: { phone, locale: currentLocale() } });
      setResent(true);
      setCode('');
      setResendAt(Date.now() + RESEND_AFTER_SECONDS * 1000);
      setNow(Date.now());
      inputRef.current?.focus();
    } catch (e) {
      setError(errorMessage(toApiError(e).code));
    } finally {
      setResending(false);
    }
  }

  return (
    <form
      className="form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void verify(code);
      }}
    >
      <div>
        <Button variant="quiet" onClick={onChangeNumber}>
          {t('login.changeNumber')}
        </Button>
      </div>
      <div className="page-head">
        <h1>{t('login.codeTitle')}</h1>
        <p>{t('login.codeSubtitle', { phone })}</p>
      </div>
      <TextField
        ref={inputRef}
        label={t('login.codeLabel')}
        className="input-code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={CODE_LENGTH}
        value={code}
        onChange={(e) => onChange(e.target.value)}
        error={error}
        autoFocus
      />
      <p className="status-line" role="status">
        {resent && !error ? t('login.resent') : ''}
      </p>
      <div className="actions">
        <Button type="submit" busy={verifying}>
          {t('login.verify')}
        </Button>
        <Button variant="quiet" busy={resending} disabled={secondsLeft > 0 || verifying} onClick={() => void resend()}>
          {secondsLeft > 0 ? t('login.resendIn', { seconds: secondsLeft }) : t('login.resend')}
        </Button>
      </div>
    </form>
  );
}

export function Login() {
  // The phone lives only in memory: never in the URL or in storage.
  const [phone, setPhone] = useState<string | null>(null);
  return phone === null ? <PhoneStep onSent={setPhone} /> : <CodeStep phone={phone} onChangeNumber={() => setPhone(null)} />;
}
