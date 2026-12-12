import { useEffect } from 'react';

const APP_NAME = 'EventHub';

/**
 * Sets a consistent per-route document title (`<Page> | EventHub`) for browser
 * tabs and screen-reader route announcements.
 */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} | ${APP_NAME}`;
  }, [title]);
}
