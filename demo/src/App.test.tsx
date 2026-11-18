import { screen, render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('demo app', () => {
  it('asks for consent, then remembers the decision', async () => {
    render(<App />);
    const banner = screen.getByRole('region', { name: /asks before it remembers you/i });
    await userEvent.click(within(banner).getByRole('button', { name: 'Reject all' }));
    expect(screen.queryByRole('region', { name: /asks before it remembers you/i })).toBeNull();
    expect(document.cookie).toContain('rcm_consent=');
  });

  it('creates a cookie from the form and lists it', async () => {
    render(<App />);
    await userEvent.type(screen.getByLabelText('Name'), 'demo_cookie');
    await userEvent.type(screen.getByLabelText('Value'), 'hello');
    await userEvent.click(screen.getByRole('button', { name: /set cookie/i }));
    expect(await screen.findByText('demo_cookie', { selector: 'code' })).toBeInTheDocument();
    expect(document.cookie).toContain('demo_cookie=hello');
  });

  it('shows validation problems before writing', async () => {
    render(<App />);
    await userEvent.type(screen.getByLabelText('Name'), 'bad name');
    expect(await screen.findByText('invalid-name')).toBeInTheDocument();
  });

  it('navigates between pages via the hash', async () => {
    render(<App />);
    await userEvent.click(screen.getByRole('link', { name: 'Consent' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Consent' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Consent' })).toHaveAttribute('aria-current', 'page');
    window.location.hash = '';
  });
});
