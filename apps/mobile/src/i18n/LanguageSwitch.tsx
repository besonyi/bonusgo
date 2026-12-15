import { useTranslation } from 'react-i18next';
import { SegmentedSwitch } from '@/theme/components/SegmentedSwitch';
import { setLanguage, type Locale } from './index';

/** Each option's spoken name starts with its visible text ("RU, Русский") so voice control finds it. */
export function LanguageSwitch() {
  const { t, i18n } = useTranslation();
  return (
    <SegmentedSwitch<Locale>
      accessibilityLabel={t('language.label')}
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
