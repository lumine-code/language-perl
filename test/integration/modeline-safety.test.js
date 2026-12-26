const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

describe("PERL modeline selection", () => {
  let grammar;

  beforeEach(async () => {
    const pkg = await lumine.packages.activatePackage("language-perl");
    assert.equal(fs.realpathSync(pkg.path), path.resolve(__dirname, "../.."));
    grammar = lumine.grammars.grammarForScopeName("source.perl");
  });

  it("selects extensionless files from Vim filetype, ft, and syntax modelines", () => {
    for (const key of ["filetype", "ft", "syntax"]) {
      const text = "// vim: set tabstop=4 set " + key + "=perl:";
      assert.equal(lumine.grammars.selectGrammar("modeline", text).scopeName, "source.perl");
    }
  });

  it("preserves token order and modelines on a later supplied prefix line", () => {
    assert.equal(grammar.firstLineRegex.test("vim: ft=perl"), false);
    assert.equal(grammar.firstLineRegex.test("ft=perl // vim: set tabstop=4"), false);
    assert.equal(grammar.firstLineRegex.test("preceding line\n// vim: set ft=perl:"), true);
  });

  it("keeps failed modelines from revisiting Vim and set tokens", () => {
    assert.ok(grammar.firstLineRegex.source.includes("(?:(?!vim\\b).)*vim\\b"));
    assert.ok(grammar.firstLineRegex.source.includes("(?:(?!\\bset\\b).)*\\bset\\b"));
    for (const text of ["vim " + " set ".repeat(16000) + "x", "vim ".repeat(16000) + "x"]) {
      assert.equal(grammar.firstLineRegex.test(text), false);
      assert.notEqual(lumine.grammars.selectGrammar("modeline", text).scopeName, "source.perl");
    }
  });
});
