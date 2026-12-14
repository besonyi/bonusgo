import type { StaffMember } from '@bonusgo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { api, toApiError } from '../api';
import { Button } from '../components/Button';
import { Confirm } from '../components/Confirm';
import { TextField } from '../components/Field';
import { LoadError, Loading } from '../components/Loading';
import { Notice } from '../components/Notice';
import { useSingleFlight } from '../forms';
import { errorMessage } from '../i18n';
import { useMe } from '../session';
import { useBusiness } from './BusinessLayout';

const staffKey = (businessId: string) => ['staff', businessId] as const;

function InviteForm({ businessId, onInvited }: { businessId: string; onInvited: (member: StaffMember) => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const once = useSingleFlight();
  const invite = useMutation({
    mutationFn: (typed: string) => api<StaffMember>(`/businesses/${businessId}/staff`, { method: 'POST', body: { phone: typed } }),
    onSuccess: async (member) => {
      setPhone('');
      await queryClient.invalidateQueries({ queryKey: staffKey(businessId) });
      onInvited(member);
    },
    onError: (e) => {
      const failure = toApiError(e);
      const message = errorMessage(failure.code);
      setError(
        failure.retryAfterSeconds !== undefined ? `${message} ${t('login.retryAfter', { seconds: failure.retryAfterSeconds })}` : message,
      );
      inputRef.current?.focus();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const typed = phone.trim();
    if (!typed) {
      setError(t('staff.phoneEmpty'));
      inputRef.current?.focus();
      return;
    }
    setError(null);
    void once(() => invite.mutateAsync(typed));
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      <TextField
        ref={inputRef}
        label={t('staff.phoneLabel')}
        placeholder={t('staff.phonePlaceholder')}
        type="tel"
        inputMode="tel"
        autoComplete="off"
        maxLength={64}
        value={phone}
        onChange={(e) => {
          setPhone(e.target.value);
          if (error) setError(null);
        }}
        error={error}
      />
      <Button type="submit" busy={invite.isPending} block>
        {invite.isPending ? t('common.sending') : t('staff.invite')}
      </Button>
    </form>
  );
}

function MemberRow({
  member,
  isMe,
  confirming,
  onAskRemove,
  onCancel,
  onRemoved,
  businessId,
}: {
  member: StaffMember;
  isMe: boolean;
  confirming: boolean;
  onAskRemove: () => void;
  onCancel: () => void;
  onRemoved: (who: string) => void;
  businessId: string;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const titleId = useId();
  const removeRef = useRef<HTMLButtonElement>(null);
  const once = useSingleFlight();
  const who = member.firstName ?? member.phone;
  const remove = useMutation({
    mutationFn: () => api(`/businesses/${businessId}/staff/${member.id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: staffKey(businessId) });
      onRemoved(who);
    },
  });
  const owner = member.role === 'owner';

  return (
    <li className="row" aria-labelledby={titleId}>
      <div className="row-main">
        <div id={titleId}>
          <p className="row-title">
            {member.firstName ?? member.phone}
            {isMe ? <span className="muted"> ({t('staff.you')})</span> : null}
          </p>
          {member.firstName ? <p className="caption muted num">{member.phone}</p> : null}
        </div>
        {owner ? (
          <span className="chip chip-owner">{t('staff.owner')}</span>
        ) : (
          <span className={member.accepted ? 'chip chip-on' : 'chip'}>{member.accepted ? t('staff.accepted') : t('staff.pending')}</span>
        )}
      </div>
      {owner ? null : confirming ? (
        <>
          <Confirm
            question={t('staff.removeConfirm', { who })}
            confirmLabel={t('staff.removeYes')}
            busy={remove.isPending}
            onConfirm={() => void once(() => remove.mutateAsync())}
            onCancel={() => {
              remove.reset();
              onCancel();
              requestAnimationFrame(() => removeRef.current?.focus());
            }}
          />
          {remove.isError ? <Notice tone="danger" role="alert" title={errorMessage(toApiError(remove.error).code)} /> : null}
        </>
      ) : (
        <div>
          <Button ref={removeRef} variant="quiet" onClick={onAskRemove}>
            {t('staff.remove')}
          </Button>
        </div>
      )}
    </li>
  );
}

export function Staff() {
  const { t } = useTranslation();
  const { businessId, businessStatus } = useBusiness();
  const { data: me } = useMe();
  const staff = useQuery({ queryKey: staffKey(businessId), queryFn: () => api<StaffMember[]>(`/businesses/${businessId}/staff`) });
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const listHeading = useRef<HTMLHeadingElement>(null);

  const others = staff.data?.filter((m) => m.role !== 'owner') ?? [];

  return (
    <div className="stack-xl">
      <div className="page-head">
        <h1>{t('staff.title')}</h1>
        <p>{t('staff.intro')}</p>
      </div>
      <div className="stack-sm">
        {businessStatus === 'approved' ? (
          <InviteForm businessId={businessId} onInvited={(m) => setMessage(t('staff.invited', { phone: m.phone }))} />
        ) : (
          <Notice title={t('staff.notApproved')} />
        )}
        <p className="status-line" role="status">
          {message}
        </p>
      </div>

      <section className="stack" aria-labelledby="staff-list-title">
        <h2 id="staff-list-title" ref={listHeading} tabIndex={-1}>
          {t('staff.listTitle')}
          {staff.data ? <span className="muted num"> · {staff.data.length}</span> : null}
        </h2>
        {staff.isPending ? (
          <Loading />
        ) : staff.isError ? (
          <LoadError error={staff.error} onRetry={() => void staff.refetch()} />
        ) : (
          <>
            <ul className="rows">
              {staff.data.map((member) => (
                <MemberRow
                  key={member.id}
                  member={member}
                  businessId={businessId}
                  isMe={member.phone === me?.user.phone}
                  confirming={confirmingId === member.id}
                  onAskRemove={() => {
                    setConfirmingId(member.id);
                    setMessage('');
                  }}
                  onCancel={() => setConfirmingId(null)}
                  onRemoved={(who) => {
                    setConfirmingId(null);
                    setMessage(t('staff.removed', { who }));
                    listHeading.current?.focus();
                  }}
                />
              ))}
            </ul>
            {others.length === 0 && businessStatus === 'approved' ? <p className="muted">{t('staff.empty')}</p> : null}
          </>
        )}
      </section>
    </div>
  );
}
