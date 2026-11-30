/* Market page: six findings computed in the browser from data/history.csv.
   Definitions follow the project brief exactly:
   1 new per day        first_seen == day, first_run false (all, and in my role)
   2 removed per day    status removed and removed_date == day
   3 open per employer  status open, as of the last run
   4 days open          removed, not first_run: removed_date - first_seen; median
   5 removed in 7 days  not first_run, first seen >= 7 days before the last run:
                        share with removed_date - first_seen <= 7
   6 top locations      status open, grouped by location                        */

(async () => {
  const { esc, fmt, plural, fmtDay, dayRange, daysBetween, dayNum, fromNum, METROS, isMultiLocation } = JW;
  const report = document.getElementById("report");

  let data;
  try {
    data = await JW.load();
  } catch (err) {
    JW.showError(report, err);
    return;
  }
  const { status, rows, latest } = data;
  JW.setUpdated(status);
  JW.showOffline(status);

  const first = rows.reduce((m, r) => (r.first_seen < m ? r.first_seen : m), latest);
  const days = dayRange(first, latest);
  const count = (pred) => { let n = 0; for (const r of rows) if (pred(r)) n++; return n; };
  const pct = (x, digits = 0) => `${(x * 100).toFixed(digits)}%`;
  const median = (vals) => {
    if (!vals.length) return null;
    const s = [...vals].sort((a, b) => a - b);
    const mid = s.length >> 1;
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  };
  const avg = (vals) => (vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0);

  document.getElementById("market-intro").textContent =
    `Built from ${fmt(rows.length)} postings seen on ${plural(status.days_with_success, "day")} with a successful run, ` +
    `${fmtDay(first)} to ${fmtDay(latest)}. Every number below is computed in your browser from history.csv, ` +
    `so the report changes as the history grows.`;

  // ---------------------------------------------------------------- per-day counts
  const perDay = new Map(days.map((d) => [d, { newAll: 0, newRole: 0, removed: 0 }]));
  for (const r of rows) {
    if (!r.firstRun) {
      const p = perDay.get(r.first_seen);
      if (p) { p.newAll++; if (r.inRole) p.newRole++; }
    }
    if (r.status === "removed") {
      const p = perDay.get(r.removed_date);
      if (p) p.removed++;
    }
  }
  // A day after the first with no new and no removed postings at all means no run reached it.
  const noRun = new Set(days.filter((d) => d !== first && !perDay.get(d).newAll && !perDay.get(d).removed));
  const activeDays = days.filter((d) => d !== first && !noRun.has(d));
  const noRunNote = noRun.size
    ? ` No run was recorded on ${[...noRun].map((d) => fmtDay(d)).join(", ")}; ${noRun.size === 1 ? "that day is" : "those days are"} hatched and left out of the averages.`
    : "";

  // ---------------------------------------------------------------- section builder
  function section(id, heading, paragraphs, tableHead, tableRows) {
    const sec = document.createElement("section");
    sec.className = "finding";
    sec.setAttribute("aria-labelledby", `${id}-h`);
    const table = tableRows ? `<details class="numbers"><summary>Show the numbers</summary><div class="scroll"><table>
        <thead><tr>${tableHead.map((h, i) => `<th${i ? ' class="r"' : ""}>${esc(h)}</th>`).join("")}</tr></thead>
        <tbody>${tableRows.map((r) => `<tr>${r.map((c, i) => `<td${i ? ' class="r"' : ""}>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody>
      </table></div></details>` : "";
    sec.innerHTML = `<div class="lede"><h2 id="${id}-h">${esc(heading)}</h2>${paragraphs.map((p) => `<p>${p}</p>`).join("")}</div>
      <div class="figure"><div class="viz"></div>${table}</div>`;
    report.appendChild(sec);
    return sec.querySelector(".viz");
  }

  const dayTip = (d, n, what) =>
    `<b>${esc(fmtDay(d, { weekday: "short", month: "short", day: "numeric" }))}</b><br>` +
    (noRun.has(d) ? "No run recorded" : d === first ? "First day: every posting was already open" : `${fmt(n)} ${what}`);

  // ---------------------------------------------------------------- 1. new postings per day
  {
    const all = activeDays.map((d) => perDay.get(d).newAll);
    const role = activeDays.map((d) => perDay.get(d).newRole);
    const totalAll = all.reduce((a, b) => a + b, 0);
    const totalRole = role.reduce((a, b) => a + b, 0);
    const peak = activeDays.reduce((p, d) => (perDay.get(d).newAll > (p ? perDay.get(p).newAll : -1) ? d : p), null);
    const heading = activeDays.length
      ? `About ${fmt(Math.round(avg(all)))} new postings a day, ${fmt(Math.round(avg(role) * 10) / 10)} of them in my role`
      : "New postings will show here after the second run";
    const viz = section("new", heading, [
      `Postings seen for the first time each day. Postings that were already open on a board's first day are left out, because their start date is unknown.`,
      activeDays.length ? `Since ${esc(fmtDay(activeDays[0]))}, the boards added <strong>${fmt(totalAll)}</strong> new postings, and <strong>${fmt(totalRole)}</strong> of them match my title rule. The busiest day was ${esc(fmtDay(peak))} with ${fmt(perDay.get(peak).newAll)}.${noRunNote}` : "",
    ], ["Day", "All postings", "My role"],
      days.map((d) => [d, noRun.has(d) ? "no run" : fmt(perDay.get(d).newAll), noRun.has(d) ? "no run" : fmt(perDay.get(d).newRole)]));
    viz.innerHTML = `<div class="pair"><div><p class="chart-title">All postings</p><div id="c-new-all"></div></div>
      <div><p class="chart-title">In my role</p><div id="c-new-role"></div></div></div>
      ${noRun.size ? '<div class="legend"><span class="key"><span class="swatch hatch"></span>No run recorded</span></div>' : ""}`;
    const series = (key, what) => days.map((d) => ({ label: fmtDay(d), value: noRun.has(d) ? null : perDay.get(d)[key],
      noData: noRun.has(d), tip: dayTip(d, perDay.get(d)[key], what) }));
    Charts.columnChart(document.getElementById("c-new-all"), series("newAll", "new postings"),
      { color: "var(--new)", ariaLabel: "New postings per day, all postings" });
    Charts.columnChart(document.getElementById("c-new-role"), series("newRole", "new postings in my role"),
      { color: "var(--new)", ariaLabel: "New postings per day in my role" });
  }

  // ---------------------------------------------------------------- 2. removed postings per day
  {
    const vals = activeDays.map((d) => perDay.get(d).removed);
    const total = count((r) => r.status === "removed");
    const peak = activeDays.reduce((p, d) => (perDay.get(d).removed > (p ? perDay.get(p).removed : -1) ? d : p), null);
    const heading = activeDays.length
      ? `About ${fmt(Math.round(avg(vals)))} postings come down a day`
      : "Removals will show here after the second run";
    const viz = section("removed", heading, [
      `Postings marked removed on each day: its board answered that day and no longer listed them. A posting that comes back is open again and drops out of this count.`,
      activeDays.length ? `<strong>${fmt(total)}</strong> postings are currently marked removed. The most came down on ${esc(fmtDay(peak))}: ${fmt(perDay.get(peak).removed)}.${noRunNote}` : "",
    ], ["Day", "Removed"], days.map((d) => [d, noRun.has(d) ? "no run" : fmt(perDay.get(d).removed)]));
    viz.innerHTML = `<div id="c-removed"></div>${noRun.size ? '<div class="legend"><span class="key"><span class="swatch hatch"></span>No run recorded</span></div>' : ""}`;
    Charts.columnChart(document.getElementById("c-removed"),
      days.map((d) => ({ label: fmtDay(d), value: noRun.has(d) ? null : perDay.get(d).removed, noData: noRun.has(d),
        tip: dayTip(d, perDay.get(d).removed, "removed") })),
      { color: "var(--gone)", ariaLabel: "Removed postings per day", height: 240 });
  }

  // ---------------------------------------------------------------- 3. open postings per employer
  {
    const byEmp = new Map(), roleByEmp = new Map();
    for (const r of rows) if (r.isOpen) {
      byEmp.set(r.employer, (byEmp.get(r.employer) || 0) + 1);
      if (r.inRole) roleByEmp.set(r.employer, (roleByEmp.get(r.employer) || 0) + 1);
    }
    const ranked = [...byEmp.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const totalOpen = ranked.reduce((a, [, n]) => a + n, 0);
    const top3 = ranked.slice(0, 3).reduce((a, [, n]) => a + n, 0);
    const roleTop = [...roleByEmp.entries()].sort((a, b) => b[1] - a[1])[0];
    const viz = section("employers", ranked.length ? `${ranked[0][0]} has the most open postings, ${fmt(ranked[0][1])}` : "No open postings",
      [ranked.length ? `As of ${esc(fmtDay(latest))}, ${fmt(totalOpen)} postings are open across ${ranked.length} employers. The three largest boards hold <strong>${pct(top3 / totalOpen)}</strong> of them.` : "",
       roleTop ? `In my role, <strong>${esc(roleTop[0])}</strong> leads with ${fmt(roleTop[1])} open.` : ""],
      ["Employer", "Open", "In my role"], ranked.map(([e, n]) => [e, fmt(n), fmt(roleByEmp.get(e) || 0)]));
    Charts.barList(viz, ranked.map(([e, n]) => ({ label: e, value: n,
      title: `${e}: ${fmt(n)} open, ${fmt(roleByEmp.get(e) || 0)} in my role` })));
  }

  // ---------------------------------------------------------------- 4. days open
  {
    const vals = rows.filter((r) => r.status === "removed" && !r.firstRun)
      .map((r) => daysBetween(r.first_seen, r.removed_date));
    const med = median(vals);
    const maxD = vals.length ? Math.max(...vals) : 0;
    const bins = Array.from({ length: maxD }, (_, i) => ({ d: i + 1, n: 0 }));
    for (const v of vals) if (v >= 1) bins[v - 1].n++;
    const within = (k) => vals.filter((v) => v <= k).length;
    const viz = section("days-open", med == null ? "No new posting has come down yet"
      : `Removed postings stayed up a median of ${fmt(med)} day${med === 1 ? "" : "s"}`,
      [`For postings that were first seen after watching began and have since come down: the removed date minus the first-seen date. Postings that were already open on day one are left out, because their start is unknown.`,
       vals.length ? `That covers <strong>${fmt(vals.length)}</strong> postings; ${pct(within(med) / vals.length)} came down within ${fmt(med)} day${med === 1 ? "" : "s"}. The history is only ${plural(days.length, "day")} long, so long-running postings can't show up here yet and the median will likely rise.` : ""],
      ["Days open", "Postings"], bins.map((b) => [String(b.d), fmt(b.n)]));
    viz.innerHTML = '<div id="c-days"></div><p class="legend">Days between first seen and removed</p>';
    if (bins.length) Charts.columnChart(document.getElementById("c-days"),
      bins.map((b) => ({ label: String(b.d), value: b.n,
        tip: `<b>${b.d} day${b.d === 1 ? "" : "s"}</b><br>${fmt(b.n)} postings${med != null && b.d === Math.ceil(med) ? " (median)" : ""}` })),
      { color: "var(--bar)", ariaLabel: "Days open for removed postings" });
  }

  // ---------------------------------------------------------------- 5. share removed within seven days
  {
    const cutoff = fromNum(dayNum(latest) - 7);   // first seen on or before this date
    const eligible = rows.filter((r) => !r.firstRun && r.first_seen <= cutoff);
    const isQuick = (r) => r.status === "removed" && daysBetween(r.first_seen, r.removed_date) <= 7;
    const hits = eligible.filter(isQuick).length;
    const share = eligible.length ? hits / eligible.length : null;
    const cohorts = new Map();
    for (const r of eligible) {
      const c = cohorts.get(r.first_seen) || { n: 0, quick: 0 };
      c.n++; if (isQuick(r)) c.quick++;
      cohorts.set(r.first_seen, c);
    }
    const cDays = [...cohorts.keys()].sort();
    const viz = section("week", share == null
      ? "Too early for the seven-day share"
      : `${pct(share)} of new postings came down within a week`,
      [`Among postings first seen at least seven days before the last run (on or before ${esc(fmtDay(cutoff))}), the share whose removed date is at most seven days after their first-seen date. Postings already open on day one are left out.`,
       share == null ? `This needs postings first seen at least a week before the last run. It fills in after the watcher has run for eight days.`
         : `<strong>${fmt(hits)}</strong> of ${fmt(eligible.length)} qualifying postings. Each bar below is the share for the postings first seen that day.`],
      ["First seen", "Postings", "Down in 7 days", "Share"],
      cDays.map((d) => { const c = cohorts.get(d); return [d, fmt(c.n), fmt(c.quick), pct(c.quick / c.n, 1)]; }));
    viz.innerHTML = '<div id="c-week"></div>';
    if (cDays.length) Charts.columnChart(document.getElementById("c-week"),
      cDays.map((d) => { const c = cohorts.get(d); return { label: fmtDay(d), value: c.quick / c.n,
        tip: `<b>First seen ${esc(fmtDay(d))}</b><br>${fmt(c.quick)} of ${fmt(c.n)} down within 7 days (${pct(c.quick / c.n)})` }; }),
      { color: "var(--gone)", max: 1, format: (v) => pct(v), axisFormat: (v) => pct(v), ariaLabel: "Share removed within seven days, by first-seen day" });
  }

  // ---------------------------------------------------------------- 6. top locations among open postings
  {
    const byLoc = new Map();
    let multi = 0, blank = 0;
    for (const r of rows) if (r.isOpen) {
      if (!r.location) { blank++; continue; }
      if (isMultiLocation(r.location)) { multi++; continue; }
      byLoc.set(r.location, (byLoc.get(r.location) || 0) + 1);
    }
    const ranked = [...byLoc.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 15);
    const metro = METROS.map((m) => ({ ...m,
      n: count((r) => r.isOpen && m.test(r.location)),
      role: count((r) => r.isOpen && r.inRole && m.test(r.location)) }));
    const viz = section("locations", ranked.length ? `${ranked[0][0]} lists the most open postings, ${fmt(ranked[0][1])}` : "No locations yet",
      [`The 15 most common locations among open postings, as each board writes them. Some boards list one posting under several places (shown as "2 Locations" and so on); those <strong>${fmt(multi)}</strong> postings${blank ? `, and ${fmt(blank)} with no location,` : ""} are left out of the ranking.`,
       `In my target markets: ${metro.map((m) => `<strong>${esc(m.name)}</strong> has ${fmt(m.n)} open (${fmt(m.role)} in my role)`).join(", and ")}.`],
      ["Location", "Open"], ranked.map(([l, n]) => [l, fmt(n)]));
    Charts.barList(viz, ranked.map(([l, n]) => ({ label: l, value: n,
      highlight: METROS.some((m) => m.test(l)) })));
    viz.insertAdjacentHTML("beforeend", '<p class="legend">Bold: in Dallas–Fort Worth or Northwest Arkansas</p>');
  }
})();
