import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

describe('Missing API base URL configuration fallback', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('renders an accessible configuration error screen instead of crashing when VITE_API_BASE_URL is empty', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '');
    vi.resetModules();

    const { App } = await import('../App');
    render(<App />);

    expect(screen.getByRole('heading', { name: /configuration error/i })).toBeInTheDocument();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(/VITE_API_BASE_URL/);
    expect(alert).toHaveTextContent(/frontend\/\.env/i);
    expect(alert).toHaveTextContent(/\.env\.example/i);
    expect(alert).toHaveTextContent(/restart/i);
  });

  it('renders the same configuration error screen when VITE_API_BASE_URL is whitespace only', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '   ');
    vi.resetModules();

    const { App } = await import('../App');
    render(<App />);

    expect(screen.getByRole('heading', { name: /configuration error/i })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/VITE_API_BASE_URL/);
  });
});
