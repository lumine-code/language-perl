const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("Perl grammar selection", () => {
  beforeEach(async () => {
    await lumine.packages.activatePackage("language-perl");
  });

  it("selects Tree-sitter for a Perl shebang", () => {
    const grammar = lumine.grammars.selectGrammar("run.pl", "#!/usr/bin/env perl\nprint 1;\n");

    assert.equal(grammar.scopeName, "source.perl");
    assert.equal(grammar.type, "tree-sitter");
  });

  it("does not claim a Raku/perl6 shebang", () => {
    const grammar = lumine.grammars.selectGrammar("run.p6", "#!/usr/bin/env perl6\nsay 1;\n");

    assert.notEqual(grammar.scopeName, "source.perl");
  });
});
