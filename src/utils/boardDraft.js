// Board draft: an arrangement (company order, driver order, drivers moved between companies)
// that one manager is preparing and has not applied yet. Pure functions, no Vue, no Supabase.
//
// The server lists (`companies`, `drivers`) stay the truth. A draft is only an overlay:
//   { companyOrder: string[] | null, driverOrder: string[] | null, moves: { [driverId]: companyId } }
// Companies look like { id, order }, drivers like { id, companyId, orderIndex }.

export function emptyDraft() {
  return { companyOrder: null, driverOrder: null, moves: {} };
}

const ids = (list) => list.map(x => x.id);

function sameSequence(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

// Draft order first, in that order; ids the draft does not know keep their server order after
// them; ids no longer on the server are ignored.
function orderByIds(list, order) {
  if (!order) return list;
  const byId = new Map(list.map(x => [x.id, x]));
  const seen = new Set();
  const out = [];
  for (const id of order) {
    const item = byId.get(id);
    if (item && !seen.has(id)) {
      out.push(item);
      seen.add(id);
    }
  }
  for (const item of list) if (!seen.has(item.id)) out.push(item);
  return out;
}

// Archived companies (and their drivers) are hidden from the app, never removed from the lists:
// ordering always works on the FULL lists so renumbering cannot collide with hidden rows.
export function archivedCompanyIds(companies) {
  return new Set(companies.filter(c => c.archivedAt).map(c => c.id));
}

export function visibleCompanies(companies) {
  return companies.some(c => c.archivedAt) ? companies.filter(c => !c.archivedAt) : companies;
}

// A driver of an unknown company stays shown
export function visibleDrivers(drivers, companies) {
  const archived = archivedCompanyIds(companies);
  return archived.size ? drivers.filter(d => !archived.has(d.companyId)) : drivers;
}

export function overlayCompanies(companies, draft) {
  if (!draft || !draft.companyOrder) return companies;
  return orderByIds(companies, draft.companyOrder).map((c, i) => (c.order === i + 1 ? c : { ...c, order: i + 1 }));
}

export function overlayDrivers(drivers, companies, draft) {
  if (!draft) return drivers;
  const hasMoves = draft.moves && Object.keys(draft.moves).length > 0;
  if (!draft.driverOrder && !hasMoves) return drivers;
  // A pending move into or out of an archived company is ignored, like a missing company
  const companyIds = new Set(companies.filter(c => !c.archivedAt).map(c => c.id));
  const archived = archivedCompanyIds(companies);
  const ordered = orderByIds(drivers, draft.driverOrder);
  return ordered.map((d, i) => {
    const to = draft.moves ? draft.moves[d.id] : undefined;
    const companyId = to && companyIds.has(to) && !archived.has(d.companyId) ? to : d.companyId;
    const orderIndex = draft.driverOrder ? i + 1 : d.orderIndex;
    return companyId === d.companyId && orderIndex === d.orderIndex ? d : { ...d, companyId, orderIndex };
  });
}

function renumberDrivers(list) {
  return list.map((d, i) => (d.orderIndex === i + 1 ? d : { ...d, orderIndex: i + 1 }));
}

/**
 * Move drivers in a board-ordered list.
 * target: { targetId, position: 'before' | 'after' }  next to a driver, taking that driver's company
 *         { companyId }                                after the last driver of that company
 *                                                      (end of the list if it has none)
 * Several ids keep their relative order (their order in `list`). Returns `list` itself when
 * nothing would change.
 */
export function moveDrivers(list, moveIds, target) {
  const wanted = new Set(moveIds);
  if (!target) return list;

  if (target.targetId !== undefined) {
    if (wanted.has(target.targetId)) return list;
    const targetItem = list.find(d => d.id === target.targetId);
    if (!targetItem) return list;
    const moving = list.filter(d => wanted.has(d.id));
    if (!moving.length) return list;
    const rest = list.filter(d => !wanted.has(d.id));
    const at = rest.findIndex(d => d.id === target.targetId);
    const insertAt = target.position === 'before' ? at : at + 1;
    const placed = moving.map(d => (d.companyId === targetItem.companyId ? d : { ...d, companyId: targetItem.companyId }));
    const next = [...rest.slice(0, insertAt), ...placed, ...rest.slice(insertAt)];
    return sameList(list, next) ? list : renumberDrivers(next);
  }

  if (target.companyId !== undefined) {
    const moving = list.filter(d => wanted.has(d.id) && d.companyId !== target.companyId);
    if (!moving.length) return list;
    const movingIds = new Set(moving.map(d => d.id));
    const rest = list.filter(d => !movingIds.has(d.id));
    let last = -1;
    rest.forEach((d, i) => { if (d.companyId === target.companyId) last = i; });
    const insertAt = last === -1 ? rest.length : last + 1;
    const placed = moving.map(d => ({ ...d, companyId: target.companyId }));
    return renumberDrivers([...rest.slice(0, insertAt), ...placed, ...rest.slice(insertAt)]);
  }
  return list;
}

function sameList(a, b) {
  return a.length === b.length && a.every((x, i) => x.id === b[i].id && x.companyId === b[i].companyId);
}

/** Move one company next to another. Returns `list` itself when nothing changes. */
export function moveCompany(list, companyId, { targetId, position }) {
  if (companyId === targetId) return list;
  const moving = list.find(c => c.id === companyId);
  if (!moving || !list.some(c => c.id === targetId)) return list;
  const rest = list.filter(c => c.id !== companyId);
  const at = rest.findIndex(c => c.id === targetId);
  const next = [...rest.slice(0, position === 'before' ? at : at + 1), moving, ...rest.slice(position === 'before' ? at : at + 1)];
  if (sameSequence(ids(next), ids(list))) return list;
  return next.map((c, i) => (c.order === i + 1 ? c : { ...c, order: i + 1 }));
}

/** The draft after the board list of drivers became `boardList` (the draft only keeps differences). */
export function draftWithDrivers(draft, serverDrivers, boardList) {
  const serverCompany = new Map(serverDrivers.map(d => [d.id, d.companyId]));
  const moves = {};
  for (const d of boardList) {
    if (serverCompany.has(d.id) && serverCompany.get(d.id) !== d.companyId) moves[d.id] = d.companyId;
  }
  return { companyOrder: draft?.companyOrder || null, driverOrder: ids(boardList), moves };
}

/** The draft after the board list of companies became `boardList`. */
export function draftWithCompanies(draft, boardList) {
  return { companyOrder: ids(boardList), driverOrder: draft?.driverOrder || null, moves: draft?.moves || {} };
}

/** The draft without the pending company moves of these drivers (their place in the order stays). */
export function dropMoves(draft, driverIds) {
  if (!draft) return draft;
  const moves = { ...draft.moves };
  let changed = false;
  for (const id of driverIds) {
    if (id in moves) {
      delete moves[id];
      changed = true;
    }
  }
  return changed ? { ...draft, moves } : draft;
}

/**
 * Compare the board (server + draft) with the server.
 * Returns the rows to save (renumbered 1..n, only what differs), the actual company moves, a
 * summary and `hasChanges`. Id sequences and company ids decide, not the raw order numbers
 * (server numbers can have gaps), so dragging something back means no changes.
 */
export function diffBoard(serverCompanies, serverDrivers, boardCompanies, boardDrivers) {
  const companySeqChanged = !sameSequence(ids(serverCompanies), ids(boardCompanies));
  const companyRows = [];
  if (companySeqChanged) {
    const serverOrder = new Map(serverCompanies.map(c => [c.id, c.order]));
    boardCompanies.forEach((c, i) => {
      if (serverOrder.get(c.id) !== i + 1) companyRows.push({ id: c.id, order: i + 1 });
    });
  }

  const serverById = new Map(serverDrivers.map(d => [d.id, d]));
  const moves = [];
  for (const d of boardDrivers) {
    const s = serverById.get(d.id);
    if (s && s.companyId !== d.companyId) moves.push({ id: d.id, from: s.companyId, to: d.companyId });
  }
  const moved = new Set(moves.map(m => m.id));
  const driverSeqChanged = !sameSequence(ids(serverDrivers), ids(boardDrivers));

  const driverRows = [];
  if (driverSeqChanged || moves.length) {
    boardDrivers.forEach((d, i) => {
      const s = serverById.get(d.id);
      if (!s || s.orderIndex !== i + 1 || s.companyId !== d.companyId) {
        driverRows.push({ id: d.id, orderIndex: i + 1, companyId: d.companyId });
      }
    });
  }

  // "Order changed" means drivers were rearranged beyond changing company
  const driverOrderChanged = !sameSequence(
    ids(serverDrivers).filter(id => !moved.has(id)),
    ids(boardDrivers).filter(id => !moved.has(id))
  );

  return {
    companyRows,
    driverRows,
    moves,
    summary: { movedCount: moves.length, driverOrderChanged, companyOrderChanged: companySeqChanged },
    hasChanges: companySeqChanged || driverSeqChanged || moves.length > 0
  };
}

/** Put saved rows onto the CURRENT lists (never an old snapshot). Result is not sorted. */
export function mergeCompanyRows(companies, rows) {
  const byId = new Map(rows.map(r => [r.id, r]));
  return companies.map(c => (byId.has(c.id) ? { ...c, order: byId.get(c.id).order } : c));
}

export function mergeDriverRows(drivers, rows, companies) {
  const byId = new Map(rows.map(r => [r.id, r]));
  const companyIds = new Set(companies.map(c => c.id));
  return drivers.map(d => {
    const r = byId.get(d.id);
    if (!r) return d;
    return { ...d, orderIndex: r.orderIndex, companyId: companyIds.has(r.companyId) ? r.companyId : d.companyId };
  });
}
