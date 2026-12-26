# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [3.3.0] 2026-12-27

### BREAKING CHANGES

* `TermInfo`: `regular` is deprecated, use `headIndex === 0` instead.
* `TermInfo`: `skip`/`dup` is deprecated, use `argUsage` instead.

### Added

* `ski.js` accepts `--extract <term>` for all commands to replace equivalent subtrees with a known term.
* `ski.js search --enumerate` prints generated terms without matching a target.
* `infer()` gets new `partialExpr?: Expr` field and can be restarted by calling infer() again on that expression.
* `infer()`/`TermInfo` gets new fields: `headNormal`, `headIndex`, `headArity`, `argUsage: number[]`, and `callable: Set<number>`.
* `ski.js infer` gets updated report format.

### Fixed

* Substitutions inside nested lambda bodies caused exponential CPU usage.
* Somewhat improved the documentation.

## [3.2.1] 2026-12-15

### Fixed

* `infer()` was failing terms like `X(Y(SK))` because of eager execution. Now it check whether the head of the expression is a variable on every step, and if so, recurses or returns.

## [3.2.0] 2026-12-11

### BREAKING CHANGES

* Atomic terms (`F x y = y x` or `Y f = f(Yf)`) no more considered experimental;
* `@atomic` annotation deprecated (only allowed when reading a serialized interpreter).

### Added

* In addition to the SKI catch-all god object, the following are exported:
  * classes: Expr, App, FreeVar, Lambda, Named, Alias, Church, Atomic, Primitive
  * types (TS only): TermInfo, EvalOptions, EvalResult, TraverseOptions, TraverseCallback, ParsePreset, ParseOptions, EngineOptions
* `import { ... } from '@dallaylaen/ski-interpreter/quest'` exposes the following:
  * classes: Quest, QuestCase, QuestChapter;
  * types: QuestInputSpec, QuestCaseSpec, QuestSpec, QuestResult, QuestCaseResult, QuestCapability, QuestCaseOptions, QuestVerifyOptions
* `import { ... } from '@dallaylaen/ski-interpreter/extras'` exposes the following:
  * functions: checkFormatOptions, deepFormat, equiv, search, toLambda, toSKI;
  * types: SearchCallbackResult, SearchOptions, SearchCallback, SearchProgress, EquivResult.

### Changed

* step(), run(), and walk() have unified return type `EvalResult`
* run(), walk(), and infer() have unified argument type: `EvalOptions`
* module now packages granular *.js files instead of bundled CJS/ESM artifacts

## [3.1.2] 2026-12-06

### Fixed
* reinstate `types` entry in hope of restoring the TS badge on npm

## [3.1.1] 2026-12-06

### BREAKING CHANGES

* required node version >= 22

### Added

* parse options (and parser's as well) now have `preset?: minimal|stable|full`. Any feature options such as `numbers` or `lambdas` will be added on top of the that preset.
* `ski.js` now has `--color` option for colorized output
* `ski.js` now has `--weight '{JSON}'` option to control ordering of found terms.
*  `SKI.extras.search`: `SearchOptions` now includes `weights`: `Record<string, number>` to manipulate term ordering; add  `resetWeights`: `boolean` to reset said weights to 0's. Currently recognized weights are `proper` (favore proper terms), `duplicate` (delays duplicating terms), and `normal` (delays non-normal terms).

### Changed

* Quest class now has a single `engine` and juggles `preset`s to keep the quest author relaxed and the quest user entertained.
* Build procedure enforces valid tsdoc (was only applied via github actions)
* `SKI.extras.search`: `SearchProgress`.`cache` has no definite type anymore and is implementation dependent; added `inferred` counter:  `probed` <= `inferred` <= `total`

### Fixed
* removed leftover `console.log` in code and tests

## [3.1.0] - 2026-11-15

### Added
* `T x y = y x` now creates a new Atomic term (still requires 'experimental' flag or -x in cli)
* `./bin/ski.js search` now accepts a `-t|--target` option. Syntax:
`-t "foo: foo K == KI && foo (KI) == K"`.
Equality is treated as lambda term equivalence (e.g. SK == KI is true).
Multiple search targets may be specified.
* More quests at the quest page.

### Changed
* `@atomic foo = x->y->y x` syntax is being phased out in favor of reduction-based one, but still supported.

### Fixed
* `./bin/ski.js eval -v` didn't bother to output the pre-last reduction, fixed.

## [3.0.2] - 2026-10-14

### Changed

* make `SKI.extras.toSKI()` produce only `S` and `K` by default, add `{ identity: true }` option
  to include `I` in the output
* quest: `{caps: { affine: true }}` now only requires the whole solution to be affine
  (and have a normal form), subterms may be duplicating as long as they get eliminated.
  E.g. `SK` is affine despite `S`, `SII` is not.

## [3.0.1] - 2026-09-06

### Fixed

* don't copy web files into lib/ on module build (leftover from old build process)
* types were incorrectly stored in `lib/types/src` instead of just `lib/types`

## [3.0.0] - 2026-09-02

### BREAKING CHANGES
* `Expr.toSKI()` and `Expr.toLambda()` dropped,
  use `SKI.extras.toSKI(expr)` and `SKI.extras.toLambda(expr)` instead.
* `SKI.extras.declare(expr)` dropped, use `expr.declare()` directly instead.
* `Expr.diff()` dropped, use `expr.diag()` and an external diff/LCS implementation instead.
* `SKI.extras.toposort()` dropped, replacement pending.
* class `Native` renamed to `Primitive`.
* `SKI.native = {S, K, I, ...}` renamed to `SKI.builtin = {S, K, I, ...}`. `SKI.X` shortcuts remain.
* Rename type `ParserOptions` to `EngineOptions`
* `EngineOptions` now extends `ParseOptions`; `numbers`, `lambdas`, `atomic`, `experimental`,
  `annotate`, and `addContext` are all configurable per `parse()`/`parseLine()` call
  and default to the values given to the `Parser`/`SKI` constructor.
* `format({ inventory })` no longer treats inline aliases specially per call; inline aliases
  are now always inlined regardless of the inventory contents (fixes incorrect brackets bug).

### Added

* `Parser.include(source, options)` reads multiple definitions from a single source
  and returns them as an array of named terms, without adding them to the interpreter.
* `bin/ski.js`: `-i, --include <file>` now loads semicolon-separated term definitions from a file.
  See `examples/include.ski` for an example.
* `@atomic <name> = x -> ...` annotation declares a serializable named which
  reduces in one step and whose implementation is compiled directly into a
  native JS function (#18).
  Must be allowed explicitly via `{ atomic: true }` or `{ experimental: true }`.
* `Atomic` class implementing said terms.
* `@inline <name> = ...` annotation directly declares an inline alias, i.e. such that
  it always behaves exactly like its content.
  Currently also requires `{ experimental: true }`.
* `bin/ski.js`: `-x, --experimental` flag enables experimental, possibly unstable syntax.

### Changed

* `Expr.equals(other)` re-implemented directly, without relying on `diff`
* `ski.add(term, ...)` now accepts any `Named` term (previously only `Alias`), matching
  what `bin/ski.js --define` already allowed.
* Parser/SKI: `hasNumbers`, `hasLambdas`, `hasAtomic`, `hasExperimental`, `annotate`, `addContext`
  properties replaced with a single `options` object (e.g. `ski.hasNumbers` -> `ski.options.numbers`).

### Fixed

* `SKI.declare()` / `ski.add()`: fixed several bugs around declaring and bulk-adding
  atomic and alias terms.
* `parseLine()` now handles declarations directly, removing stale duplicate code that
  could mishandle them.

## [2.12.0] - 2026-08-11

### BREAKING CHANGES

* `SKI.Quest` is removed. Instead, a `SKI.quest` object similar to `SKI.classes` is added,
containing quest-related classes: `{ Quest, Chapter, Case }` and others.

### Added

* `bin/ski.js`: `quest-attempt <quest-id> <term> <term...>` subcommand
to attempt a solution to a given quest.
* `bin/ski.js`: `quest-list` subcommand to show all quests.
* `bin/ski.js`: `quest-show` subcommand to show a single quest's details.
* New quest: n-tuple.

### Changed

* All tests converted to TypeScript.
* Added integration tests for `bin/ski.js`; `quest-data` content test is now also considered integration.
* `Chapter` is now an officially exported class (formerly Quest.Group).

### Fixed

* types in `toposort()`, `Expr.expect()`, and `Quest.verify()`

### Internal

* Added `npm run check` script (build sans bundling, plus integration test).
* Added test utility functions (`isInstanceOf`).
* `npm run build-all` renamed to `npm run bundle`; integration tests
  now run after build artifacts are produced.

## [2.11.3] - 2026-08-01

### Changed

* `expr.size` is now always defined and defaults to 1.

### Fixed

* `example/find-monobase.js` now relies on build artifacts rather than source files.

## [2.11.2] - 2026-07-18

### Added

* `quest-authoring.md` now comes with the package.

### Fixed

* `SKI.extras.search()` treated undefined return from callback as offset=0,
instead of calculating offset based on term properties.
* `./bin/ski.js search` returned offset=0 on non-matching terms, resulting
in wrong candidate term prioritization and longer searches.
* `./bin/ski.js search`: more frequent progress ticks in verbose mode,
and a compulsory tick on every generation change.

## [2.11.1] - 2026-07-17

### Added

* `./bin/ski.js quest-lint --fix` will fill in empty `"id":` and `"created_at":`
fields in the quest json file in question.

## [2.11.0] - 2026-07-15

### BREAKING CHANGES

* `SKI.extras.search()` change: { step: boolean } renamed to { newGen?: boolean };
{ stop?: boolean } added; default depth limit 16 -> Infinity.

### Added

* SKI.extras.search() is guaranteed to yield before exhaustion.

### Fixed

* ski.js search -v doesn't crash on exhaustion.

## [2.10.2] - 2026-07-12

### Changed

* remove build artifacts (docs/build/* and docs/man) from the repo.
* remove post-commit hook for good

### Added

* Add github actions
* Add CONTRIBUTING.md

### Fixed

* Make sure autogenerated quest timestamps are always in UTC
(caused build to fail after PR was submitted from a different timezone)

## [2.10.1] - 2026-07-10

### Fixed

* Remove `lib/types/test/**` from the package, nobody needs them.
* Clean up `lib/` before release.

## [2.10.0] - 2026-07-10

### BREAKING CHANGES

* `SKI.extras.search<T>` is now a generic/template function:
The callback can now return `{ found: T }` to be yielded to the caller,
signaling the exact nature of the found term.
Old code reliant on `{ found: true }` should mostly work, though.

### Added

* `bin/ski.js`: Added `-d|--define term=expr ...` option to define terms inline on the CLI.
* `bin/ski.js`: Added `--declare` option to emit final term prerequisite terms.
* `bin/ski.js`: Added `help` subcommand with thematic help topics;
`--help` and empty subcommand now redirect there.
* `bin/ski.js`: Allow `-` as "read expression from stdin" in all subcommands.
* `bin/ski.js search`: Progress indicator is printed in real time if -v is specified.
* `bin/ski.js`: Returns exit status 1 on exceeded steps or expression size.
* `SKI.extras.search()`: Stops if no further terms can be constructed; added `maxSize` parameter.
* `SKI.extras.bulkAdd()`: ["C", "B"] now means "merely allow existing C and B"
  (used in quests)
* Quest page: `QuestPage` now adheres to initial inventory specified in the index.
* Docs: Rewrote quest authoring guide (`quest-intro.md` → `quest-authoring.md`).

### Fixed

* `SKI.extras.search()`: Fixed inconsistencies; second callback argument is now always a `TermInfo`.
* `walk()` and `run()` final state are now aligned and identical.
* Removed 'fix B' quest whose test case contradicted the project's notion of equality (#31).

### Internal

* TS-native tests now supported in `test/ts`.

## [2.9.1] - 2026-06-28

### Fixed

* Empty terms allowed in expressions and lambdas, leading to '' passing the I quest (#30).

## [2.9.0] - 2026-06-27

### BREAKING CHANGES

* `SKI.extras.search` is now a generator, yielding progress ticks as well as found terms,
which may now be multiple.
* Quest page now requires { chapters: [...] } instead of [...] in index.json.

### Added

* Examples: `example/find-monobase.js` to showcase nested search() usage.
* Quest page: "New!" badge for quests newer than 30 days.
* Quest page: Reordered for clearer narrative, more quests added.
* `bin/ski.js search` displays elapsed time.
* `bin/ski.js -q` flag to suppress extra output.
* `bin/ski.js file -` will process STDIN
* Added a self-hosted [combinator cheat-sheet page](https://dallaylaen.github.io/ski-interpreter/combinator-birds.html) (#29).

### Changed
* `bin/ski.js search` output is now parseable (metadata commented out)
* Better Collatz conjecture in examples (thx @Darkwing3125) fixes #28

### Fixed
* Solved quests weren't displayed as solved
* History button svg (thx @akuklev)

## [2.8.2] - 2026-04-26

### Added

- `examples/` are now included in the package

### Fixed

- removed stale .d.ts file from lib/

## [2.8.1] - 2026-04-26

### Added

- `SKI.extras.equiv(expr1, expr2, options: InferOptions?)` to check if two expressions are computationally equivalent.
- `./bin/ski.js compare <expr1> <expr2>` command to compare two expressions for equivalence.

### Changed

- `Expr.infer()` keeps adding variables to nonterminating expressions
to catch e.g. `CK(WWW)` (never terminates but eqivalent to I).

## [2.8.0] - 2026-04-23

### BREAKING CHANGES

- `parse()` no longer auto-inlines aliases unless they are redefined; known aliases are preserved by name.
- `toposort()` signature changed to use options object instead of positional parameters.

### Added

- `Expr.declare()` — emits a complete, round-trippable declaration of an expression including its dependencies.
- `parse(..., { canonize: true })` — calculates properties of intermediate aliases during parsing.
- `annotate()` — public rename of the semi-official `_setup()` method, with added documentation.
- Quest UI: "reveal solution" button added.
- Quest UI: raw user input is now saved when a quest is solved.
- CLI (`bin/ski.js`): outputs full declarations instead of bare expressions.

### Changed

- `toJSON()` now outputs back-parsable declaration instead of just string.
- `toposort` moved into `expr.ts`.
- `extras.ts` delegates to `Expr.declare()` instead of re-implementing the logic.
- Internal type `{ ... }` renamed to `Record<string, Named>` for clarity.

### Fixed

- `Expr.toLambda` was incorrectly preparing term (#24).

## [2.7.0] - 2026-04-03

### BREAKING CHANGES

- Remove `SKI.schemas`.

### Added

- `SKI.extras.checkFormatOptions` that returns { value: FormatOptions }
or { error: object } for validating format options.
- Rendered documentation at https://dallaylaen.github.io/ski-interpreter/man

### Changed
- Way better core documentation
- Removed [zod](https://www.npmjs.com/package/zod) dependency
for good, seems like overkill here.

## [2.6.3] - 2026-03-30

### Added

- Quest cases now support `{ canonize: { max: number } }` option
to canonize terms before comparing.
This was added to cut off excessive `I(I(I(...)))`
in non-normalizable solutions.

### Fixed

- Quests: Turing bird (wrong def) and Y combinator (was not accepting some valid solutions) fixed.
- Exposed more types supposed to be exposed all along.

## [2.6.2] - 2026-03-29

### Added

- (Re-)added { arity: number } to Alias constructor
(worked anyway but now it's official).
- More Alias tests.

### Fixed

- Typos.

## [2.6.1] - 2026-03-29

### Fixed

- renames `ski-interpreter.esm.js` -> `ski-interpreter.mjs`
and fixed types location in package.json
because ESM was not recognizing the package correctly.

## [2.6.0] - 2026-03-28

### BREAKING CHANGES

- `Alias`: `outdated` and `terminal` properties replaced by
`inline`: boolean.

### Added

- Experimental `Alias.makeInline()` that sets the inline property
and adjusts the invocation accordingly
- (don't wait for more args if inline).

## [2.5.2] - 2026-03-27

### Changed

- Make `Expr` class abstract (as was always intended)
and mark its abstract/final/protected methods appropriately.

## [2.5.1] - 2026-03-26

### Changed

- make diag() recursive (and simpler)
- better types, get rid of some type casts (esp in traverse/fold)
- some doc improvements
- some test improvements
- playground: add history removal

## [2.5.0] - 2026-03-15

### BREAKING CHANGES

- `affine: true` in quests now means "has no duplicating subterms" rather than "non-duplicating as a whole."
Aliases are exempted from this check, so a solution `SK`
will not pass as S is duplicating, but `false=SK; false`
will because `false` (as a whole term) _is_ affine.

### Added

- `SKI.schemas.FormatOptions`: zod schema for validating format options.
- `bin/ski.js`: global `--format` option.
- `bin/ski.js`: `!format` command in the REPL.
- `bin/ski.js`: `--verbose` is now a global flag with a toggle in the REPL.
- `bin/ski.js`: `--max`, `--max-size`, and `--max-args` arguments.
- `bin/ski.js search`: `--max-depth` and `--max-tries` options.
- New quest: affine extract from list.
- `zod` added as a dependency.

### Fixed

- `infer()` now adheres to `maxSize`.
- Avoid adding context to parsed saved terms.
- `TraverseValue` signature now includes `void` so that `return undefined` in `traverse`/`fold` is no longer necessary.

## [2.4.1] - 2026-03-06

### Added

- expr.run({maxSize: number ?? 1_000_000}) to prevent runaway reductions (fixes #14).
- `ski.js infer <expression>` command to infer properties of an expression.

### Fixed

- quests use shorter Y combinator form internally (#13)
- history in the playground is scrolled to the bottom.

## [2.4.0] - 2026-03-06

### BREAKING CHANGES

- Remove Expr.freeOnly method, use `!this.any(e => !(e instanceof FreeVar || e instanceof App))` instead;
- Remove Expr.weight() function because it's too ambiguous, use `fold (...)` instead.
- Remove `{ Quest }` from exports, use `SKI.Quest` instead.
- Rename `ski.js quest-check` to `ski.js quest-lint` for clarity.

### Added
- Rewrite the whole thing in TypeScript.

### Fixed
- Avoid name clashes with existing variables in infer()
([#15](https://github.com/dallaylaen/ski-interpreter/issues/15))

## [2.3.3] - 2026-03-01

### Changed

- `SKI.extras.foldr` is now removed in favor of
`Expr.foldBottomUp<T>(fun: (expr: Expr, args: T[]) => T): T`
with the same semantics but more descriptive name
and simpler signature.
_Was experimental (and still is), so not considered a breaking change._

## [2.3.2] - 2026-03-01

### Added

- `SKI.extras.foldr(expr: Expr, fun: (expr: Expr, args: T[]) => T): T` (experimental) -
apply function `fun` to every term in root position in a subexpression,
followed by the result of folding its arguments.

## [2.3.1] - 2026-03-01

### Fixed
- Links in documentation.

### Added
- `ski.js extract <expression> <term> ...` - rewrite the given expression to an equivalent using provided terms where possible.
- `ski.js search <expression> <term> ...` - brute-force search for an expression equivalent to the given one using the provided terms.

## [2.3.0] - 2026-02-28

### BREAKING CHANGES

- `ski.js` CLI interface changed (see below)
- Quest page css changes (see below)
- `diag()` does not indent `Alias` to reduce diffs
- Swapped `Expr.expect()` arguments: expected.expect(actual).
Mnemonic: expected is always an expr, actual may be whatever.

### Added

- `Quest.Group` class and `Quest.verify()` for quest self-check capability.
- `Quest.selfCheck({ accepted: ..., rejected: ... })` replaces the homegrown `solution` mechanism.
- `{order: LI|LO}` option to `Expr.traverse()` for left-innermost / left-outermost traversal order.
- `FreeVar.global` constant as an explicit replacement for the `context=SKI` convention.
- `TermInfo` typedef for `infer()` results.
- CLI (`bin/ski.js`) rewritten with `commander`, now supports subcommands: `repl`, `eval`, `file`, `quest-check`.
- Quest authoring guide added to docs.
- `expr.expect(actual)` now returns `diag()` as -actual / +expected.

### Fixed

- `infer()` now limits recursion depth to prevent stack overflows (#10).
- Alias indentation in `diag()` output corrected.
- Quest page links fixed after previous rewrite.
- Aliases are no longer canonized without an explicit request.

### Changed

- `toLambda()` and `toSKI()` rewritten using left-innermost traverse.
- `Church` is now a descendant of `Expr` instead of `Native` (minor speedup).
- `Expr.constructor` removed for a minor speedup.
- `parser.add()` now accepts an options object in place of a plain note string.
- Quest solutions moved to `data/quest-solutions.json`; removed from quest-data.
- Quest nav items use stable `.ski-quest-nav-item` class instead of fragile `.ski-quest-index a`.

## [2.2.1] - 2026-02-22

### Added

- `Expr.diag()` outputs an expression as an indented tree (breadth-first) with class names and variables labeled for deduplication.
- `lib/ski-quest.min.js` bundle to create quest pages.
- The [playground](https://dallaylaen.github.io/ski-interpreter/playground.html) gets history!

### Fixed

- Greatly improved type definitions.
- Quests calculate solution complexity via `fold()`.

## [2.2.0] - 2026-02-14

### BREAKING CHANGES

- Remove `Expr.declare()` method for good, use `toposort()` or static `declare` instead

### Added

- `SKI.extras.toposort(list, env)` function to output named terms in dependency order
- `SKI.extras.declare(term, {env})` function for term declarations
- `Expr.unroll()` method to get a list of terms
that give the initial expression when applied
from left to right: `((a, b), (c, d)) => [a, b, (c, d)]`
- Parser: Support for chained assignments (`'foo=bar=baz'` expressions)
- Parser: Support for multi-line comment syntax (`/* comments */`)
- `SKI_REPL=1 node -r @dallaylaen/ski-interpreter` will now start a REPL with the `SKI` class available globally.

### Changed

- Parser improvements and bug fixes for variable handling
- `expand()` method refactored to use `traverse()`
- Package now builds both CJS and ESM bundles.
- Moved source from `lib/` to `src/` directory

## [2.1.0] - 2026-02-12

### BREAKING CHANGES

- Quest: rename `vars` -> `env`, `title` -> `name`, and `descr` -> `intro`.
- Quest: remove `subst` for good, use input: `{ name, fancy }` instead
- App: remove `split()` method, use `foo.fun` and `foo.arg` directly or better yet `foo.unroll()` instead.

### Added

- `SKI.extras.search(seed: Expr[], options:{...}, predicate: (e: Expr, props: infer()) => 1|0|-1)` that brute forces all possible applications of `seed` (with some heuristics) returns the first matching expr (if can)
- Add experimental `Expr.fold<T>(initial : T, combine: (acc : T, expr) => T?)` that folds an expression tree in LO order. Composite nodes are first checked as is and then descended into. If `combine` returns null, it is discarded and the previous value is kept.
- Add `SKI.control.{descend, prune, stop}` helper functions for more precise `fold` control.
- Add optional `Expr.context{ parser, scope, env, src }` which is filled by the parser.
- Add `SKI.extras.deepFormat({}|[]|Expr|..., options={})` that recursively formats a deep structure with given options, leaving non-Expr values as is. Useful for debugging.
- Add `Expr.toJSON()`, currently just `format()` with no options
- Add `Expr.unroll()` that returns a list of terms
that give the initial expression when applied
from left to right: `((a, b), (c, d)) => [a, b, (c, d)]`

## [2.0.0] - 2026-02-06

### BREAKING CHANGES

- Rename `guess()` to `infer()` for clarity;
- Remove `replace()` method, use `subst()` or `traverse()` instead;
- Rename `rewriteSKI` to `toSKI`, `lambdify` to `toLambda` for clarity and consistence;
- Remove `getSymbols()` method. Partially replaced by traverse();
- Remove `freeVars()` method (enumeration of vars is problematic with current scope impl);
- Remove `contains()` method, use `any(e=>e.equals(other))` instead;
- Remove `Expr.hasLambda()`, use `any(e => e instanceof Lambda)` instead;
- Remove `postParse()` method (did nothing anyway and was only used in the parser);
- Replace `parse(src, jar, options)` with `parse(src, options = { ..., env: jar })`;
- Remove global `SKI.options`;
- Remove `SKI.free()`, use `const {x, y} = SKI.vars()` instead.

### Added

- `expr.traverse(transform: Expr->Expr|null): Expr|null` for term traversal and replacement;
- `expr.any(predicate: Expr->boolean)` method for matching expressions;
- expr.diff(expr2) shows exactly where the terms begin differing (or returns null);
- Parse now has 2 arguments: `ski.parse(src, options={})`:
  - All `parse()` arguments are now immutable;
  - Passing extra terms: `ski.parse(src, { env: { myterm } })`;
  - Variable scope restriction: `ski.parse('x(y)', { scope: myObject })`;
- `SKI.vars(scope?)` returns a magic proxy for variable declarations;
- Added semi-official `Named.fancyName` property
- `@typedef QuestResult` for better type definitions.

### Changed

- Parsing without context produces global free vars;
- Better variable handling with scope/context distinction;
- Quest system now uses `diff()` instead of `equals()` for more detailed comparisons.

## [1.3.0] - 2026-01-25

### BREAKING CHANGES

- Remove `Expr.reduce()` method for good (too ambiguous). See also `Expr.invoke()` below.
- Remove `onApply` hook from `Native` combinators.

### Added

- Expr: Add `invoke(arg: Expr)` method implementing actual rewriting rules.
- SKI: `add(term, impl, note?)` method now accepts a function as `impl` to define native combinators directly.
- Improved jsdoc somewhat.

## [1.2.0] - 2025-12-14

### BREAKING CHANGES

- Remove `toString()` options, use `format()` instead.
- Make `needsParens()` private (should've been to begin with)
- Remove unused `renameVars()` method.
- Remove Expr.`toJSON()`

### Added

- SKI: `toJSON()` now recreates declarations exactly, preserving named subexpressions.
- SKI: `declare()` / `bulkAdd()` methods to export/import term definitions.
- Expr: `format(options?)` method for pretty-printing expressions with various options: html, verbosity, custom lambdas, custom brackets etc.
- Expr: `subst(find, replace)` now works for any type of find  except application and lambdas.
- Playground: permalinks now use #hash instead of a ?query string. (Old links still supported).
- Playground: togglable frames around subexpressions & variable/redex highlighting.

## [1.1.0] - 2025-12-07

### BREAKING CHANGES

- Expr: canonize() renamed to guess(), output semantics changed
  & returns nothing for non-normalizable terms.
  Always check `result.normal` to be true.
- Expr: wantsArgs() removed.
- Quest: LinearCase class replaced with PropertyCase
  supporting boolean properties `normal`, `proper`, `discard`, `duplicate`,
  `linear`, and `affine`, and numeric `arity`.

### Added
- Expr: guess() method to normalize terms.
  Returns an object with `normal`: boolean and `steps`:
  number properties, as well as optional `expr`: Expr -
  equivalent lambda expression; `arity`: number,
  and other properties.
- Expr: replace(terms: Expr[], options: {}) replaces
  subtrees with matching canonical form (if they have one).
- Expr: expect(expr: Expr, comment: string?) now handles coments like proper assertion.
- Quest: PropertyCase class for matching based on term properties.
- Proper changelog
- Lots of new quests at https://dallaylaen.github.io/ski-interpreter/quest.html

### Fixed
- Expr: equals() and expect() handle aliases correctly.
- Expr: run() always executes at least 1 step.
- Quest: improve typedefs
- package.json: rely on `npx` instead of handwritten scripts, improve dev dependencies.

## [1.0.1] - 2025-07-18

### Fixed

- README.md

## [1.0.0] - 2025-07-18

### Added

- Parser
    - B, C, I, K, S, W
    - Church numerals
    - Lambdas as `x -> expr`
    - Declare new terms `foo = expr`
- Quest engine
- Basically everything


