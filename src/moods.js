// What the crab should act out: tool calls to moods, moods to scenes, and its one-liners.
// Adapted from Crab Buddy 0.13.0 by pvjbuilds (https://github.com/pvjbuilds/crab-buddy), MIT license: see THIRD_PARTY.md.
const { classify } = require('./classify');
const SEASONS = [
    'friday',
    'weekend',
    'sundayNight',
    'christmas',
    'newYear'
];
function season(now, force) {
    if (SEASONS.includes(force)) return force;
    const d = new Date(now), month = d.getMonth(), day = d.getDate(), weekday = d.getDay(), hour = d.getHours();
    if (month === 11 && day >= 18 && day <= 30) return 'christmas';
    if (month === 11 && day === 31 || month === 0 && day <= 7) return 'newYear';
    if (weekday === 5 && hour >= 16) return 'friday';
    if (weekday === 6 || weekday === 0 && hour < 18) return 'weekend';
    if (weekday === 0) return 'sundayNight';
}
const SEASON_LINES = {
    friday: [
        'Friday has entered the chat.',
        'The weekend is within claw reach.',
        'Nearly beach time.',
        'Friday has cleared its schedule.',
        'One claw on the weekend.',
        'The crab has weekend plans.',
        'Friday feels good on this shell.',
        'The end of the week has arrived.'
    ],
    weekend: [
        'The crab is not supposed to be here.',
        'This was meant to be a day off.',
        'Weekend shift? Nobody told the crab.',
        'The break has been briefly postponed.',
        'Leisure is pending approval.',
        'The crab has logged a weekend shift.',
        'The beach filed a missing crab report.',
        'This shell was promised a break.'
    ],
    sundayNight: [
        'Monday is rehearsing its entrance.',
        'Tomorrow has filed itself as Monday.',
        'Tomorrow looks suspiciously familiar.',
        'Monday is approaching at normal speed.',
        'The week has some nerve.',
        'Getting ready for the inevitable.',
        'Sunday has checked the forecast: Monday.',
        'Monday sent a meeting invite.'
    ],
    christmas: [
        'The crab has hung the lights.',
        'A little shell holiday cheer.',
        'Snow is falling on the shoreline.',
        'The festive claws are ready.',
        'The crab checked the nice list.',
        'A small hat, a big occasion.',
        'Seasonal cheer, served sideways.',
        'The shell is feeling festive.'
    ],
    newYear: [
        'A fresh year, same sideways walk.',
        'The crab brought a sparkler.',
        'A toast to the next lap.',
        'New year, freshly polished claws.',
        'The party hat is regulation size.',
        'A bright start from the shoreline.',
        'The calendar gets a fresh page.',
        'Confetti belongs in every shell.'
    ]
};
function pickLine(mood, now, s, t) {
    if (s && calendarTake(mood, s) && t !== undefined && t >= baseTakes(mood) && t < takes(mood, s) && now % 4 === 0) {
        const lines = CALENDAR_LINES[s][t - baseTakes(mood)];
        return lines[Math.floor(now / 4) % lines.length];
    }
    if (s && (s === 'christmas' || s === 'newYear' || mood === 'idle' || mood === 'doze' || mood === 'done') && now % 4 === 0) return SEASON_LINES[s][Math.floor(now / 4) % SEASON_LINES[s].length];
    return LINES[mood][now % LINES[mood].length];
}
const CALENDAR_LINES = {
    friday: [
        [
            'Clock says: nearly beach time.',
            'Friday calls for a tiny drink.'
        ],
        [
            'The laptop has heard enough.',
            'Closed lid. Open evening.'
        ],
        [
            'Five ticks. No loose ends.',
            'The week is fully loaded.'
        ],
        [
            'Out of office. Still sideways.',
            'The sign handles replies now.'
        ],
        [
            'The disco has one employee.',
            'Tiny dance. Full commitment.'
        ],
        [
            'Pizza is the closing ceremony.',
            'One slice. Excellent meeting.'
        ],
        [
            'That envelope can meet Monday.',
            'Unread has left the building.'
        ]
    ],
    weekend: [
        [
            'The deck chair can wait, apparently.',
            'The cooler is gathering dust.'
        ],
        [
            'The sandcastle passed inspection.',
            'The sea submitted a revision.'
        ],
        [
            'One fish. Huge personal news.',
            'The fishing trip has receipts.'
        ],
        [
            'The kite has taken the lead.',
            'The wind has strong opinions.'
        ],
        [
            'The ball gets the last word.',
            'Three bounces count as exercise.'
        ],
        [
            'The alarm clock has been overruled.',
            'The blanket has seniority.'
        ],
        [
            'The game respects the tiny claw.',
            'One button. Several achievements.'
        ]
    ],
    sundayNight: [
        [
            'The alarm clock looks smug.',
            'The calendar has some nerve.'
        ],
        [
            'The shirt is ready. The crab is not.',
            'Steam leaves. Monday stays.'
        ],
        [
            'Three alarms. One reluctant crab.',
            'The backup alarm has a backup.'
        ],
        [
            'The inbox has been busy alone.',
            'Forty-seven can wait a moment.'
        ],
        [
            'The weekend battery has one bar.',
            'Poking the battery changed nothing.'
        ],
        [
            'Lunch is ready ahead of morale.',
            'The lunch box believes in tomorrow.'
        ],
        [
            'The blanket buys seven seconds.',
            'Monday remains outside the blanket.'
        ]
    ]
};
function lineFitsScene(line, mood, s, t = 0) {
    for (const [look, scenes] of Object.entries(CALENDAR_LINES))for(let i = 0; i < scenes.length; i++){
        if (scenes[i].includes(line)) return s === look && calendarTake(mood, s) && t === baseTakes(mood) + i;
    }
    return true;
}
const PET_LINES = [
    'Hehe, that tickles.',
    'Gentle claws, happy crab.',
    'Shell scratches accepted.',
    'You found the happy spot.',
    'Tiny crab, big feelings.',
    'A little pat goes a long way.',
    'My shell needed that.',
    'Purring sideways.',
    'Claws up for kindness.',
    'One happy little crustacean.'
];
const PET_RARE = 'I have adopted you. Pay in snacks.';
function petLine(seed) {
    return seed % 25 === 0 ? PET_RARE : PET_LINES[seed % 10];
}
const calendarTake = (m, s)=>s === 'weekend' && (m === 'idle' || m === 'doze' || m === 'done') || (s === 'friday' || s === 'sundayNight') && (m === 'idle' || m === 'done');
const ZERO = {
    subs: 0,
    edits: 0,
    files: [],
    testRuns: 0,
    testOk: null,
    took: 0
};
const PROFILE = {
    edits: 0,
    reads: 0,
    green: 0,
    red: 0,
    web: 0,
    subs: 0,
    failedCommands: 0,
    fixes: 0,
    ships: 0
};
const START = {
    profile: PROFILE,
    mood: 'idle',
    until: 0,
    fails: 0,
    testFailed: false,
    turnAt: null,
    lastActive: 0,
    n: ZERO
};
const HOLD = 5_000;
const DONE = 5_000;
const LONG = 5 * 60_000;
const DOZE = 10 * 60_000;
const BUILDS = [
    'build',
    'saw',
    'type',
    'paint',
    'gear'
];
const SCENE = 14_000;
const SWAP = SCENE;
const localHour = (now)=>new Date(now).getHours();
const BRIEF = new Set([
    'ask',
    'sub',
    'codex',
    'git',
    'inst',
    'test',
    'sync',
    'ship',
    'skill',
    'plan',
    'mcp'
]);
function count(n, ev) {
    if (ev.mood === 'sub') return {
        ...n,
        subs: Math.max(0, n.subs - 1)
    };
    if (ev.mood === 'test') return {
        ...n,
        testRuns: n.testRuns + 1,
        testOk: !ev.isError
    };
    if (ev.file !== undefined && !ev.isError) return {
        ...n,
        edits: n.edits + 1,
        files: ev.file && !n.files.includes(ev.file) ? [
            ...n.files,
            ev.file
        ] : n.files
    };
    return n;
}
function tally(c) {
    const { edits, files, testRuns, testOk, took } = c.n;
    if (!edits && !testRuns) return undefined;
    const plural = (k, w)=>`${k} ${w}${k === 1 ? '' : 's'}`;
    const parts = [
        edits && `${plural(edits, 'edit')}${files.length ? ` in ${plural(files.length, 'file')}` : ''}`,
        testRuns && `tests ${testOk ? 'green' : 'red'}${testRuns > 1 ? ` (${testRuns} runs)` : ''}`,
        took >= 1_000 && (took < 60_000 ? `${Math.round(took / 1_000)} s` : `${Math.round(took / 60_000)} min`)
    ].filter(Boolean);
    return `Done: ${parts.join(', ')}.`;
}
function step(c, ev, now) {
    let profile = c.profile ?? PROFILE;
    if (ev.kind === 'tool' && ev.mood === 'sub') profile = {
        ...profile,
        subs: profile.subs + 1
    };
    if (ev.kind === 'toolEnd') {
        profile = {
            ...profile
        };
        if (ev.command && ev.isError) profile.failedCommands++;
        if (ev.mood === 'test') {
            if (ev.isError) profile.red++;
            else {
                profile.green++;
                if (c.testFailed) profile.fixes++;
            }
        }
        if (!ev.isError) {
            if (ev.file !== undefined) profile.edits++;
            if (ev.mood === 'read') profile.reads++;
            if (ev.mood === 'web') profile.web++;
            if (ev.mood === 'ship') profile.ships++;
        }
    }
    c = {
        ...c,
        profile
    };
    switch(ev.kind){
        case 'turnStart':
            return {
                ...c,
                mood: 'think',
                until: 0,
                turnAt: now,
                lastActive: now,
                n: ZERO
            };
        case 'turnEnd':
            return {
                ...c,
                mood: 'done',
                until: now + DONE,
                turnAt: null,
                lastActive: now,
                n: {
                    ...c.n,
                    took: c.turnAt === null ? 0 : now - c.turnAt
                }
            };
        case 'tool':
            return {
                ...c,
                mood: ev.mood,
                until: 0,
                lastActive: now,
                n: ev.mood === 'sub' ? {
                    ...c.n,
                    subs: c.n.subs + 1
                } : c.n
            };
        case 'ask':
            return {
                ...c,
                mood: 'ask',
                until: 0,
                lastActive: now
            };
        case 'compact':
            return {
                ...c,
                mood: 'comp',
                until: 0,
                lastActive: now
            };
        case 'compactEnd':
            return {
                ...c,
                mood: c.turnAt === null ? 'idle' : 'think',
                until: 0,
                lastActive: now
            };
        case 'toolEnd':
            {
                c = {
                    ...c,
                    n: count(c.n, ev)
                };
                const isTest = ev.mood === 'test';
                if (ev.isError) {
                    const fails = c.fails + 1;
                    return {
                        ...c,
                        fails,
                        testFailed: isTest || c.testFailed,
                        mood: isTest ? 'testf' : fails >= 3 ? 'dizzy' : 'debug',
                        until: now + HOLD,
                        lastActive: now
                    };
                }
                if (isTest) return {
                    ...c,
                    fails: 0,
                    testFailed: false,
                    mood: c.testFailed ? 'fixed' : 'testp',
                    until: now + HOLD,
                    lastActive: now
                };
                return {
                    ...c,
                    fails: 0,
                    mood: BRIEF.has(ev.mood) ? 'think' : ev.mood,
                    until: 0,
                    lastActive: now
                };
            }
    }
}
function shown(c, now) {
    if (c.until > now || c.mood === 'comp') return c.mood;
    if (c.turnAt !== null) {
        const busy = c.until ? 'think' : c.mood;
        const over = now - c.turnAt - LONG;
        if (over > 0 && Math.floor(over / SWAP) % 2 === 0 && (busy === 'think' || busy === 'read' || busy === 'build')) return 'long';
        return busy === 'build' ? BUILDS[Math.floor((now - c.turnAt) / SCENE) % BUILDS.length] : busy;
    }
    if (localHour(now) < 5) return 'night';
    return now - c.lastActive >= DOZE ? 'doze' : 'idle';
}
const CALM = new Set([
    'idle',
    'doze',
    'night'
]);
const BUSY = new Set([
    'think',
    'read',
    'test',
    'long'
]);
const isBuild = (m)=>BUILDS.includes(m);
const NEW_MOODS = new Set([
    'browse',
    'mcp',
    'plan',
    'skill',
    'sync',
    'ship'
]);
const baseTakes = (mood)=>isBuild(mood) || NEW_MOODS.has(mood) ? 2 : BUSY.has(mood) ? 9 : 4;
const takes = (mood, s)=>baseTakes(mood) + (calendarTake(mood, s) ? 7 : 0);
const SLOT = 3 * SCENE;
const mod7 = (n)=>(n % 7 + 7) % 7;
const dayNumber = (d)=>Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
const dayStart = (day)=>{
    const d = new Date(day * 86_400_000);
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime();
};
function shuffledDay(day) {
    let seed = day >>> 0;
    const order = [
        0,
        1,
        2,
        3,
        4,
        5,
        6
    ];
    for(let i = 6; i > 0; i--){
        seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
        const j = Math.floor(seed / 0x100000000 * (i + 1));
        [order[i], order[j]] = [
            order[j],
            order[i]
        ];
    }
    return order;
}
function dayOrder(day) {
    const order = shuffledDay(day), midnight = dayStart(day);
    const first = mod7(Math.floor(midnight / SLOT)), last = mod7(Math.floor((midnight - 1) / SLOT));
    const prev = shuffledDay(day - 1);
    if (order[first] === prev[last] || order[first] === prev[(last + 1) % 7]) {
        if (order[first] === dayOrder(day - 1)[last]) order.push(order.shift());
    }
    return order;
}
function calendarScene(now) {
    return dayOrder(dayNumber(new Date(now)))[mod7(Math.floor(now / SLOT))];
}
function take(c, now, mood, s) {
    if (calendarTake(mood, s) && (mood === 'done' || Math.floor(Math.max(0, now - c.lastActive) / (3 * SCENE)) % 2 === 1)) return baseTakes(mood) + calendarScene(now);
    if (isBuild(mood)) return c.turnAt === null ? 0 : Math.floor((now - c.turnAt) / (SCENE * BUILDS.length)) % 2;
    const held = Math.max(0, now - c.lastActive);
    return (c.lastActive + Math.floor(held / (CALM.has(mood) ? 3 * SCENE : SCENE))) % baseTakes(mood);
}
function setLine(l, who, text) {
    if (!text) return Object.fromEntries(Object.entries(l).filter(([k])=>k !== who));
    return {
        ...l,
        [who]: text
    };
}
const MEANING = {
    idle: 'Idle: waiting for your message',
    think: 'Thinking',
    read: 'Reading and searching files',
    build: 'Editing files and running commands',
    saw: 'Editing files and running commands',
    type: 'Editing files and running commands',
    paint: 'Editing files and running commands',
    gear: 'Editing files and running commands',
    test: 'Running tests',
    testp: 'Tests passed',
    testf: 'Tests failed',
    debug: 'A command failed: fixing it',
    dizzy: 'Three failures in a row',
    fixed: 'Tests pass again after a failure',
    done: 'Turn finished',
    doze: 'Dozing: nothing happened for 10 min',
    night: 'Night owl: between midnight and 5 am',
    web: 'Searching and reading the web',
    sub: 'A subagent is working',
    codex: 'Another model is working: Codex, Gemini',
    git: 'Committing and pushing with git',
    inst: 'Installing a package',
    browse: 'Driving a browser and the screen',
    mcp: 'Using a connected tool',
    plan: 'Planning the work',
    skill: 'Loading a skill',
    sync: 'Syncing branches with git',
    ship: 'Shipping: deploys and pull requests',
    ask: 'Waiting for your reply',
    long: 'This turn has run past 5 min',
    comp: 'Compacting the conversation'
};
const BUILD_LINES = [
    'Hammering out the changes.',
    'Building it, brick by brick.',
    'Writing code with both claws.',
    'Under construction. Hard hat on.',
    'Making edits. Sawdust everywhere.',
    'Typing faster than a crab can scuttle.',
    'Running commands, claws crossed.',
    'Shaping your code into place.',
    'Measure twice, edit once.',
    'Gears turning, files changing.',
    'Welding the pieces together.',
    'Drilling into the details.',
    'Drafting the blueprint.',
    'Sweeping up after the edits.',
    'Craning the next block into place.'
];
const LINES = {
    idle: [
        'Waiting for your next idea.',
        'Claws ready. Your move.',
        'Just crabbing around until you type.',
        'Sand between my toes, eyes on the prompt.',
        'Ready when you are.',
        'Polishing my shell while I wait.',
        'Say the word and I scuttle.',
        'Listening to the waves. And your keys.',
        'Nothing to do. Living the crab life.',
        'All quiet on the shoreline.'
    ],
    think: [
        'Thinking it through, sideways.',
        'Hmm. Clicking claws in thought.',
        'Connecting the dots…',
        'Weighing it up, claw by claw.',
        'Brain in motion, legs at rest.',
        'Plotting the next move.',
        'Deep in thought. Do not poke the crab.',
        'Considering every angle. Crabs have many.',
        'Cooking up a plan.',
        'One sec, an idea is surfacing.',
        'Mulling it over on the seafloor.',
        'Moving the pieces around in my head.',
        'Sketching the plan on the board.',
        'Fitting the puzzle together.',
        'Aha! Something just clicked.'
    ],
    read: [
        'Reading your files so you don\'t have to.',
        'Skimming code at crab speed.',
        'Nose in the source.',
        'Digging through files like sand.',
        'Hunting for the right line.',
        'Reading the fine print.',
        'Searching every nook and cranny.',
        'Taking notes with a claw.',
        'Getting to know your codebase.',
        'Turning pages, turning over rocks.',
        'Catching up on the code news.',
        'Scanning the horizon for clues.',
        'Flipping through the file drawer.',
        'Scanning line by line.',
        'Mapping out the codebase.'
    ],
    build: BUILD_LINES,
    saw: BUILD_LINES,
    type: BUILD_LINES,
    paint: BUILD_LINES,
    gear: BUILD_LINES,
    test: [
        'Running the tests. Claws crossed.',
        'Moment of truth: tests running.',
        'Putting the code through its paces.',
        'Checking the work before you do.',
        'Tests running. Holding my breath.',
        'Poking the code to see if it squeaks.',
        'Let\'s see what breaks.',
        'Science time: running the experiment.',
        'Testing, testing, one two three.',
        'Waiting on the verdict.',
        'Taking the code\'s temperature.',
        'Weighing the results.',
        'Poking it to see if it wobbles.',
        'Under the microscope.',
        'Progress bar filling up.'
    ],
    testp: [
        'All green. Happy crab.',
        'Tests pass! Claws in the air.',
        'Green across the board.',
        'Nailed it. Every test passes.',
        'Passing with flying colours.',
        'The tests approve.',
        'Clean run. Not a single failure.',
        'Gold star for this code.',
        'Everything checks out.',
        'Tests pass. Doing a little dance.'
    ],
    testf: [
        'A test failed. On it.',
        'Red light. Something broke.',
        'Not quite. A test said no.',
        'Failure found. Better now than later.',
        'A test caught something.',
        'Back to the drawing board, briefly.',
        'Red results. Rolling up my sleeves.',
        'That didn\'t pass. Investigating.',
        'The tests found a bug. Good tests.',
        'Close, but no seaweed.'
    ],
    debug: [
        'That command failed. Fixing it.',
        'Oops. Error spotted, fix incoming.',
        'Something went sideways. Crab-style.',
        'Hit a snag. Untangling it.',
        'Error message received. Reading it.',
        'A bump in the road.',
        'Bug-hunting season is open.',
        'Not what we expected. Adjusting.',
        'Wrench out. Fixing the error.',
        'Every error is a clue.'
    ],
    dizzy: [
        'Three fails in a row. Seeing stars.',
        'Head spinning, still trying.',
        'Tough one. Not giving up.',
        'Round and round we go.',
        'Third time was not the charm.',
        'Dizzy, but determined.',
        'This bug is putting up a fight.',
        'Shaking it off. Trying again.',
        'Stubborn bug, more stubborn crab.',
        'Regrouping after a rough patch.'
    ],
    fixed: [
        'Fixed! Tests pass again.',
        'Back in the green.',
        'Bug squashed.',
        'From red to green. Victory.',
        'Comeback complete.',
        'Problem solved. Confetti time.',
        'That bug never stood a chance.',
        'Broken, then fixed. Classic.',
        'Tests are happy again.',
        'Redemption arc complete.'
    ],
    done: [
        'Done! Your turn.',
        'All finished. Take a look.',
        'Wrapped up. Ready for review.',
        'Mission complete.',
        'That\'s a wrap.',
        'Job done. Taking a bow.',
        'Finished. What\'s next?',
        'Done and dusted.',
        'Ta-da!',
        'Over to you, captain.'
    ],
    doze: [
        'Zzz… wake me with a message.',
        'Napping. Type to wake me.',
        'Dreaming of clean code.',
        'Ten quiet minutes. Crab nap.',
        'Resting my claws.',
        'Counting sheep, then crabs.',
        'Asleep, but still here.',
        'Snoozing on the sand.',
        'Shh. The crab is sleeping.',
        'Recharging. Say hi anytime.'
    ],
    night: [
        'Up late? Me too.',
        'Night owl mode: on.',
        'Burning the midnight oil.',
        'The moon is out. So are we.',
        'Late-night coding crew.',
        'Stars out, code in.',
        'Quiet hours, good focus.',
        'Midnight snack: a few more lines.',
        'The best bugs come out at night.',
        'Remember to sleep sometime.'
    ],
    web: [
        'Searching the web for answers.',
        'Surfing the internet.',
        'Asking the internet.',
        'Out on the web, fetching facts.',
        'Checking the docs online.',
        'Casting a net on the web.',
        'Browsing so you don\'t have to.',
        'Looking it up.',
        'Catching a wave of results.',
        'Reading the web, page by page.'
    ],
    sub: [
        'Sent a helper crab on an errand.',
        'A subagent is on it.',
        'Delegating to a tiny crab.',
        'Teamwork: a helper is working.',
        'Mini crab dispatched.',
        'Many claws make light work.',
        'A helper is digging in.',
        'Crab squad assembled.',
        'Splitting the work with a helper.',
        'Waiting on the helper\'s report.'
    ],
    codex: [
        'Another model is working.',
        'Calling in a second opinion.',
        'Phoning a friend.',
        'Handing off to another model.',
        'Two brains on this one.',
        'A colleague model is typing.',
        'Outsourcing the heavy lifting.',
        'Another model has the ball.',
        'Waiting on the other model.',
        'Collaborating across models.'
    ],
    git: [
        'Committing your changes.',
        'Shipping it with git.',
        'Saving progress to history.',
        'Stamped and committed.',
        'Pushing to the remote.',
        'Into the history books.',
        'Git it done.',
        'Launching your commits.',
        'Another dot on the commit graph.',
        'Changes saved for posterity.'
    ],
    inst: [
        'Installing a package.',
        'Unboxing a new tool.',
        'Delivery arriving.',
        'Adding a dependency.',
        'Fetching packages.',
        'New tools for the toolbox.',
        'Download in progress.',
        'Setting things up.',
        'Package incoming.',
        'Stocking up on supplies.'
    ],
    browse: [
        'Steering through the browser.',
        'Pointer at the ready.',
        'Clicking through the screen.',
        'Navigating one page at a time.',
        'A claw on the controls.',
        'Taking the scenic route online.',
        'Following the cursor.',
        'Screen duty for this crab.',
        'Scuttling across the page.',
        'Driving the browser.'
    ],
    mcp: [
        'Plugging in a connected tool.',
        'A cable between claws.',
        'Calling a connected helper.',
        'Tools connected. Crab ready.',
        'Reaching out through a tool.',
        'Making a connection.',
        'The socket is occupied.',
        'Connected and working.',
        'Sending a signal down the line.',
        'Another tool joins the crew.'
    ],
    plan: [
        'Ticking boxes on the plan.',
        'Laying out the next steps.',
        'Clipboard in claw.',
        'Charting the course.',
        'A plan is taking shape.',
        'Sorting the work ahead.',
        'One box at a time.',
        'Putting the steps in order.',
        'Planning the next scuttle.',
        'The checklist is growing.'
    ],
    skill: [
        'Opening the skill book.',
        'A little knowledge incoming.',
        'Turning to the right page.',
        'Loading a new trick.',
        'Cracking open the manual.',
        'A skill is on its way.',
        'Reading the glowing pages.',
        'Learning the next move.',
        'Book open, claws ready.',
        'A fresh skill for the job.'
    ],
    sync: [
        'Bringing branches together.',
        'Fetching the latest changes.',
        'Aligning the branches.',
        'Pulling in the updates.',
        'Git branches on the move.',
        'Merging paths through the code.',
        'Switching tracks with git.',
        'Tidying the branch pile.',
        'Rebasing with both claws.',
        'A fresh branch is ready.'
    ],
    ship: [
        'Rolling the crate uphill.',
        'Getting this ready to ship.',
        'Deploying with steady claws.',
        'A release is on the ramp.',
        'Pull request coming through.',
        'Packing up the changes.',
        'Launching the next release.',
        'The cargo is moving.',
        'Pushing toward the launch.',
        'Shipping in crab style.'
    ],
    ask: [
        'Waiting for your reply.',
        'Your input needed.',
        'Quick question for you.',
        'Over to you for a decision.',
        'Need a hand here.',
        'Tapping a claw, awaiting your answer.',
        'Your call.',
        'Help me choose.',
        'A question awaits you.',
        'Paused until you answer.'
    ],
    long: [
        'Long task. Coffee break for the crab.',
        'Still going. Big job.',
        'A marathon, not a sprint.',
        'This one takes a while.',
        'Hang tight, still working.',
        'Deep in the weeds.',
        'Time flies when you\'re coding.',
        'Persistence pays off.',
        'Worth the wait. Probably.',
        'Still at it. Sweating a little.',
        'Fanning myself. Long one.',
        'Snack break, still on it.',
        'The clock keeps ticking.',
        'Running low, still running.',
        'Jogging through a long task.'
    ],
    comp: [
        'Compacting the conversation.',
        'Squeezing the chat to fit.',
        'Packing light for the road ahead.',
        'Summarizing what we\'ve done.',
        'Making room for more.',
        'Tidying up the context.',
        'Folding the memories neatly.',
        'Shrinking the transcript.',
        'Condensing, not forgetting.',
        'Spring cleaning the context.'
    ]
};
function trait(p) {
    const kinds = [
        [
            'tester',
            p.green + p.red,
            5
        ],
        [
            'builder',
            p.edits,
            15
        ],
        [
            'reader',
            p.reads,
            30
        ],
        [
            'surfer',
            p.web,
            8
        ],
        [
            'manager',
            p.subs,
            5
        ],
        [
            'fixer',
            p.fixes,
            3
        ]
    ];
    let best, count = -1;
    for (const [name, n, minimum] of kinds)if (n >= minimum && n > count) {
        best = name;
        count = n;
    }
    return best;
}
const TRAIT_LINES = {
    tester: [
        (p)=>`${p.green} green runs. Goggles on for tests.`,
        (p)=>`This session logged ${p.red} red runs.`,
        (p)=>`${p.green + p.red} runs through the test bench.`,
        (p)=>`The crab counted ${p.green} green runs.`,
        (p)=>`Goggles witnessed ${p.red} red runs.`,
        (p)=>`Session tally: ${p.green} green, ${p.red} red.`
    ],
    builder: [
        (p)=>`${p.edits} edits. Back to the workbench.`,
        (p)=>`Hard hat earned with ${p.edits} edits.`,
        (p)=>`This shell has witnessed ${p.edits} edits.`,
        (p)=>`Session construction log: ${p.edits} edits.`,
        (p)=>`${p.edits} edits under this hard hat.`,
        (p)=>`The crab counted ${p.edits} file edits.`
    ],
    reader: [
        (p)=>`${p.reads} reads. Glasses on the shell.`,
        (p)=>`These glasses witnessed ${p.reads} reads.`,
        (p)=>`The crab counted ${p.reads} reading calls.`,
        (p)=>`Session reading log: ${p.reads} reads.`,
        (p)=>`${p.reads} reads behind these glasses.`,
        (p)=>`The reading desk logged ${p.reads} reads.`
    ],
    surfer: [
        (p)=>`${p.web} web calls through this headset.`,
        (p)=>`The antenna counted ${p.web} web calls.`,
        (p)=>`Session surf log: ${p.web} web calls.`,
        (p)=>`${p.web} web calls. Headset on the shell.`,
        (p)=>`The crab logged ${p.web} web calls.`,
        (p)=>`Headset tally: ${p.web} web calls.`
    ],
    manager: [
        (p)=>`${p.subs} subagents started. Reach for the whistle.`,
        (p)=>`The crab has started ${p.subs} subagents.`,
        (p)=>`Session team log: ${p.subs} subagents.`,
        (p)=>`${p.subs} subagents under this whistle.`,
        (p)=>`The whistle witnessed ${p.subs} subagents.`,
        (p)=>`The team desk logged ${p.subs} subagents.`
    ],
    fixer: [
        (p)=>`${p.fixes} fixes. Plaster on the shell.`,
        (p)=>`This session earned ${p.fixes} fixes.`,
        (p)=>`Red to green: ${p.fixes} fixes.`,
        (p)=>`The crab counted ${p.fixes} fixes.`,
        (p)=>`${p.fixes} fixes behind this plaster.`,
        (p)=>`Session repair log: ${p.fixes} fixes.`
    ]
};
function traitLine(m, now, p) {
    const name = trait(p);
    if (!name || ![
        'idle',
        'done',
        'think'
    ].includes(m) || now % 4 !== 0) return;
    const ls = TRAIT_LINES[name];
    return ls[Math.floor(now / 4) % ls.length](p);
}
function projectKey(cwd) {
    return 'p:' + [
        ...cwd
    ].reduce((h, c)=>Math.imul(h, 31) + c.charCodeAt(0) >>> 0, 7).toString(36);
}
function greeting(p, seed) {
    if (!p || p.sessions < 1) return;
    const ls = [
        `Session ${p.sessions + 1} on this project. Welcome back.`
    ];
    if (Object.hasOwn(TRAIT_LINES, p.lastTrait ?? '')) ls.push(`Back to the ${p.lastTrait}’s bench.`);
    if (p.green > 0 && p.red === 0) ls.push('Last time here the tests ended green.');
    return ls[seed % ls.length];
}

module.exports = { season, SEASON_LINES, pickLine, CALENDAR_LINES, lineFitsScene, PET_LINES, PET_RARE, petLine, classify, ZERO, PROFILE, START, BUILDS, tally, step, shown, takes, calendarScene, take, setLine, MEANING, LINES, trait, TRAIT_LINES, traitLine, projectKey, greeting };
