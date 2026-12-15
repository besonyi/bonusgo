import { formatMdl, LIMITS, rewardText, type InkColor } from '@bonusgo/shared';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { currentLocale } from '../i18n';
import { inputToMinor, type ProgramsForm } from './programs/model';

interface ShopCardPreviewProps {
  businessName: string;
  categoryLabel: string;
  ink: InkColor;
  form: ProgramsForm;
}

const int = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : Number.NaN);

/**
 * The customer's shop card as the app draws it for a new customer, from the form as typed: the
 * stamp slots (the last one is the reward), the discount levels and the points rate, in the
 * business's ink. Values that don't validate yet are left out rather than drawn wrong.
 */
export function ShopCardPreview({ businessName, categoryLabel, ink, form }: ShopCardPreviewProps) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const id = useId();
  const { stamps, discount, points } = form;

  const required = int(stamps.stampsRequired);
  const showStamps = stamps.enabled && required >= LIMITS.stampsRequiredMin && required <= LIMITS.stampsRequiredMax;
  const bonus = Math.min(Math.max(int(stamps.welcomeBonus) || 0, 0), LIMITS.welcomeBonusMax);
  const reward = rewardText(stamps, locale).trim() || t('programs.preview.rewardMissing');

  const levels = discount.levels
    .map((l) => ({ spendMinor: inputToMinor(l.spend), percent: int(l.percent) }))
    .filter((l) => Number.isFinite(l.spendMinor) && l.percent >= LIMITS.discountPercentMin && l.percent <= LIMITS.discountPercentMax);
  const showDiscount = discount.enabled && levels.length > 0;

  const percent = int(points.percent);
  const showPoints = points.enabled && percent >= LIMITS.pointsPercentMin && percent <= LIMITS.pointsPercentMax;

  return (
    <section className="preview" aria-labelledby={`${id}-title`} style={{ '--ink': ink } as React.CSSProperties}>
      <h2 id={`${id}-title`} className="preview-title">
        {t('programs.preview.title')}
      </h2>
      <div className="shop-card">
        <div className="shop-card-head">
          <span className="shop-card-mark" aria-hidden="true">
            {businessName.trim().charAt(0).toUpperCase()}
          </span>
          <div className="shop-card-name">
            <p className="shop-card-business">{businessName}</p>
            <p className="caption muted">{categoryLabel}</p>
          </div>
          {showStamps ? (
            <p className="shop-card-count num" aria-hidden="true">
              {bonus}
              <span>/{required}</span>
            </p>
          ) : null}
        </div>

        {!showStamps && !showDiscount && !showPoints ? <p className="shop-card-part caption muted">{t('programs.preview.empty')}</p> : null}

        {showStamps ? (
          <div className="shop-card-part shop-card-stamps">
            <div className="slots" style={{ '--per-row': Math.min(required, 5) } as React.CSSProperties} aria-hidden="true">
              {Array.from({ length: required }, (_, i) =>
                i === required - 1 ? (
                  <span key={i} className="slot slot-reward">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
                      <rect x="4" y="9" width="16" height="11" rx="1" />
                      <path d="M3 9h18M12 9v11M12 9c-2-4-6-4-6-1.5S10 9 12 9c2 0 6 1 6-1.5S14 5 12 9z" />
                    </svg>
                  </span>
                ) : (
                  <span key={i} className={i < bonus ? 'slot slot-filled' : 'slot'} />
                ),
              )}
            </div>
            <p className="shop-card-line" lang={locale}>
              {t('programs.preview.reward', { reward })}
            </p>
            <p className="caption muted">{t('programs.stamps.paidLine', { paid: required - 1 })}</p>
          </div>
        ) : null}

        {showDiscount ? (
          <div className="shop-card-part">
            <p className="shop-card-label">{t('programs.discount.title')}</p>
            <ol className="track">
              {levels.map((l, i) => (
                <li key={i} className="track-stop">
                  <span className="track-percent">{l.percent}%</span>
                  <span className="caption muted num">{formatMdl(l.spendMinor, locale)}</span>
                </li>
              ))}
            </ol>
            <p className="shop-card-line">
              {t('programs.preview.firstDiscount', { percent: levels[0]!.percent, spend: formatMdl(levels[0]!.spendMinor, locale) })}
            </p>
          </div>
        ) : null}

        {showPoints ? (
          <div className="shop-card-part shop-card-points">
            <p className="shop-card-points-value">
              <span className="num">0</span> {t('programs.preview.pointsUnit')}
            </p>
            <p className="caption muted">{t('programs.preview.points', { percent })}</p>
          </div>
        ) : null}
      </div>
      <p className="caption muted">{t('programs.preview.caption')}</p>
    </section>
  );
}
