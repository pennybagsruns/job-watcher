/* Job Watcher: shared code for all three pages.
   Loads data/status.json and data/history.csv, parses the CSV, and provides
   date helpers, the shortlist (stored in this browser), and app install. */

const JW = (() => {
  const REPO_URL = "https://github.com/pennybagsruns/job-watcher";

  // ------------------------------------------------------------------ data
  let servedOffline = false;
  async function fetchText(url) {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    if (res.headers.get("X-Job-Watcher-Offline")) servedOffline = true;
    return res.text();
  }

  /** RFC 4180 CSV -> array of objects keyed by the header row. */
  function parseCSV(text) {
    const rows = [];
    let row = [], field = "", inQuotes = false;
    for (let i = 0, n = text.length; i < n; i++) {
      const c = text[i];
      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else field += c;
      } else if (c === '"') inQuotes = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field); rows.push(row); row = []; field = "";
      } else field += c;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    const head = rows.shift() || [];
    const out = [];
    for (const r of rows) {
      if (r.length === 1 && r[0] === "") continue;
      const o = {};
      for (let j = 0; j < head.length; j++) o[head[j]] = r[j] ?? "";
      out.push(o);
    }
    return out;
  }

  /** Load both data files. Rows get a few derived fields for convenience. */
  async function load() {
    const [statusText, csvText] = await Promise.all([
      fetchText("data/status.json"), fetchText("data/history.csv")]);
    const status = JSON.parse(statusText);
    const rows = parseCSV(csvText);
    let latest = "";
    for (const r of rows) {
      r.inRole = r.in_role === "true";
      r.firstRun = r.first_run === "true";
      r.isOpen = r.status === "open";
      if (r.last_seen > latest) latest = r.last_seen;
      if (r.removed_date > latest) latest = r.removed_date;
    }
    return { status, rows, latest };
  }

  // ------------------------------------------------------------------ dates (UTC YYYY-MM-DD)
  const DAY_MS = 86400000;
  const dayNum = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / DAY_MS;
  const fromNum = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10);
  const daysBetween = (a, b) => dayNum(b) - dayNum(a);

  function dayRange(first, last) {
    const out = [];
    for (let n = dayNum(first); n <= dayNum(last); n++) out.push(fromNum(n));
    return out;
  }

  const fmtDay = (s, opts = { month: "short", day: "numeric" }) =>
    new Date(dayNum(s) * DAY_MS).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });

  const fmtLongDay = (s) => fmtDay(s, { weekday: "long", month: "long", day: "numeric", year: "numeric" });

  function fmtRunTime(iso) {
    const d = new Date(iso);
    return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric",
                                        minute: "2-digit", timeZoneName: "short" });
  }

  function ago(iso) {
    const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins} min ago`;
    const h = Math.round(mins / 60);
    if (h < 36) return `${h} hour${h === 1 ? "" : "s"} ago`;
    const d = Math.round(h / 24);
    return `${d} days ago`;
  }

  // ------------------------------------------------------------------ formatting
  const nf = new Intl.NumberFormat("en-US");
  const fmt = (n) => nf.format(n);
  const plural = (n, one, many = one + "s") => `${fmt(n)} ${n === 1 ? one : many}`;

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "#");

  // ------------------------------------------------------------------ metros I'm targeting
  const METROS = [
    { id: "dfw", name: "Dallas–Fort Worth",
      test: (l) => /\b(tx|texas)\b/i.test(l) &&
        /\b(dallas|plano|irving|frisco|fort worth|richardson|addison|westlake|coppell|las colinas|southlake|grapevine|arlington|carrollton|lewisville|mckinney|allen)\b/i.test(l) },
    { id: "nwa", name: "Northwest Arkansas",
      test: (l) => /\b(ar|arkansas)\b/i.test(l) &&
        /\b(bentonville|rogers|springdale|fayetteville|lowell|siloam springs|bella vista|cave springs)\b/i.test(l) },
  ];

  const isMultiLocation = (l) => /^\d+ Locations$/i.test(l || "");

  // US vs. abroad, from the location text each board writes.
  const STATES = "Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|District of Columbia|Puerto Rico";
  const ABBR = "AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC|PR";
  const ABROAD = /\b(india|united kingdom|uk|eng|ireland|philippines|korea|canada|mexico|china|japan|singapore|hong kong|australia|germany|france|poland|hungary|netherlands|luxembourg|switzerland|united arab emirates|dubai|brazil|argentina|costa rica|scotland|england|israel|spain|italy|taiwan|malaysia|bangalore|bengaluru|mumbai|hyderabad|chennai|pune|gurugram|gurgaon|noida|manila|taguig|toronto|montreal|mississauga|glasgow)\b|^\((can|mex|chl|cri|ind|gbr|chn)\)/i;
  const US_WORDS = new RegExp(`united states|\\busa?\\b|\\b(${STATES})\\b`, "i");
  const US_ABBR = new RegExp(`(^|[\\s,(])(${ABBR})([\\s,)]|$)`);
  const isUS = (l) => !!l && !ABROAD.test(l) && (US_WORDS.test(l) || US_ABBR.test(l));

  /** Areas for the location switch. Postings listed under "2 Locations" etc. can't be
      placed, so the United States view keeps them rather than hide possible US jobs. */
  const AREAS = [
    { id: "any", name: "Anywhere", test: () => true },
    { id: "us", name: "United States", test: (l) => isUS(l) || isMultiLocation(l) },
    { id: "mine", name: "Dallas–Fort Worth + NW Arkansas", test: (l) => METROS.some((m) => m.test(l)) },
    { id: "dfw", name: "Dallas–Fort Worth", test: (l) => METROS[0].test(l) },
    { id: "nwa", name: "Northwest Arkansas", test: (l) => METROS[1].test(l) },
  ];
  const areaById = (id) => AREAS.find((a) => a.id === id) || AREAS[0];
  const areaOptions = (selected) => AREAS.map((a) =>
    `<option value="${a.id}"${a.id === selected ? " selected" : ""}>${esc(a.name)}</option>`).join("");

  /** Some Workday boards return bare entries with an id and no title; lists show them last. */
  const isStub = (r) => !(r.title || "").trim();
  const titleOf = (r) => (isStub(r) ? `Title not listed (posting ${r.source_id})` : r.title);

  // ------------------------------------------------------------------ saved preferences (this browser)
  const Prefs = {
    get(key, fallback) {
      try { const v = localStorage.getItem(`jw-${key}`); return v == null ? fallback : JSON.parse(v); }
      catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(`jw-${key}`, JSON.stringify(value)); } catch { /* storage off */ }
    },
  };

  // Where each starred job stands in my search.
  const STAGES = ["Saved", "Applied", "Interviewing", "Offer", "Not for me"];
  const Stage = {
    get(id) { return Prefs.get("stages", {})[id] || "Saved"; },
    set(id, stage) { const all = Prefs.get("stages", {}); all[id] = stage; Prefs.set("stages", all); },
  };
  const stageSelect = (row) => `<select class="stage" data-id="${esc(row.posting_id)}" aria-label="Status for ${esc(row.title)}">${
    STAGES.map((s) => `<option${s === Stage.get(row.posting_id) ? " selected" : ""}>${s}</option>`).join("")}</select>`;
  /** Save the status whenever a stage menu inside `container` changes. */
  function wireStages(container) {
    container.addEventListener("change", (e) => {
      if (e.target.matches("select.stage")) Stage.set(e.target.dataset.id, e.target.value);
    });
  }

  // ------------------------------------------------------------------ shortlist (this browser only)
  const STAR_KEY = "jw-shortlist";
  const Shortlist = {
    all() {
      try { return new Set(JSON.parse(localStorage.getItem(STAR_KEY) || "[]")); }
      catch { return new Set(); }
    },
    has(id) { return this.all().has(id); },
    toggle(id) {
      const s = this.all();
      if (s.has(id)) s.delete(id); else s.add(id);
      try { localStorage.setItem(STAR_KEY, JSON.stringify([...s])); } catch { /* storage off */ }
      return s.has(id);
    },
  };

  const STAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.83 5.74 6.33.92-4.58 4.47 1.08 6.3L12 17.27l-5.66 2.98 1.08-6.3-4.58-4.47 6.33-.92z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';

  function starButton(row, starred) {
    const label = `${starred ? "Remove from" : "Add to"} shortlist: ${row.title}`;
    return `<button type="button" class="star" data-id="${esc(row.posting_id)}" aria-pressed="${starred}" aria-label="${esc(label)}" title="${starred ? "Starred" : "Star to shortlist"}">${STAR_SVG}</button>`;
  }

  /** One click handler per container for every star inside it. */
  function wireStars(container, onChange) {
    container.addEventListener("click", (e) => {
      const btn = e.target.closest(".star");
      if (!btn) return;
      const on = Shortlist.toggle(btn.dataset.id);
      document.querySelectorAll(`.star[data-id="${CSS.escape(btn.dataset.id)}"]`).forEach((b) => {
        b.setAttribute("aria-pressed", on);
        b.title = on ? "Starred" : "Star to shortlist";
        b.setAttribute("aria-label", b.getAttribute("aria-label").replace(/^(Add to|Remove from)/, on ? "Remove from" : "Add to"));
      });
      if (onChange) onChange(btn.dataset.id, on);
    });
  }

  // ------------------------------------------------------------------ page chrome
  function setUpdated(status) {
    const el = document.getElementById("nav-updated");
    if (el && status?.run_time) {
      el.textContent = `Updated ${ago(status.run_time)}`;
      el.title = `Last run ${fmtRunTime(status.run_time)}`;
    }
  }

  function showOffline(status) {
    if (navigator.onLine && !servedOffline) return;
    const bar = document.createElement("div");
    bar.className = "offline-note";
    const when = status?.run_time ? ` from the run on ${fmtRunTime(status.run_time)}` : "";
    bar.innerHTML = `<div class="wrap">You're offline. Showing the data saved${esc(when)}.</div>`;
    document.querySelector(".topbar")?.after(bar);
  }

  function showError(container, err) {
    container.innerHTML = `<div class="error-box"><strong>The data didn't load.</strong>
      ${esc(err.message)}. Check your connection and reload the page. If you're offline, open
      the site once while online so it can save a copy.</div>`;
  }

  // Service worker (offline + install) and the install button.
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }
  let deferredPrompt = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    const btn = document.getElementById("install-btn");
    if (!btn) return;
    btn.hidden = false;
    btn.onclick = async () => {
      btn.hidden = true;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice.catch(() => {});
      deferredPrompt = null;
    };
  });
  window.addEventListener("appinstalled", () => {
    const btn = document.getElementById("install-btn");
    if (btn) btn.hidden = true;
  });

  return { REPO_URL, load, parseCSV, dayNum, fromNum, daysBetween, dayRange, fmtDay, fmtLongDay,
           fmtRunTime, ago, fmt, plural, esc, safeUrl, METROS, isMultiLocation, isUS, AREAS, areaById,
           areaOptions, isStub, titleOf, Prefs, STAGES, Stage, stageSelect, wireStages, Shortlist,
           starButton, wireStars, setUpdated, showOffline, showError };
})();
