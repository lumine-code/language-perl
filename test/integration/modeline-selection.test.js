const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("perl modeline selection", () => {
  beforeEach(async () => {
    await lumine.packages.activatePackage("language-perl");
  });
  it("selects exact Vim aliases", () => {
    for (const field of ["ft", "filetype", "syntax"]) {
      const source = "# vim: set " + field + "=" + "perl" + ":";
      assert.equal(
        lumine.grammars.selectGrammar("extensionless", source).scopeName,
        "source.perl",
        source,
      );
    }
  });
  it("rejects aliases that only start with the language name", () => {
    for (const field of ["ft", "filetype", "syntax"])
      for (const suffix of ["ish", "_extra", "-extra", ".extra"]) {
        const source = "# vim: set " + field + "=" + "perl" + suffix + ":";
        assert.notEqual(
          lumine.grammars.selectGrammar("extensionless", source).scopeName,
          "source.perl",
          source,
        );
      }
  });
});
