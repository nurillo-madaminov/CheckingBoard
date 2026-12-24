import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  overlayCompanies, overlayDrivers, moveDrivers, moveCompany, diffBoard,
  draftWithDrivers, draftWithCompanies, dropMoves, mergeDriverRows, mergeCompanyRows,
  visibleCompanies, visibleDrivers
} from '../src/utils/boardDraft.js';

const comp = (id, order) => ({ id, order });
const drv = (id, companyId, orderIndex) => ({ id, companyId, orderIndex });
const idsOf = (l) => l.map(x => x.id);

const companies = [comp('A', 1), comp('B', 2), comp('C', 3)];
const drivers = [drv('a1', 'A', 1), drv('a2', 'A', 2), drv('b1', 'B', 3), drv('b2', 'B', 4), drv('c1', 'C', 5)];
// server numbers with gaps
const gappy = [drv('a1', 'A', 10), drv('a2', 'A', 20), drv('b1', 'B', 30), drv('b2', 'B', 40), drv('c1', 'C', 50)];

describe('overlay', () => {
  test('no draft: server arrays as they are', () => {
    assert.equal(overlayDrivers(drivers, companies, null), drivers);
    assert.equal(overlayCompanies(companies, null), companies);
    assert.equal(overlayDrivers(drivers, companies, { companyOrder: null, driverOrder: null, moves: {} }), drivers);
  });

  test('draft order first, unknown ids after in server order, gone ids ignored', () => {
    const draft = { companyOrder: null, driverOrder: ['c1', 'zzz', 'a2', 'a1'], moves: {} };
    // b1, b2 were not in the draft (e.g. added meanwhile); a driver "zzz" was deleted
    assert.deepEqual(idsOf(overlayDrivers(drivers, companies, draft)), ['c1', 'a2', 'a1', 'b1', 'b2']);
  });

  test('driver added during the draft shows after the draft ones', () => {
    const draft = { companyOrder: null, driverOrder: ['b1', 'a1'], moves: {} };
    const server = [...drivers, drv('new', 'A', 6)];
    assert.deepEqual(idsOf(overlayDrivers(server, companies, draft)), ['b1', 'a1', 'a2', 'b2', 'c1', 'new']);
  });

  test('driver deleted during the draft is ignored', () => {
    const draft = { companyOrder: null, driverOrder: ['a1', 'a2', 'b1', 'b2', 'c1'], moves: { a1: 'B' } };
    const server = drivers.filter(d => d.id !== 'a1');
    const out = overlayDrivers(server, companies, draft);
    assert.deepEqual(idsOf(out), ['a2', 'b1', 'b2', 'c1']);
  });

  test('a move to a company that no longer exists is ignored', () => {
    const draft = { companyOrder: null, driverOrder: null, moves: { a1: 'B', a2: 'C' } };
    const server = companies.filter(c => c.id !== 'C');
    const out = overlayDrivers(drivers, server, draft);
    assert.equal(out.find(d => d.id === 'a1').companyId, 'B');
    assert.equal(out.find(d => d.id === 'a2').companyId, 'A');
  });

  test('company deleted during the draft: order ignores it, new company goes last', () => {
    const draft = { companyOrder: ['C', 'B', 'A'], driverOrder: null, moves: {} };
    const server = [comp('A', 1), comp('C', 3), comp('D', 4)];
    assert.deepEqual(idsOf(overlayCompanies(server, draft)), ['C', 'A', 'D']);
  });
});

describe('moveDrivers', () => {
  test('several drivers keep their relative order', () => {
    const out = moveDrivers(drivers, ['b2', 'a1'], { companyId: 'C' });
    assert.deepEqual(idsOf(out), ['a2', 'b1', 'c1', 'a1', 'b2']);
    assert.deepEqual(out.filter(d => d.companyId === 'C').map(d => d.id), ['c1', 'a1', 'b2']);
    assert.deepEqual(out.map(d => d.orderIndex), [1, 2, 3, 4, 5]);
  });

  test('next to a driver: takes that driver\'s company, relative order kept', () => {
    const out = moveDrivers(drivers, ['c1', 'a1'], { targetId: 'b1', position: 'before' });
    assert.deepEqual(idsOf(out), ['a2', 'a1', 'c1', 'b1', 'b2']);
    assert.equal(out.find(d => d.id === 'a1').companyId, 'B');
    assert.equal(out.find(d => d.id === 'c1').companyId, 'B');
    const after = moveDrivers(drivers, ['c1', 'a1'], { targetId: 'b1', position: 'after' });
    assert.deepEqual(idsOf(after), ['a2', 'b1', 'a1', 'c1', 'b2']);
  });

  test('drop next to one of the moved drivers is a no-op', () => {
    assert.equal(moveDrivers(drivers, ['a1', 'b1'], { targetId: 'b1', position: 'after' }), drivers);
  });

  test('company target: ids already in it stay where they are; none left is a no-op', () => {
    const out = moveDrivers(drivers, ['a1', 'b1'], { companyId: 'B' });
    assert.deepEqual(idsOf(out), ['a2', 'b1', 'b2', 'a1', 'c1']);
    assert.equal(moveDrivers(drivers, ['b1', 'b2'], { companyId: 'B' }), drivers);
  });

  test('empty company: at the end of the list', () => {
    const out = moveDrivers(drivers, ['a1'], { companyId: 'EMPTY' });
    assert.deepEqual(idsOf(out), ['a2', 'b1', 'b2', 'c1', 'a1']);
    assert.equal(out[4].companyId, 'EMPTY');
  });

  test('moveCompany', () => {
    assert.deepEqual(idsOf(moveCompany(companies, 'A', { targetId: 'C', position: 'after' })), ['B', 'C', 'A']);
    assert.deepEqual(idsOf(moveCompany(companies, 'C', { targetId: 'A', position: 'before' })), ['C', 'A', 'B']);
    assert.equal(moveCompany(companies, 'A', { targetId: 'A', position: 'after' }), companies);
    assert.equal(moveCompany(companies, 'A', { targetId: 'B', position: 'before' }), companies);
  });
});

describe('diffBoard', () => {
  test('nothing changed, also with gappy server numbers', () => {
    const d = diffBoard(companies, gappy, companies, gappy);
    assert.equal(d.hasChanges, false);
    assert.deepEqual(d.driverRows, []);
    assert.deepEqual(d.companyRows, []);
  });

  test('dragging back to where it was means no changes (gappy numbers)', () => {
    const away = moveDrivers(gappy, ['a1'], { targetId: 'c1', position: 'after' });
    assert.equal(diffBoard(companies, gappy, companies, away).hasChanges, true);
    const back = moveDrivers(away, ['a1'], { targetId: 'a2', position: 'before' });
    const d = diffBoard(companies, gappy, companies, back);
    assert.equal(d.hasChanges, false);
    assert.deepEqual(d.driverRows, []);
    // same for a company
    const cAway = moveCompany(companies, 'A', { targetId: 'C', position: 'after' });
    const cBack = moveCompany(cAway, 'A', { targetId: 'B', position: 'before' });
    assert.equal(diffBoard(companies, gappy, cBack, gappy).hasChanges, false);
  });

  test('moved drivers: rows renumbered 1..n, only what differs, summary', () => {
    const board = moveDrivers(drivers, ['a1', 'a2'], { companyId: 'C' });
    const d = diffBoard(companies, drivers, companies, board);
    assert.equal(d.hasChanges, true);
    assert.equal(d.summary.movedCount, 2);
    assert.equal(d.summary.driverOrderChanged, false); // only company changes
    assert.equal(d.summary.companyOrderChanged, false);
    assert.deepEqual(d.driverRows, [
      { id: 'b1', orderIndex: 1, companyId: 'B' },
      { id: 'b2', orderIndex: 2, companyId: 'B' },
      { id: 'c1', orderIndex: 3, companyId: 'C' },
      { id: 'a1', orderIndex: 4, companyId: 'C' },
      { id: 'a2', orderIndex: 5, companyId: 'C' }
    ]);
    assert.deepEqual(d.companyRows, []);
  });

  test('a driver whose number is already right is not saved', () => {
    const board = moveDrivers(drivers, ['c1'], { targetId: 'b2', position: 'before' }); // a1 a2 b1 c1 b2 -> c1 joins B
    const d = diffBoard(companies, drivers, companies, board);
    assert.deepEqual(d.driverRows.map(r => r.id), ['c1', 'b2']);
    assert.equal(d.summary.movedCount, 1);
  });

  test('reorder inside a company is "order changed", company order separately', () => {
    const board = moveDrivers(drivers, ['a2'], { targetId: 'a1', position: 'before' });
    const cBoard = moveCompany(companies, 'C', { targetId: 'A', position: 'before' });
    const d = diffBoard(companies, drivers, cBoard, board);
    assert.equal(d.summary.driverOrderChanged, true);
    assert.equal(d.summary.companyOrderChanged, true);
    assert.equal(d.summary.movedCount, 0);
    assert.deepEqual(d.companyRows, [{ id: 'C', order: 1 }, { id: 'A', order: 2 }, { id: 'B', order: 3 }]);
  });

  test('draft helpers round trip through overlay and diff', () => {
    let draft = null;
    const board1 = moveDrivers(overlayDrivers(drivers, companies, draft), ['a1'], { companyId: 'C' });
    draft = draftWithDrivers(draft, drivers, board1);
    assert.deepEqual(draft.moves, { a1: 'C' });
    const board2 = moveCompany(overlayCompanies(companies, draft), 'B', { targetId: 'C', position: 'after' });
    draft = draftWithCompanies(draft, board2);
    const bc = overlayCompanies(companies, draft);
    const bd = overlayDrivers(drivers, companies, draft);
    assert.deepEqual(idsOf(bc), ['A', 'C', 'B']);
    assert.equal(bd.find(d => d.id === 'a1').companyId, 'C');
    assert.equal(diffBoard(companies, drivers, bc, bd).hasChanges, true);
    // dropping the pending move of a1 keeps the rest
    const without = dropMoves(draft, ['a1']);
    assert.deepEqual(without.moves, {});
    assert.equal(overlayDrivers(drivers, companies, without).find(d => d.id === 'a1').companyId, 'A');
  });

  test('merge saved rows onto the current lists', () => {
    const current = [...drivers, drv('late', 'A', 6)]; // added after the arrangement was made
    const out = mergeDriverRows(current, [{ id: 'a1', orderIndex: 9, companyId: 'C' }, { id: 'gone', orderIndex: 1, companyId: 'A' }], companies);
    assert.equal(out.length, 6);
    assert.deepEqual(out.find(d => d.id === 'a1'), { id: 'a1', companyId: 'C', orderIndex: 9 });
    assert.equal(out.find(d => d.id === 'late').orderIndex, 6);
    assert.equal(mergeCompanyRows(companies, [{ id: 'A', order: 3 }])[0].order, 3);
  });
});

describe('archived companies', () => {
  const withArchived = [comp('A', 1), { ...comp('B', 2), archivedAt: '2026-12-01T00:00:00Z' }, comp('C', 3)];

  test('hidden from the visible lists, unknown company stays', () => {
    assert.deepEqual(idsOf(visibleCompanies(withArchived)), ['A', 'C']);
    assert.deepEqual(idsOf(visibleDrivers([...drivers, drv('x', 'ZZ', 6)], withArchived)), ['a1', 'a2', 'c1', 'x']);
  });

  test('reordering companies with an archived one in the middle keeps unique numbers and keeps it', () => {
    const next = moveCompany(withArchived, 'C', { targetId: 'A', position: 'before' });
    assert.deepEqual(idsOf(next), ['C', 'A', 'B']);
    assert.deepEqual(next.map(c => c.order), [1, 2, 3]);
    const d = diffBoard(withArchived, drivers, next, drivers);
    assert.deepEqual(d.companyRows, [{ id: 'C', order: 1 }, { id: 'A', order: 2 }, { id: 'B', order: 3 }]);
  });

  test('reordering drivers keeps the hidden ones with unique numbers', () => {
    const next = moveDrivers(drivers, ['c1'], { targetId: 'a1', position: 'before' });
    assert.equal(next.length, drivers.length);
    assert.equal(new Set(next.map(d => d.orderIndex)).size, drivers.length);
    assert.deepEqual(next.filter(d => d.companyId === 'B').map(d => d.id), ['b1', 'b2']);
    const rows = diffBoard(withArchived, drivers, withArchived, next).driverRows;
    assert.ok(rows.filter(r => r.id.startsWith('b')).every(r => r.companyId === 'B'));
  });

  test('pending moves into or out of a company archived meanwhile are ignored', () => {
    const draft = { companyOrder: null, driverOrder: null, moves: { a1: 'B', b1: 'C', a2: 'C' } };
    const out = overlayDrivers(drivers, withArchived, draft);
    assert.equal(out.find(d => d.id === 'a1').companyId, 'A');
    assert.equal(out.find(d => d.id === 'b1').companyId, 'B');
    assert.equal(out.find(d => d.id === 'a2').companyId, 'C');
  });
});
