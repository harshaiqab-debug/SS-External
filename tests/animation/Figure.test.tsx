import { render, screen } from '@testing-library/react';
import { Figure } from '../../src/animation/Figure';

test('Figure renders an svg with a title naming the exercise', () => {
  render(<Figure variationId="goblet-squat" playing={false} />);
  expect(screen.getAllByTitle(/goblet squat/i).length).toBeGreaterThan(0);
});

test('Figure draws the body as line segments', () => {
  const { container } = render(<Figure variationId="push-up" playing={false} />);
  expect(container.querySelectorAll('line[data-part]').length).toBeGreaterThanOrEqual(10);
});

test('Figure highlights working muscles, draws feet and a movement arrow', () => {
  const { container } = render(<Figure variationId="goblet-squat" playing={false} />);
  expect(container.querySelectorAll('[data-highlight]').length).toBeGreaterThan(0);
  expect(container.querySelector('[data-part="footR"]')).not.toBeNull();
  expect(container.querySelector('[data-arrow]')).not.toBeNull();
});

test('decorative thumbnails have no accessible name and no arrow', () => {
  const { container } = render(<Figure variationId="goblet-squat" playing={false} decorative />);
  expect(container.querySelector('title')).toBeNull();
  expect(container.querySelector('[data-arrow]')).toBeNull();
});
