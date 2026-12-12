import {it,expect} from 'vitest';
import {forecastStart, weatherStaleNote} from './weather';
import { setLanguage } from './i18n';

it('marks kept weather after a failed refresh with its time', () => {
  setLanguage('de');
  expect(weatherStaleNote('2026-12-12T13:05:00Z', false)).toBeNull();
  expect(weatherStaleNote('2026-12-12T13:05:00Z', true)).toMatch(/^Stand \d{2}:\d{2} · Aktualisierung fehlgeschlagen$/);
  expect(weatherStaleNote(undefined, true)).toBe('Aktualisierung fehlgeschlagen');
  setLanguage('en');
  expect(weatherStaleNote('2026-12-12T13:05:00Z', true)).toMatch(/^As of .+ · update failed$/);
  setLanguage('de');
});
it('selects upcoming hours using the provider location clock, independent of the PC timezone',()=>{
  const hours=['2026-12-06T22:00','2026-12-06T23:00','2026-12-07T00:00'];
  expect(forecastStart(hours,'2026-12-06T22:15')).toBe(1);
  expect(forecastStart(hours,'2026-12-07T00:00')).toBe(2);
});
