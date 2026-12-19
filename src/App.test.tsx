import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App', () => {
  it('рендерит каркас', () => {
    render(<App />);
    expect(screen.getByText(/Каркас готов/)).toBeInTheDocument();
  });
});
