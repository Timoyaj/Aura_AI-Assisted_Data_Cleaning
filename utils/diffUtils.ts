import type { CellDiff, CsvData, DataDiff, SampleDiffEntry } from '../types';

const MAX_SAMPLE_DIFFS = 10;

export function emptyDataDiff(): DataDiff {
  return {
    changedCells: new Map(),
    changedRowIndices: new Set(),
    addedColumns: [],
    removedColumns: [],
    renamedColumns: [],
    reorderedColumns: false,
    reorderedRows: false,
    rowsAdded: 0,
    rowsRemoved: 0,
    totalChangedCells: 0,
    sampleDiffs: [],
    summaryText: 'No changes detected',
    hasStructuralChange: false,
  };
}

export function computeDataDiff(
  before: CsvData | null,
  after: CsvData | null,
  actionType?: string
): DataDiff {
  if (!before || !after) return emptyDataDiff();

  const changedCells = new Map<string, CellDiff>();
  const changedRowIndices = new Set<number>();
  const sampleDiffs: SampleDiffEntry[] = [];

  const beforeCols = before.header;
  const afterCols = after.header;

  const beforeColSet = new Set(beforeCols);
  const afterColSet = new Set(afterCols);

  const removedRaw = beforeCols.filter((c) => !afterColSet.has(c));
  const addedRaw = afterCols.filter((c) => !beforeColSet.has(c));

  const renamedColumns: { from: string; to: string }[] = [];
  let addedColumns = addedRaw;
  let removedColumns = removedRaw;

  // Detect a clean single-column rename at the same position
  if (
    beforeCols.length === afterCols.length &&
    removedRaw.length === 1 &&
    addedRaw.length === 1
  ) {
    const oldIdx = beforeCols.indexOf(removedRaw[0]);
    const newIdx = afterCols.indexOf(addedRaw[0]);
    if (oldIdx !== -1 && oldIdx === newIdx) {
      renamedColumns.push({ from: removedRaw[0], to: addedRaw[0] });
      addedColumns = [];
      removedColumns = [];
    }
  }

  const reorderedColumns =
    actionType === 'MOVE_COLUMN' ||
    (addedColumns.length === 0 &&
      removedColumns.length === 0 &&
      renamedColumns.length === 0 &&
      beforeCols.length === afterCols.length &&
      beforeCols.some((c, i) => afterCols[i] !== c));

  const rowDelta = after.rows.length - before.rows.length;
  const rowsAdded = rowDelta > 0 ? rowDelta : 0;
  const rowsRemoved = rowDelta < 0 ? Math.abs(rowDelta) : 0;

  const isSortAction = actionType === 'SORT_MULTI';
  let reorderedRows = isSortAction;

  // Map each after column index to its corresponding before column index
  const colIndexMap = new Map<number, number>();
  const renamedFromMap = new Map<string, string>();
  renamedColumns.forEach((r) => renamedFromMap.set(r.to, r.from));

  afterCols.forEach((colName, afterIdx) => {
    const beforeIdx = beforeCols.indexOf(colName);
    if (beforeIdx !== -1) {
      colIndexMap.set(afterIdx, beforeIdx);
    } else if (renamedFromMap.has(colName)) {
      const prevIdx = beforeCols.indexOf(renamedFromMap.get(colName)!);
      if (prevIdx !== -1) colIndexMap.set(afterIdx, prevIdx);
    }
  });

  // Compute cell-level diffs when row counts match and it is not a row-reorder sort
  if (!isSortAction && rowsAdded === 0 && rowsRemoved === 0) {
    const rowCount = after.rows.length;
    for (let r = 0; r < rowCount; r++) {
      const afterRow = after.rows[r];
      const beforeRow = before.rows[r];
      if (!afterRow || !beforeRow) continue;

      colIndexMap.forEach((beforeColIdx, afterColIdx) => {
        const prevVal = beforeRow[beforeColIdx] ?? '';
        const nextVal = afterRow[afterColIdx] ?? '';
        if (prevVal !== nextVal) {
          changedCells.set(`${r}:${afterColIdx}`, { before: prevVal, after: nextVal });
          changedRowIndices.add(r);
          if (sampleDiffs.length < MAX_SAMPLE_DIFFS) {
            sampleDiffs.push({
              rowNumber: r + 1,
              columnName: afterCols[afterColIdx],
              before: prevVal,
              after: nextVal,
            });
          }
        }
      });
    }
  } else if (isSortAction && rowsAdded === 0 && rowsRemoved === 0) {
    // Verify whether any row actually shifted position
    const anyShifted = after.rows.some(
      (row, idx) => JSON.stringify(row) !== JSON.stringify(before.rows[idx])
    );
    reorderedRows = anyShifted;
  }

  const totalChangedCells = changedCells.size;
  const hasStructuralChange =
    addedColumns.length > 0 ||
    removedColumns.length > 0 ||
    renamedColumns.length > 0 ||
    reorderedColumns ||
    reorderedRows ||
    rowsAdded > 0 ||
    rowsRemoved > 0;

  // Build concise human-readable summary
  const parts: string[] = [];

  if (renamedColumns.length > 0) {
    const r = renamedColumns[0];
    parts.push(`Renamed ${r.from} → ${r.to}`);
  }
  if (addedColumns.length > 0) {
    parts.push(
      addedColumns.length === 1
        ? `Added column ${addedColumns[0]}`
        : `Added ${addedColumns.length} columns (${addedColumns.slice(0, 2).join(', ')}${addedColumns.length > 2 ? '…' : ''})`
    );
  }
  if (removedColumns.length > 0) {
    parts.push(
      removedColumns.length === 1
        ? `Removed column ${removedColumns[0]}`
        : `Removed ${removedColumns.length} columns`
    );
  }
  if (reorderedColumns) {
    parts.push('Reordered columns');
  }
  if (reorderedRows) {
    parts.push(`Reordered ${after.rows.length} rows`);
  }
  if (rowsRemoved > 0) {
    parts.push(`Removed ${rowsRemoved} row${rowsRemoved === 1 ? '' : 's'}`);
  }
  if (rowsAdded > 0) {
    parts.push(`Added ${rowsAdded} row${rowsAdded === 1 ? '' : 's'}`);
  }
  if (totalChangedCells > 0) {
    parts.push(
      `${totalChangedCells} cell${totalChangedCells === 1 ? '' : 's'} changed across ${changedRowIndices.size} row${changedRowIndices.size === 1 ? '' : 's'}`
    );
  }

  const summaryText = parts.length > 0 ? parts.join(' · ') : 'No cell or schema changes';

  return {
    changedCells,
    changedRowIndices,
    addedColumns,
    removedColumns,
    renamedColumns,
    reorderedColumns,
    reorderedRows,
    rowsAdded,
    rowsRemoved,
    totalChangedCells,
    sampleDiffs,
    summaryText,
    hasStructuralChange,
  };
}
