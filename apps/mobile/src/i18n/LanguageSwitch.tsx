import { useTranslation } from 'react-i18next';
import { SegmentedSwitch } from '@/theme/components/SegmentedSwitch';
import { setLanguage, type Locale } from './index';

/**
 * Each option's spoken name starts with its visible text ("RU, Русский") so voice control finds it.
 * `onArt` draws it over the sign-in art.
 */
export function LanguageSwitch({ onArt = false }: { onArt?: boolean }) {
  const { t, i18n } = useTranslation();
  return (
    <SegmentedSwitch<Locale>
      accessibilityLabel={t('language.label')}
      onArt={onArt}
      value={i18n.language as Locale}
      onChange={(locale) => void setLanguage(locale).catch(() => undefined)}
      options={[
        { value: 'ro', label: t('language.roShort'), accessibilityLabel: `${t('language.roShort')}, ${t('language.roName')}` },
        { value: 'ru', label: t('language.ruShort'), accessibilityLabel: `${t('language.ruShort')}, ${t('language.ruName')}` },
        { value: 'en', label: t('language.enShort'), accessibilityLabel: `${t('language.enShort')}, ${t('language.enName')}` },
      ]}
    />
  );
}
