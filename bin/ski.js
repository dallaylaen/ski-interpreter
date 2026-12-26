#!/usr/bin/env -S node --stack-size=20600

const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const { styleText } = require('node:util');
const { Command } = require('commander');

const { SKI } = require('../lib/cjs/index.js');
const { Quest, Chapter } = SKI.quest;
const { version } = require('../package.json');

const runOptions = {};
/** @type FormatOptions */
let format = {};
let verbose = false;
let quiet = false;
let declare = false;
const defines = [];
const includes = [];
const engineOptions = {};
const toSKIOptions = {};
/** @type {InstanceType<typeof SKI>} */
let ski;

const program = new Command();

program
  .name('ski')
  .description('Simple Kombinator Interpreter - a combinatory logic & lambda calculus\n     parser and interpreter v.' + version)
  .version(version)
  .option('-v, --verbose', 'Show all evaluation steps', () => { verbose = true; })
  .option('-q, --quiet', 'Suppress comment lines in output', () => { quiet = true; })
  .option('--color', 'Colorize output', defaultColor)
  .option('--format <json>', 'Format for output expressions', setFormat)
  .option('--max <number>', 'Limit computation steps', raw => {
    const n = Number.parseInt(raw);
    if (Number.isNaN(n) || n <= 0)
      throw new Error('--max requires a positive integer');
    runOptions.max = n;
  })
  .option('--max-size <number>', 'Limit expression\'s total footprint during computations', raw => {
    const n = Number.parseInt(raw);
    if (Number.isNaN(n) || n <= 0)
      throw new Error('--max-size requires a positive integer');
    runOptions.maxSize = n;
  })
  .option('--max-args <number>', 'Limit probed arguments when inferring terms', raw => {
    const n = Number.parseInt(raw);
    if (Number.isNaN(n) || n <= 0)
      throw new Error('--max-args requires a positive integer');
    runOptions.maxArgs = n;
  })
  .option('--declare', 'Prepend used terms declarations to calculation result',
    () => { declare = true; })
  .option('-d, --define <name=expr>', 'Define a global alias (may be repeated)',
    (val) => { defines.push(val); })
  .option('-i, --include <file>', 'Load a file with definitions (may be repeated)', (val) => {
    includes.push(val);
  })
  .option('-x|--experimental', 'Enable experimental features (may be unstable)', () => {
    engineOptions.experimental = true;
  })
  .option('--help [topic]', 'Show help', showHelp);

// REPL subcommand
program
  .command('repl')
  .description('Start interactive REPL')
  .action((options) => {
    startRepl(options);
  });

// Eval subcommand
program
  .command('eval <expression>')
  .description('Evaluate a single expression')
  .action(async (expression, options) => {
    evaluateExpression(await readExpression(expression), options);
  });

// File subcommand
program
  .command('file <filepath>')
  .description('Evaluate expressions from a file')
  .action((filepath, options) => {
    evaluateFile(filepath);
  });

// Infer subcommand
program
  .command('infer <expression>')
  .description('Find a canonical form of the expression and its properties')
  .action(async (expression) => {
    inferExpression(await readExpression(expression));
  });

// To-SKI subcommand
program
  .command('to-ski <expression>')
  .description('Rewrite the expression into S, K, and I combinators')
  .option('--identity', 'Use plain I instead of SKK for the identity combinator', () => {
    toSKIOptions.identity = true;
  })
  .action(async (expression) => {
    toSKIExpression(await readExpression(expression));
  });

program
  .command('compare <expr1> <expr2>')
  .description('Check if two expressions are equivalent')
  .action(async (expr1, expr2) => {
    expr1 = await readExpression(expr1);
    expr2 = await readExpression(expr2);
    const e1 = ski.parse(expr1);
    const e2 = ski.parse(expr2);
    const res = SKI.extras.equiv(e1, e2, runOptions);
    if (res.equal)
      console.log('Both expressions are equivalent to ' + res.canonical[0].format(format));
    else
      console.log(`Expressions differ:\n${res.canonical[0].format(format)}\n vs \n${res.canonical[1].format(format)}`);

    console.log(`// ${res.steps} step(s)`);
    process.exit(res.equal ? 0 : 1);
  });

// Extract subcommand
program
  .command('extract <target> <terms...>')
  .description('Rewrite target expression using known terms where possible')
  .action(async (target, terms) => {
    extractExpression(await readExpression(target), terms);
  });

// Search subcommand
program
  .command('search <terms...>')
  .summary('Try to build expression(s) with desired properties from seed term(s)')
  .description(
    'Try to build expression(s) with desired properties from seed term(s) \n'
    + 'using brute force.\n'
    + 'Terms are assumed equal if their inferred lambda expressions are equal.\n'
    + 'A target term is denoted by either an equivalent expression,\n'
    + 'or a set of equations (see -t below).\n'
    + 'In target-search mode, if no target is given, the first expression in the list is used as one.\n'
    + 'With --enumerate, every positional expression is used as a seed, and all terms are printed.\n',
    'Expressions are returned as <name> = <expr>.'
  )
  .option('-t, --target <condition>', 'Target condition to satisfy, syntax: '
  + '"<id>: <expr> == <expr> [&& <expr> == <expr>]..." (may be repeated)',
  (val, prev) => { prev.push(val); return prev; }, [])
  .option('--enumerate', 'Print every term generated instead of matching a target')
  .option('--max-depth <number>', 'Limit search depth', toInt('--max-depth'))
  .option('--max-tries <number>', 'Limit total terms probed', toInt('--max-tries'))
  .option('--weights <json>', 'Provide custom weights for ordering terms in JSON', JSON.parse)
  .action(async (terms, options) => {
    if (!options.enumerate && !options.target.length && terms.length)
      terms[0] = await readExpression(terms[0]);
    searchExpression(terms, options.target, options);
  });

// Quest-attempt subcommand
program
  .command('quest-attempt <quest-id> <terms...>')
  .description('Attempt a quest solution with the given term(s)')
  .option('-f, --file <file>', 'Quest file (chapter) to load the quest from')
  .action(async (questId, terms, options) => {
    await questAttempt(questId, terms, options.file);
  });

// Quest-show subcommand
program
  .command('quest-show <quest-id>')
  .description('Display a quest description and input requirement(s)')
  .option('-f, --file <file>', 'Quest file (chapter) to load the quest from')
  .action(async (questId, options) => {
    await questShow(questId, options.file, verbose);
  });

// Quest-list subcommand
program
  .command('quest-list')
  .description('List all quests with their chapter/index, ID, and title')
  .option('-f, --file <file>', 'Quest file (chapter) to list quests from')
  .action(async (options) => {
    await questList(options.file);
  });

// Quest-check subcommand
program
  .command('quest-lint <files...>')
  .description('Check quest files for validity')
  .option('--solution <file>', 'Load solutions from file')
  .option('--fix', 'Fill empty id/created_at fields in place')
  .action((files, options) => {
    questCheck(files, options.solution, options.fix);
  });

program.command('help [topic]')
  .description('Show help for a specific subcommand or topic')
  .action(showHelp);

program
  .showHelpAfterError(true)
  .helpOption(false)
  .action(() => showHelp())
  .hook('preAction', (thisCommand, actionCommand) => {
    const name = actionCommand.name();
    if (name === 'help' || name === 'quest-lint')
      return;
    ski = new SKI(engineOptions);
    applyIncludes(ski);
    applyDefines(ski);
  })
  .parse(process.argv);

function showHelp (topic) {
  const header = program.description();

  const helpData = [
    [
      'syntax',
      'Syntax of the interpreter', `
    Terms:
    - Uppercase letters are single-character terms and can be concatenated:
      SKK = S K K
    - Lowercase identifiers ([a-z_][a-zA-Z0-9_]*) must be space-separated
    - Non-negative integers are Church numerals (must also be space-separated)
      i.e. "0 f x" = "x", "1 f x" = "f x", "5 f x" == "f (f (f (f (f x))))" etc
    - "+" is the Church numeral increment combinator (+0 = 1, +1 = 2 etc)
      so that "expr + 0" outputs a number if "expr" can be interpreted as such
    - Unknown terms are assumed to be free variables

    Application:
    - Left-associative: a b c = (a b) c, NOT a (b c)

    Lambda abstraction:
    - Written as x->body or x->y->body (right-associative)
    - Bound variables are local to the lambda

    Definitions:
    - Declare a new alias:
      name = expr
      "T=CI", "false=KI"
    - Declare a new atomic term:
      name arg1 arg2 ... = expr
      The right-hand side may contain the term itself,
      in which case a self-referencing (possibly non-terminating)
      term will be created.
      "V a b c = c a b", "Y x = x (Y x)"
    - definitions can be prepended to expression, separated by semicolons, e.g.
      "T=CI; false=KI; T false x y"  is equivalent to "CI (KI) x y"

    Built-in combinators:
    - I x       = x          (identity)
    - K x y     = x          (constant)
    - S x y z   = x z (y z)  (fusion)
    - B x y z   = x (y z)    (composition)
    - C x y z   = x z y      (swap)
    - W x y     = x y y      (duplicate)
    `],
    [
      'format',
      'Output formatting options', `
    Format options are a JSON object with the following properties:

    - terse:     boolean               omit unnecessary spaces and parentheses
                                       (default: true)
    - html:      boolean               HTML-safe output with fancy decorations
                                       (default: false)
    - brackets:  [open, close]         wrap application arguments
                                       (default: ['(', ')'])
    - space:     string                separator between terms
                                       (default: ' ')
    - var:       [open, close]         wrap variable names
                                       (html default: ['<var>', '</var>'])
    - lambda:    [prefix, sep, suffix] wrap lambda abstractions
                                       (default: ['', '->', ''])
    - around:    [open, close]         wrap each top-level (sub-)expression
                                       (default: ['', ''])
    - redex:     [open, close]         wrap terms eligible for reduction
                                       (default: ['', ''])

    Examples:
      --format '{ "terse": false }'    # spell out all parentheses
      --format '{ "html": true }'      # HTML tags and entities
      --format '{ "around": ["(", ")"], "brackets": ["", ""], "lambda": ["(", "->", ")"] }'
                                       # emulate lisp notation
      --format '{ "lambda": ["\u03bb", ".", ""] }'
                                       # pretend we're writing a science paper
      --format '{"redex":["\u001b[38;5;41m", "\u001b[0m"]}'
                                       # highlight reducible terms in green
    `],
  ];

  if (!topic) {
    console.log(program.helpInformation() + '\nAdditional help topics:\n\n'
      + helpData.map(([name, description]) => `  ${name} - ${description}`).join('\n'));
    process.exit(0);
  }

  const topicData = helpData.find(([name]) => name === topic);
  if (topicData) {
    const [_, description, details] = topicData;
    console.log(`${header}\n\n${description}:\n${details}`);
    process.exit(0);
  }

  const subcommand = program.commands.find(cmd => cmd.name() === topic);
  if (subcommand) {
    console.log(subcommand.helpInformation());
    process.exit(0);
  }

  console.error(`Unknown help topic: ${topic}`);
  process.exit(2);
}

function startRepl () {
  const readline = require('node:readline');

  const rl = readline.createInterface({
    input:    process.stdin,
    output:   process.stdout,
    prompt:   '> ',
    terminal: true,
  });

  console.log('Welcome to SKI interactive shell. Known combinators: ' + ski.showRestrict());

  rl.on('line', str => {
    if (str.match(/\S/)) {
      if (str.startsWith('!'))
        handleCommand(str, ski);
      else {
        processLine(str, ski, err => {
          if (err)
            console.log('' + err);
        });
      }
    }
    rl.prompt();
  });

  rl.once('close', () => {
    console.log('Bye, and may thy bird fly high!');
    process.exit(0);
  });

  rl.prompt();
}

function applyIncludes (ski) {
  for (const file of includes) {
    let source;
    try {
      source = fsSync.readFileSync(file, 'utf8');
    } catch (err) {
      console.error(`ski: --include ${file}: ${err.message}`);
      process.exit(2);
    }

    let terms;
    try {
      terms = ski.include(source);
    } catch (err) {
      console.error(`ski: --include ${file}: ${err.message}`);
      process.exit(2);
    }

    for (const term of terms)
      ski.add(term);
  }
}

function applyDefines (ski) {
  for (const def of defines) {
    let alias;
    try {
      alias = ski.parse(def, { canonize: true });
    } catch (err) {
      console.error(`ski: --define ${def}: ${err.message}`);
      process.exit(2);
    }
    if (!(alias instanceof SKI.classes.Named)) {
      console.error(`ski: --define: expected name=expr, got: ${def}`);
      process.exit(2);
    }
    ski.add(alias);
  }
}

function evaluateExpression (expression) {
  processLine(expression, ski, err => {
    if (err)
      console.error('' + err);
    process.exit(1);
  });
}

function evaluateFile (filepath) {
  const onErr = err => {
    console.error('' + err);
    process.exit(1);
  };
  if (filepath === '-') {
    let source = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', chunk => { source += chunk; });
    process.stdin.on('end', () => { processLine(source, ski, onErr); });
    return;
  }
  fs.readFile(filepath, 'utf8')
    .then(source => processLine(source, ski, onErr))
    .catch(err => {
      console.error('ski: ' + err);
      process.exit(2);
    });
}

function processLine (source, ski, onErr) {
  if (!source.match(/\S/))
    return; // nothing to see here

  try {
    const expr = ski.parse(source, { canonize: true });
    if (expr instanceof SKI.classes.Alias)
      ski.add(expr);
    const t0 = new Date();

    let state;
    if (verbose) {
      for (const next of expr.walk(runOptions)) {
        if (state)
          console.log(state.expr.format(format) + ';');
        if (next)
          state = next;
      }
    } else
      state = expr.run({ max: Infinity, ...runOptions });
    if (!quiet)
      console.log(`// ${state.steps} step(s) in ${new Date() - t0}ms`);
    if (!state.final)
      console.log('// (partial result)');
    console.log(formatExpr(state.expr));
    if (!state.final)
      onErr('');
  } catch (err) {
    onErr(err);
  }
}

function toSKIExpression (expression) {
  const expr = ski.parse(expression);
  const options = { ...runOptions, ...toSKIOptions };

  let last;
  for (const step of SKI.extras.toSKI(expr, options)) {
    if (verbose)
      console.log(formatExpr(step.expr) + (step.final ? '' : ';'));
    last = step;
  }

  if (!verbose)
    console.log(formatExpr(last.expr));
  if (!quiet)
    console.log(`// ${last.steps} step(s)`);
}

function inferExpression (expression) {
  const expr = ski.parse(expression);
  const guess = expr.infer(runOptions);

  if (guess.normal) {
    displayInfer(guess);
    return;
  }
  // hard case...
  let steps = guess.steps;
  const canon = expr.traverse(e => {
    if (e === expr)
      return; // already tried
    const g = e.infer(runOptions);
    steps += g.steps;
    return g.expr;
  });

  displayInfer({ expr: canon, steps, normal: false, proper: false });
}

/**
 *
 * @param {TermInfo} guess
 */
function displayInfer (guess) {
  if (guess.expr)
    console.log(guess.expr.format(format));
  if (quiet)
    return;

  console.log('// steps: ' + guess.steps);
  console.log('// normal: ' + guess.normal);

  if (!guess.headNormal)
    return;

  const args = [];
  for (let lam = guess.partialExpr ?? guess.expr; lam instanceof SKI.classes.Lambda; lam = lam.impl)
    args.push(lam.arg + '');

  if (!guess.normal)
    console.log('// head-normal: true');
  console.log('// proper: ' + (guess.proper ?? false));
  console.log('// regular: ' + (guess.headIndex === 0));
  console.log('// arity: ' + guess.arity);
  console.log(`// head: ${guess.headIndex + 1}/${args[guess.headIndex]} `
     + (guess.headArity ? `(... ${guess.headArity} arguments)` : ''));
  console.log(`// discard: ${guess.discard}`);
  console.log(`// duplicate: ${guess.duplicate}`);

  if (!guess.normal)
    return;

  if (!guess.duplicate)
    console.log(`// ${guess.discard ? 'affine' : 'linear'}: true`);
  const usage = (name, times, isFun) => {
    const modifier = times > 1 ? `[${times}]` : '';
    const prefix = times <= 0 ? '-' : (isFun ? '*' : '');
    return prefix + name + modifier;
  };

  console.log('// argument usage: '
      + args.map((s, i) => usage(s, guess.argUsage[i], guess.callable.has(i))).join(', '));
}

async function questShow (id, file, showCases) {
  const questData = await findQuest(id, file);
  if (!questData) {
    console.error(`Quest '${id}' not found${file ? ` in ${file}` : ''}.`);
    process.exit(1);
  }

  // Strip HTML tags for terminal display
  const stripHtml = s => s
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/&rarr;/g, '->').replace(/&compfn;/g, 'o').replace(/&#?\w+;/g, '');

  // Title
  console.log(`${questData.name ?? '(unnamed)'}  [${id}]`);

  // Intro
  const intro = questData.intro;
  if (intro) {
    const lines = (Array.isArray(intro) ? intro : [intro]).map(stripHtml);
    console.log('\n' + lines.join(' ').replace(/\s+/g, ' ').trim());
  }

  // Hint
  if (questData.hint)
    console.log('\nHint: ' + stripHtml(questData.hint));

  // Input(s)
  const inputs = Array.isArray(questData.input) ? questData.input : [questData.input];
  const allow = questData.allow;
  const env = questData.env;
  console.log('');
  if (inputs.length === 1) {
    const inp = inputs[0];
    const name = (typeof inp === 'object' ? inp.name : inp) ?? '?';
    process.stdout.write(`Input: ${name}`);
    if (allow) process.stdout.write(`  (allowed: ${allow})`);
    console.log('');
  } else {
    console.log('Inputs:');
    for (const inp of inputs) {
      if (typeof inp === 'object') {
        const name = inp.name ?? '?';
        const note = inp.note ? `  -- ${stripHtml(inp.note)}` : '';
        const inpAllow = inp.allow ?? allow;
        const allowStr = inpAllow ? `  (allowed: ${inpAllow})` : '';
        console.log(`  ${name}${allowStr}${note}`);
      } else {
        const allowStr = allow ? `  (allowed: ${allow})` : '';
        console.log(`  ${inp}${allowStr}`);
      }
    }
  }
  if (env && env.length)
    console.log(`Env: ${env.join(', ')}`);

  // Cases (only with -v)
  if (showCases && questData.cases && questData.cases.length) {
    console.log('\nCases:');
    for (const c of questData.cases) {
      if (Array.isArray(c) && typeof c[0] === 'object') {
        const [opts, ...exprs] = c;
        const optStr = Object.entries(opts)
          .map(([k, v]) => typeof v === 'object' ? `${k}: ${JSON.stringify(v)}` : `${k}: ${v}`)
          .join(', ');
        console.log(`  [${optStr}]  ${exprs.join('  =>  ')}`);
      } else {
        const exprs = Array.isArray(c) ? c : [c];
        console.log(`  ${exprs.join('  =>  ')}`);
      }
    }
  }
}

async function questList (file) {
  const path = require('node:path');

  const listChapter = (chapterIndex, entry) => {
    const quests = Array.isArray(entry.content) ? entry.content : entry.cases ? [entry] : [];
    for (let qi = 0; qi < quests.length; qi++) {
      const q = quests[qi];
      const loc = `${chapterIndex}.${qi + 1}`;
      const id = q.id ?? '(no id)';
      const name = q.name ?? '(unnamed)';
      console.log(`${loc.padEnd(8)} ${id.padEnd(12)} ${name}`);
    }
  };

  if (file) {
    const raw = await fs.readFile(file, 'utf8');
    const data = JSON.parse(raw);
    const entry = Array.isArray(data) ? { content: data } : data;
    listChapter(1, entry);
    return;
  }

  // Load all chapters from index
  const indexPath = path.join(__dirname, '..', 'docs', 'quest-data', 'index.json');
  let chapters;
  try {
    const indexRaw = await fs.readFile(indexPath, 'utf8');
    chapters = JSON.parse(indexRaw).chapters;
  } catch {
    console.error('Could not load quest index. Use -f <file> to specify a quest file.');
    process.exit(1);
  }
  const dir = path.dirname(indexPath);
  for (let ci = 0; ci < chapters.length; ci++) {
    const filePath = path.join(dir, chapters[ci]);
    try {
      const raw = await fs.readFile(filePath, 'utf8');
      const data = JSON.parse(raw);
      const entry = Array.isArray(data) ? { content: data } : data;
      const chapterName = entry.name ?? chapters[ci];
      console.log(`\n## ${ci + 1}. ${chapterName}`);
      listChapter(ci + 1, entry);
    } catch (err) {
      console.error(`Could not read ${chapters[ci]}: ${err.message}`);
    }
  }
}

async function findQuest (id, file) {
  const path = require('node:path');

  const searchInEntry = (entry) => {
    if (entry.cases && String(entry.id) === String(id))
      return entry;
    if (Array.isArray(entry.content)) {
      for (const item of entry.content) {
        if (String(item.id) === String(id))
          return item;
      }
    }
    return null;
  };

  const loadFile = async (filePath) => {
    const raw = await fs.readFile(filePath, 'utf8');
    const data = JSON.parse(raw);
    return searchInEntry(Array.isArray(data) ? { content: data } : data);
  };

  if (file)
    return loadFile(file);

  // Search all chapters from index
  const indexPath = path.join(__dirname, '..', 'docs', 'quest-data', 'index.json');
  let chapters;
  try {
    const indexRaw = await fs.readFile(indexPath, 'utf8');
    chapters = JSON.parse(indexRaw).chapters;
  } catch {
    return null;
  }
  const dir = path.dirname(indexPath);
  for (const chapter of chapters) {
    try {
      const found = await loadFile(path.join(dir, chapter));
      if (found)
        return found;
    } catch { /* skip */ }
  }
  return null;
}

async function questAttempt (id, terms, file) {
  const questData = await findQuest(id, file);
  if (!questData) {
    console.error(`Quest '${id}' not found${file ? ` in ${file}` : ' in any chapter. Use -f <file> to specify a quest file.'}`);
    process.exit(1);
  }

  // Build and run the quest
  let quest;
  try {
    quest = new Quest(questData);
  } catch (err) {
    console.error(`Failed to construct quest '${id}': ${err.message}`);
    process.exit(1);
  }

  const result = quest.check(...terms);

  if (result.exception) {
    console.error(`Error: ${result.exception.message}`);
    process.exit(1);
  }

  const passCount = result.details.filter(d => d.pass).length;
  const total = result.details.length;

  for (let i = 0; i < result.details.length; i++) {
    const d = result.details[i];
    const mark = d.pass ? '✓' : '✗';
    let line = `  ${mark} case ${i + 1}`;
    if (!d.pass && d.reason)
      line += `: ${d.reason}`;
    if (!d.pass && d.found && d.expected)
      line += `\n      found:    ${d.found.format(format)}\n      expected: ${d.expected.format(format)}`;
    console.log(line);
  }

  console.log(`\n${result.pass ? '✓ PASS' : '✗ FAIL'} (${passCount}/${total} cases, ${result.steps} step(s))`);
  process.exit(result.pass ? 0 : 1);
}

async function questCheck (files, solutionFile, fix) {
  try {
    // Load solutions if provided
    let solutions = null;
    if (solutionFile) {
      const data = await fs.readFile(solutionFile, 'utf8');
      solutions = JSON.parse(data);
    }

    // Load and verify each quest file
    let hasErrors = false;
    const seenIds = new Set();

    for (const file of files) {
      try {
        let data = await fs.readFile(file, 'utf8');
        let write = false; // write back if --fix

        // Fix empty id/created_at fields if requested
        if (fix) {
          const date = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
          const fixed = data
            .replace(/"id": *""/g, () => `"id": "${questId()}"`)
            .replace(/"created_at": *""/g, `"created_at": "${date}"`);
          if (fixed !== data) {
            data = fixed;
            write = true;
          }
        }

        const questData = JSON.parse(data);

        // Handle both single quest objects and quest groups
        const entry = Array.isArray(questData) ? { content: questData } : questData;

        // Skip files that aren't quest data (e.g. index.json)
        if (!Array.isArray(entry.content) && !entry.cases) {
          console.log(`  skipped ${file} (not a quest file)`);
          continue;
        }

        try {
          const group = new Chapter(entry);

          // Verify the group
          const findings = group.verify({
            date: true,
            solutions,
            seen: seenIds
          });

          // Check for errors
          const hasChapterErrors = Object.keys(findings).some(key => {
            if (key === 'content') {
              const contentErrors = findings.content?.filter(item => item !== null);
              return contentErrors && contentErrors.length > 0;
            }
            return findings[key];
          });

          if (hasChapterErrors) {
            hasErrors = true;
            console.error(`Error in ${file}:`);
            console.error(JSON.stringify(findings, null, 2));
          } else {
            if (write) {
              await fs.writeFile(file, data, 'utf8');
              console.log(`  fixed ${file}`);
            }
            console.log(`✓ ${file}`);
          }
        } catch (err) {
          hasErrors = true;
          console.error(`Error parsing quest group in ${file}:`, err.stack);
        }
      } catch (err) {
        hasErrors = true;
        console.error(`Error reading file ${file}:`, err.stack);
      }
    }

    // Exit with appropriate code
    process.exit(hasErrors ? 1 : 0);
  } catch (err) {
    console.error('Error in quest-lint:', err.message);
    process.exit(2);
  }
}

/**
 * Parse a --target condition.
 *
 * Syntax: `<id> : <expr> == <expr> [&& <expr> == <expr>] ...`
 * Shorthand: a plain `<expr>` (no top-level ':') is treated as `e: e == <expr>`,
 * but is displayed/identified using the expression text itself (e.g. `-t K`
 * is shown as `K`), rather than the generic internal placeholder name.
 *
 * @param {string} src
 * @returns {{
 *   label: string,
 *   placeholder: InstanceType<typeof SKI.classes.FreeVar>,
 *   conditions: [any, any][]
 * }}
 */
function parseTarget (src) {
  src = (src ?? '').trim();
  if (!src)
    throw new Error('--target: empty target condition');

  const colonIdx = src.indexOf(':');
  if (colonIdx === -1) {
    // plain expression
    const placeholder = new SKI.classes.FreeVar(src);
    return {
      placeholder,
      conditions: [[placeholder, ski.parse(src)]],
    };
  }

  const id = src.slice(0, colonIdx).trim();
  const rest = src.slice(colonIdx + 1);
  if (!/^(?:[A-Z]|[a-z_][a-zA-Z0-9_]*)$/.test(id))
    throw new Error(`--target: invalid placeholder name '${id}' in: ${src}`);

  const parts = rest.split('&&');
  if (!parts.length)
    throw new Error(`--target: no conditions found in: ${src}`);

  const placeholder = new SKI.classes.FreeVar(id);
  const env = {};
  env[id] = placeholder;

  const conditions = parts.map(part => {
    const sides = part.split('==');
    if (sides.length !== 2 || !sides[0].trim() || !sides[1].trim())
      throw new Error(`--target: expected '<expr> == <expr>', got: ${part.trim()}`);
    return [ski.parse(sides[0], { env } ), ski.parse(sides[1], { env })];
  });

  return { placeholder, conditions };
}

function searchExpression (termStrs, targetSrcs, options) {
  let terms = termStrs;
  let targets;
  if (options.enumerate && targetSrcs.length) {
    console.error('ski: search: --enumerate cannot be used with --target');
    process.exit(2);
    return;
  }
  if (options.enumerate)
    targets = [];
  else if (targetSrcs.length)
    targets = targetSrcs.map(parseTarget);
  else {
    const [first, ...rest] = terms;
    targets = [parseTarget(first)];
    terms = rest;
  }

  const seenNames = new Set();
  for (const t of targets) {
    const name = t.placeholder + '';
    if (seenNames.has(name)) {
      console.error(`ski: search: duplicate target name '${name}'`);
      process.exit(2);
    }
    seenNames.add(name);
  }

  const seed = terms.map(s => ski.parse(s));
  const pending = new Set(targets);

  // overridden below in verbose mode to avoid clobbering the in-progress line
  let printFound = (text) => console.log(text);

  const handleResult = (result) => {
    if (options.enumerate) {
      if (result.found)
        printFound(formatExpr(result.expr));
      return false;
    }

    for (const target of result.found || []) {
      if (pending.delete(target))
        printFound(`${target.placeholder} = ${formatExpr(result.expr)};`);
    }
    return pending.size === 0;
  };

  const gen = SKI.extras.search(
    seed,
    {
      tries:            options.maxTries,
      depth:            options.maxDepth,
      maxArgs:          runOptions.maxArgs,
      progressInterval: 10,
      weights:          options.weights ?? {},
      noskip:           options.enumerate,
    },
    searchCallback(targets, options.enumerate)
  );
  const t0 = Date.now();

  if (verbose) {
    const istty = process.stdout.isTTY;
    const readline = istty
      ? require('node:readline')
      : {
        clearLine: () => {
        },
        cursorTo: () => {
        }
      };

    const printProgress = (text) => {
      readline.clearLine(process.stdout, 0);
      readline.cursorTo(process.stdout, 0);
      process.stdout.write(text + (istty ? '' : '\n'));
    }

    // found-target messages are permanent output, so always clear any
    // in-progress line first and terminate with a newline
    printFound = (text) => {
      readline.clearLine(process.stdout, 0);
      readline.cursorTo(process.stdout, 0);
      process.stdout.write(text + '\n');
    }

    const elapsed = () => ((Date.now() - t0) / 1000).toFixed(2);

    const complete = (value) => {
      clearInterval(bar);
      if (options.enumerate) {
        printProgress(`// Enumeration complete: [${value.gen}] ${value.probed}/${value.total} in ${elapsed()}s\n`);
        process.exitCode = 0;
      } else if (pending.size === 0) {
        printProgress(`// All targets satisfied: [${value.gen}] ${value.probed}/${value.total} in ${elapsed()}s\n`);
        process.exitCode = 0;
      } else {
        printProgress(`// Not satisfied: ${[...pending].map(t => t.placeholder).join(', ')}: `
          + `[${value.gen}] ${value.probed}/${value.total} in ${elapsed()}s\n`);
        process.exitCode = 1;
      }
    };

    let tick = true;
    const bar = setInterval(() => {
      tick = true;
    }, 300);

    const step = () => {
      const { value } = gen.next();
      if (handleResult(value)) {
        gen.return();
        complete(value);
        return;
      }
      if (value.stop) {
        complete(value);
        return;
      }
      if (tick || value?.newGen) {
        printProgress(`// Progress: [${value.gen}] ${value.probed}/${value.total} in ${elapsed()}s`);
        tick = false;
      }
      setImmediate(step);
    }

    step();
  } else {
    for (const result of gen) {
      if (handleResult(result)) {
        process.exitCode = 0;
        return;
      }
    }

    if (options.enumerate)
      return;

    console.log(`// Not satisfied: ${[...pending].map(t => t.placeholder).join(', ')}`);
    process.exitCode = 1;
  }
}

function searchCallback (targets, enumerate) {
  return (term, props) => {
    if (enumerate) {
      if (!props.expr)
        return { found: true, offset: -1 };
      return { found: true };
    }
    if (!props.expr)
      return { offset: -1 };

    const found = targets.filter(target => target.conditions.every(([left, right]) => {
      const l = (left.subst(target.placeholder, term) ?? left).infer(runOptions);
      const r = (right.subst(target.placeholder, term) ?? right).infer(runOptions);
      return l.expr && r.expr && l.expr.equals(r.expr);
    }));
    return found.length ? { found } : undefined;
  };
}

function extractExpression (targetStr, termStrs) {
  const expr = ski.parse(targetStr);
  const pairs = termStrs
    .map(s => ski.parse(s))
    .map(e => [e.infer(runOptions).expr, e]);

  const uncanonical = pairs.filter(pair => !pair[0]);
  if (uncanonical.length) {
    console.error('Some expressions could not be canonized: '
      + uncanonical.map(p => p[1].toString()).join(', '));
    process.exit(1);
  }

  const replaced = expr.traverse(e => {
    const canon = e.infer(runOptions).expr;
    if (canon) {
      for (const [lambda, term] of pairs) {
        if (canon.equals(lambda))
          return term;
      }
    }
  });

  console.log(formatExpr(replaced ?? expr));
  if (!replaced)
    console.log('// unchanged');
}

function handleCommand (input, ski) {
  const [_, cmd, arg] = input.match(/^\s*(\S+)(?:\s+(.*\S))?\s*$/);

  const dispatch = {
    '!ls': () => {
      const terms = ski.getTerms();
      const list = Object.keys(terms).sort();
      for (const name of list) {
        const term = terms[name];
        if (term instanceof SKI.classes.Alias)
          console.log(`  ${name} = ${term.impl}`);
        else if (term instanceof SKI.classes.Primitive)
          console.log(`  ${name} ${term.props?.expr ?? '(native)'}`);
      }
    },
    '!verbose': flag => {
      verbose = !(['off', 'false', '0', '-'].includes(flag));
      console.log('// verbose is ' + (verbose ? 'on' : 'off'));
    },
    '!format': options => {
      if (options)
        setFormat(options);
      else
        console.log('Format: ' + JSON.stringify(format, null, 2));
    },
    '!help': () => {
      console.log('Available commands:');
      console.log('  !ls    - List term inventory');
      console.log('  !verbose [on|off] - Toggle verbose mode (show all evaluation steps)');
      console.log('  !format [json] - Set or show output format options');
      console.log('  !help  - Show this help message');
    },
    '': () => {
      console.log(`Unknown command: ${cmd}`);
      console.log('Type !help for available commands.');
    }
  };

  try {
    (dispatch[cmd] || dispatch[''])(arg)
  } catch (err) {
    console.error(`Error executing command ${cmd}:`, err.message);
  }
}

function setFormat (options) {
  const maybe = SKI.extras.checkFormatOptions(JSON.parse(options));
  if (!maybe.value)
    throw new Error('Invalid format options: ' + JSON.stringify(maybe.error));
  format = maybe.value;
}

function defaultColor () {
  format.brackets ||= [styleText('blue', '('), styleText('blue', ')')];
  format.redex ||= styleText(['yellow', 'red'], '\n').split('\n', 2);
  format.var ||= styleText('green', '\n').split('\n', 2);
}

function readExpression (expr) {
  if (expr !== '-')
    return Promise.resolve(expr);
  return new Promise((resolve, reject) => {
    let source = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', chunk => { source += chunk; });
    process.stdin.on('end', () => resolve(source.trim()));
    process.stdin.on('error', reject);
  });
}

function toInt (comment) {
  return function (str) {
    const n = Number.parseInt(str);
    if (Number.isNaN(n) || n <= 0)
      throw new Error(comment + ' requires positive integer');
    return n;
  }
}

function formatExpr (expr) {
  return declare
    ? expr.declare({ ...format, inventory: ski.getTerms() })
    : expr.format(format);
}

function questId (len = 8) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let i = 0; i < len; i++)
    id += chars[Math.floor(Math.random() * 62)];
  return id;
}
