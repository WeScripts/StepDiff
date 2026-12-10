import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';

describe('StepDiff App', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url === '/api/status') {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              watchRoot: '.',
              storageDir: '.stepdiff',
              relayUrl: 'http://localhost:3045',
              relayConnected: false,
              paused: false,
              activeTaskId: null,
              activeStep: null,
              trackedFiles: 12,
              runCount: 0,
            }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({ runs: [] }),
        });
      })
    );
  });

  it('renders StepDiff header and waiting state', async () => {
    render(<App />);
    expect(screen.getByText('StepDiff')).toBeInTheDocument();
    expect(await screen.findByText('Waiting for Step Snapshots')).toBeInTheDocument();
  });
});
