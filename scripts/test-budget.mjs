import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, resolve } from "node:path";

const require = createRequire(resolve("package.json"));
const ts = require("typescript");
const fields = ["files", "cases", "lines"];
const kinds = ["unit", "property", "file", "desktop", "support"];
const disabled = new Set(["only", "skip", "fixme", "todo", "skipIf", "runIf"]);

const ast = (file, source) =>
  ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
const lines = (source) =>
  source
    .split(/\r?\n/u)
    .filter((line) => line.trim() && !line.trim().startsWith("//")).length;

function list(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (
      entry.name.startsWith(".") ||
      ["node_modules", "dist", "coverage"].includes(entry.name)
    ) {
      return [];
    }
    return entry.isDirectory() ? list(path) : entry.isFile() ? [path] : [];
  });
}

function parts(expression) {
  if (ts.isIdentifier(expression)) return [expression.text];
  if (ts.isPropertyAccessExpression(expression)) {
    return [...parts(expression.expression), expression.name.text];
  }
  if (
    ts.isElementAccessExpression(expression) &&
    ts.isStringLiteral(expression.argumentExpression)
  ) {
    return [
      ...parts(expression.expression),
      expression.argumentExpression.text,
    ];
  }
  return [];
}

function unwrap(expression) {
  while (
    expression &&
    (ts.isAsExpression(expression) ||
      ts.isSatisfiesExpression(expression) ||
      ts.isParenthesizedExpression(expression))
  )
    expression = expression.expression;
  return expression;
}

function count(file, source, legacy) {
  const tree = ast(file, source);
  const test = new Set(["it", "test"]);
  const suites = new Set(["describe"]);
  const tables = new Map();
  for (const statement of tree.statements) {
    if (
      ts.isImportDeclaration(statement) &&
      statement.moduleSpecifier.text === "vitest"
    ) {
      const bindings = statement.importClause?.namedBindings;
      if (bindings && ts.isNamedImports(bindings)) {
        for (const { name, propertyName } of bindings.elements) {
          const imported = (propertyName ?? name).text;
          if (test.has(imported)) test.add(name.text);
          if (suites.has(imported)) suites.add(name.text);
        }
      }
    }
    if (ts.isVariableStatement(statement)) {
      for (const variable of statement.declarationList.declarations) {
        if (ts.isIdentifier(variable.name))
          tables.set(variable.name.text, unwrap(variable.initializer));
      }
    }
  }
  const array = (expression) => {
    const item = unwrap(expression);
    return item && ts.isIdentifier(item) ? tables.get(item.text) : item;
  };
  function loopRows(node) {
    if (ts.isForOfStatement(node)) {
      const values = array(node.expression);
      if (values && ts.isArrayLiteralExpression(values)) {
        return values.elements.length * Math.max(1, loopRows(node.statement));
      }
    }
    let rows = 0;
    ts.forEachChild(node, (child) => {
      rows += loopRows(child);
    });
    return rows;
  }
  function resolveOption(expression, depth = 0) {
    const option = unwrap(expression);
    if (!ts.isIdentifier(option) || depth >= 10) return option;
    for (let scope = option.parent; scope; scope = scope.parent) {
      if (!ts.isBlock(scope) && !ts.isSourceFile(scope)) continue;
      for (const statement of scope.statements) {
        if (!ts.isVariableStatement(statement)) continue;
        const bindings = statement.declarationList;
        const binding = bindings.declarations.find(
          ({ name }) => ts.isIdentifier(name) && name.text === option.text,
        );
        if (!binding) continue;
        return bindings.flags & ts.NodeFlags.Const && binding.initializer
          ? resolveOption(binding.initializer, depth + 1)
          : option;
      }
    }
    return option;
  }

  function checkOptions(node) {
    let hasCallback = false;
    for (const argument of node.arguments.slice(1)) {
      const value = resolveOption(argument);
      if (ts.isArrowFunction(value) || ts.isFunctionExpression(value)) {
        hasCallback = true;
        continue;
      }
      if (ts.isNumericLiteral(value)) continue;
      assert(ts.isObjectLiteralExpression(value), file + ": opção não mensurável");
      for (const property of value.properties) {
        const name = property.name;
        assert(
          name && (ts.isIdentifier(name) || ts.isStringLiteral(name)),
          file + ": opção não mensurável",
        );
        assert(!disabled.has(name.text), file + ": usa opção " + name.text);
      }
    }
    assert(hasCallback, file + ": caso ou grupo sem função executável");
  }

  let cases = 0;
  function visit(node) {
    const expression = ts.isCallExpression(node)
      ? node.expression
      : ts.isTaggedTemplateExpression(node)
        ? node.tag
        : null;
    if (expression) {
      const [name, ...modifiers] = parts(expression);
      if (!legacy && ts.isCallExpression(node)) {
        const table = ts.isCallExpression(expression)
          ? expression.expression
          : ts.isTaggedTemplateExpression(expression)
            ? expression.tag
            : null;
        if (table) {
          const [target, modifier] = parts(table);
          if (
            (test.has(target) || suites.has(target)) &&
            modifier === "each"
          )
            checkOptions(node);
        }
      }
      if (test.has(name) || suites.has(name)) {
        const found = modifiers.find((part) => disabled.has(part));
        assert(legacy || !found, `${file}: ${name}.${found} desativa um teste`);
        if (!legacy && ts.isCallExpression(node) && !modifiers.includes("each"))
          checkOptions(node);
      }
      if (
        test.has(name) &&
        ts.isTaggedTemplateExpression(node) &&
        modifiers.includes("each")
      ) {
        const entries = node.template
          .getText(tree)
          .split(/\r?\n/u)
          .filter((line) => line.trim() && line.includes("|"));
        cases += Math.max(1, entries.length - 1);
      }
      if (test.has(name) && ts.isCallExpression(node)) {
        if (modifiers.includes("each")) {
          const rows = array(node.arguments[0]);
          assert(
            legacy || (rows && ts.isArrayLiteralExpression(rows)),
            `${file}: tabela de casos não mensurável`,
          );
          cases +=
            rows && ts.isArrayLiteralExpression(rows)
              ? rows.elements.length
              : 1;
        } else {
          const callback = node.arguments.find(ts.isArrowFunction);
          cases += Math.max(1, callback ? loopRows(callback) : 0);
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  assert(legacy || cases > 0, `${file}: arquivo sem casos executáveis`);
  return cases;
}

function desktopCases(root, totals) {
  const flows = join(root, "qa", "flows");
  if (!existsSync(flows)) {
    const source = readFileSync(join(root, "scripts/e2e-all.ts"), "utf8");
    for (const statement of ast("scripts/e2e-all.ts", source).statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const variable of statement.declarationList.declarations) {
        if (variable.name.getText() !== "steps") continue;
        const value = unwrap(variable.initializer);
        assert(
          ts.isArrayLiteralExpression(value),
          "Matriz de referência não encontrada",
        );
        totals.cases = value.elements.length - 2;
      }
    }
  } else {
    for (const path of readdirSync(flows)
      .filter((file) => file.endsWith(".flow.ts"))
      .sort()) {
      const source = readFileSync(join(flows, path), "utf8");
      const defaults = ast(path, source).statements.filter(
        ts.isExportAssignment,
      );
      assert.equal(
        defaults.length,
        1,
        `${path}: declare um array export default`,
      );
      const scenarios = unwrap(defaults[0].expression);
      assert(
        ts.isArrayLiteralExpression(scenarios),
        `${path}: matriz não mensurável`,
      );
      assert(scenarios.elements.length > 0, `${path}: matriz vazia`);
      assert(
        scenarios.elements.every(ts.isObjectLiteralExpression),
        `${path}: declare cenários do roteiro`,
      );
      totals.files += 1;
      totals.lines += lines(source);
      totals.cases += scenarios.elements.length;
    }
  }
  for (const file of readdirSync(join(root, "scripts")).filter((name) =>
    /^smoke-.*\.ts$/u.test(name),
  )) {
    totals.files += 1;
    totals.lines += lines(readFileSync(join(root, "scripts", file), "utf8"));
  }
}

function classify(file, source) {
  if (file.startsWith("test/property/")) return "property";
  if (
    file.startsWith("test/integration/") ||
    /from ["']node:fs(?:\/promises)?["']/u.test(source)
  )
    return "file";
  return "unit";
}

function measure(root, legacy = false) {
  const totals = Object.fromEntries(
    kinds.map((kind) => [kind, { files: 0, cases: 0, lines: 0 }]),
  );
  for (const top of ["test", "src", "scripts"]) {
    for (const path of list(join(root, top))) {
      const file = relative(root, path).replaceAll("\\", "/");
      const isTest = /\.(?:test|spec)\.[cm]?[jt]sx?$/u.test(file);
      if (!isTest && !/^test\//u.test(file)) continue;
      if (isTest)
        assert(
          /^test\/.*\.test\.ts$/u.test(file),
          `${file}: fora do glob do Vitest`,
        );
      const source = readFileSync(path, "utf8");
      const kind = isTest ? classify(file, source) : "support";
      totals[kind].files += 1;
      totals[kind].lines += lines(source);
      if (isTest) totals[kind].cases += count(file, source, legacy);
    }
  }
  desktopCases(root, totals.desktop);
  assert(
    totals.unit.cases + totals.property.cases + totals.file.cases > 0,
    "Suíte vazia",
  );
  assert(totals.desktop.cases > 0, "Roteiros de aplicativo vazios");
  const allCases = Object.values(totals).reduce(
    (sum, kind) => sum + kind.cases,
    0,
  );
  assert(
    legacy || totals.unit.cases * 10 <= allCases,
    "Unitários acima de 10% dos casos, incluindo os roteiros de aplicativo.",
  );

  return totals;
}

function compare(actual, ceiling, exact) {
  for (const kind of kinds) {
    for (const field of fields) {
      const maximum = ceiling[kind]?.[field];
      assert(
        Number.isInteger(maximum) && maximum >= 0,
        `Orçamento inválido: ${kind}.${field}`,
      );
      assert(
        actual[kind][field] <= maximum,
        `Orçamento cresceu: ${kind}.${field}`,
      );
      assert(
        !exact || actual[kind][field] === maximum,
        `Atualize o orçamento: ${kind}.${field}`,
      );
    }
  }
}

const [command, value, mode] = process.argv.slice(2);
if (command === "--json") {
  console.log(
    JSON.stringify(
      measure(resolve(value ?? "."), mode === "--legacy"),
      null,
      2,
    ),
  );
} else {
  const actual = measure(process.cwd());
  const budget = "quality/test-budget.json";
  const read = (file) => JSON.parse(readFileSync(file, "utf8"));
  if (command === "--update") {
    compare(actual, read(budget), false);
    writeFileSync(budget, JSON.stringify(actual, null, 2) + "\n");
  } else {
    compare(actual, read(budget), true);
    if (command === "--against") compare(read(budget), read(value), false);
  }
  console.log("Orçamento de testes conferido.");
}
