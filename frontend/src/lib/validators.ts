const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Mirrors backend `RegisterDto.name` rules: trimmed, 1 to 100 characters.
 */
export function validateName(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return 'Name is required';
  }
  if (trimmed.length > 100) {
    return 'Name must be at most 100 characters';
  }
  return null;
}

/**
 * Mirrors backend email validation: trimmed, valid local@domain.tld format.
 */
export function validateEmail(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return 'Email is required';
  }
  if (!EMAIL_PATTERN.test(trimmed)) {
    return 'Please enter a valid email address';
  }
  return null;
}

/**
 * Mirrors backend `RegisterDto.password` rules: 8 to 72 characters (never trimmed).
 */
export function validatePassword(value: string): string | null {
  if (value.length === 0) {
    return 'Password is required';
  }
  if (value.length < 8) {
    return 'Password must be at least 8 characters';
  }
  if (value.length > 72) {
    return 'Password must be at most 72 characters';
  }
  return null;
}

/**
 * Client-only confirmation match check for the registration form.
 */
export function validateConfirmPassword(password: string, confirmPassword: string): string | null {
  if (confirmPassword.length === 0) {
    return 'Please confirm your password';
  }
  if (password !== confirmPassword) {
    return 'Passwords do not match';
  }
  return null;
}
