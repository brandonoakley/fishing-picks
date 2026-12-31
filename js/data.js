export const SPECIES = {
  walleye: { name: 'Walleye', dnrCodes: ['WAE'], cloudBonus: .15,
    temp: [[0, .3], [7, .55], [12, .8], [16, 1], [21, 1], [25, .65], [29, .2]],
    light: { dawn: .72, day: .55, dusk: 1, night: .85 } },
  catfish: { name: 'Channel catfish', dnrCodes: ['CCF'], cloudBonus: 0,
    temp: [[0, .05], [4.4, .15], [10, .3], [18, .6], [21, .8], [26, 1], [29, 1], [33.5, .1]],
    light: { dawn: .7, day: .5, dusk: .9, night: 1 } },
  bass: { name: 'Largemouth bass', dnrCodes: ['LMB'], cloudBonus: .15,
    temp: [[0, .15], [10, .35], [13, .7], [18, 1], [24, 1], [27, .8], [30, .6], [36, 0]],
    light: { dawn: 1, day: .75, dusk: 1, night: .6 } },
  crappie: { name: 'Crappie', dnrCodes: ['BLC', 'WHC'], cloudBonus: 0,
    temp: [[0, .4], [7, .55], [12, .8], [16, 1], [20, 1], [24, .75], [28, .45], [30, .3]],
    light: { dawn: .8, day: .7, dusk: 1, night: .85 } },
  bluegill: { name: 'Bluegill', dnrCodes: ['BLG'], cloudBonus: 0,
    temp: [[0, .35], [10, .5], [20, .85], [24, 1], [27, 1], [30, .5], [35, 0]],
    light: { dawn: 1, day: .8, dusk: .85, night: .4 } },
  // A doubt keeps confidence low whatever the report or sensor says, and is shown with the pick.
  pike: { name: 'Northern pike', dnrCodes: ['NOP'], cloudBonus: 0,
    temp: [[0, .35], [6, .5], [10, .7], [15, 1], [21, 1], [25, .55], [29.4, .1]],
    light: { dawn: 1, day: .75, dusk: 1, night: .4 },
    doubt: 'Pike scores come from general studies and have not been checked against local reports.' },
};

// Well above freezing, because the water temperature estimate can be several degrees off.
export const ICE_RISK_C = 4;

// tau is how many days of air temperature the water follows. coldTau is the slower one the ice checks also use.
export const RIVER_TAU = 4;
const lake = (code, name, fish, more) =>
  ({ code, name, kind: 'lake', tau: 7, shore: true, boat: true, reported: false, fish, ...more });
const river = (code, name, fish, more) =>
  ({ code, name, kind: 'river', tau: RIVER_TAU, coldTau: 7, guideSites: [PALO, TURKEY],
    shore: true, boat: false, reported: true, fish, ...more });

// The Cedar's temperature sensors. Vinton read up to 6C too warm in late 2026, so it only counts when it's cold, for ice.
const PALO = '05464420';
const VINTON = '05464315';
// The Turkey River at Garber, about 55 miles north. It only helps correct the other rivers' estimates.
const TURKEY = '05412500';

export const WATERS = [
  lake('MAC52', 'Lake Macbride', { crappie: .85, walleye: .85, bass: .85, bluegill: .65, catfish: .65 }, { coldTau: 14, reported: true }),
  lake('PLC57', 'Pleasant Creek Lake', { walleye: 1, bass: 1, bluegill: .85, crappie: .85, catfish: .85 }, { coldTau: 14, reported: true }),
  lake('COR52', 'Coralville Reservoir', { catfish: 1, bass: .85, crappie: .65, bluegill: .65, walleye: .65 }, { shore: false, reported: true }),
  river('RCR57', 'Cedar River above Cedar Rapids', { catfish: .85, walleye: .85, bass: .65, bluegill: .65 },
    { flowSite: '05464500', highCfs: 15100, tempSites: [PALO], coldSites: [VINTON] }),
  // To Moscow. The nearest gauge and sensors are all upstream, at or above Cedar Rapids.
  river('RCR16', 'Cedar River below Cedar Rapids', { catfish: .85, walleye: .85, bass: .65, crappie: .65, bluegill: .65 },
    { flowSite: '05464500', highCfs: 15100, tempSites: [PALO], coldSites: [VINTON] }),
  // This water comes out of Coralville Lake, and past readings follow the lake estimate more closely than the river one.
  river('RIR52', 'Iowa River below Coralville Dam', { walleye: .85, catfish: .65 },
    { flowSite: '05453520', highCfs: 6100, tau: 7, warmsLikeLake: true, guideSites: [PALO] }),
  // Troy Mills to Oxford Junction
  river('RWR53', 'Wapsipinicon River', { walleye: 1, catfish: .85, pike: .85, bass: .65, crappie: .65, bluegill: .65 },
    { flowSite: '05421740', highCfs: 3990 }),
  // The nearest live gauge is upstream of Lake Delhi, at Manchester.
  river('RMR28', 'Maquoketa River below Delhi Dam', { walleye: 1, catfish: 1 },
    { flowSite: '05416900', highCfs: 608, rule: 'All bass are catch and release for about 4.5 miles below the dam.' }),
  lake('IOW48', 'Iowa Lake', { bluegill: .85, crappie: .85, bass: .85, catfish: .85 }, { coldTau: 14, reported: true }),
  lake('HAN06', 'Hannen Lake', { bluegill: .85, bass: .85, crappie: .65, catfish: .65 }, { coldTau: 14, reported: true }),
  lake('CEN53', 'Central Park Lake', { bluegill: .85, crappie: .65, bass: .85, catfish: .65 }, { reported: true }),
  lake('KEP52', 'Kent Park Lake', { bluegill: .85, crappie: .85, bass: .85, catfish: .65 }),
  lake('PPF57', 'Prairie Park Fishery', { bluegill: .85, crappie: .85, bass: .85, catfish: .65, walleye: .65 }, { coldTau: 14 }),
  lake('DEL28', 'Lake Delhi', { crappie: 1, bass: .85, bluegill: .85, catfish: .65, walleye: .65 }),
  lake('ROG06', 'Rodgers Park Lake', { crappie: .65, bluegill: .65, bass: .65, catfish: .65 }),
  lake('SAL52', 'Terry Trueblood Lake', { crappie: .65, bluegill: .65, bass: .65, catfish: .65, walleye: .65 }),
  lake('CEL57', 'Cedar Lake', { catfish: .65, bass: .65, bluegill: .65, crappie: .65 }, { boat: false }),
  lake('SVP57', 'Seminole Valley Park Lakes', { crappie: .65, bluegill: .65, bass: .65, catfish: .65 }, { boat: false }),
  lake('MVQ57', 'Mount Vernon Quarry', { bluegill: .65, bass: .65, catfish: .65 }, { boat: false }),
];

// [below 10C, 10-20C, above 20C]
const LURES = {
  walleye: ['Jig with a minnow, slow near bottom', 'Jig with a minnow or soft plastic', 'Nightcrawler rig, or a crankbait'],
  catfish: ['Cut bait in deep holes', 'Cut bait or dead minnows', 'Prepared bait or cut bait'],
  bass: ['Jerkbait with long pauses', 'Spinnerbait or jerkbait', 'Soft plastic worm'],
  crappie: ['Small jig with a minnow, slow', 'Small jig or minnow under a bobber, near brush', 'Small jig, deeper, around brush'],
  bluegill: ['Tiny jig with a waxworm', 'Small jig or worm under a bobber', 'Worm under a bobber, or a small surface fly'],
  pike: ['Large minnow under a bobber', 'Flashy spoon or spinner', 'Flashy spoon along weed edges, in the cooler hours'],
};

export function lureFor(speciesId, c, light) {
  if (speciesId === 'bass' && c > 20 && (light === 'dawn' || light === 'dusk')) return 'Topwater lure';
  return LURES[speciesId][c < 10 ? 0 : c <= 20 ? 1 : 2];
}

// The DNR districts that cover these waters, by the DNR's name, and where each applies.
export const DISTRICTS = {
  Macbride: 'Cedar, Iowa and Wapsipinicon rivers, and most lakes here',
  Manchester: 'Maquoketa River and Lake Delhi',
};
