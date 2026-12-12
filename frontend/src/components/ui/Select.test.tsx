import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Select } from './Select';

describe('Select', () => {
  it('links hint text via aria-describedby when no error is present', () => {
    render(
      <Select label="Category" hint="Choose one category">
        <option value="concert">Concert</option>
      </Select>,
    );

    const select = screen.getByLabelText('Category');
    expect(select).toHaveAttribute('aria-invalid', 'false');
    const describedBy = select.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)).toHaveTextContent('Choose one category');
  });

  it('switches aria-describedby to the error message and marks aria-invalid when error is set', () => {
    render(
      <Select label="Category" hint="Choose one category" error="Category is required">
        <option value="">Select</option>
      </Select>,
    );

    const select = screen.getByLabelText('Category');
    expect(select).toHaveAttribute('aria-invalid', 'true');
    const describedBy = select.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)).toHaveTextContent('Category is required');
    expect(screen.queryByText('Choose one category')).not.toBeInTheDocument();
  });

  it('omits aria-describedby when neither hint nor error is provided', () => {
    render(
      <Select label="Sort">
        <option value="asc">Ascending</option>
      </Select>,
    );

    expect(screen.getByLabelText('Sort')).not.toHaveAttribute('aria-describedby');
  });
});
