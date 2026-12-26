import type { Key, ReactElement, ReactNode } from 'react';

import { classNames } from './classNames';

export interface TableColumn<Row> {
  key: string;
  /** Translated text. */
  header: string;
  cell: (row: Row) => ReactNode;
  /** `end` is for numbers and row actions. */
  align?: 'start' | 'end';
}

export interface TableProps<Row> {
  /** Names the table for screen readers. */
  caption: string;
  columns: readonly TableColumn<Row>[];
  rows: readonly Row[];
  getRowKey: (row: Row) => Key;
}

export function Table<Row>({
  caption,
  columns,
  rows,
  getRowKey,
}: TableProps<Row>): ReactElement {
  const cellClass = (column: TableColumn<Row>): string =>
    classNames('table__cell', column.align === 'end' && 'table__cell--end');

  return (
    // Focusable, so that a wide table can be scrolled with the keyboard.
    <div className="table" role="region" aria-label={caption} tabIndex={0}>
      <table className="table__element">
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" className={cellClass(column)}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={getRowKey(row)}>
              {columns.map((column) => (
                <td key={column.key} className={cellClass(column)}>
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
