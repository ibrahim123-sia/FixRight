// Generates a contractor site (hvac, electrician) from the plumber site: the same
// conforming structure, with its own data, brand colour, agent text and tests.
// Usage: node scripts/gen-contractor.mjs hvac|electrician
// The plumber site is the source of truth for code. Run this again after changing it,
// then rebuild the network with the agentify-website build script.
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..", "sites");

const TRADES = {
  hvac: {
    cls: "Hvac",
    name: "CoolBreeze Heating & Air",
    net: "coolbreeze_hvac",
    front: "hvac_desk",
    color: "#0b5c8a",
    soft: "#e8f3fa",
    prefix: "cool:",
    idp: "CB",
    pkg: "fixright-hvac",
    port: 8082,
    trade: "heating and air conditioning",
    coverText: "air conditioning, furnaces and heat pumps, thermostats, airflow and tune-ups",
    phone: "(555) 010-3360",
    zips: ["75201", "75202", "75203", "75204", "75219", "75220"],
    areaText: "ZIP codes 75201 to 75204, 75219 and 75220",
    hours: "Monday to Saturday, 7:30 am to 5:30 pm. Closed Sunday.",
    email: "hello@coolbreeze.example",
    weekly: {
      mon: ["08:00", "10:00", "13:00", "15:00"], tue: ["08:00", "10:00", "13:00", "15:00"],
      wed: ["08:00", "10:00", "13:00", "15:00"], thu: ["08:00", "10:00", "13:00", "15:00"],
      fri: ["08:00", "10:00", "13:00"], sat: ["08:00", "10:00"], sun: [],
    },
    services: [
      {id: "ac-repair", name: "Air conditioner repair", description: "Diagnose and fix an AC that is not cooling or is blowing warm air.", keywords: ["air conditioner", "air conditioning", " ac ", "ac is", "ac not", "blowing warm", "warm air", "not cooling", "compressor", "no cold air", "a/c"], priceMin: 140, priceMax: 480},
      {id: "furnace-repair", name: "Furnace and heater repair", description: "Fix a furnace or heater that gives no heat or turns off.", keywords: ["furnace", "no heat", "heater", "heating", "pilot light", "not heating", "radiator"], priceMin: 130, priceMax: 450},
      {id: "heat-pump", name: "Heat pump service", description: "Repair or service a heat pump for heating and cooling.", keywords: ["heat pump", "defrost", "reversing valve"], priceMin: 160, priceMax: 520},
      {id: "tune-up", name: "Seasonal tune-up", description: "A check and clean of your system before summer or winter.", keywords: ["tune-up", "tune up", "maintenance", "annual service", "filter", "seasonal", "check my system"], priceMin: 89, priceMax: 159},
      {id: "thermostat", name: "Thermostat repair or install", description: "Fix or replace a thermostat, including smart models.", keywords: ["thermostat", "temperature setting", "won't switch", "wont switch", "smart thermostat"], priceMin: 95, priceMax: 260},
      {id: "airflow-ducts", name: "Airflow and duct check", description: "Find weak airflow, noisy vents or blocked ducts.", keywords: ["airflow", "weak air", "vent", "duct", "noisy", "rattling", "uneven", "hot room", "cold room"], priceMin: 120, priceMax: 340},
    ],
    other: "my sink is leaking and the toilet is blocked",
    sample: {
      problem: "My AC is blowing warm air and the house is hot", serviceId: "ac-repair", bad: "leaking tap", problemShort: "AC is not cooling",
      queries: [
        "My AC is blowing warm air. What would it cost in ZIP 75202?",
        "What time slots are free on Saturday morning for a thermostat check?",
        "Do you service heat pumps, and what are your opening hours?",
        "Book the earliest free slot for a seasonal tune-up in 75204.",
        "Can you fix my leaking kitchen tap?",
      ],
    },
    hero: ["Heating and cooling fixed, with a clear price range first.", "Air conditioners, furnaces, heat pumps and thermostats. See the price range, pick a free arrival window, and book online or ask our assistant."],
    about: "CoolBreeze Heating & Air is a small team for homes. We publish our price list and our free times openly, so you can compare before you call.",
    notWe: "plumbing, electrical work, gas appliances other than furnaces, roofing, or work outside the service area",
    describe: "Ask CoolBreeze Heating & Air whether we handle a heating or cooling problem, what it costs, which arrival windows are free, and book a visit.",
    helps: "heating and cooling: air conditioners, furnaces, heat pumps, thermostats and airflow",
    desc: "Front desk of CoolBreeze Heating & Air: says whether we handle a heating or cooling problem, gives a price range and free arrival windows, and books a visit. A request that starts with QUOTE_REQUEST gets one JSON object back.",
    greeting: "I can tell you whether CoolBreeze Heating & Air handles your heating or cooling problem, give the price range, show free arrival windows, and book a visit for you.",
    sentenceName: "Heating & Air",
  },
  electrician: {
    cls: "Electric",
    name: "BrightSpark Electric",
    net: "brightspark_electric",
    front: "electric_desk",
    color: "#4338ca",
    soft: "#eeedfb",
    prefix: "spark:",
    idp: "BS",
    pkg: "fixright-electrician",
    port: 8083,
    trade: "electrical",
    coverText: "outlets and switches, lighting, breaker panels, ceiling fans, EV chargers and fault finding",
    phone: "(555) 010-4770",
    zips: ["75202", "75203", "75204", "75205", "75206", "75207", "75208", "75209", "75210"],
    areaText: "ZIP codes 75202 to 75210",
    hours: "Monday to Saturday, 8:00 am to 5:00 pm. Closed Sunday.",
    email: "hello@brightspark.example",
    weekly: {
      mon: ["08:00", "10:00", "13:00", "15:00"], tue: ["08:00", "10:00", "13:00", "15:00"],
      wed: ["08:00", "10:00", "13:00", "15:00"], thu: ["08:00", "10:00", "13:00", "15:00"],
      fri: ["08:00", "10:00", "13:00", "15:00"], sat: ["09:00", "11:00"], sun: [],
    },
    services: [
      {id: "outlet-switch", name: "Outlet and switch repair", description: "Fix or replace a dead outlet, loose switch, or faulty dimmer.", keywords: ["outlet", "socket", "switch", "dimmer", "plug point", "dead outlet", "no power in"], priceMin: 85, priceMax: 220},
      {id: "lighting", name: "Lighting repair and install", description: "Repair flickering lights or fit new fixtures and downlights.", keywords: ["light", "lights", "lamp", "flicker", "flickering", "downlight", "fixture", "bulb"], priceMin: 95, priceMax: 310},
      {id: "breaker-panel", name: "Breaker and panel work", description: "Fix a tripping breaker, fuse, or replace a worn panel part.", keywords: ["breaker", "panel", "fuse", "fuse box", "tripping", "trips", "consumer unit"], priceMin: 150, priceMax: 640},
      {id: "ceiling-fan", name: "Ceiling fan install", description: "Fit or replace a ceiling fan and its wiring.", keywords: ["ceiling fan", "fan install", "fan wobble", "fan wiring"], priceMin: 110, priceMax: 290},
      {id: "ev-charger", name: "EV charger install", description: "Install a home charger on a safe dedicated circuit.", keywords: ["ev charger", "car charger", "electric car", "charging point", "charger install"], priceMin: 350, priceMax: 1100},
      {id: "fault-finding", name: "Power fault finding", description: "Trace a power cut in part of the home or a repeated fault.", keywords: ["no power", "power cut", "power outage", "power is out", "lost power", "fault", "half the house", "buzzing"], priceMin: 130, priceMax: 420},
    ],
    other: "my sink is leaking and the toilet is blocked",
    sample: {
      problem: "The outlets in my kitchen are dead and a switch is loose", serviceId: "outlet-switch", bad: "leaking tap", problemShort: "Dead kitchen outlet",
      queries: [
        "Two outlets in my kitchen are dead. What would it cost in ZIP 75204?",
        "What time slots are free on Saturday morning for a lighting repair?",
        "Do you install EV chargers, and what are your opening hours?",
        "Book the earliest free slot for a ceiling fan install in 75206.",
        "Can you unblock my kitchen drain?",
      ],
    },
    hero: ["Electrical repairs, with a clear price range first.", "Outlets, lighting, breaker panels, ceiling fans and EV chargers. See the price range, pick a free arrival window, and book online or ask our assistant."],
    about: "BrightSpark Electric is a small team of electricians for homes. We publish our price list and our free times openly, so you can compare before you call.",
    notWe: "plumbing, heating or cooling, gas appliances, roofing, or work outside the service area",
    describe: "Ask BrightSpark Electric whether we handle an electrical problem, what it costs, which arrival windows are free, and book a visit.",
    helps: "electrical work: outlets, lighting, breaker panels, ceiling fans and EV chargers",
    desc: "Front desk of BrightSpark Electric: says whether we handle an electrical problem, gives a price range and free arrival windows, and books a visit. A request that starts with QUOTE_REQUEST gets one JSON object back.",
    greeting: "I can tell you whether BrightSpark Electric handles your electrical problem, give the price range, show free arrival windows, and book a visit for you.",
    sentenceName: "Electric",
  },
  plumber2: {
    cls: "Riverbend",
    name: "Riverbend Plumbing & Drain",
    net: "riverbend_plumbing",
    front: "riverbend_desk",
    color: "#1d4ed8",
    soft: "#e9effd",
    prefix: "river:",
    idp: "RB",
    pkg: "fixright-plumber2",
    port: 8084,
    testTime: "09:00",
    trade: "plumbing",
    coverText: "blocked drains, leaks, toilets, taps, water heaters and pipe checks",
    phone: "(555) 010-5120",
    zips: ["75202", "75203", "75204", "75205", "75206", "75207", "75208"],
    areaText: "ZIP codes 75202 to 75208",
    hours: "Monday to Sunday, 7:00 am to 6:00 pm.",
    email: "hello@riverbend.example",
    weekly: {
      mon: ["07:00", "09:00", "11:00", "14:00", "16:00"], tue: ["07:00", "09:00", "11:00", "14:00", "16:00"],
      wed: ["07:00", "09:00", "11:00", "14:00"], thu: ["07:00", "09:00", "11:00", "14:00", "16:00"],
      fri: ["07:00", "09:00", "11:00", "14:00"], sat: ["08:00", "10:00", "12:00"], sun: ["10:00"],
    },
    services: [
      {id: "drain-unblock", name: "Drain unblocking", description: "Clear a blocked sink, shower, bath or floor drain with a drain machine.", keywords: ["clog", "clogged", "blocked", "blockage", "drain", "slow drain", "backing up", "backed up"], priceMin: 99, priceMax: 240},
      {id: "leak-fix", name: "Leak detection and fix", description: "Find and repair a leaking pipe, joint or valve.", keywords: ["leak", "leaking", "drip", "dripping", "burst pipe", "pipe burst", "wet wall", "damp"], priceMin: 135, priceMax: 410},
      {id: "toilet-fix", name: "Toilet repair", description: "Fix a running, blocked or weak-flushing toilet.", keywords: ["toilet", "flush", "flushing", "running toilet"], priceMin: 89, priceMax: 230},
      {id: "tap-repair", name: "Tap and shower repair", description: "Repair or replace taps, mixers and shower heads.", keywords: ["tap", "faucet", "mixer", "shower head", "showerhead", "low pressure", "water pressure"], priceMin: 80, priceMax: 210},
      {id: "heater-service", name: "Water heater service", description: "Repair or flush a water heater, or restore hot water.", keywords: ["water heater", "hot water", "no hot water", "boiler", "tank heater"], priceMin: 140, priceMax: 560},
      {id: "pipe-check", name: "Pipe and pressure check", description: "A check of visible pipes, valves and water pressure.", keywords: ["inspection", "inspect", "check pipes", "plumbing check", "frozen pipe", "frozen"], priceMin: 79, priceMax: 150},
    ],
    other: "my air conditioner blows warm air",
    sample: {
      problem: "My kitchen sink is clogged and slow drain", serviceId: "drain-unblock", bad: "tap leaking", problemShort: "Kitchen sink is blocked",
      queries: [
        "My kitchen sink is blocked and will not drain. What would it cost in ZIP 75204?",
        "What time slots are free on Saturday morning for a leaking tap?",
        "Do you fix water heaters, and are you open on Sunday?",
        "Book the earliest free slot for a running toilet in 75206.",
        "Can you fix my air conditioner?",
      ],
    },
    hero: ["Blocked drain or leak? Get a price range first.", "Drains, leaks, toilets, taps and water heaters, seven days a week. See the price range, pick a free arrival window, and book online or ask our assistant."],
    about: "Riverbend Plumbing & Drain is a small team with a drain machine and a van. We publish our price list and our free times openly, so you can compare before you call.",
    notWe: "heating or cooling, electrical work, gas appliances, roofing, or work outside the service area",
    describe: "Ask Riverbend Plumbing & Drain whether we handle a plumbing problem, what it costs, which arrival windows are free, and book a visit.",
    helps: "plumbing: blocked drains, leaks, toilets, taps, water heaters and pipe checks",
    desc: "Front desk of Riverbend Plumbing & Drain: says whether we handle a plumbing problem, gives a price range and free arrival windows, and books a visit. A request that starts with QUOTE_REQUEST gets one JSON object back.",
    greeting: "I can tell you whether Riverbend Plumbing & Drain handles your plumbing problem, give the price range, show free arrival windows, and book a visit for you.",
  },
  hvac2: {
    cls: "Northwind",
    name: "Northwind Climate Control",
    net: "northwind_climate",
    front: "northwind_desk",
    color: "#7c3aed",
    soft: "#f1ebfd",
    prefix: "north:",
    idp: "NW",
    pkg: "fixright-hvac2",
    port: 8085,
    testTime: "11:00",
    trade: "heating and air conditioning",
    coverText: "air conditioning, furnaces, heat pumps, thermostats and ductwork",
    phone: "(555) 010-6240",
    zips: ["75201", "75202", "75204", "75205", "75206", "75219"],
    areaText: "ZIP codes 75201, 75202, 75204 to 75206 and 75219",
    hours: "Monday to Friday, 8:00 am to 6:00 pm. Saturday 9:00 am to 1:00 pm.",
    email: "hello@northwind.example",
    weekly: {
      mon: ["08:00", "11:00", "14:00", "16:00"], tue: ["08:00", "11:00", "14:00", "16:00"],
      wed: ["08:00", "11:00", "14:00"], thu: ["08:00", "11:00", "14:00", "16:00"],
      fri: ["08:00", "11:00", "14:00"], sat: ["09:00", "11:00"], sun: [],
    },
    services: [
      {id: "cooling-repair", name: "Cooling repair", description: "Fix an air conditioner that is not cooling or is blowing warm air.", keywords: ["air conditioner", "air conditioning", " ac ", "ac is", "ac not", "blowing warm", "warm air", "not cooling", "compressor", "no cold air", "a/c"], priceMin: 125, priceMax: 520},
      {id: "heating-repair", name: "Heating repair", description: "Fix a furnace or heat pump that gives no heat.", keywords: ["furnace", "no heat", "heater", "heating", "pilot light", "not heating", "heat pump", "defrost"], priceMin: 120, priceMax: 480},
      {id: "maintenance-plan", name: "System check and clean", description: "A full check and clean of your heating and cooling system.", keywords: ["tune-up", "tune up", "maintenance", "annual service", "filter", "seasonal", "check my system"], priceMin: 99, priceMax: 179},
      {id: "smart-thermostat", name: "Smart thermostat install", description: "Fit or replace a thermostat, including smart models.", keywords: ["thermostat", "temperature setting", "smart thermostat"], priceMin: 89, priceMax: 240},
      {id: "duct-work", name: "Duct and airflow work", description: "Fix weak airflow, noisy vents or leaking ducts.", keywords: ["airflow", "weak air", "vent", "duct", "noisy", "rattling", "uneven", "hot room", "cold room"], priceMin: 140, priceMax: 380},
    ],
    other: "my sink is leaking and the toilet is blocked",
    sample: {
      problem: "My AC is blowing warm air and the house is hot", serviceId: "cooling-repair", bad: "leaking tap", problemShort: "AC is not cooling",
      queries: [
        "My AC is blowing warm air. What would it cost in ZIP 75202?",
        "What time slots are free on Saturday morning for a thermostat check?",
        "Do you service heat pumps, and what are your opening hours?",
        "Book the earliest free slot for a system check in 75204.",
        "Can you fix my leaking kitchen tap?",
      ],
    },
    hero: ["Cooling and heating repairs, priced up front.", "Air conditioners, furnaces, heat pumps, thermostats and ducts. See the price range, pick a free arrival window, and book online or ask our assistant."],
    about: "Northwind Climate Control is a small team for homes. We publish our price list and our free times openly, so you can compare before you call.",
    notWe: "plumbing, electrical work, gas appliances other than furnaces, roofing, or work outside the service area",
    describe: "Ask Northwind Climate Control whether we handle a heating or cooling problem, what it costs, which arrival windows are free, and book a visit.",
    helps: "heating and cooling: air conditioners, furnaces, heat pumps, thermostats and ducts",
    desc: "Front desk of Northwind Climate Control: says whether we handle a heating or cooling problem, gives a price range and free arrival windows, and books a visit. A request that starts with QUOTE_REQUEST gets one JSON object back.",
    greeting: "I can tell you whether Northwind Climate Control handles your heating or cooling problem, give the price range, show free arrival windows, and book a visit for you.",
  }
};

/**
 * Apply a list of [from, to] replacements to a string, in order.
 *
 * :param text: The source text.
 * :param pairs: The replacements. A string "from" replaces every occurrence.
 * :return: The new text.
 */
function replaceAll(text, pairs) {
  let out = text;
  for (const [from, to] of pairs) {
    out = out.split(from).join(to);
  }
  return out;
}

/**
 * Escape text for HTML.
 *
 * :param text: The text.
 * :return: The escaped text.
 */
function html(text) {
  return text.replaceAll("&", "&amp;");
}

/**
 * Copy a folder, skipping generated and local files.
 *
 * :param from: The source folder.
 * :param to: The destination folder.
 */
async function copyTree(from, to) {
  await mkdir(to, {recursive: true});
  for (const entry of await readdir(from, {withFileTypes: true})) {
    if ([".vercel", "node_modules", ".well-known"].includes(entry.name)) {
      continue;
    }
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) {
      await copyTree(source, target);
    } else {
      await cp(source, target);
    }
  }
}

/**
 * Build one contractor site.
 *
 * :param key: "hvac" or "electrician".
 */
async function generate(key) {
  const t = TRADES[key];
  const src = path.join(ROOT, "plumber");
  const dst = path.join(ROOT, key);
  // Keep the Vercel project link, which is not part of the generated files.
  const link = path.join(dst, ".vercel");
  const kept = await stat(link).then(() => path.join(ROOT, `.${key}-vercel-link`), () => null);
  if (kept) {
    await rm(kept, {recursive: true, force: true});
    await cp(link, kept, {recursive: true});
  }
  await rm(dst, {recursive: true, force: true});
  await copyTree(src, dst);
  if (kept) {
    await cp(kept, link, {recursive: true});
    await rm(kept, {recursive: true, force: true});
  }
  await rm(path.join(dst, "copper_pipe_plumbing.network.json"), {force: true});
  await rm(path.join(dst, "agent-mcp.json"), {force: true});
  await rm(path.join(dst, "copper_pipe_plumbing.hocon"), {force: true});
  await rm(path.join(dst, "bridge/agent-manifest.json"), {force: true});

  const codeFiles = [
    "js/desk.js", "js/page.js", "site.js", "site-actions.js", "bridge/bridge-actions.js", "bridge/write-window.js",
    "api/_store.js", "api/_desk-server.js", "api/book.js", "api/bookings.js", "api/taken.js", "package.json",
    "vercel.json", "tests/desk.test.mjs", "agent-manifest.json", "links.json", "bookings.html", "index.html", "styles.css",
    "favicon.svg",
  ];
  const common = [
    ["PlumberDesk", `${t.cls}Desk`],
    ["PlumberPage", `${t.cls}Page`],
    ["copper_pipe_plumbing", t.net],
    ["plumber_desk", t.front],
    ["fixright-plumber", t.pkg],
    ['PREFIX = "copper:"', `PREFIX = "${t.prefix}"`],
    ["CP-", `${t.idp}-`],
    ["Copper Pipe Plumbing", t.name],
    ["#8f3f16", t.color],
    ["#fbf1ea", t.soft],
    ["--port 8081", `--port ${t.port}`],
  ];
  const hovering = [
    ["Plumbing repairs, with a clear price range first.", t.hero[0]],
    ["Leaks, blocked drains, toilets, taps and water heaters. See the price range, pick a free arrival window, and book online or ask our assistant.", t.hero[1]],
    ["Copper Pipe Plumbing is a small plumbing team. We publish our price list and our free times openly, so you can compare before you call.", t.about],
    ["Ask the assistant whether we handle your problem", "Ask the assistant whether we handle your problem"],
    ["ZIP codes 75201 to 75206", t.areaText],
    ["Monday to Saturday, 8:00 am to 5:00 pm. Closed Sunday.", t.hours],
    ["(555) 010-2140", t.phone],
    ["leaks, blocked drains, toilets, taps and water heaters", t.coverText],
    ["Leaks, blocked drains, toilets, taps and water heaters.", t.coverText],
    ["Copper Pipe Plumbing: leaks, blocked drains, toilets, taps and water heaters. A fictional business that publishes its own agent for the open agentic web.", `${t.name}: ${t.coverText}. A fictional business that publishes its own agent for the open agentic web.`],
    ["hello@copperpipe.example", t.email],
  ];

  for (const file of codeFiles) {
    const full = path.join(dst, file);
    let text = await readFile(full, "utf8");
    const isHtml = file.endsWith(".html");
    const pairs = common.map(([a, b]) => [a, isHtml && b === t.name ? html(b) : b]);
    // Specific text first, then names and tokens.
    text = replaceAll(text, [...(isHtml || file === "site.js" || file === "tests/desk.test.mjs" ? hovering : []), ...pairs]);
    if (isHtml) {
      text = text.replaceAll(t.name, html(t.name)).replaceAll(html(html(t.name)), html(t.name));
    }
    await writeFile(full, text);
  }

  // site.js greeting and the wording of the booking sentence
  let site = await readFile(path.join(dst, "site.js"), "utf8");
  site = site.replace(/static GREETING = "[^"]*";/, `static GREETING = "${t.greeting}";`);
  await writeFile(path.join(dst, "site.js"), site);

  // The page's meta description and the plain-text notes mention the trade in the plumber
  // wording. Replace the remaining plumber-only phrases.
  let index = await readFile(path.join(dst, "index.html"), "utf8");
  index = index.replace(/Ask the assistant whether we handle your problem[^<]*/, "Ask the assistant whether we handle your problem, what it costs, and which arrival windows are free. It can also book a visit for you.");
  await writeFile(path.join(dst, "index.html"), index);

  // Data
  const business = {
    name: t.name, trade: t.trade, coverText: t.coverText, phone: t.phone, email: t.email,
    timezone: "America/Chicago", currency: "USD", serviceZips: t.zips, serviceAreaText: t.areaText, hours: t.hours,
    arrivalNote: "A time slot is a two-hour arrival window, not an exact arrival time.",
    emergencyNote: "For a gas smell, sparking, smoke, or flooding near electrical power, leave the area and call your local emergency number or gas utility first. Online booking is for non-emergency visits.",
  };
  await writeFile(path.join(dst, "data/business.json"), `${JSON.stringify(business, null, 2)}\n`);
  await writeFile(path.join(dst, "data/services.json"), `${JSON.stringify({services: t.services}, null, 2)}\n`);
  const availability = JSON.parse(await readFile(path.join(src, "data/availability.json"), "utf8"));
  availability.weekly = t.weekly;
  await writeFile(path.join(dst, "data/availability.json"), `${JSON.stringify(availability, null, 2)}\n`);

  // HOCON from the plumber's, with this trade's wording
  let hocon = await readFile(path.join(src, "copper_pipe_plumbing.hocon"), "utf8");
  hocon = replaceAll(hocon, [
    ["Ask Copper Pipe Plumbing whether we handle a plumbing problem, what it costs, which arrival windows are free, and book a visit.", t.describe],
    ["Front desk of Copper Pipe Plumbing: says whether we handle a plumbing problem, gives a price range and free arrival windows, and books a visit. A request that starts with QUOTE_REQUEST gets one JSON object back.", t.desc],
    ["You help visitors with plumbing: leaks, blocked drains, toilets, taps, water heaters and pipe checks.", `You help visitors with ${t.helps}.`],
    ["We do not do: heating or cooling, electrical work, gas appliances, roofing, or work outside the service area.", `We do not do: ${t.notWe}.`],
    ["You help the {site_name} front desk with prices.", "You help the {site_name} front desk with prices."],
    ["Says whether the business handles a plumbing problem in a ZIP code", "Says whether the business handles a problem in a ZIP code"],
    ["copper_pipe_plumbing", t.net],
    ["plumber_desk", t.front],
    ["Copper Pipe Plumbing", t.name],
  ]);
  hocon = hocon.replace(/"sample_queries": \[[\s\S]*?\]/, `"sample_queries": [\n            ${t.sample.queries.map((q) => JSON.stringify(q)).join(",\n            ")}\n        ]`);
  await writeFile(path.join(dst, `${t.net}.hocon`), hocon);

  // Manifest
  const manifest = JSON.parse(await readFile(path.join(dst, "agent-manifest.json"), "utf8"));
  manifest.brand = `${t.name} Assistant`;
  manifest.networks[0].description = t.describe;
  manifest.networks[0].tags = ["agentified-website", t.trade.split(" ")[0]];
  manifest.networks[0].sample_queries = t.sample.queries;
  manifest.theme.primary = t.color;
  await writeFile(path.join(dst, "agent-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

  // Tests: swap the plumber's sample problems for this trade's
  let tests = await readFile(path.join(dst, "tests/desk.test.mjs"), "utf8");
  tests = replaceAll(tests, [
    ["My kitchen sink is clogged and slow drain", t.sample.problem],
    ['"drain-clearing"', `"${t.sample.serviceId}"`],
    ["serviceId: \"drain-clearing\"", `serviceId: "${t.sample.serviceId}"`],
    ["Kitchen sink is blocked", t.sample.problemShort],
    ["leaking tap", t.sample.bad],
    ["my air conditioner blows warm air", t.other],
    ["/plumbing/", `/${t.trade.split(" ")[0]}/`],
    ["gas smell and a leaking pipe", "gas smell and a hissing sound"],
    ["2026-12-17@10:00", `2026-12-17@${t.testTime || "10:00"}`],
    ["2026-12-20@10:00", "2026-12-17@03:00"],
    ["arrival window 10:00 to 12:00", `arrival window ${t.testTime || "10:00"} to ${String(Number((t.testTime || "10:00").slice(0, 2)) + 2).padStart(2, "0")}:00`],
    ["{preferredDay: \"Sunday\"}", "{preferredDay: \"2027-03-01\"}"],
    ['"toilet-repair"', `"${t.services[1].id}"`],
  ]);
  await writeFile(path.join(dst, "tests/desk.test.mjs"), tests);
  console.log(`Generated ${key} at ${dst}`);
}

const key = process.argv[2];
if (!TRADES[key]) {
  console.error("Usage: gen-contractor.mjs <site key>");
  process.exit(1);
}
await generate(key);
