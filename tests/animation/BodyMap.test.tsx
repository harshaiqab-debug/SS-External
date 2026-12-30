import { render, screen } from '@testing-library/react';
import { BodyMap } from '../../src/animation/BodyMap';
import { MUSCLE_NAME, type Muscle } from '../../src/domain/muscles';

test('BodyMap lights the main and helping muscles and names them', () => {
  const { container } = render(<BodyMap main={['chest']} helping={['triceps']} />);
  expect(screen.getByRole('img', { name: /chest.*triceps/i })).toBeInTheDocument();
  expect(container.querySelectorAll('[data-muscle="chest"].map-main').length).toBeGreaterThan(0);
  expect(container.querySelectorAll('[data-muscle="triceps"].map-helping').length).toBeGreaterThan(0);
  expect(container.querySelectorAll('[data-muscle="quads"].map-main, [data-muscle="quads"].map-helping')).toHaveLength(0);
});

test('BodyMap can show every muscle', () => {
  const all = Object.keys(MUSCLE_NAME) as Muscle[];
  const { container } = render(<BodyMap main={all} />);
  all.forEach((m) => expect(container.querySelector(`[data-muscle="${m}"].map-main`), m).not.toBeNull());
});
