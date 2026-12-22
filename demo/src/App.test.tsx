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

  it('ties errors to their field', async () => {
    render(<App />);
    const name = screen.getByLabelText('Name');
    await userEvent.type(name, 'bad name');
    expect(name).toBeInvalid();
    expect(name).toHaveAccessibleDescription(/invalid-name/);
  });

  it('skips to the content without leaving the page', async () => {
    window.location.hash = '#/consent';
    render(<App />);
    await userEvent.click(screen.getByRole('link', { name: 'Skip to content' }));
    expect(screen.getByRole('main')).toHaveFocus();
    expect(screen.getByRole('heading', { level: 1, name: 'Consent' })).toBeInTheDocument();
    window.location.hash = '';
  });

  it('switches the theme with the arrow keys and reports the guard at work', async () => {
    window.location.hash = '#/playground';
    render(<App />);
    screen.getByRole('radio', { name: 'System theme' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Dark theme' })).toBeChecked();
    expect(document.documentElement.dataset.theme).toBe('dark');

    await userEvent.click(screen.getByRole('button', { name: 'Reject all' }));
    await userEvent.click(screen.getByRole('button', { name: /let a script set _ga/i }));
    expect(await screen.findByText('deleted')).toBeInTheDocument();
    expect(document.cookie).not.toContain('_ga');
    window.location.hash = '';
  });

  it('navigates between pages via the hash', async () => {
    render(<App />);
    await userEvent.click(screen.getByRole('link', { name: 'Consent' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Consent' })).toBeInTheDocument();
    expect(document.title).toMatch(/^Consent/);
    expect(screen.getByRole('link', { name: 'Consent' })).toHaveAttribute('aria-current', 'page');
    window.location.hash = '';
  });
});
