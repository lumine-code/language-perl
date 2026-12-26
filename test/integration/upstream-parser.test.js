const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("Perl parenthesized calls", () => {
  let editor;

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-perl");
    editor = await lumine.workspace.open();
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.perl"));
  });

  afterEach(() => editor?.destroy());

  it("keeps a hash element as a normal call argument", async () => {
    editor.setText("foo($h{x}, 1);\nf($x), $y;\n");
    await editor.languageMode.ready;
    const root = editor.languageMode.tree.rootNode;
    assert.equal(root.hasError, false);
    assert.deepEqual(root.descendantsOfType("indirect_object"), []);
    const calls = root.descendantsOfType("function_call_expression");
    assert.deepEqual(
      calls.map((node) => node.text),
      ["foo($h{x}, 1)", "f($x)"],
    );
    assert.equal(
      calls[0].childForFieldName("arguments").namedChildren[0].type,
      "hash_element_expression",
    );
  });

  it("parses interpolated subscripts when their opener is also the quote delimiter", async () => {
    editor.setText("qq{$h{a}};\nqq[$a[0]];\nqq{@h{a}};\nqq{$h{$k}{x} {y}};\n");
    assert.equal(await editor.whenGrammarSettled(), true);
    const root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
    assert.equal(root.hasError, false);
    assert.deepEqual(
      root.descendantsOfType("hash_element_expression").map((node) => node.text),
      ["$h{a}", "$h{$k}{x}", "$h{$k}"],
    );
    assert.equal(root.descendantsOfType("array_element_expression")[0].text, "$a[0]");
    assert.equal(root.descendantsOfType("slice_expression")[0].text, "@h{a}");
    editor.getBuffer().append("my $tail = 2;\n");
    assert.equal(await editor.whenGrammarSettled(), true);
    assert.equal(
      editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent).hasError,
      false,
    );
  });

  it("leaves literal and whitespace-separated quote brackets as string content", async () => {
    editor.setText('qq{[{"a":1}]};\nqq{\\n{x}};\nqq{$a {x}};\n');
    assert.equal(await editor.whenGrammarSettled(), true);
    const root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
    assert.equal(root.hasError, false);
    assert.deepEqual(root.descendantsOfType("hash_element_expression"), []);
    assert.deepEqual(root.descendantsOfType("array_element_expression"), []);
    assert.deepEqual(
      root.descendantsOfType("scalar").map((node) => node.text),
      ["$a"],
    );
  });

  it("scopes only prototype parentheses, including an empty prototype", async () => {
    editor.setText("sub empty ();\nsub filled ($$);\n");
    assert.equal(await editor.whenGrammarSettled(), true);
    const scopes = (row, column) =>
      editor.scopeDescriptorForBufferPosition([row, column]).getScopesArray();
    for (const row of [0, 1]) {
      assert.ok(
        scopes(row, 10 + row).includes(
          "punctuation.definition.expression.begin.bracket.round.perl",
        ),
      );
      assert.ok(
        scopes(row, row === 0 ? 11 : 14).includes(
          "punctuation.definition.expression.end.bracket.round.perl",
        ),
      );
    }
    assert.ok(
      !scopes(1, 12).includes("punctuation.definition.expression.begin.bracket.round.perl"),
    );
    assert.ok(!scopes(1, 13).includes("punctuation.definition.expression.end.bracket.round.perl"));
  });

  for (const [name, text] of [
    ["dash-prefixed autoquoted keys", "$h{-field}; $h{-my}; $h{-q};\n"],
    ["comments in punctuation variables", "${- # why\n};\n"],
    ["quote-like equals delimiters at column zero", "my $q = q\n=x=;\nmy $after = 1;\n"],
    [
      "braced regex backreferences and character properties",
      "my $re = qr{(a)\\g{-1}\\p{L}};\nmy $after = 1;\n",
    ],
    ["escaped nested strings in interpolated code", 'my $s = "@{[ f(\\"$y\\") ]}";\n'],
    ["literal arrows after interpolation", 'my $s = "a $h{A}->B! $x->\\n";\n'],
    ["line-initial equals inside a string", 'print "\\n\n=head1 not pod\n";\n'],
  ]) {
    it(`parses ${name} and preserves scanner state through edits`, async () => {
      editor.setText(text);
      await editor.languageMode.ready;
      assert.equal(editor.languageMode.tree.rootNode.hasError, false);
      editor.getBuffer().append("my $tail = 2;\n");
      await editor.languageMode.atTransactionEnd();
      const root = editor.languageMode.tree.rootNode;
      assert.equal(root.hasError, false);
      assert.equal(root.descendantsOfType("assignment_expression").at(-1).text, "my $tail = 2");
    });
  }
});

describe("Perl upstream quoted whitespace", () => {
  const CASES = require("../../spec/fixtures/upstream-whitespace.json");
  let editor;

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-perl");
    editor = await lumine.workspace.open();
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.perl"));
  });

  afterEach(() => editor?.destroy());

  function check(test) {
    const root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
    assert.equal(root.hasError, false);
    assert.deepEqual(
      root.descendantsOfType("string_content").map((node) => node.text),
      test.contents,
    );
  }

  for (const test of CASES) {
    it(test.name + " through incremental edits and undo", async () => {
      editor.setText(test.text);
      assert.equal(await editor.whenGrammarSettled(), true);
      check(test);
      editor.getBuffer().clearUndoStack();
      editor.getBuffer().append("my $upstream_tail = 99;\n");
      assert.equal(await editor.whenGrammarSettled(), true);
      check(test);
      editor.undo();
      assert.equal(await editor.whenGrammarSettled(), true);
      assert.equal(editor.getText(), test.text);
      check(test);
    });
  }
});
