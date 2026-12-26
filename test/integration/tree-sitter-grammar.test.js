const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { Point } = require("lumine");

const HIGHLIGHTS_PATH = path.join(__dirname, "../..", "grammars", "perl-highlights.scm");

describe("Perl Tree-sitter grammar", () => {
  let editor;

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-perl");
  });

  afterEach(() => editor?.destroy());

  async function openPerl(text) {
    editor = await lumine.workspace.open("classes.pl");
    editor.setText(text);
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.perl"));
    await editor.getBuffer().languageMode.ready;
    assert.equal(
      editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent).hasError,
      false,
    );
  }

  function scopesFor(row, word) {
    const column = editor.lineTextForBufferRow(row).indexOf(word);
    assert.ok(column >= 0);
    return editor.scopeDescriptorForBufferPosition([row, column]).getScopesArray();
  }

  it("distinguishes integer ranges without spaces from decimal numbers", async () => {
    await openPerl(
      [
        "my @range = (1..10);",
        "my @exclusive = (1...10);",
        "my @thousands = (1_000..1_002);",
        "my @indices = (0..$#range-1);",
        "my @spaced = (1 .. 10);",
        "my @hex = (0x1..0x3);",
        "my $trailing = 1.;",
        "my $fraction = 1.25;",
      ].join("\n"),
    );
    const root = editor.getBuffer().languageMode.tree.rootNode;
    const operators = root
      .descendantsOfType("binary_expression")
      .map((node) => [node.text, node.childForFieldName("operator").text]);
    assert.deepEqual(operators, [
      ["1..10", ".."],
      ["1...10", "..."],
      ["1_000..1_002", ".."],
      ["0..$#range-1", ".."],
      ["$#range-1", "-"],
      ["1 .. 10", ".."],
      ["0x1..0x3", ".."],
    ]);
    const numbers = root.descendantsOfType("number").map((node) => node.text);
    assert.ok(numbers.includes("1_000"));
    assert.ok(numbers.includes("1."));
    assert.ok(numbers.includes("1.25"));
  });

  it("parses digit-led segments in qualified package, function and variable names", async () => {
    await openPerl(
      [
        "package Encode::KR::2022_KR;",
        "package Foo::1;",
        "package Foo::Bar;",
        "Foo::9x::f();",
        "print $Foo::9x::var;",
        "print $::9;",
      ].join("\n"),
    );
    const root = editor.getBuffer().languageMode.tree.rootNode;
    const packages = root
      .descendantsOfType("package_statement")
      .map((node) => node.childForFieldName("name").text);
    assert.deepEqual(packages, ["Encode::KR::2022_KR", "Foo::1", "Foo::Bar"]);
    const functions = root
      .descendantsOfType("function_call_expression")
      .map((node) => node.childForFieldName("function").text);
    assert.deepEqual(functions, ["Foo::9x::f"]);
    assert.deepEqual(
      root.descendantsOfType("varname").map((node) => node.text),
      ["Foo::9x::var", "::9"],
    );
  });

  it("highlights native classes, fields and methods", async () => {
    await openPerl("class Foo {\n  field $bar;\n  method baz { return $bar; }\n}\n");

    assert.ok(scopesFor(0, "class").includes("keyword.control.import.perl"));
    assert.ok(scopesFor(0, "Foo").includes("support.type.perl"));
    assert.ok(scopesFor(1, "field").includes("keyword.control.perl"));
    assert.ok(scopesFor(2, "method").includes("storage.type.function.perl"));
    assert.ok(scopesFor(2, "baz").includes("entity.name.function.method.perl"));
  });

  it("highlights Moo and Moose attribute declarations", async () => {
    await openPerl(
      'package Foo;\nuse Moo;\nhas bar => (is => "ro");\nhas "baz" => (is => "rw");\nhas qw(one two) => (is => "ro");\n',
    );

    for (const row of [2, 3, 4]) {
      assert.ok(scopesFor(row, "has").includes("storage.modifier.perl"));
      assert.ok(!scopesFor(row, "has").includes("entity.name.function.perl"));
    }
  });

  it("does not treat ordinary has calls, methods, hash keys or strings as declarations", async () => {
    await openPerl('has(bar);\n$obj->has("bar");\nmy %options = (has => 1);\nmy $word = "has";\n');

    for (const row of [0, 1, 2, 3]) {
      assert.ok(!scopesFor(row, "has").includes("storage.modifier.perl"));
    }
    assert.ok(scopesFor(0, "has").includes("entity.name.function.perl"));
    assert.ok(scopesFor(1, "has").includes("support.other.function.method.perl"));
  });

  it("does not treat runs of line comments as folds", async () => {
    editor = await lumine.workspace.open("comments.pl");
    editor.setText("# one\n# two\n# three\nmy $value = 1;\n");
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.perl"));
    await editor.getBuffer().languageMode.ready;

    assert.deepEqual(editor.getBuffer().languageMode.getFoldableRanges(), []);
  });

  it("keeps autoquoted hash values local inside a 6000-pair list", async () => {
    const querySource = fs.readFileSync(HIGHLIGHTS_PATH, "utf8");
    assert.doesNotMatch(querySource, /\(_\s+\(autoquoted_bareword\)\s+\(bareword\)/);
    assert.ok(
      querySource.includes('(#is? test.typeAt "previousNamedSibling autoquoted_bareword")'),
    );
    assert.doesNotMatch(querySource, /\(_\s+(?:operator:|modifiers:|\[\s*array:)/);
    assert.ok(querySource.includes("(#is? test.field operator)"));
    assert.ok(querySource.includes("(#is? test.field modifiers)"));
    assert.ok(querySource.includes("(#is? test.field array)"));
    assert.ok(querySource.includes("(#is? test.field hash)"));

    editor = await lumine.workspace.open("hash-locality.pl");
    const lines = ["my %hash = ("];
    for (let index = 0; index < 6000; index++) {
      lines.push(`  key_${index} => value_${index},`);
    }
    lines.push(");");
    editor.setText(lines.join("\r\n"));
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.perl"));
    const languageMode = editor.getBuffer().languageMode;
    await languageMode.ready;
    assert.equal(
      editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent).hasError,
      false,
    );

    const valueColumn = editor.lineTextForBufferRow(1).indexOf("value_0");
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([1, valueColumn])
        .getScopesArray()
        .includes("constant.other.perl"),
    );
    const startRow = 2998;
    const endRow = startRow + 6;
    const capturesQuery = await editor.getGrammar().getQuery("highlightsQuery");
    const queryRoot = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
    const captures = capturesQuery.captures(queryRoot, {
      startPosition: new Point(startRow, 0),
      endPosition: new Point(endRow, 0),
    });
    assert.ok(captures.length <= 128);
    assert.equal(
      captures
        .filter(({ name }) => name === "constant.other.perl")
        .every(({ node }) => node.startPosition.row >= startRow && node.startPosition.row < endRow),
      true,
    );
  });
});
