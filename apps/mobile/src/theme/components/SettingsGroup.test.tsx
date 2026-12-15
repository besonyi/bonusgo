import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { touchTarget } from '../tokens';
import { SettingsGroup } from './SettingsGroup';

test('a settings row reads its label and value as one name', async () => {
  const onLanguage = jest.fn();
  const onLeave = jest.fn();
  await render(
    <SettingsGroup
      rows={[
        { icon: 'globe', label: 'Limba', value: 'Română', onPress: onLanguage },
        { icon: 'document', label: 'Termeni și confidențialitate', onPress: jest.fn() },
        { icon: 'logout', label: 'Ieși', onPress: onLeave, tone: 'danger' },
      ]}
    />,
  );

  const language = screen.getByRole('button', { name: 'Limba, Română' });
  // One stop for a screen reader: the value is part of the row's name, not a separate item.
  expect(screen.getByText('Română')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Termeni și confidențialitate' })).toBeOnTheScreen();
  for (const row of screen.getAllByRole('button')) {
    const style = StyleSheet.flatten(row.props.style);
    expect(style.minHeight).toBeGreaterThanOrEqual(touchTarget);
  }

  await fireEvent.press(language);
  await fireEvent.press(screen.getByRole('button', { name: 'Ieși' }));
  expect(onLanguage).toHaveBeenCalledTimes(1);
  expect(onLeave).toHaveBeenCalledTimes(1);
});
