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
        const literal = text.trimEnd();
        const signedNumber =
          /^[+-][ \u00a0]*(?:[0-9]+(?:[.,][0-9]+)*|[.,][0-9]+)(?:[eE][+-]?[0-9]+)?%?$/u.test(
            literal,
          );
        const signedCurrency =
          /^[+-][ \u00a0]*R\$[ \u00a0]+[0-9]+(?:[.,][0-9]+)*$/u.test(literal);
        const spreadsheetPrefix =
          /^[=+@＝＋－＠-]/u.test(text) || /^[\t\r\n]/u.test(value);
        return spreadsheetPrefix && !signedNumber && !signedCurrency
          ? `'${value}`
          : value;
      },
    },
  };

  if (columns) {
    options.columns = columns;
  }

  return stringify(rows, options);
}
