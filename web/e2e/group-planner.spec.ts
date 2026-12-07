import { expect, test } from '@playwright/test';
import { addGroupItem, changeGroupItemTime, changeGroupWindow, moveGroupItem, regenerateGroup, removeGroupItem, swapGroupItem, type GroupSwapCycles } from '../src/lib/group-planner';
import { activityAlternatives } from '../src/lib/local-planner';
import type { Group } from '../src/lib/group-api';

function example(): Group {
  return {
    id: 'group', owner_id: 'alex', name: 'Together', revision: 3,
    created_at: '', updated_at: '', assignments: { done: ['alex'], locked: ['blair'], open: ['alex'] },
    session: {
      id: 'session', createdAt: Date.now(), mode: 'social', start: '14:00', end: '16:00', source: 'curated', phase: 'review', priorities: '', budget: 'free', energy: 'low', place: 'anywhere',
      items: [
        { id: 'done', title: 'Lunch', description: 'Lunch together', start_time: '14:00', end_time: '14:30', locked: false, status: 'done' },
        { id: 'open', title: 'Free time', description: 'Pick something', start_time: '14:30', end_time: '15:30', locked: false, status: 'pending' },
        { id: 'locked', title: 'Meet a friend', description: 'At the park', start_time: '15:30', end_time: '16:00', locked: true, status: 'pending' },
      ],
    },
  };
}
function continuous(group: Group) {
  let cursor = group.session.start;
  for (const item of group.session.items) { expect(item.start_time).toBe(cursor); expect(item.end_time > item.start_time).toBe(true); cursor = item.end_time; }
  expect(cursor).toBe(group.session.end);
  const ids = new Set(group.session.items.map(item => item.id));
  expect(Object.keys(group.assignments).every(id => ids.has(id))).toBe(true);
}

test('regeneration preserves completed and locked objects and assignments while fitting must dos', () => {
  const group = example();
  const next = regenerateGroup(group, [{ title: 'Book tickets', duration_minutes: 20 }], 7);
  expect(next.session.items.find(item => item.id === 'done')).toEqual(group.session.items[0]);
  expect(next.session.items.find(item => item.id === 'locked')).toEqual(group.session.items[2]);
  expect(next.assignments.done).toEqual(['alex']); expect(next.assignments.locked).toEqual(['blair']);
  const must = next.session.items.find(item => item.title === 'Book tickets')!;
  expect(must).toBeTruthy();
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  expect(minutes(must.end_time) - minutes(must.start_time)).toBe(20);
  expect(next.assignments.open).toBeUndefined(); continuous(next);
  expect(group.session.mustDos).toBeUndefined(); expect(group.session.items).toHaveLength(3);
});

test('impossible or duplicate must dos reject the change without losing the original plan', () => {
  const group = example(), before = JSON.stringify(group);
  expect(() => regenerateGroup(group, [{ title: 'Too long', duration_minutes: 90 }])).toThrow(/do not fit/);
  expect(() => regenerateGroup(group, [{ title: ' Lunch ', duration_minutes: 20 }])).toThrow(/duration/);
  expect(() => regenerateGroup(group, [{ title: 'Tickets', duration_minutes: 10 }, { title: ' tickets ', duration_minutes: 10 }])).toThrow(/only once/);
  expect(JSON.stringify(group)).toBe(before);
});

test('add, reorder and remove retain a continuous window and clean stale assignments', () => {
  let group = addGroupItem(example(), 'open', { title: 'Coffee', duration_minutes: 15 }, 'At home');
  const added = group.session.items.find(item => item.title === 'Coffee')!;
  continuous(group); expect(group.session.items).toHaveLength(4);
  group.assignments[added.id] = ['blair'];
  group = moveGroupItem(group, added.id, -1); continuous(group);
  expect(group.session.items[1].id).toBe(added.id); expect(group.assignments[added.id]).toEqual(['blair']);
  group = removeGroupItem(group, added.id); continuous(group);
  expect(group.assignments[added.id]).toBeUndefined(); expect(group.session.items).toHaveLength(3);
  expect(group.session.items[0]).toEqual(example().session.items[0]); expect(group.session.items[2]).toEqual(example().session.items[2]);
});

test('edits cannot remove anchors, cross anchors or resize required activity durations', () => {
  const group = example();
  expect(() => moveGroupItem(group, 'open', -1)).toThrow(/Unlock/);
  expect(() => removeGroupItem(group, 'done')).toThrow(/Unlock/);
  expect(() => addGroupItem(group, 'locked', { title: 'Coffee', duration_minutes: 5 }, 'At home')).toThrow(/Choose an unlocked/);
  expect(() => addGroupItem(group, 'open', { title: 'Coffee', duration_minutes: 60 }, 'At home')).toThrow(/fewer minutes/);
  group.session.mustDos = [{ title: 'Free time', duration_minutes: 60 }];
  expect(() => removeGroupItem(group, 'open')).toThrow(/must-do/);
  expect(() => addGroupItem(group, 'open', { title: 'Coffee', duration_minutes: 5 }, 'At home')).toThrow(/not a must-do/);
});

test('swapping cycles back to the first option without changing IDs, assignments, times or anchors', () => {
  let group = example();
  const original = structuredClone(group), item = group.session.items[1];
  const cycles: GroupSwapCycles = new Map();
  const count = activityAlternatives(group.session, item, group.session.items.filter(value => value.id !== item.id).map(value => value.title)).length;
  expect(count).toBeGreaterThan(1);
  for (let i = 0; i < count * 20; i++) { group = swapGroupItem(group, item.id, cycles); continuous(group); }
  expect(group.session.items).toEqual(original.session.items); expect(group.assignments).toEqual(original.assignments);
  expect(swapGroupItem(group, 'locked', cycles)).toBe(group); expect(swapGroupItem(group, 'done', cycles)).toBe(group);
  group.session.mustDos = [{ title: item.title, duration_minutes: 60 }]; expect(swapGroupItem(group, item.id, cycles)).toBe(group);
});

test('group times support 6:45 to 8:45, 60 minutes, 90 minutes and custom durations', () => {
  const group = example();group.session.items=group.session.items.map(item=>({...item,locked:false,status:'pending'}));
  for (const end of ['07:45','08:15','08:45','08:02']) {
    const next=changeGroupWindow(group,'06:45',end);continuous(next);
    expect(next.session.start).toBe('06:45');expect(next.session.end).toBe(end);
    expect(next.session.items.map(item=>[item.id,item.title,item.description])).toEqual(group.session.items.map(item=>[item.id,item.title,item.description]));
    expect(next.assignments).toEqual(group.assignments);
  }
  const shortest=changeGroupWindow(group,'06:45','07:00');continuous(regenerateGroup(shortest));
});

test('resizing preserves anchors and required durations, and rejects an impossible range', () => {
  const group=example();group.session.mustDos=[{title:'Free time',duration_minutes:60}];
  expect(()=>changeGroupWindow(group,'06:45','08:45')).toThrow(/inside the new time range/);
  expect(()=>changeGroupWindow(group,'14:00','15:00')).toThrow();
  const next=changeGroupWindow(group,'14:00','16:00');continuous(next);expect(next.session.items).toEqual(group.session.items);
  expect(()=>changeGroupWindow(group,'22:00','01:00')).toThrow(/same-day/);
});

test('activity timing edits adjust open neighbors and preserve the total window', () => {
  const group=example();group.session.items=group.session.items.map(item=>({...item,locked:false,status:'pending'}));
  const next=changeGroupItemTime(group,'open','14:45','15:15');continuous(next);
  expect(next.session.items.map(item=>[item.start_time,item.end_time])).toEqual([['14:00','14:45'],['14:45','15:15'],['15:15','16:00']]);
  expect(next.assignments).toEqual(group.assignments);
  expect(()=>changeGroupItemTime(example(),'open','14:45','15:15')).toThrow(/neighboring/);
});
