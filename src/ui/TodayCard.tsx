import type { Workout } from '../domain/types';
import { DAY_LABEL } from './format';

interface TodayCardProps {
  workout: Workout;
  doneToday: boolean;
  onStart: () => void;
  onOpen: () => void;
}

/** Today's workout at the top of the Dashboard, so starting it still takes one tap. */
export function TodayCard({ workout, doneToday, onStart, onOpen }: TodayCardProps) {
  const minutes = Math.max(1, Math.round(workout.estimatedSeconds / 60));
  return (
    <section className="dash-card night today-card" aria-labelledby="today-workout">
      <h2 className="dash-label" id="today-workout">
        Today’s workout
      </h2>
      <p className="today-title">{doneToday ? 'Done for today' : DAY_LABEL[workout.dayType]}</p>
      <p className="today-sub">
        {doneToday ? `Tomorrow: ${DAY_LABEL[workout.dayType]}` : `About ${minutes} minutes, ${workout.exercises.length} exercises`}
      </p>
      {!doneToday && (
        <button className="primary-button" onClick={onStart}>
          Start workout
        </button>
      )}
      <button className="text-button" onClick={onOpen}>
        {doneToday ? 'See tomorrow’s exercises' : 'See the exercises'}
      </button>
    </section>
  );
}
