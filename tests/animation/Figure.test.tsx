import { render, screen } from '@testing-library/react';
import { Figure, FigureSteps } from '../../src/animation/Figure';
import { VARIATIONS } from '../../src/domain/library';
import { MUSCLES } from '../../src/domain/muscles';

test('Figure renders an svg with a title naming the exercise', () => {
  render(<Figure variationId="goblet-squat" playing={false} />);
  expect(screen.getAllByTitle(/goblet squat/i).length).toBeGreaterThan(0);
});

test('Figure draws every part of the body', () => {
  const { container } = render(<Figure variationId="push-up" playing={false} />);
  expect(container.querySelectorAll('[data-part]').length).toBeGreaterThanOrEqual(10);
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

test('every exercise lights up all of its main muscles on the figure', () => {
  for (const id of Object.keys(VARIATIONS)) {
    const { container, unmount } = render(<Figure variationId={id} playing={false} />);
    MUSCLES[id].main.forEach((m) => expect(container.querySelector(`[data-highlight="${m}"]`), `${id} ${m}`).not.toBeNull());
    unmount();
  }
});

test('FigureSteps shows start and finish pictures for a move, none for a hold', () => {
  const { container, rerender } = render(<FigureSteps variationId="db-curl" />);
  expect(screen.getByText('Start')).toBeInTheDocument();
  expect(screen.getByText('Finish')).toBeInTheDocument();
  expect(container.querySelectorAll('svg')).toHaveLength(2);
  rerender(<FigureSteps variationId="plank" />);
  expect(container.querySelector('svg')).toBeNull();
});
