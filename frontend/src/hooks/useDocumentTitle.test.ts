import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useDocumentTitle } from './useDocumentTitle';

describe('useDocumentTitle', () => {
  afterEach(() => {
    document.title = '';
  });

  it('sets document.title with the EventHub suffix and updates on change', () => {
    const { rerender } = renderHook(({ title }) => useDocumentTitle(title), {
      initialProps: { title: 'Events' },
    });

    expect(document.title).toBe('Events | EventHub');

    rerender({ title: 'My Bookings' });
    expect(document.title).toBe('My Bookings | EventHub');
  });
});
