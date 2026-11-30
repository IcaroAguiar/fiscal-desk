import { stringify } from "csv-stringify/sync";

export type CsvDelimiter = "," | ";" | "\t";

export function writeCsv(
  rows: Array<Record<string, string>>,
  delimiter: CsvDelimiter,
  columns?: string[],
): string {
  const options: {
    escape_formulas: true;
    header: true;
    delimiter: CsvDelimiter;
    columns?: string[];
  } = {
    escape_formulas: true,
    header: true,
    delimiter,
  };

  if (columns) {
    options.columns = columns;
  }

  return stringify(rows, options);
}
