import { hourOf, inHours } from '../core/clock';
import type { GuardDef, ResidentDef, ScheduleBlock } from '../core/types';

export function blockIndexAt(day: readonly ScheduleBlock[], hour: number): number {
  let best = day.length - 1;
  for (let i = 0; i < day.length; i++) if (day[i].from <= hour) best = i;
  return best;
}
/** Hours until the block at `index` hands over to the next one. */
export function hoursLeft(day: readonly ScheduleBlock[], index: number, hour: number): number {
  const next = day[(index + 1) % day.length].from, d = next - hour;
  return d > 0 ? d : d + 24;
}
export const blockAt = (r: ResidentDef, time: number) => r.schedule[blockIndexAt(r.schedule, hourOf(time))];
export const onDuty = (g: GuardDef, time: number) => inHours(hourOf(time), g.from, g.to);

export const isAsleep = (b: ScheduleBlock) => b.activity === 'sleep';
/** `away` arms when nobody is home, `night` when everyone at home is asleep or out, `always` around the clock. */
export function shouldArm(mode: 'away' | 'night' | 'always', residents: readonly ResidentDef[], time: number): boolean {
  if (mode === 'always') return true;
  return residents.every((r) => { const b = blockAt(r, time); return b.activity === 'away' || (mode === 'night' && isAsleep(b)); });
}
