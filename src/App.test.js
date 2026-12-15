import { render, screen } from '@testing-library/react';
import App from './App';

test('renders WasteLoop brand and home page', () => {
  render(<App />);
  expect(screen.getByText('WasteLoop')).toBeInTheDocument();
  expect(screen.getByText(/welcome to wasteloop/i)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /browse items/i })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /marketplace/i })).toBeInTheDocument();
});
