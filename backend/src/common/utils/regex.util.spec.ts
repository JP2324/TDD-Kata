import { escapeRegex } from './regex.util';

describe('escapeRegex', () => {
  it('escapes every regex metacharacter so user input is matched literally', () => {
    const specialChars = '.*+?^${}()|[]\\';
    const escaped = escapeRegex(specialChars);
    expect(escaped).toBe('\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\');

    const regex = new RegExp(escaped);
    expect(regex.test(specialChars)).toBe(true);
    expect(regex.test('anything else')).toBe(false);
  });

  it('leaves normal alphanumeric text and spaces untouched', () => {
    expect(escapeRegex('Rock Night 2027')).toBe('Rock Night 2027');
    expect(escapeRegex('')).toBe('');
  });
});
