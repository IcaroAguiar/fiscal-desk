import { type Options, stringify } from "csv-stringify/sync";

export type CsvDelimiter = "," | ";" | "\t";

export function writeCsv(
  rows: Array<Record<string, string>>,
  delimiter: CsvDelimiter,
  columns?: string[],
): string {
  const options: Options = {
    header: true,
    delimiter,
    cast: {
      string(value) {
        const text = value.trimStart();
        const signedNumber = /^[+-][0-9]+(?:[.,][0-9]+)*$/u.test(
          text.trimEnd(),
        );
        const spreadsheetPrefix =
          /^[=+@＝＋－＠-]/u.test(text) || /^[\t\r\n]/u.test(value);
        return spreadsheetPrefix && !signedNumber ? `'${value}` : value;
      },
    },
  };

  if (columns) {
    options.columns = columns;
  }

  return stringify(rows, options);
}
