/* Today page: time of the last run, the four counts from status.json, my
   shortlist, the new and removed postings of the latest run, and the status
   of every source. */

(async () => {
  const { esc, fmt, plural, fmtDay, fmtLongDay, fmtRunTime, ago, Shortlist, starButton, wireStars,
          safeUrl, Prefs, areaById, areaOptions, isStub, STAGES, Stage, stageSelect, wireStages } = JW;
  const SHOW_FIRST = 20;

  let data;
  try {
    data = await JW.load();
  } catch (err) {
    JW.showError(document.querySelector("#main .wrap"), err);
    return;
  }
  const { status, rows, latest } = data;
  const byId = new Map(rows.map((r) => [r.posting_id, r]));
  JW.setUpdated(status);
  JW.showOffline(status);

  // ---------------------------------------------------------------- head (counts straight from status.json)
  document.getElementById("dateline").textContent =
    `${fmtLongDay(latest)}. Last run ${fmtRunTime(status.run_time)} (${ago(status.run_time)}).`;

  const values = [fmt(status.days_with_success), fmt(status.open),
                  `+${fmt(status.new_today)}`, `−${fmt(status.removed_today)}`];
  document.querySelectorAll("#board dd").forEach((dd, i) => { dd.textContent = values[i]; });

  const isNew = (r) => r.first_seen === latest && !r.firstRun;
  const isGone = (r) => r.status === "removed" && r.removed_date === latest;
  const order = (a, b) => (b.inRole - a.inRole) || a.employer.localeCompare(b.employer) || a.title.localeCompare(b.title);
  const allNew = rows.filter(isNew).sort(order);
  const allGone = rows.filter(isGone).sort(order);

  const roleOpen = rows.filter((r) => r.isOpen && r.inRole).length;
  document.getElementById("board-note").textContent =
    `In my role: ${plural(allNew.filter((r) => r.inRole).length, "new posting")} and ` +
    `${plural(allGone.filter((r) => r.inRole).length, "removal")} today, ${plural(roleOpen, "posting")} open in all.`;

  // ---------------------------------------------------------------- shortlist
  const shortEl = document.getElementById("short-list");

  function renderShortlist() {
    const starred = [...Shortlist.all()].map((id) => byId.get(id)).filter(Boolean);
    document.getElementById("short-count").textContent = starred.length ? fmt(starred.length) : "";
    if (!starred.length) {
      shortEl.innerHTML = '<p class="hint-empty">Star a posting below or on the Browse page to track it here. You can mark each one Applied, Interviewing and so on.</p>';
      return;
    }
    const rank = (r) => STAGES.indexOf(Stage.get(r.posting_id));
    starred.sort((a, b) => (a.isOpen - b.isOpen) || rank(a) - rank(b) || b.first_seen.localeCompare(a.first_seen));
    shortEl.innerHTML = `<ul class="posts">${starred.map((r) => {
      const state = r.isOpen
        ? `<span class="open-tag">Still open, first seen ${esc(fmtDay(r.first_seen))}</span>`
        : `<span class="down-tag">Taken down ${esc(fmtDay(r.removed_date))}</span>`;
      return `<li class="post">${starButton(r, true)}
        <div><a class="post-title" href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener">${esc(r.title || "Title not listed")}</a>
        <div class="post-meta"><span class="emp">${esc(r.employer)}</span>${r.location ? `<span>${esc(r.location)}</span>` : ""}${state}</div></div>
        ${stageSelect(r)}</li>`;
    }).join("")}</ul>`;
  }
  wireStars(shortEl, renderShortlist);
  wireStages(shortEl);
  renderShortlist();

  // ---------------------------------------------------------------- new and removed lists, by area
  function item(r, starred) {
    const loc = r.location ? `<span class="loc">${esc(r.location)}</span>` : "";
    const tag = r.inRole ? '<span class="role-tag">My role</span>' : "<span></span>";
    return `<li class="post">${starButton(r, starred.has(r.posting_id))}
      <div><a class="post-title" href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener">${esc(r.title)}</a>
      <div class="post-meta"><span class="emp">${esc(r.employer)}</span>${loc}</div></div>${tag}</li>`;
  }

  function renderList(el, list, countEl, emptyText) {
    countEl.textContent = fmt(list.length);
    if (!list.length) {
      el.innerHTML = `<p class="empty">${emptyText}</p>`;
      return;
    }
    const role = list.filter((r) => r.inRole);
    const other = list.filter((r) => !r.inRole);
    let shown = SHOW_FIRST;

    const draw = () => {
      const st = Shortlist.all();
      const li = (r) => item(r, st);
      let html = "";
      let budget = shown;
      if (role.length) {
        const part = role.slice(0, budget);
        html += `<p class="sub-head">My role (${fmt(role.length)})</p><ul class="posts">${part.map(li).join("")}</ul>`;
        budget -= part.length;
      }
      if (other.length && budget > 0) {
        const part = other.slice(0, budget);
        html += `<p class="sub-head">Other postings (${fmt(other.length)})</p><ul class="posts">${part.map(li).join("")}</ul>`;
      }
      if (list.length > shown) html += `<button type="button" class="more-btn">Show all ${fmt(list.length)}</button>`;
      el.innerHTML = html;
      el.querySelector(".more-btn")?.addEventListener("click", () => { shown = list.length; draw(); });
    };
    draw();
  }

  const newEl = document.getElementById("new-list");
  const goneEl = document.getElementById("gone-list");
  wireStars(newEl, renderShortlist);
  wireStars(goneEl, renderShortlist);

  const areaSel = document.getElementById("today-area");
  let area = Prefs.get("area", "us");
  areaSel.innerHTML = areaOptions(area);

  function renderLists() {
    const a = areaById(area);
    const keep = (r) => !isStub(r) && a.test(r.location);
    const n = allNew.filter(keep), g = allGone.filter(keep);
    const where = area === "any" ? "anywhere" : `in ${a.name}`;
    renderList(newEl, n, document.getElementById("new-count"), `No new postings ${where} in the latest run.`);
    renderList(goneEl, g, document.getElementById("gone-count"), `No postings came down ${where} in the latest run.`);
    const stubs = allNew.filter(isStub).length + allGone.filter(isStub).length;
    document.getElementById("area-note").textContent = area === "any"
      ? (stubs ? `${fmt(stubs)} without a title are hidden.` : "")
      : `${fmt(allNew.length)} new and ${fmt(allGone.length)} removed everywhere.`;
  }
  areaSel.addEventListener("change", () => { area = areaSel.value; Prefs.set("area", area); renderLists(); });
  renderLists();

  // ---------------------------------------------------------------- sources
  const OK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const FAIL = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  const sources = status.sources || [];
  const failed = sources.filter((s) => !s.ok);
  document.getElementById("src-summary").textContent = failed.length
    ? `${failed.length} of ${sources.length} boards failed in the latest run: ${failed.map((s) => s.name).join(", ")}. Their postings stay open until a run reaches them again.`
    : `All ${sources.length} boards answered in the latest run.`;
  document.getElementById("source-grid").innerHTML = sources.map((s) => `
    <li><span class="name">${esc(s.name)}</span><span class="n">${s.ok ? fmt(s.count) : ""}</span>
      <span class="state ${s.ok ? "ok" : "fail"}">${s.ok ? OK + "OK" : FAIL + "Failed"}</span></li>`).join("");
})();
