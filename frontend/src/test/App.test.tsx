import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../App';

describe('App smoke test', () => {
  it('renders EventHub without crashing', () => {
    render(<App />);
    expect(screen.getByText(/EventHub/i)).toBeInTheDocument();
  });
});
