import { describe, expect, it } from 'vitest';
import {
  validateConfirmPassword,
  validateEmail,
  validateName,
  validatePassword,
} from './validators';

describe('validators', () => {
  describe('validateName', () => {
    it('rejects empty, whitespace-only, and > 100 character names', () => {
      expect(validateName('')).not.toBeNull();
      expect(validateName('    ')).not.toBeNull();
      expect(validateName('a'.repeat(101))).not.toBeNull();
    });

    it('accepts trimmed names between 1 and 100 characters', () => {
      expect(validateName('A')).toBeNull();
      expect(validateName('  Jane Doe  ')).toBeNull();
      expect(validateName('a'.repeat(100))).toBeNull();
    });
  });

  describe('validateEmail', () => {
    it('rejects empty emails and emails without a valid domain', () => {
      expect(validateEmail('')).not.toBeNull();
      expect(validateEmail('   ')).not.toBeNull();
      expect(validateEmail('plainaddress')).not.toBeNull();
      expect(validateEmail('user@localhost')).not.toBeNull();
      expect(validateEmail('user@.com')).not.toBeNull();
      expect(validateEmail('user@domain.c')).not.toBeNull();
    });

    it('accepts valid email addresses with surrounding whitespace', () => {
      expect(validateEmail('jane@example.com')).toBeNull();
      expect(validateEmail('  Jane.Doe+1@sub.example.co  ')).toBeNull();
    });
  });

  describe('validatePassword', () => {
    it('enforces 8 to 72 character boundaries without trimming', () => {
      expect(validatePassword('')).not.toBeNull();
      expect(validatePassword('a'.repeat(7))).not.toBeNull();
      expect(validatePassword('a'.repeat(8))).toBeNull();
      expect(validatePassword('a'.repeat(72))).toBeNull();
      expect(validatePassword('a'.repeat(73))).not.toBeNull();
      expect(validatePassword('        ')).toBeNull(); // 8 spaces allowed since passwords are never trimmed
    });
  });

  describe('validateConfirmPassword', () => {
    it('validates presence and exact equality with password', () => {
      expect(validateConfirmPassword('Password123!', '')).not.toBeNull();
      expect(validateConfirmPassword('Password123!', 'Different123!')).not.toBeNull();
      expect(validateConfirmPassword('Password123!', 'Password123!')).toBeNull();
    });
  });
});
