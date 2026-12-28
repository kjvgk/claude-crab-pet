// The model, effort and ultracode picked in the widget, written into Claude Code's settings.
// Checked against https://code.claude.com/docs/en/model-config and the model list on 2026-12-28.

const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const NO_XHIGH = ['low', 'medium', 'high', 'max'];

// Retired models are left out: requests to them fail. `older` hides a model until asked for.
const MODELS = [
  { id: 'claude-fable-5-2', name: 'Fable 5.2', efforts: EFFORTS },
  { id: 'claude-opus-5-6', name: 'Opus 5.6', efforts: EFFORTS },
  { id: 'claude-sonnet-5-6', name: 'Sonnet 5.6', efforts: EFFORTS },
  { id: 'claude-haiku-5-5', name: 'Haiku 5.5', efforts: EFFORTS },
  { id: 'claude-fable-5-1', name: 'Fable 5.1', efforts: EFFORTS, older: true },
  { id: 'claude-fable-5', name: 'Fable 5', efforts: EFFORTS, older: true },
  { id: 'claude-opus-5-5', name: 'Opus 5.5', efforts: EFFORTS, older: true },
  { id: 'claude-opus-5', name: 'Opus 5', efforts: EFFORTS, older: true },
  { id: 'claude-opus-4-8', name: 'Opus 4.8', efforts: EFFORTS, older: true },
  { id: 'claude-opus-4-7', name: 'Opus 4.7', efforts: EFFORTS, older: true },
  { id: 'claude-opus-4-6', name: 'Opus 4.6', efforts: NO_XHIGH, older: true },
  { id: 'claude-opus-4-5-20251101', name: 'Opus 4.5', efforts: [], older: true, note: 'retires 22 Jan 2027' },
  { id: 'claude-sonnet-5-5', name: 'Sonnet 5.5', efforts: EFFORTS, older: true },
  { id: 'claude-sonnet-5', name: 'Sonnet 5', efforts: EFFORTS, older: true },
  { id: 'claude-sonnet-4-6', name: 'Sonnet 4.6', efforts: NO_XHIGH, older: true },
  { id: 'claude-haiku-4-5-20251001', name: 'Haiku 4.5', efforts: [], older: true },
];

// null means "not chosen here": the user's own setting stays.
const NOTHING = { model: null, effort: null, ultracode: false };

// Drops anything unknown, and anything the chosen model cannot do.
function normalise(choice = {}) {
  const model = MODELS.find((m) => m.id === choice.model);
  const efforts = model ? model.efforts : EFFORTS;
  return {
    model: model ? model.id : null,
    effort: efforts.includes(choice.effort) ? choice.effort : null,
    ultracode: Boolean(choice.ultracode) && efforts.includes('xhigh'),
  };
}

// Effort goes in an environment variable: that also reaches the desktop app and running sessions,
// and it is the only setting that keeps "max".
const FIELDS = {
  model: { path: ['model'], value: (c) => c.model },
  effort: { path: ['env', 'CLAUDE_CODE_EFFORT_LEVEL'], value: (c) => c.effort },
  ultracode: { path: ['ultracode'], value: (c) => c.ultracode || null },
};

const get = (object, [key, ...rest]) => (rest.length ? object[key] && get(object[key], rest) : object[key]);

function set(object, [key, ...rest], value) {
  if (rest.length) {
    object[key] ??= {};
    set(object[key], rest, value);
    if (!Object.keys(object[key]).length) delete object[key];
  } else if (value === undefined) {
    delete object[key];
  } else {
    object[key] = value;
  }
}

// Writes the choice into `settings`. `applied` remembers what was there before, per field, so it can
// be put back. A value the user has since changed is theirs and is left alone.
function applyChoice(settings, choice, applied = {}) {
  const next = {};
  for (const [name, field] of Object.entries(FIELDS)) {
    const current = get(settings, field.path);
    const ours = applied[name] && current === applied[name].wrote;
    const value = field.value(choice);
    if (value != null) {
      set(settings, field.path, value);
      next[name] = { wrote: value, before: ours ? applied[name].before : current };
    } else if (ours) {
      set(settings, field.path, applied[name].before);
    }
  }
  return next;
}

module.exports = { MODELS, EFFORTS, NOTHING, normalise, applyChoice };
