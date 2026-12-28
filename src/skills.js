// Sets up a skill that was dropped on the crab, in the personal skills folder.
const fs = require('node:fs');
const path = require('node:path');

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_FILES = 200;

class SkillError extends Error {}

function frontmatter(text) {
  const match = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  const fields = {};
  if (!match) return { fields, keys: [] };
  let last = null;
  for (const line of match[1].split(/\r?\n/)) {
    const pair = /^([A-Za-z][\w-]*):[ \t]*(.*)$/.exec(line);
    if (pair) {
      last = pair[1].toLowerCase();
      fields[last] = pair[2].trim().replace(/^(["'])(.*)\1$/, '$2').replace(/^[>|][+-]?$/, '');
    } else if (last && /^\s+\S/.test(line)) { // wrapped text or a list
      fields[last] = `${fields[last]} ${line.trim().replace(/^- /, '')}`.trim();
    }
  }
  return { fields, keys: Object.keys(fields) };
}

// What the skill can do without the user being asked. Any of these means: confirm first.
function risksIn(text) {
  const { fields, keys } = frontmatter(text);
  const risks = [];
  if (keys.includes('allowed-tools')) risks.push(`Claude can use these without asking you: ${fields['allowed-tools'].slice(0, 160)}`);
  if (keys.includes('hooks')) risks.push('It adds hooks, which run commands on their own.');
  if (/!`[^`]+`|^```!/m.test(text)) risks.push('It runs shell commands when it is used.');
  return risks;
}

const slug = (name) => String(name || '').toLowerCase().replace(/\.md$/, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);

// Every file of a skill folder, without links, version control or dependencies.
function walk(root, dir = root, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(root, file, files);
    else if (entry.isFile()) files.push({ rel: path.relative(root, file), size: fs.statSync(file).size, from: file });
    if (files.length > MAX_FILES) throw new SkillError('That folder has too many files to be one skill.');
  }
  return files;
}

// Reads a dropped SKILL.md, or a folder holding one. Nothing is written.
function inspect(dropped) {
  const stat = fs.statSync(dropped);
  let files;
  if (stat.isDirectory()) {
    files = walk(dropped);
    const main = files.find((f) => f.rel.toLowerCase() === 'skill.md');
    if (!main) throw new SkillError('That folder has no SKILL.md in it.');
    main.rel = 'SKILL.md';
  } else {
    if (!/\.md$/i.test(dropped)) throw new SkillError('I can set up a SKILL.md file, or a folder that has one. Unzip it first.');
    files = [{ rel: 'SKILL.md', size: stat.size, from: dropped }];
  }
  if (files.reduce((sum, f) => sum + f.size, 0) > MAX_BYTES) throw new SkillError('That skill is too big.');

  // Read now, so what gets installed is exactly what was checked.
  for (const f of files) f.data = fs.readFileSync(f.from);
  const text = files.find((f) => f.rel === 'SKILL.md').data.toString('utf8');
  const { fields } = frontmatter(text);
  const file = path.basename(dropped);
  const isNamedSkill = stat.isDirectory() || file.toLowerCase() === 'skill.md';
  if (!isNamedSkill && !fields.name && !fields.description) throw new SkillError(`${file} does not look like a skill.`);

  const fallback = stat.isDirectory() ? file : isNamedSkill ? path.basename(path.dirname(dropped)) : file;
  const name = slug(fields.name) || slug(fallback);
  if (!name) throw new SkillError('I could not work out a name. Add "name:" at the top of the file.');
  return { name, description: (fields.description || '').slice(0, 220), files, risks: risksIn(text) };
}

// 'new', 'same' or 'different'.
function existing(skillsDir, skill) {
  const dir = path.join(skillsDir, skill.name);
  let stat;
  try { stat = fs.lstatSync(dir); } catch { return 'new'; }
  if (stat.isSymbolicLink()) throw new SkillError(`${skill.name} is a link to another folder. Update it there.`);
  const same = skill.files.every((f) => {
    try { return fs.readFileSync(path.join(dir, f.rel)).equals(f.data); } catch { return false; }
  });
  return same ? 'same' : 'different';
}

// Writes the skill and returns a function that puts things back as they were.
// A lone SKILL.md updates that file only; the skill's other files stay.
function install(skillsDir, skill, backupDir) {
  const dir = path.join(skillsDir, skill.name);
  const had = fs.existsSync(dir);
  const backup = path.join(backupDir, `${skill.name}-${Date.now()}`);
  if (had) fs.cpSync(dir, backup, { recursive: true, verbatimSymlinks: true });
  const restore = () => {
    fs.rmSync(dir, { recursive: true, force: true });
    if (had) fs.cpSync(backup, dir, { recursive: true, verbatimSymlinks: true });
  };
  try {
    if (had && skill.files.length > 1) fs.rmSync(dir, { recursive: true, force: true });
    for (const f of skill.files) {
      const to = path.join(dir, f.rel);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.rmSync(to, { force: true }); // never write through a link
      fs.writeFileSync(to, f.data);
    }
  } catch (err) {
    restore();
    throw err;
  }
  return restore;
}

module.exports = { inspect, existing, install, slug, risksIn, SkillError };
