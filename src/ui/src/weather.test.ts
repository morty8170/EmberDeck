import {afterEach,describe,it,expect} from 'vitest';
import {degrees, forecastHour, forecastStart, weatherAhead, weatherStaleNote, weatherStaleNotes} from './weather';
import { setHour12 } from './calendarTime';
import { setLanguage } from './i18n';
import type { Weather } from './types';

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

describe('the weather on a card of a phone or tablet', () => {
  afterEach(() => { setLanguage('de'); setHour12(false); });
  it('says how old kept weather is in several lengths, the time as the clock setting writes it', () => {
    expect(weatherStaleNotes('2026-12-12T13:05:00', false)).toEqual([]);
    expect(weatherStaleNotes(undefined, true)).toEqual(['Aktualisierung fehlgeschlagen']);
    expect(weatherStaleNotes('2026-12-12T13:05:00', true)).toEqual(['Stand 13:05 · Aktualisierung fehlgeschlagen', 'Stand 13:05 · nicht aktualisiert', 'Stand 13:05', '13:05']);
    setLanguage('en');
    expect(weatherStaleNotes('2026-12-12T13:05:00', true)[2]).toBe('As of 13:05');
    setHour12(true);
    expect(weatherStaleNotes('2026-12-12T13:05:00', true)).toEqual(['As of 1:05 PM · update failed', 'As of 1:05 PM · not updated', 'As of 1:05 PM', '1:05 PM']);
  });
  it('writes whole degrees with a real minus sign, never "−0"', () => {
    expect([6.4, -12.6, -0.4, 0.5, 101.7].map(degrees)).toEqual(['6°', '−13°', '0°', '1°', '102°']);
  });
  it('writes the hours as the clock setting does', () => {
    const times = ['00', '09', '12', '15', '23'].map((hour) => `2026-12-12T${hour}:00`);
    expect(times.map((time) => forecastHour(time, false))).toEqual(['00:00', '09:00', '12:00', '15:00', '23:00']);
    expect(times.map((time) => forecastHour(time, true))).toEqual(['12 AM', '9 AM', '12 PM', '3 PM', '11 PM']);
  });
  it('looks ahead: the next 24 hours by day or night, and the days from today on', () => {
    const days = ['2026-12-12', '2026-12-13', '2026-12-14'], time = days.flatMap((day) => Array.from({ length: 24 }, (_, i) => `${day}T${String(i).padStart(2, '0')}:00`));
    const data = { current: { time: '2026-12-12T22:00', temperature_2m: 1, weather_code: 0 }, hourly: { time, temperature_2m: time.map((_, i) => i), weather_code: time.map(() => 2) },
      daily: { time: days, weather_code: [0, 1, 61], temperature_2m_max: [5, 6, 7], temperature_2m_min: [-1, -2, -3], sunrise: days.map((day) => `${day}T08:12`), sunset: days.map((day) => `${day}T16:04`) } } as Weather['data'];
    // Kept since yesterday evening: the hours start at the present one, the days with today.
    const ahead = weatherAhead(data, '2026-12-13T07:20');
    expect(ahead.hours).toHaveLength(24);
    expect(ahead.hours[0]).toEqual({ time: '2026-12-13T08:00', temp: 32, code: 2, day: false });
    expect(ahead.hours.filter((hour) => hour.day).map((hour) => hour.time.slice(11, 13))).toEqual(['09', '10', '11', '12', '13', '14', '15', '16']);
    expect(ahead.days).toEqual([{ date: '2026-12-13', low: -2, high: 6, code: 1 }, { date: '2026-12-14', low: -3, high: 7, code: 61 }]);
    // Without the sun's times: day from six to nine in the evening. Fewer hours left than a day: what is there.
    const plain = weatherAhead({ ...data, daily: { ...data.daily, sunrise: undefined, sunset: undefined } }, '2026-12-14T18:30');
    expect(plain.hours.map((hour) => hour.day)).toEqual([true, true, false, false, false]);
    expect(plain.days.map((day) => day.date)).toEqual(['2026-12-14']);
  });
});
