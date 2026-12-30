import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryStorage } from '@/__tests__/utils/memoryStorage';

vi.mock('@/services/workoutService', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/services/workoutService')>();
  return {
    ...original,
    fetchRoutines: vi.fn(), saveTarget: vi.fn(), fetchWorkouts: vi.fn(), fetchWorkout: vi.fn(), startWorkout: vi.fn(),
    saveSet: vi.fn(), addSet: vi.fn(), saveNote: vi.fn(), finishWorkout: vi.fn(), deleteWorkout: vi.fn(), fetchExercises: vi.fn(),
    fetchExerciseHistory: vi.fn(), fetchTotals: vi.fn(), fetchReplacements: vi.fn(), replaceExercise: vi.fn(),
  };
});
vi.mock('@/services/planService', () => ({ fetchPlan: vi.fn() }));
vi.mock('@/services/feedbackService', () => ({ notify: vi.fn() }));
vi.mock('@/services/restAlarm', () => ({
  unlockAudio: vi.fn(), playTones: vi.fn(), scheduleAlarm: vi.fn(async () => false), cancelAlarm: vi.fn(async () => undefined),
}));
vi.mock('@/services/mapStyleService', () => ({
  loadMapStyle: () => 'standard',
  styleToThemeClass: () => 'theme-standard',
}));
const route = vi.hoisted(() => ({ name: 'Workout', query: {} as Record<string, string>, params: {} as Record<string, string> }));
const push = vi.hoisted(() => vi.fn());
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ push }) }));

import * as service from '@/services/workoutService';
import type { Exercise, Routine, Workout, WorkoutExercise, WorkoutSet, WorkoutSummary } from '@/services/workoutService';
import { fetchPlan } from '@/services/planService';
import { notify } from '@/services/feedbackService';
import WorkoutPage from './WorkoutPage.vue';
import WorkoutHistoryPage from './WorkoutHistoryPage.vue';
import WorkoutDetailPage from './WorkoutDetailPage.vue';

const mocked = vi.mocked(service);

const stubs = {
  IonPage: { template: '<div><slot /></div>' },
  IonContent: { template: '<div><slot /></div>' },
  'router-link': RouterLinkStub,
};

const exercise = (id: number, name: string, fields: Partial<Exercise> = {}): Exercise => ({
  id, name, measure: 'REPS', load: 'WEIGHTED', per_dumbbell: false, one_sided: false, ...fields,
});

const set = (id: number, set_number: number, fields: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id, set_number, side: 'BOTH', target_amount: 10, target_weight_kg: 20, amount: null, weight_kg: null, skipped: false, ...fields,
});

const item = (id: number, of: Exercise, sets: WorkoutSet[]): WorkoutExercise => ({
  id, position: id, exercise: of, rest_sec: 90, note: null, replaces: null, can_replace: false, sets, last_date: null, last_note: null, last_sets: [],
});

const summary = (fields: Partial<WorkoutSummary> = {}): WorkoutSummary => ({
  id: 1, routine_name: 'Example Upper Body', training_id: null, started_at: '2026-01-05T18:00:00', finished_at: null,
  sets_done: 0, set_count: 4, sets_skipped: 0, total_weight_kg: 0, ...fields,
});

/** A press of one set, a row of one set on each side, and assisted pull-ups of one set. */
const workout = (fields: Partial<Workout> = {}): Workout => ({
  ...summary(), body_weight_kg: 70, asks_rpe: false,
  exercises: [
    item(1, exercise(1, 'Example Press', { per_dumbbell: true }), [set(11, 1)]),
    item(2, exercise(2, 'Example Row', { one_sided: true }), [set(21, 1, { side: 'LEFT' }), set(22, 1, { side: 'RIGHT' })]),
    item(3, exercise(3, 'Example Pull-up', { load: 'ASSISTED' }), [set(31, 1, { target_amount: 8, target_weight_kg: -20 })]),
  ],
  ...fields,
});

const routine = (id: number, name: string, training_type: string): Routine => ({
  id, name, training_type,
  exercises: [{
    position: 1, exercise: exercise(id, 'Example Press'), rest_sec: 90,
    sets: [{ id: 50 + id, set_number: 1, target_amount: 10, target_weight_kg: 20 }],
  }],
});

let mounted: VueWrapper[] = [];

/** Mounts a page and waits for its data. */
const open = async (page: unknown): Promise<VueWrapper> => {
  const wrapper = mount(page as typeof WorkoutPage, { global: { stubs } });
  mounted.push(wrapper);
  await flushPromises();
  return wrapper;
};

/** Types in a field and leaves it. */
const type = async (wrapper: VueWrapper, label: string, text: string): Promise<void> => {
  const input = wrapper.find(`input[aria-label="${label}"]`);
  (input.element as HTMLInputElement).value = text;
  await input.trigger('input');
  await input.trigger('change');
  await flushPromises();
};

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
  vi.resetAllMocks();
  Object.assign(route, { name: 'Workout', query: {}, params: {} });
  mocked.fetchWorkouts.mockResolvedValue([summary()]);
  mocked.fetchWorkout.mockImplementation(async () => workout());
  mocked.fetchRoutines.mockResolvedValue([routine(1, 'Example Upper Body', 'CROSS_TRAINING'), routine(2, 'Example Lower Body', 'LEG_DAY')]);
});

afterEach(() => {
  mounted.forEach((wrapper) => wrapper.unmount());
  mounted = [];
});

describe('WorkoutPage without an open workout', () => {
  beforeEach(() => {
    mocked.fetchWorkouts.mockResolvedValue([summary({ finished_at: '2026-01-05T19:00:00' })]);
  });

  it('lists the routines and starts one', async () => {
    mocked.startWorkout.mockResolvedValue(workout());
    const wrapper = await open(WorkoutPage);
    expect(wrapper.findAll('.routine-card h2').map((title) => title.text())).toEqual(['Example Upper Body', 'Example Lower Body']);
    expect(wrapper.find('.targets').text()).toBe('10 × 20 kg');
    await wrapper.find('.start').trigger('click');
    await flushPromises();
    expect(mocked.startWorkout).toHaveBeenCalledWith(1, undefined);
    expect(wrapper.findAll('.exercise-card')).toHaveLength(3);
  });

  it('starts the workout of the training of the address, with its routines only', async () => {
    route.query = { training: '7' };
    vi.mocked(fetchPlan).mockResolvedValue({ weeks: [{ trainings: [{ id: 7, type: 'LEG_DAY' }] }] } as never);
    mocked.startWorkout.mockResolvedValue(workout());
    const wrapper = await open(WorkoutPage);
    expect(wrapper.findAll('.routine-card h2').map((title) => title.text())).toEqual(['Example Lower Body']);
    await wrapper.find('.start').trigger('click');
    expect(mocked.startWorkout).toHaveBeenCalledWith(2, 7);
  });

  it('edits a target, and refuses what is not a number', async () => {
    const wrapper = await open(WorkoutPage);
    await wrapper.find('.routine-card .link-button').trigger('click');
    await type(wrapper, 'Example Press, set 1, target weight in kg', '22,5');
    expect(mocked.saveTarget).toHaveBeenCalledWith(51, 10, 22.5);
    await type(wrapper, 'Example Press, set 1, target repetitions', '');
    expect(mocked.saveTarget).toHaveBeenCalledTimes(1);
  });

  it('says how to import a routine when there is none', async () => {
    mocked.fetchRoutines.mockResolvedValue([]);
    expect((await open(WorkoutPage)).text()).toContain('kishin routine import');
  });
});

describe('WorkoutPage with an open workout', () => {
  it('saves each number, and starts the rest when the set is complete', async () => {
    const wrapper = await open(WorkoutPage);
    await type(wrapper, 'Set 1, repetitions', '9');
    expect(mocked.saveSet).toHaveBeenLastCalledWith(11, { amount: 9 });
    expect(wrapper.find('.rest-bar').exists()).toBe(false);
    await type(wrapper, 'Set 1, weight in kg', '22,5');
    expect(mocked.saveSet).toHaveBeenLastCalledWith(11, { weight_kg: 22.5 });
    expect(wrapper.find('.rest-bar').text()).toContain('1:30');
    expect(wrapper.find('.rest-bar').text()).toContain('next: Example Row, set 1, left');
    expect(wrapper.find('.subtitle').text()).toContain('1/4 sets');
    await wrapper.find('.rest-bar button').trigger('click');
    expect(wrapper.find('.rest-bar').exists()).toBe(false);
  });

  it('counts the elapsed time and the weight lifted', async () => {
    vi.useFakeTimers({ now: new Date('2026-01-05T19:02:05Z'), toFake: ['Date', 'setInterval', 'clearInterval'] });
    try {
      const wrapper = await open(WorkoutPage);
      const values = () => wrapper.findAll('.session-stats dd').map((value) => value.text());
      expect(values()).toEqual(['1:02:05', '0 kg']);
      await type(wrapper, 'Set 1, repetitions', '10');
      await type(wrapper, 'Set 1, weight in kg', '20');
      vi.advanceTimersByTime(3000);
      await flushPromises();
      expect(values()).toEqual(['1:02:08', '400 kg']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('enters the target with one tap, and rests after the second side only', async () => {
    const wrapper = await open(WorkoutPage);
    const buttons = wrapper.findAll('.exercise-card')[1]!.findAll('.as-target');
    await buttons[0]!.trigger('click');
    await flushPromises();
    expect(mocked.saveSet.mock.calls).toEqual([[21, { weight_kg: 20 }], [21, { amount: 10 }]]);
    expect(wrapper.find('.rest-bar').exists()).toBe(false);
    await buttons[1]!.trigger('click');
    await flushPromises();
    expect(wrapper.find('.rest-bar').exists()).toBe(true);
  });

  it('skips the next set on both sides without a rest, and undoes it', async () => {
    const wrapper = await open(WorkoutPage);
    const card = wrapper.findAll('.exercise-card')[1]!;
    expect(card.find('.skip-set').text()).toBe('Skip set 1');
    await card.find('.skip-set').trigger('click');
    await flushPromises();
    expect(mocked.saveSet.mock.calls).toEqual([[21, { skipped: true }], [22, { skipped: true }]]);
    expect(card.findAll('.skipped-text')).toHaveLength(2);
    expect(card.find('.skip-set').exists()).toBe(false);
    expect(card.classes()).toContain('done');
    expect(wrapper.find('.rest-bar').exists()).toBe(false);
    expect(wrapper.find('.subtitle').text()).toContain('0/2 sets · 2 skipped');
    await card.find('.undo-skip').trigger('click');
    await flushPromises();
    expect(mocked.saveSet).toHaveBeenLastCalledWith(21, { skipped: false });
    expect(card.findAll('.skipped-text')).toHaveLength(1);
    expect(wrapper.find('.subtitle').text()).toContain('0/3 sets · 1 skipped');
  });

  it('keeps the side already entered when the set is skipped', async () => {
    const wrapper = await open(WorkoutPage);
    const card = wrapper.findAll('.exercise-card')[1]!;
    await card.find('.as-target').trigger('click');
    await flushPromises();
    mocked.saveSet.mockClear();
    await card.find('.skip-set').trigger('click');
    await flushPromises();
    expect(mocked.saveSet.mock.calls).toEqual([[22, { skipped: true }]]);
  });

  it('updates a running rest when the next set is skipped', async () => {
    const wrapper = await open(WorkoutPage);
    await wrapper.find('.as-target').trigger('click');
    await flushPromises();
    await wrapper.findAll('.exercise-card')[1]!.find('.skip-set').trigger('click');
    await flushPromises();
    expect(wrapper.find('.rest-bar').text()).toContain('next: Example Pull-up, set 1');
    await wrapper.findAll('.exercise-card')[2]!.find('.skip-set').trigger('click');
    await flushPromises();
    expect(wrapper.find('.rest-bar').exists()).toBe(false);
  });

  it('adds a set to an exercise, and says when the server cannot be reached', async () => {
    const wrapper = await open(WorkoutPage);
    const card = wrapper.findAll('.exercise-card')[0]!;
    mocked.addSet.mockResolvedValueOnce([set(12, 2)]);
    await card.find('.add-set').trigger('click');
    await flushPromises();
    expect(mocked.addSet).toHaveBeenCalledWith(1);
    expect(card.findAll('.set-row')).toHaveLength(2);
    expect(wrapper.find('.subtitle').text()).toContain('0/5 sets');
    mocked.addSet.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await card.find('.add-set').trigger('click');
    await flushPromises();
    expect(card.findAll('.set-row')).toHaveLength(2);
    expect(notify).toHaveBeenCalledWith('The server cannot be reached.', 'error');
  });

  describe('replacing an exercise', () => {
    const machine = exercise(9, 'Example Machine Press');

    beforeEach(() => {
      const before = workout();
      before.exercises[0]!.can_replace = true;
      const after = workout();
      after.exercises[0] = { ...item(1, machine, [set(19, 1, { target_amount: 12, target_weight_kg: 40 })]), can_replace: true, replaces: 'Example Press' };
      mocked.fetchWorkout.mockImplementation(async () => structuredClone(before));
      mocked.replaceExercise.mockImplementation(async () => structuredClone(after));
      mocked.fetchReplacements.mockResolvedValue({
        muscles: ['chest', 'triceps'],
        alternatives: [
          { exercise: machine, rest_sec: 75, sets: [{ target_amount: 12, target_weight_kg: 40 }], last_date: '2026-01-02T18:00:00', original: false },
          { exercise: exercise(8, 'Example Push-up', { load: 'BODYWEIGHT' }), rest_sec: 60, sets: [{ target_amount: 15, target_weight_kg: null }], last_date: null, original: false },
        ],
      });
    });

    it('lists the group and puts the chosen exercise in its place', async () => {
      const wrapper = await open(WorkoutPage);
      expect(wrapper.findAll('.replace-exercise')).toHaveLength(1);
      await wrapper.find('.replace-exercise').trigger('click');
      await flushPromises();
      expect(mocked.fetchReplacements).toHaveBeenCalledWith(1);
      expect(wrapper.find('.replace .intro').text()).toBe('Replace Example Press in this workout (chest, triceps):');
      const choices = wrapper.findAll('.alternative');
      expect(choices.map((choice) => choice.find('strong').text())).toEqual(['Example Machine Press', 'Example Push-up']);
      expect(choices[0]!.text()).toContain('12 × 40 kg');
      expect(choices[0]!.text()).toContain('last done 2 Jan');
      expect(choices[1]!.text()).toContain('never done');
      await choices[0]!.trigger('click');
      await flushPromises();
      expect(mocked.replaceExercise).toHaveBeenCalledWith(1, 9);
      const card = wrapper.findAll('.exercise-card')[0]!;
      expect(card.find('h2').text()).toBe('Example Machine Press');
      expect(card.find('.replaces').text()).toBe('instead of Example Press');
      expect(card.find('.replace').exists()).toBe(false);
    });

    it('is offered only while no number is entered', async () => {
      const wrapper = await open(WorkoutPage);
      await wrapper.find('.replace-exercise').trigger('click');
      await type(wrapper, 'Set 1, repetitions', '9');
      expect(wrapper.find('.replace').exists()).toBe(false);
      expect(wrapper.find('.replace-exercise').exists()).toBe(false);
      await type(wrapper, 'Set 1, repetitions', '');
      expect(wrapper.find('.replace-exercise').exists()).toBe(true);
    });

    it('keeps the exercise when it is cancelled or a change is not sent', async () => {
      const wrapper = await open(WorkoutPage);
      await wrapper.find('.replace-exercise').trigger('click');
      await flushPromises();
      await wrapper.find('.cancel-replace').trigger('click');
      expect(wrapper.find('.replace').exists()).toBe(false);

      mocked.saveSet.mockRejectedValue(new TypeError('Failed to fetch'));
      await wrapper.findAll('.exercise-card')[1]!.find('.as-target').trigger('click');
      await flushPromises();
      await wrapper.find('.replace-exercise').trigger('click');
      await flushPromises();
      await wrapper.find('.alternative').trigger('click');
      await flushPromises();
      expect(mocked.replaceExercise).not.toHaveBeenCalled();
      expect(notify).toHaveBeenCalledWith('The server cannot be reached.', 'error');
    });

    it('says why the list cannot be read', async () => {
      mocked.fetchReplacements.mockRejectedValue(new TypeError('Failed to fetch'));
      const wrapper = await open(WorkoutPage);
      await wrapper.find('.replace-exercise').trigger('click');
      await flushPromises();
      expect(wrapper.find('.replace .error').text()).toBe('The server cannot be reached.');
    });
  });

  it('stores assistance as a negative weight and shows the total', async () => {
    const wrapper = await open(WorkoutPage);
    const card = wrapper.findAll('.exercise-card')[2]!;
    expect(card.find('.set-target').text()).toContain('8 × −20 kg');
    expect(card.find('.set-target').text()).toContain('total 50 kg');
    await type(wrapper, 'Set 1, assistance in kg', '15');
    expect(mocked.saveSet).toHaveBeenLastCalledWith(31, { weight_kg: -15 });
    expect(card.find('.set-title').text()).toContain('total 55 kg');
  });

  it('marks a wrong number and does not save it', async () => {
    const wrapper = await open(WorkoutPage);
    await type(wrapper, 'Set 1, repetitions', 'ten');
    expect(mocked.saveSet).not.toHaveBeenCalled();
    expect(wrapper.find('input[aria-label="Set 1, repetitions"]').attributes('aria-invalid')).toBe('true');
  });

  it('keeps numbers entered without network, shows them after reopening, and sends them later', async () => {
    const first = await open(WorkoutPage);
    mocked.saveSet.mockRejectedValue(new TypeError('Failed to fetch'));
    await type(first, 'Set 1, repetitions', '9');
    expect(first.find('.notice').text()).toContain('1 change is kept on this device');
    first.unmount();
    mounted = [];

    mocked.fetchWorkouts.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const second = await open(WorkoutPage);
    expect((second.find('input[aria-label="Set 1, repetitions"]').element as HTMLInputElement).value).toBe('9');

    mocked.saveSet.mockResolvedValue({} as never);
    window.dispatchEvent(new Event('online'));
    await flushPromises();
    expect(mocked.saveSet).toHaveBeenLastCalledWith(11, { amount: 9 });
    expect(second.find('.notice').exists()).toBe(false);
  });

  it('finishes with the RPE when a training is completed', async () => {
    mocked.fetchWorkout.mockImplementation(async () => workout({
      asks_rpe: true, exercises: [item(1, exercise(1, 'Example Press'), [set(11, 1, { amount: 10, weight_kg: 20 }), set(12, 2)])],
      set_count: 2,
    }));
    mocked.finishWorkout.mockResolvedValue({ workout: workout({ id: 1 }), targets_changed: 1 });
    const wrapper = await open(WorkoutPage);
    await wrapper.find('.begin-finish').trigger('click');
    await flushPromises();
    expect(wrapper.find('.finish').text()).toContain('1 set is not entered');
    await wrapper.find('input[type=range]').setValue('7');
    await wrapper.find('.confirm-finish').trigger('click');
    await flushPromises();
    expect(mocked.finishWorkout).toHaveBeenCalledWith(1, 7);
    expect(notify).toHaveBeenCalledWith('Workout finished, 1 target updated.');
    expect(push).toHaveBeenCalledWith('/workout/history/1');
  });

  it.each([[true, 5], [false, null]])('finishes without moving the slider (RPE asked: %s)', async (asks_rpe, sent) => {
    const started = workout({ asks_rpe });
    started.exercises[0]!.sets[0] = set(11, 1, { amount: 10, weight_kg: 20 });
    mocked.fetchWorkout.mockResolvedValue(started);
    mocked.finishWorkout.mockResolvedValue({ workout: workout(), targets_changed: 0 });
    const wrapper = await open(WorkoutPage);
    await wrapper.find('.begin-finish').trigger('click');
    await flushPromises();
    expect(wrapper.find('.confirm-finish').attributes('disabled')).toBeUndefined();
    await wrapper.find('.confirm-finish').trigger('click');
    await flushPromises();
    expect(mocked.finishWorkout).toHaveBeenCalledWith(1, sent);
  });

  it('does not finish while a number is not sent', async () => {
    const wrapper = await open(WorkoutPage);
    mocked.saveSet.mockRejectedValue(new TypeError('Failed to fetch'));
    await wrapper.find('.as-target').trigger('click');
    await flushPromises();
    await wrapper.find('.begin-finish').trigger('click');
    await flushPromises();
    await wrapper.find('.confirm-finish').trigger('click');
    await flushPromises();
    expect(mocked.finishWorkout).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith('The server cannot be reached.', 'error');
  });

  it('deletes after a confirmation', async () => {
    const wrapper = await open(WorkoutPage);
    await wrapper.find('.delete').trigger('click');
    expect(mocked.deleteWorkout).not.toHaveBeenCalled();
    await wrapper.find('.confirm-delete').trigger('click');
    await flushPromises();
    expect(mocked.deleteWorkout).toHaveBeenCalledWith(1);
    expect(wrapper.findAll('.routine-card')).toHaveLength(2);
  });
});

describe('workout history', () => {
  const session = (day: number, volume: number) => ({
    workout_id: day, started_at: `2026-01-0${day}T12:00:00`, volume, one_rep_max_kg: volume / 8, best_weight_kg: 20, note: null, sets: [],
  });
  const tiles = (wrapper: VueWrapper, selector: string) =>
    wrapper.findAll(`${selector} > div`).map((tile) => tile.findAll('dt, dd').map((part) => part.text()));

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-01-14T12:00:00Z'), toFake: ['Date'] });
    mocked.fetchTotals.mockResolvedValue([
      { workout_id: 1, started_at: '2026-01-05T12:00:00', total_weight_kg: 1500 },
      { workout_id: 2, started_at: '2026-01-07T12:00:00', total_weight_kg: 1200 },
      { workout_id: 3, started_at: '2026-01-13T12:00:00', total_weight_kg: 2000 },
    ]);
    mocked.fetchWorkouts.mockResolvedValue([]);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('charts the weight per week and shows the best workout and week', async () => {
    mocked.fetchExercises.mockResolvedValue([]);
    const wrapper = await open(WorkoutHistoryPage);
    const bars = wrapper.findAll('.bar-chart rect title').map((title) => title.text());
    expect(bars).toHaveLength(52);
    expect(bars.slice(-3)).toEqual(['29 Dec: 0', '5 Jan: 2,700', '12 Jan: 2,000']);
    expect(tiles(wrapper, '.records')).toEqual([
      ['Best workout', '2,000 kg', 'Tue 13 Jan 2026'],
      ['Best week of the year', '2,700 kg', 'Week of 5 Jan'],
      ['All workouts', '4,700 kg', '3 finished'],
    ]);
  });

  it('draws assistance below zero after one workout, without a body weight', async () => {
    const pullUp = exercise(3, 'Example Pull-up', { load: 'ASSISTED' });
    mocked.fetchExercises.mockResolvedValue([pullUp]);
    mocked.fetchExerciseHistory.mockResolvedValue({
      exercise: pullUp, sessions: [{ ...session(5, 0), volume: null, one_rep_max_kg: null, best_weight_kg: -20 }],
    });
    const wrapper = await open(WorkoutHistoryPage);
    expect(wrapper.find('.charts').text()).toContain('needs a body weight from Withings');
    expect(wrapper.findAll('.charts h2').map((title) => title.text())).toEqual(['Least assistance per week']);
    const bars = wrapper.findAll('.charts rect');
    expect(bars).toHaveLength(1);
    expect(bars[0]!.text()).toBe('5 Jan: −20 kg');
    expect(Number(bars[0]!.attributes('height'))).toBeGreaterThan(0);
  });

  it('shows repetitions only for a bodyweight exercise', async () => {
    const pushUp = exercise(4, 'Example Push-up', { load: 'BODYWEIGHT' });
    mocked.fetchExercises.mockResolvedValue([pushUp]);
    mocked.fetchExerciseHistory.mockResolvedValue({
      exercise: pushUp, sessions: [5, 7].map((day) => ({ ...session(day, 30), one_rep_max_kg: null, best_weight_kg: null })),
    });
    const wrapper = await open(WorkoutHistoryPage);
    expect(tiles(wrapper, '.exercise-records')).toEqual([['Most repetitions in a workout', '30', 'Mon 5 Jan 2026']]);
    expect(wrapper.find('.charts h2').text()).toBe('Repetitions per week');
    expect(wrapper.findAll('.line-chart')).toHaveLength(0);
  });

  it('shows the finished workouts and the charts of an exercise', async () => {
    mocked.fetchWorkouts.mockResolvedValue([summary({ id: 2 }), summary({ id: 1, finished_at: '2026-01-05T19:00:00', sets_done: 3, total_weight_kg: 1500 })]);
    mocked.fetchExercises.mockResolvedValue([exercise(1, 'Example Press')]);
    mocked.fetchExerciseHistory.mockResolvedValue({ exercise: exercise(1, 'Example Press'), sessions: [session(5, 200), session(7, 225)] });
    const wrapper = await open(WorkoutHistoryPage);
    const rows = wrapper.findAll('ol li');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.text()).toContain('1:00:00 · 1,500 kg · 3/4 sets');
    expect(tiles(wrapper, '.exercise-records')).toEqual([
      ['Best 1RM (estimated)', '28.1 kg', 'Wed 7 Jan 2026'],
      ['Most volume in a workout', '225 kg', 'Wed 7 Jan 2026'],
      ['Heaviest weight', '20 kg', 'Mon 5 Jan 2026'],
    ]);
    expect(wrapper.find('.charts .bar-chart h2').text()).toBe('Volume per week (kg)');
    expect(wrapper.findAll('.line-chart h2').map((title) => title.text())).toEqual([
      'Estimated 1RM per workout', 'Heaviest weight per workout',
    ]);
  });

  it('shows one workout with its targets and results', async () => {
    Object.assign(route, { name: 'WorkoutDetail', params: { id: '1' } });
    const done = workout({ finished_at: '2026-01-05T18:50:00', total_weight_kg: 405 });
    done.exercises[0]!.sets[0] = set(11, 1, { amount: 9, weight_kg: 22.5 });
    done.exercises[0]!.note = 'Example note';
    done.exercises[0]!.replaces = 'Example Machine Press';
    done.exercises[1]!.sets[0] = set(21, 1, { side: 'LEFT', skipped: true });
    mocked.fetchWorkout.mockResolvedValue(done);
    const wrapper = await open(WorkoutDetailPage);
    expect(mocked.fetchWorkout).toHaveBeenCalledWith(1);
    expect(wrapper.text()).toContain('50:00');
    expect(wrapper.text()).toContain('405 kg');
    expect(wrapper.find('tbody tr').findAll('td').map((cell) => cell.text())).toEqual(['1', '10 × 20 kg', '9 × 22.5 kg']);
    expect(wrapper.find('.note').text()).toContain('Example note');
    expect(wrapper.findAll('.replaces').map((line) => line.text())).toEqual(['instead of Example Machine Press']);
    expect(wrapper.findAll('tbody tr')[1]!.text()).toContain('Skipped');
  });
});
