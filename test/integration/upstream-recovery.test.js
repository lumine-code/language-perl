const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const CASES = require("../../spec/fixtures/upstream-recovery.json");

describe("Perl upstream quote recovery", () => {
  let editor;

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-perl");
    editor = await lumine.workspace.open();
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.perl"));
  });

  afterEach(() => editor?.destroy());

  const rootNode = () => editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
  const shape = (node) =>
    "(" + node.type + node.namedChildren.map((child) => " " + shape(child)).join("") + ")";

  for (const test of CASES) {
    it(test.name + " through incremental edits and undo", async () => {
      editor.setText(test.text);
      assert.equal(await editor.whenGrammarSettled(), true);
      assert.equal(shape(rootNode()), test.tree);
      editor.getBuffer().clearUndoStack();
      editor.getBuffer().append("my $upstream_tail = 99;\n");
      assert.equal(await editor.whenGrammarSettled(), true);
      assert.equal(
        rootNode().descendantsOfType("assignment_expression").at(-1)?.text,
        "my $upstream_tail = 99",
      );
      editor.undo();
      assert.equal(await editor.whenGrammarSettled(), true);
      assert.equal(editor.getText(), test.text);
      assert.equal(shape(rootNode()), test.tree);
    });
  }
});
