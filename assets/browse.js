/* Browse page: open postings with a role switch, filters for employer,
   location and days open, a title search, a sort by first-seen date, an apply
   link on every posting, and a shortlist star saved in this browser. */

(async () => {
  const { esc, fmt, fmtDay, daysBetween, Shortlist, starButton, wireStars, safeUrl, areaById, areaOptions,
          isStub, Prefs, stageSelect, wireStages } = JW;
  const PAGE = 100;

  const tbody = document.getElementById("results");
  const countEl = document.getElementById("count");
  const moreBtn = document.getElementById("more");

  let data;
  try {
    data = await JW.load();
  } catch (err) {
    JW.showError(document.querySelector("#main .wrap"), err);
    return;
  }
  const { status, rows, latest } = data;
  JW.setUpdated(status);
  JW.showOffline(status);

  for (const r of rows) r.daysOpen = daysBetween(r.first_seen, r.isOpen ? latest : r.removed_date);
  const open = rows.filter((r) => r.isOpen && !isStub(r));
  const stubCount = rows.filter((r) => r.isOpen && isStub(r)).length;
  if (stubCount) document.getElementById("saved-note").textContent =
    `Your filters are saved in this browser. ${fmt(stubCount)} postings with no title on their board are hidden.`;
  const byId = new Map(rows.map((r) => [r.posting_id, r]));

  // ---------------------------------------------------------------- filter controls
  // Filters are remembered between visits; the area is shared with the Today page.
  const DEFAULTS = { scope: "role", q: "", employer: "", location: "", days: "", sort: "new", starred: false };
  const state = { ...DEFAULTS, ...Prefs.get("browse", {}), area: Prefs.get("area", "us"), limit: PAGE };
  const save = () => {
    const { limit, area, ...rest } = state;
    Prefs.set("browse", rest);
    Prefs.set("area", area);
  };
  document.getElementById("area").innerHTML = areaOptions(state.area);

  const employers = new Map();
  for (const r of open) employers.set(r.employer, (employers.get(r.employer) || 0) + 1);
  document.getElementById("employer").insertAdjacentHTML("beforeend",
    [...employers.keys()].sort().map((e) => `<option value="${esc(e)}">${esc(e)} (${fmt(employers.get(e))})</option>`).join(""));

  const locCounts = new Map();
  for (const r of open) if (r.location) locCounts.set(r.location, (locCounts.get(r.location) || 0) + 1);
  document.getElementById("location-list").innerHTML = [...locCounts.entries()]
    .sort((a, b) => b[1] - a[1]).slice(0, 400)
    .map(([l]) => `<option value="${esc(l)}"></option>`).join("");


  const $ = (id) => document.getElementById(id);
  const scopeBtns = document.querySelectorAll("[data-scope]");

  function syncControls() {
    scopeBtns.forEach((b) => b.setAttribute("aria-pressed", b.dataset.scope === state.scope));
    $("area").value = state.area; $("q").value = state.q; $("employer").value = state.employer; $("location").value = state.location;
    $("days").value = state.days; $("sort").value = state.sort; $("starred").checked = state.starred;
  }

  const update = (patch) => { Object.assign(state, patch, { limit: PAGE }); save(); syncControls(); render(); };

  scopeBtns.forEach((b) => b.addEventListener("click", () => update({ scope: b.dataset.scope })));
  $("q").addEventListener("input", (e) => update({ q: e.target.value }));
  $("employer").addEventListener("change", (e) => update({ employer: e.target.value }));
  $("location").addEventListener("input", (e) => update({ location: e.target.value }));
  $("days").addEventListener("change", (e) => update({ days: e.target.value }));
  $("sort").addEventListener("change", (e) => update({ sort: e.target.value }));
  $("starred").addEventListener("change", (e) => update({ starred: e.target.checked }));
  $("area").addEventListener("change", (e) => update({ area: e.target.value }));
  $("clear").addEventListener("click", () => update({ ...DEFAULTS, area: "us" }));
  moreBtn.addEventListener("click", () => { state.limit += PAGE; render(); });
  wireStars(tbody);
  wireStages(tbody);

  // ---------------------------------------------------------------- filtering
  function matches(r, st) {
    // "Starred only" shows every starred posting, whatever the role and area settings.
    if (!state.starred && state.scope === "role" && !r.inRole) return false;
    if (state.starred && !st.has(r.posting_id)) return false;
    if (state.employer && r.employer !== state.employer) return false;
    if (state.location && !r.location.toLowerCase().includes(state.location.trim().toLowerCase())) return false;
    if (!state.starred && !areaById(state.area).test(r.location)) return false;
    if (state.days !== "") {
      if (state.days === "15+") { if (r.daysOpen <= 14) return false; }
      else if (r.daysOpen > +state.days) return false;
    }
    if (state.q) {
      const t = r.title.toLowerCase();
      for (const word of state.q.toLowerCase().split(/\s+/)) if (word && !t.includes(word)) return false;
    }
    return true;
  }

  function daysLabel(r) {
    if (!r.isOpen) return "";
    if (r.firstRun) return `${r.daysOpen}+`;   // already open when watching began
    return String(r.daysOpen);
  }

  function rowHtml(r, st) {
    const role = state.scope === "all" && r.inRole ? ' <span class="role-tag">My role</span>' : "";
    const gone = r.isOpen ? "" : `<span class="gone-tag">Removed ${esc(fmtDay(r.removed_date))}</span>`;
    const seen = r.firstRun
      ? `${esc(fmtDay(r.first_seen))} <span class="older">(already open)</span>`
      : esc(fmtDay(r.first_seen));
    return `<tr>
      <td class="star-cell">${starButton(r, st.has(r.posting_id))}</td>
      <td class="posting"><a class="post-title" href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener">${esc(r.title || "Title not listed")}</a>${gone}
        <div class="post-meta"><span class="emp">${esc(r.employer)}</span>${role}</div>
        ${state.starred ? stageSelect(r) : ""}</td>
      <td class="loc">${esc(r.location || "Not listed")}</td>
      <td class="seen">${seen}</td>
      <td class="num days-cell">${daysLabel(r)}</td>
      <td class="apply-cell">${r.isOpen ? `<a class="apply" href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener" aria-label="Apply: ${esc(r.title)} at ${esc(r.employer)}">Apply</a>` : ""}</td>
    </tr>`;
  }

  function render() {
    const st = Shortlist.all();
    // The starred view also keeps starred postings that have since come down.
    const pool = state.starred ? [...st].map((id) => byId.get(id)).filter(Boolean) : open;
    const list = pool.filter((r) => matches(r, st));
    const dir = state.sort === "old" ? 1 : -1;
    list.sort((a, b) => dir * a.first_seen.localeCompare(b.first_seen) ||
      (b.inRole - a.inRole) || a.employer.localeCompare(b.employer) || a.title.localeCompare(b.title));

    const what = state.starred ? "starred posting" : state.scope === "role" ? "open posting in my role" : "open posting";
    const whats = state.starred ? "starred postings" : state.scope === "role" ? "open postings in my role" : "open postings";
    const where = state.area === "any" || state.starred ? "" : ` in ${areaById(state.area).name}`;
    countEl.innerHTML = `${fmt(list.length)} ${list.length === 1 ? what : whats}${esc(where)}` +
      (list.length > state.limit ? `<small>showing the first ${fmt(state.limit)}</small>` : "");

    if (!list.length) {
      const hint = state.starred
        ? "Nothing starred yet. Tap the star next to a posting to add it to your shortlist."
        : "No postings match these filters. Try another area, switch to All postings, or reset the filters.";
      tbody.innerHTML = `<tr><td colspan="6" class="empty">${hint}</td></tr>`;
      moreBtn.hidden = true;
      return;
    }
    tbody.innerHTML = list.slice(0, state.limit).map((r) => rowHtml(r, st)).join("");
    moreBtn.hidden = list.length <= state.limit;
    moreBtn.textContent = `Show ${fmt(Math.min(PAGE, list.length - state.limit))} more`;
  }

  syncControls();
  render();
})();
