// content.js - LinkedIn Job Crawler v2.3 (Hỗ trợ section/display:contents trong leftPane & in cây leftPane khi Debug)
(() => {
  if (window.__linkedinJobCrawlerInitialized) return;
  window.__linkedinJobCrawlerInitialized = true;

  const STORAGE_KEY = "linkedin_jobs";
  let jobs = [];
  let jobSet = new Set();
  let isCrawling = false;
  let maxPages = 5;
  let currentPage = 1;

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function randomDelay(min = 450, max = 850) {
    return wait(min + Math.random() * (max - min));
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function cleanText(text) {
    return (text || "")
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .replace(/\s+/g, " ")
      .replace(/with verification/gi, "")
      .replace(/\s*\(verified job\)\s*/gi, "")
      .replace(/^(selected|đã chọn)[,:]?\s*/i, "")
      .trim();
  }

  function extractJobId(urlOrStr) {
    if (!urlOrStr) return "";
    const viewMatch = String(urlOrStr).match(/\/jobs\/view\/(?:[^/?]*-)?(\d+)/);
    if (viewMatch) return viewMatch[1];
    const paramMatch = String(urlOrStr).match(/currentJobId=(\d+)/);
    if (paramMatch) return paramMatch[1];
    const urnMatch = String(urlOrStr).match(/jobPosting:(\d+)/);
    if (urnMatch) return urnMatch[1];
    return "";
  }

  function extractJobIdFromElement(root) {
    if (!root) return { jobId: "", linkEl: null };
    const linkEl = root.querySelector(
      'a[href*="/jobs/view/"], a[href*="currentJobId="]',
    );
    const fromHref = extractJobId(linkEl?.getAttribute("href"));
    if (fromHref) return { jobId: fromHref, linkEl };

    const nodes = [
      root,
      ...root.querySelectorAll(
        "[data-job-id], [data-occludable-job-id], [data-entity-urn], [componentkey]",
      ),
    ];
    for (const el of nodes) {
      for (const attr of el.attributes) {
        const id = extractJobId(attr.value);
        if (id) return { jobId: id, linkEl };
        if (
          /^(data-job-id|data-occludable-job-id|componentkey)$/i.test(attr.name)
        ) {
          const numMatch = attr.value.match(/\b(\d{8,12})\b/);
          if (numMatch) return { jobId: numMatch[1], linkEl };
        }
      }
    }

    return { jobId: "", linkEl };
  }

  function normalizeJobLink(rawHref, fallbackJobId = "") {
    const id = extractJobId(rawHref) || fallbackJobId;
    if (id) return `https://www.linkedin.com/jobs/view/${id}`;
    if (!rawHref) return "";
    const cleanHref = rawHref.split("?")[0];
    return cleanHref.startsWith("http")
      ? cleanHref
      : `https://www.linkedin.com${cleanHref}`;
  }

  function updateStatus(message) {
    const statusEl = document.getElementById("jobCrawlerStatus");
    if (statusEl) statusEl.textContent = message;
  }

  function simulateUserBehavior(element, blockMode = "nearest") {
    if (!element) return;
    element.scrollIntoView({ behavior: "auto", block: blockMode });
    const rect = element.getBoundingClientRect();
    const mouseEvent = new MouseEvent("mousemove", {
      bubbles: true,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    });
    element.dispatchEvent(mouseEvent);
  }

  function isElementVisuallyHidden(el, stopAt, skipButtons = true) {
    let curr = el;
    while (curr && curr !== stopAt && curr !== document.body) {
      const tag = (curr.tagName || "").toUpperCase();
      if (tag === "SVG" || tag === "TITLE" || tag === "DESC") {
        return true;
      }
      if (skipButtons && tag === "BUTTON") {
        return true;
      }
      const cls = typeof curr.className === "string" ? curr.className : "";
      if (/visually-hidden|sr-only|a11y-text|offscreen/i.test(cls)) return true;

      const style = window.getComputedStyle(curr);
      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        parseFloat(style.opacity) === 0 ||
        parseFloat(style.fontSize) === 0 ||
        style.clip === "rect(0px, 0px, 0px, 0px)" ||
        (style.clipPath && style.clipPath !== "none")
      ) {
        return true;
      }

      const rect = curr.getBoundingClientRect();
      if (
        (rect.width <= 2 || rect.height <= 2) &&
        (style.position === "absolute" || style.overflow === "hidden")
      ) {
        return true;
      }

      curr = curr.parentElement;
    }
    return false;
  }

  function getVisibleLines(rootEl, skipButtons = true) {
    if (!rootEl) return [];
    const lines = [];
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const txt = cleanText(node.nodeValue);
      if (!txt) continue;
      if (
        !node.parentElement ||
        isElementVisuallyHidden(node.parentElement, rootEl, skipButtons)
      ) {
        continue;
      }
      if (
        lines.length > 0 &&
        lines[lines.length - 1].toLowerCase() === txt.toLowerCase()
      ) {
        continue;
      }
      lines.push(txt);
    }
    return lines;
  }

  function findScrollableContainer(el) {
    let curr = el;
    while (curr && curr !== document.body) {
      const style = window.getComputedStyle(curr);
      if (
        /(auto|scroll|overlay)/.test(style.overflowY) &&
        curr.scrollHeight > curr.clientHeight + 20
      ) {
        return curr;
      }
      curr = curr.parentElement;
    }
    return null;
  }

  function findLeftScrollPane() {
    const candidates = [...document.querySelectorAll("main *, div")].filter(
      (el) => {
        if (el.closest("#jobCrawlerContainer, header, nav, footer"))
          return false;
        const style = window.getComputedStyle(el);
        if (!/(auto|scroll|overlay)/.test(style.overflowY)) return false;
        if (el.scrollHeight <= el.clientHeight + 40) return false;
        const r = el.getBoundingClientRect();
        return (
          r.left < window.innerWidth * 0.42 &&
          r.top >= 120 &&
          r.width >= 250 &&
          r.width <= 650 &&
          r.height >= 300
        );
      },
    );

    candidates.sort(
      (a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left,
    );
    return candidates[0] || null;
  }

  function getEffectiveRect(el) {
    if (!el) return { left: 0, top: 0, width: 0, height: 0 };
    const style = window.getComputedStyle(el);
    if (style.display === "contents" && el.firstElementChild) {
      return el.firstElementChild.getBoundingClientRect();
    }
    return el.getBoundingClientRect();
  }

  function isValidCardCandidate(el, minWidth) {
    if (!el || el.tagName === "FOOTER") return false;
    if (el.closest("header, nav, footer, #jobCrawlerContainer")) return false;

    const r = getEffectiveRect(el);
    if (r.height < 55 || r.height > 480 || r.width < minWidth) return false;
    if (r.left >= window.innerWidth * 0.44) return false;

    if (el.querySelectorAll("a").length > 12) return false;

    const txt = cleanText(el.innerText);
    if (txt.length < 15) return false;
    if (
      /^(are these results helpful|see jobs where you|get job alerts|stay on top of new job|activate premium|about\s+accessibility|linkedin corporation|1\s+2|previous|next|trang)/i.test(
        txt,
      )
    ) {
      return false;
    }

    if (el.tagName !== "A" && !el.querySelector("button, a")) return false;
    const lines = (el.innerText || "")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    return lines.length >= 2;
  }

  function findNewUiCards() {
    const leftPane = findLeftScrollPane();
    const searchRoot =
      leftPane || document.querySelector("main") || document.body;
    const minCardWidth = leftPane
      ? Math.min(260, leftPane.clientWidth * 0.6)
      : 240;

    // 1. Quét tất cả thẻ chứa (kể cả section, article, custom wrapper...) bên trong leftPane
    const skipTags = new Set([
      "SVG",
      "PATH",
      "IMG",
      "SPAN",
      "P",
      "BUTTON",
      "A",
      "HR",
      "BR",
      "INPUT",
    ]);
    const containers = [
      searchRoot,
      ...[...searchRoot.querySelectorAll("*")].filter(
        (el) => !skipTags.has(el.tagName),
      ),
    ];

    let bestCards = [];

    for (const container of containers) {
      if (container.closest("header, nav, footer, #jobCrawlerContainer"))
        continue;
      if (container.children.length < 2) continue;

      const validKids = [...container.children].filter((ch) =>
        isValidCardCandidate(ch, minCardWidth),
      );

      if (
        validKids.length > bestCards.length &&
        (validKids.length >= 3 ||
          (validKids.length >= 2 && bestCards.length === 0))
      ) {
        bestCards = validKids;
      }
    }

    if (bestCards.length > 0) {
      return bestCards.sort(
        (a, b) => getEffectiveRect(a).top - getEffectiveRect(b).top,
      );
    }

    // 2. Fallback: leo trực tiếp từ các nút Dismiss (×) bên trong leftPane
    const dismissBtns = [...searchRoot.querySelectorAll("button")].filter(
      (btn) => {
        const label = (
          btn.getAttribute("aria-label") ||
          btn.getAttribute("title") ||
          ""
        ).toLowerCase();
        return (
          /dismiss|hide|remove|bỏ qua|ẩn|xóa khỏi/.test(label) ||
          btn.innerText.trim() === "×"
        );
      },
    );

    const fallbackCards = [];
    const seen = new Set();
    for (const btn of dismissBtns) {
      let curr = btn.parentElement;
      while (curr && curr !== searchRoot && curr !== document.body) {
        if (isValidCardCandidate(curr, minCardWidth)) {
          if (!seen.has(curr)) {
            seen.add(curr);
            fallbackCards.push(curr);
          }
          break;
        }
        curr = curr.parentElement;
      }
    }

    return fallbackCards.sort(
      (a, b) => getEffectiveRect(a).top - getEffectiveRect(b).top,
    );
  }

  function detectPageMode() {
    if (location.pathname.startsWith("/jobs/view/")) {
      return "single_job_view";
    }
    if (
      document.querySelector(
        ".jobs-search-results-list, .scaffold-layout__list, li[data-occludable-job-id], .job-card-container",
      )
    ) {
      return "logged_in_classic";
    }
    if (
      document.querySelector(
        "ul.jobs-search__results-list .base-card, .two-pane-serp-page",
      )
    ) {
      return "guest";
    }
    if (findNewUiCards().length > 0 || findLeftScrollPane()) {
      return "logged_in_new";
    }
    return "unknown";
  }

  function restoreFromStorage() {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        jobs = parsed;
        jobSet.clear();
        jobs.forEach((j) => {
          const key = j.link || `${j.title}__${j.company}__${j.location}`;
          if (key) jobSet.add(key.toLowerCase());
        });
        renderJobTable();
        updateStatus(`Đã khôi phục ${jobs.length} công việc từ bộ nhớ tạm.`);
      }
    } catch (e) {
      console.warn("Lỗi khôi phục dữ liệu:", e);
    }
  }

  function saveJob(job) {
    const key = (
      job.link || `${job.title}__${job.company}__${job.location}`
    ).toLowerCase();
    if (!job.title || !key || jobSet.has(key)) return false;

    jobs.push(job);
    jobSet.add(key);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(jobs));
    renderJobTable();
    return true;
  }

  function parseInsightTexts(texts) {
    let salary = "";
    const types = new Set();

    const salaryRegex =
      /((\$|CA\$|US\$|CAD|USD|EUR|GBP|€|£)\s?\d[\d,.kK\-–]*|\d[\d,.kK]*\s?(CAD|USD|EUR|GBP)|\/\s?(yr|hr|year|hour|mo|month|năm|giờ|tháng))/i;
    const typeRegex =
      /\b(full[- ]?time|part[- ]?time|contract|temporary|internship|volunteer|remote|hybrid|on[- ]?site|toàn thời gian|bán thời gian|thực tập|hợp đồng|từ xa)\b/i;

    for (const raw of texts) {
      const txt = cleanText(raw);
      if (!txt || txt.length > 80) continue;

      if (!salary && salaryRegex.test(txt)) {
        salary = txt;
      } else {
        const matches = txt.match(new RegExp(typeRegex.source, "gi"));
        if (matches) {
          matches.forEach((m) => types.add(m.trim()));
        }
      }
    }

    return {
      salary,
      type: [...types].join(" · "),
    };
  }

  function parseCardLines(card, linkEl) {
    const rawLines = getVisibleLines(card, true);
    const linkLines = linkEl ? getVisibleLines(linkEl, true) : [];
    const anchorTitle = linkLines.find((l) => l.length >= 2) || "";

    const noiseRegex =
      /^(viewed|saved|applied|promoted|sponsored|easy apply|nộp đơn nhanh|đã xem|đã lưu|verified|verified job|new|mới|be an early applicant|actively recruiting|actively reviewing applicants|·|•|×|✕)$/i;
    const alumniRegex =
      /^\d+\s+(school|company)?\s*(alumni|connections?)\s+work here/i;
    const dateRegex =
      /^(\d+\s+(second|minute|hour|day|week|month|year|giây|phút|giờ|ngày|tuần|tháng|năm)s?\s+(ago|trước)|just now|today|hôm nay|reposted.*)$/i;
    const salaryRegex =
      /((\$|CA\$|US\$|CAD|USD|EUR|GBP|€|£)\s?\d|\d[\d,.]*\s?[kKmM]?\s?(CAD|USD|EUR|GBP)|\/\s?(yr|hr|year|hour|mo|month|năm|giờ|tháng))/i;
    const workplaceRegex =
      /\((Hybrid|Remote|On-site|Tại văn phòng|Làm việc kết hợp|Từ xa)\)/i;

    let salary = "";
    let date = "";
    let workplaceType = "";
    let hasEasyApply = false;
    const mainLines = [];

    for (const line of rawLines) {
      if (/\beasy apply\b|\bnộp đơn nhanh\b/i.test(line)) {
        hasEasyApply = true;
      }
      if (
        noiseRegex.test(line) ||
        alumniRegex.test(line) ||
        /^(viewed|be an early applicant|easy apply|nộp đơn nhanh)/i.test(line)
      ) {
        continue;
      }
      if (!date && dateRegex.test(line)) {
        date = line;
        continue;
      }
      if (!salary && salaryRegex.test(line)) {
        salary = line;
        continue;
      }
      if (
        mainLines.length > 0 &&
        mainLines[mainLines.length - 1].toLowerCase() === line.toLowerCase()
      ) {
        continue;
      }
      mainLines.push(line);
    }

    let title = anchorTitle;
    let remaining = [...mainLines];

    if (title) {
      const tLow = title.toLowerCase();
      remaining = remaining.filter((l) => {
        const lLow = l.toLowerCase();
        return lLow !== tLow && !tLow.includes(lLow) && !lLow.includes(tLow);
      });
    } else {
      while (remaining.length >= 3) {
        const first = remaining[0].toLowerCase();
        const second = remaining[1].toLowerCase();
        if (
          first === second ||
          (second.length >= 5 && first.includes(second)) ||
          (first.length >= 5 && second.includes(first))
        ) {
          if (first.length <= second.length) {
            remaining.splice(1, 1);
          } else {
            remaining.splice(0, 1);
          }
        } else {
          break;
        }
      }
      title = remaining.shift() || "";
    }

    const company = remaining[0] || "";
    let location = remaining[1] || "";

    const wpMatch = location.match(workplaceRegex);
    if (wpMatch) {
      workplaceType = wpMatch[1];
      location = cleanText(location.replace(workplaceRegex, ""));
    }

    return {
      title,
      company,
      location,
      salary,
      date,
      workplaceType,
      hasEasyApply,
    };
  }

  function findDetailSaveButton() {
    return [...document.querySelectorAll("button")].find((btn) => {
      if (btn.closest("#jobCrawlerContainer, header, nav, footer"))
        return false;
      const r = btn.getBoundingClientRect();
      if (r.width === 0 || r.left < window.innerWidth * 0.36 || r.top < 170) {
        return false;
      }
      return /^(save|saved|lưu|đã lưu)$/i.test(cleanText(btn.innerText));
    });
  }

  function getRightDetailPane() {
    const classicPane = document.querySelector(
      ".jobs-search__job-details--container, .job-details-jobs-unified-top-card__container--two-pane, .jobs-details__main-content",
    );
    if (classicPane) return classicPane;

    const saveBtn = findDetailSaveButton();
    if (saveBtn) {
      const scrollPane = findScrollableContainer(saveBtn);
      if (scrollPane) {
        const sr = scrollPane.getBoundingClientRect();
        if (sr.left >= window.innerWidth * 0.35 && sr.width >= 320) {
          return scrollPane;
        }
      }

      let curr = saveBtn.parentElement;
      let best = null;
      while (curr && curr !== document.body && curr.tagName !== "MAIN") {
        const r = curr.getBoundingClientRect();
        if (r.left < window.innerWidth * 0.35 || r.top < 160) break;
        if (r.width >= 320 && r.height >= 200) {
          best = curr;
        }
        curr = curr.parentElement;
      }
      if (best) return best;
    }

    return null;
  }

  function checkDetailEasyApply(detailPane) {
    const isEasyBtn = (el) => {
      const txt = cleanText(el.innerText);
      const aria = cleanText(el.getAttribute("aria-label") || "");
      return (
        /\beasy apply\b|\bnộp đơn nhanh\b/i.test(txt) ||
        /\beasy apply\b|\bnộp đơn nhanh\b/i.test(aria)
      );
    };

    const isApplyBtn = (el) => {
      const txt = cleanText(el.innerText);
      const aria = cleanText(el.getAttribute("aria-label") || "");
      return /^apply$/i.test(txt) || /^apply\b/i.test(aria);
    };

    const saveBtn = findDetailSaveButton();
    if (saveBtn) {
      let actionRow = saveBtn.parentElement;
      for (let step = 0; step < 4 && actionRow; step++) {
        const r = actionRow.getBoundingClientRect();
        if (r.height > 140) break;
        const buttons = [...actionRow.querySelectorAll("button, a")];
        if (buttons.some(isEasyBtn)) return true;
        if (buttons.some(isApplyBtn)) return false;
        actionRow = actionRow.parentElement;
      }
    }

    if (detailPane) {
      return [...detailPane.querySelectorAll("button, a")].some((el) => {
        const r = el.getBoundingClientRect();
        return r.top >= 170 && isEasyBtn(el);
      });
    }
    return false;
  }

  function doesDetailPaneMatch(pane, expectedTitle, expectedCompany) {
    if (!pane) return false;
    const headText = cleanText(pane.innerText.slice(0, 350)).toLowerCase();
    const titlePrefix = (expectedTitle || "").toLowerCase().slice(0, 16);
    if (titlePrefix && headText.includes(titlePrefix)) {
      return true;
    }
    const compPrefix = (expectedCompany || "").toLowerCase().slice(0, 14);
    if (compPrefix.length >= 3 && headText.includes(compPrefix)) {
      return true;
    }
    return false;
  }

  async function waitForDetailSync(
    prevUrlJobId,
    expectedJobId,
    expectedTitle,
    expectedCompany,
    timeoutMs = 3000,
  ) {
    const start = Date.now();

    while (Date.now() - start < timeoutMs) {
      if (!isCrawling) return false;

      const currentUrlJobId = extractJobId(location.href);
      const urlMatched =
        (expectedJobId && currentUrlJobId === expectedJobId) ||
        (currentUrlJobId && currentUrlJobId !== prevUrlJobId);

      const pane = getRightDetailPane();
      if (doesDetailPaneMatch(pane, expectedTitle, expectedCompany)) {
        if (urlMatched || !expectedJobId || currentUrlJobId === expectedJobId) {
          await wait(300);
          return true;
        }
      }

      await wait(160);
    }

    const finalUrlId = extractJobId(location.href);
    if (
      (expectedJobId && finalUrlId === expectedJobId) ||
      (finalUrlId && finalUrlId !== prevUrlJobId)
    ) {
      await wait(450);
      return true;
    }
    return false;
  }

  async function smartClickCard(
    card,
    linkEl,
    prevUrlJobId,
    expectedJobId,
    parsed,
  ) {
    const anchors = [...card.querySelectorAll("a")];
    const blockers = anchors.map((a) => {
      const fn = (e) => e.preventDefault();
      a.addEventListener("click", fn);
      return { a, fn };
    });

    try {
      const safeTextTarget = [...card.querySelectorAll("p, span")].find(
        (el) => !el.closest("a, button") && cleanText(el.innerText).length > 1,
      );
      if (safeTextTarget) {
        safeTextTarget.click();
      } else {
        card.click();
      }

      let synced = await waitForDetailSync(
        prevUrlJobId,
        expectedJobId,
        parsed.title,
        parsed.company,
        1300,
      );
      if (synced) return true;

      card.click();
      await wait(150);
      if (linkEl) linkEl.click();

      synced = await waitForDetailSync(
        prevUrlJobId,
        expectedJobId,
        parsed.title,
        parsed.company,
        1800,
      );
      return synced;
    } finally {
      setTimeout(() => {
        blockers.forEach(({ a, fn }) => a.removeEventListener("click", fn));
      }, 200);
    }
  }

  function extractCardTitle(linkOrTitleEl) {
    if (!linkOrTitleEl) return "";
    const hiddenSpan = linkOrTitleEl.querySelector('span[aria-hidden="true"]');
    if (hiddenSpan && cleanText(hiddenSpan.innerText)) {
      return cleanText(hiddenSpan.innerText);
    }
    const strongEl = linkOrTitleEl.querySelector("strong");
    if (strongEl && cleanText(strongEl.innerText)) {
      return cleanText(strongEl.innerText);
    }
    let rawText = cleanText(linkOrTitleEl.innerText);
    const halfLen = Math.floor(rawText.length / 2);
    if (
      rawText.length > 10 &&
      rawText.substring(0, halfLen).trim() === rawText.substring(halfLen).trim()
    ) {
      rawText = rawText.substring(0, halfLen).trim();
    }
    return rawText;
  }

  function summarizeDomTree(el, depth = 0, maxDepth = 4) {
    if (!el || depth > maxDepth) return null;
    const r = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    return {
      d: depth,
      tag: el.tagName,
      display: style.display,
      w: Math.round(r.width),
      h: Math.round(r.height),
      t: Math.round(r.top),
      kids: el.children.length,
      a: el.querySelectorAll("a").length,
      btn: el.querySelectorAll("button").length,
      txt: cleanText(el.innerText).slice(0, 60),
      children:
        depth < maxDepth
          ? [...el.children]
              .slice(0, 5)
              .map((c) => summarizeDomTree(c, depth + 1, maxDepth))
          : undefined,
    };
  }

  async function copyDebugInfo() {
    const leftPane = findLeftScrollPane();
    const cards = findNewUiCards();
    const saveBtn = findDetailSaveButton();
    const pane = getRightDetailPane();

    const report = {
      url: location.href,
      mode: detectPageMode(),
      leftPaneRect: leftPane ? leftPane.getBoundingClientRect() : null,
      leftPaneScroll: leftPane
        ? {
            top: Math.round(leftPane.scrollTop),
            height: Math.round(leftPane.scrollHeight),
            client: Math.round(leftPane.clientHeight),
          }
        : null,
      leftPaneTree: leftPane ? summarizeDomTree(leftPane, 0, 4) : null,
      cardsCount: cards.length,
      cardsSample: cards.slice(0, 5).map((c, idx) => {
        const r = getEffectiveRect(c);
        const { jobId, linkEl } = extractJobIdFromElement(c);
        return {
          idx,
          rect: {
            l: Math.round(r.left),
            t: Math.round(r.top),
            w: Math.round(r.width),
            h: Math.round(r.height),
          },
          jobId,
          visibleLines: getVisibleLines(c, true),
          parsed: parseCardLines(c, linkEl),
        };
      }),
      detailCheck: {
        saveBtnFound: Boolean(saveBtn),
        paneFound: Boolean(pane),
        easyApply: checkDetailEasyApply(pane),
      },
    };

    const jsonText = JSON.stringify(report, null, 2);
    try {
      await navigator.clipboard.writeText(jsonText);
      updateStatus("✅ Đã copy Debug vào Clipboard!");
    } catch (err) {
      console.log("CRAWLER_DEBUG:", jsonText);
      updateStatus("⚠️ Xem console (F12) để lấy CRAWLER_DEBUG.");
    }
  }

  // =================== CHẾ ĐỘ MỚI: /jobs/search-results/ ===================
  async function crawlNewUiPage() {
    let scrollBox = findLeftScrollPane();

    if (scrollBox && scrollBox.scrollTop > 30) {
      scrollBox.scrollTop = 0;
      await wait(800);
    }

    const processedPageKeys = new Set();
    let scrollStep = 0;
    let stagnantCount = 0;

    while (isCrawling && scrollStep < 80) {
      if (!scrollBox) scrollBox = findLeftScrollPane();
      const cards = findNewUiCards();

      let foundNewInPass = 0;

      for (const card of cards) {
        if (!isCrawling) return;

        const { jobId: cardJobId, linkEl } = extractJobIdFromElement(card);
        const rawHref = linkEl?.getAttribute("href") || "";
        const parsed = parseCardLines(card, linkEl);
        if (!parsed.title) continue;

        const pageKey = (
          cardJobId || `${parsed.title}__${parsed.company}__${parsed.location}`
        ).toLowerCase();

        if (processedPageKeys.has(pageKey)) continue;
        processedPageKeys.add(pageKey);
        foundNewInPass++;

        simulateUserBehavior(card, "nearest");
        await wait(220);

        const prevUrlJobId = extractJobId(location.href);
        const synced = await smartClickCard(
          card,
          linkEl,
          prevUrlJobId,
          cardJobId,
          parsed,
        );
        await randomDelay(400, 700);

        const detailPane = getRightDetailPane();
        const paneMatches = doesDetailPaneMatch(
          detailPane,
          parsed.title,
          parsed.company,
        );

        const afterUrlJobId = extractJobId(location.href);
        const urlDidChange = Boolean(
          afterUrlJobId && afterUrlJobId !== prevUrlJobId,
        );
        const detailJobId =
          detailPane && paneMatches
            ? extractJobIdFromElement(detailPane).jobId
            : "";

        const resolvedJobId =
          cardJobId ||
          detailJobId ||
          (urlDidChange || synced || paneMatches ? afterUrlJobId : "");

        const finalLink = resolvedJobId
          ? `https://www.linkedin.com/jobs/view/${resolvedJobId}`
          : rawHref
            ? normalizeJobLink(rawHref)
            : "";

        let detailSalary = "";
        let detailType = "";
        let detailCompany = "";
        let detailLocation = "";
        let detailDate = "";
        let detailEasyApply = false;

        if (
          detailPane &&
          (paneMatches ||
            urlDidChange ||
            (cardJobId && cardJobId === afterUrlJobId))
        ) {
          const allDetailLines = getVisibleLines(detailPane, false).slice(
            0,
            50,
          );
          const insights = parseInsightTexts(allDetailLines);
          detailSalary = insights.salary;
          detailType = insights.type;

          const metaLine = allDetailLines.find((l) => l.includes("·"));
          if (metaLine) {
            const parts = metaLine.split("·").map((p) => cleanText(p));
            for (const p of parts) {
              if (
                /\d+\s+(second|minute|hour|day|week|month|year|giây|phút|giờ|ngày|tuần|tháng)s?\s+(ago|trước)/i.test(
                  p,
                )
              ) {
                if (!detailDate) detailDate = p;
              } else if (
                !detailLocation &&
                !/applicant|clicked|ứng viên|người đã bấm/i.test(p)
              ) {
                detailLocation = p;
              }
            }
          }

          if (!detailDate) {
            const standaloneDate = allDetailLines.find((l) =>
              /^\d+\s+(second|minute|hour|day|week|month|year|giây|phút|giờ|ngày|tuần|tháng)s?\s+(ago|trước)$/i.test(
                l,
              ),
            );
            if (standaloneDate) detailDate = standaloneDate;
          }

          const bulletLine = allDetailLines.find((l) => l.includes("•"));
          if (bulletLine) {
            const parts = bulletLine.split("•").map((p) => cleanText(p));
            if (parts.length >= 2) {
              if (!parsed.company) detailCompany = parts[0];
              const wpMatch = parts[1].match(
                /\((Hybrid|Remote|On-site|Tại văn phòng|Làm việc kết hợp|Từ xa)\)/i,
              );
              if (!parsed.location) {
                detailLocation = cleanText(
                  parts[1].replace(
                    /\((Hybrid|Remote|On-site|Tại văn phòng|Làm việc kết hợp|Từ xa)\)/i,
                    "",
                  ),
                );
              }
              if (wpMatch && !parsed.workplaceType) {
                parsed.workplaceType = wpMatch[1];
              }
            }
          }

          detailEasyApply = checkDetailEasyApply(detailPane);
        }

        const typeParts = new Set();
        if (parsed.workplaceType) typeParts.add(parsed.workplaceType);
        if (detailType) {
          detailType
            .split(" · ")
            .filter(Boolean)
            .forEach((t) => typeParts.add(t));
        }

        saveJob({
          title: parsed.title,
          company: parsed.company || detailCompany,
          location: parsed.location || detailLocation,
          salary: parsed.salary || detailSalary,
          link: finalLink,
          date: parsed.date || detailDate,
          type: [...typeParts].join(" · "),
          easyApply: parsed.hasEasyApply || detailEasyApply ? "Yes" : "No",
        });

        const pct = scrollBox
          ? Math.min(
              100,
              Math.round(
                ((scrollBox.scrollTop + scrollBox.clientHeight) /
                  Math.max(1, scrollBox.scrollHeight)) *
                  100,
              ),
            )
          : 0;

        updateStatus(
          `[Trang ${currentPage}/${maxPages}] Đã lưu: ${jobs.length} jobs (Cuộn: ${pct}%)`,
        );
      }

      if (scrollBox) {
        const atBottom =
          scrollBox.scrollTop + scrollBox.clientHeight >=
          scrollBox.scrollHeight - 15;
        if (atBottom && foundNewInPass === 0) break;

        const beforeTop = scrollBox.scrollTop;
        scrollBox.scrollTop = beforeTop + 200;
        await wait(600);

        if (scrollBox.scrollTop === beforeTop && foundNewInPass === 0) {
          stagnantCount++;
          if (stagnantCount >= 3) break;
        } else {
          stagnantCount = 0;
        }
      } else {
        const lastCard = cards[cards.length - 1];
        if (!lastCard) break;
        const beforeY = window.scrollY;
        lastCard.scrollIntoView({ behavior: "auto", block: "start" });
        await wait(600);
        if (window.scrollY === beforeY && foundNewInPass === 0) {
          stagnantCount++;
          if (stagnantCount >= 3) break;
        } else {
          stagnantCount = 0;
        }
      }

      scrollStep++;
    }
  }

  // =================== CHẾ ĐỘ CŨ: LOGGED-IN CLASSIC ===================
  async function crawlClassicLoggedInPage() {
    const getListItems = () => [
      ...document.querySelectorAll(
        "li[data-occludable-job-id], li.jobs-search-results__list-item, li.scaffold-layout__list-item",
      ),
    ];

    let items = getListItems();
    if (items.length === 0) {
      items = [...document.querySelectorAll(".job-card-container")];
    }

    for (let i = 0; i < items.length; i++) {
      if (!isCrawling) return;

      const freshItems = getListItems();
      const item = freshItems[i] || items[i];
      if (!item) continue;

      simulateUserBehavior(item, "center");
      await wait(450);

      const card =
        item.querySelector(
          ".job-card-container, .job-card-job-posting-card-wrapper",
        ) || item;

      const linkEl =
        card.querySelector('a[href*="/jobs/view/"]') ||
        card.querySelector("a.job-card-container__link") ||
        card.querySelector(".job-card-list__title--link") ||
        card.querySelector(".artdeco-entity-lockup__title a");

      const jobId =
        item.getAttribute("data-occludable-job-id") ||
        card.getAttribute("data-job-id") ||
        extractJobId(linkEl?.getAttribute("href"));

      let titleText = extractCardTitle(
        linkEl ||
          card.querySelector(
            ".job-card-list__title, .artdeco-entity-lockup__title",
          ),
      );

      let companyText = cleanText(
        card.querySelector(
          ".job-card-container__primary-description, .job-card-container__company-name, .artdeco-entity-lockup__subtitle",
        )?.innerText,
      );

      let cardLocation = cleanText(
        card.querySelector(
          ".job-card-container__metadata-wrapper li, .artdeco-entity-lockup__caption",
        )?.innerText,
      );

      const prevUrlJobId = extractJobId(location.href);
      await smartClickCard(card, linkEl, prevUrlJobId, jobId, {
        title: titleText,
        company: companyText,
      });
      await randomDelay(600, 1000);

      const detailRoot = getRightDetailPane() || document;

      if (!titleText) {
        titleText = cleanText(
          detailRoot.querySelector(
            ".job-details-jobs-unified-top-card__job-title, .jobs-unified-top-card__job-title",
          )?.innerText,
        );
      }

      if (!companyText) {
        companyText = cleanText(
          detailRoot.querySelector(
            ".job-details-jobs-unified-top-card__company-name",
          )?.innerText,
        );
      }

      let locationText = "";
      let dateText = "";
      const metaContainer = detailRoot.querySelector(
        ".job-details-jobs-unified-top-card__primary-description-container, .job-details-jobs-unified-top-card__tertiary-description-container",
      );

      if (metaContainer) {
        const spans = [...metaContainer.querySelectorAll("span.tvm__text")];
        const candidates =
          spans.length > 0
            ? spans.map((s) => cleanText(s.innerText))
            : cleanText(metaContainer.innerText)
                .split("·")
                .map((s) => s.trim());

        for (const txt of candidates) {
          if (!txt || txt === "·") continue;
          if (
            /\d+\s+(second|minute|hour|day|week|month|giây|phút|giờ|ngày|tuần|tháng)s?\s+(ago|trước)/i.test(
              txt,
            ) ||
            /reposted|just now|hôm nay/i.test(txt)
          ) {
            if (!dateText) dateText = txt;
          } else if (
            !locationText &&
            !/applicant|clicked|ứng viên|người đã bấm/i.test(txt)
          ) {
            locationText = txt;
          }
        }
      }

      if (!locationText) locationText = cardLocation;

      const insightNodes = detailRoot.querySelectorAll(
        ".job-details-fit-level-preferences button, .job-details-jobs-unified-top-card__job-insight, .job-details-preferences-and-skills__pill",
      );
      const { salary, type } = parseInsightTexts(
        [...insightNodes].map((n) => n.innerText),
      );

      const hasEasyApply = Boolean(
        card.querySelector('[data-test-icon="linkedin-bug-color-small"]') ||
        /easy apply|nộp đơn nhanh/i.test(card.innerText || "") ||
        /easy apply|nộp đơn nhanh/i.test(
          detailRoot.querySelector(".jobs-apply-button")?.innerText || "",
        ),
      );

      const finalLink = normalizeJobLink(
        linkEl?.getAttribute("href") || location.href,
        jobId || extractJobId(location.href),
      );

      if (titleText) {
        saveJob({
          title: titleText,
          company: companyText,
          location: locationText,
          salary,
          link: finalLink,
          date: dateText,
          type,
          easyApply: hasEasyApply ? "Yes" : "No",
        });
        updateStatus(
          `[Classic] Trang ${currentPage}/${maxPages} | Đã thu thập: ${jobs.length} jobs`,
        );
      }
    }
  }

  // =================== CHẾ ĐỘ KHÁCH / SEO (/jobs/jobs-in-*) ===================
  async function crawlGuestPage() {
    const listItems = [
      ...document.querySelectorAll("ul.jobs-search__results-list > li"),
    ];

    for (const item of listItems) {
      if (!isCrawling) return;

      const card = item.querySelector(".base-card, .job-search-card") || item;
      const linkEl = card.querySelector("a.base-card__full-link");
      const rawHref = linkEl?.getAttribute("href") || "";
      const urn = card.getAttribute("data-entity-urn") || "";
      const jobId = extractJobId(rawHref) || extractJobId(urn);
      const finalLink = normalizeJobLink(rawHref, jobId);

      if (finalLink && jobSet.has(finalLink.toLowerCase())) continue;

      simulateUserBehavior(item, "center");
      await wait(350);

      const titleText = cleanText(
        card.querySelector(".base-search-card__title")?.innerText,
      );
      const companyText = cleanText(
        card.querySelector(".base-search-card__subtitle")?.innerText,
      );
      const locationText = cleanText(
        card.querySelector(".job-search-card__location")?.innerText,
      );
      const dateText = cleanText(
        card.querySelector(
          "time.job-search-card__listdate, time.job-search-card__listdate--new",
        )?.innerText,
      );
      let salary = cleanText(
        card.querySelector(".job-search-card__salary-info")?.innerText,
      );
      let type = "";

      const detailPane = document.querySelector(
        ".two-pane-serp-page__detail-view",
      );
      if (detailPane) {
        if (linkEl) {
          linkEl.addEventListener("click", (e) => e.preventDefault(), {
            once: true,
          });
        }
        const prevUrlJobId = extractJobId(location.href);
        (card.querySelector(".base-search-card__info") || card).click();
        await waitForDetailSync(
          prevUrlJobId,
          jobId,
          titleText,
          companyText,
          2500,
        );
        await randomDelay(600, 1000);

        const criteriaItems = [
          ...detailPane.querySelectorAll(
            ".description__job-criteria-list li, .salary",
          ),
        ].map((el) => el.innerText);

        const parsed = parseInsightTexts(criteriaItems);
        if (!salary && parsed.salary) salary = parsed.salary;
        if (parsed.type) type = parsed.type;
      }

      const hasEasyApply = Boolean(
        card.querySelector(".job-search-card__easy-apply-label") ||
        /easy apply/i.test(card.innerText || ""),
      );

      if (titleText) {
        saveJob({
          title: titleText,
          company: companyText,
          location: locationText,
          salary,
          link: finalLink,
          date: dateText,
          type,
          easyApply: hasEasyApply ? "Yes" : "No",
        });
        updateStatus(
          `[Guest] Đợt ${currentPage}/${maxPages} | Đã thu thập: ${jobs.length} jobs`,
        );
      }
    }
  }

  async function goToNextPage(mode) {
    if (mode === "logged_in_classic" || mode === "logged_in_new") {
      let nextBtn =
        document.querySelector(
          "button.jobs-search-pagination__button--next:not([disabled])",
        ) ||
        document.querySelector(
          'button[aria-label="View next page"]:not([disabled])',
        ) ||
        document.querySelector(
          "ul.artdeco-pagination__pages li.active + li button",
        );

      if (!nextBtn) {
        const leftControls = [
          ...document.querySelectorAll("main button, main a"),
        ].filter((el) => {
          if (el.closest("#jobCrawlerContainer")) return false;
          if (el.disabled || el.getAttribute("aria-disabled") === "true")
            return false;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.left > window.innerWidth * 0.55) return false;
          const label = cleanText(
            el.getAttribute("aria-label") || el.innerText || "",
          );
          return (
            /^(next|tiếp|trang sau)\b/i.test(label) ||
            /view next page|next page/i.test(label) ||
            label === String(currentPage + 1) ||
            new RegExp(`page\\s+${currentPage + 1}\\b`, "i").test(label)
          );
        });
        nextBtn = leftControls[0] || null;
      }

      if (nextBtn) {
        simulateUserBehavior(nextBtn, "center");
        nextBtn.click();
        await wait(3500);
        return true;
      }
      return false;
    }

    if (mode === "guest") {
      const prevCount = document.querySelectorAll(
        "ul.jobs-search__results-list > li",
      ).length;

      const showMoreBtn = document.querySelector(
        "button.infinite-scroller__show-more-button:not(.hidden)",
      );
      if (showMoreBtn && showMoreBtn.offsetParent !== null) {
        simulateUserBehavior(showMoreBtn, "center");
        showMoreBtn.click();
      } else {
        window.scrollTo({
          top: document.body.scrollHeight,
          behavior: "smooth",
        });
      }

      await wait(3000);
      const newCount = document.querySelectorAll(
        "ul.jobs-search__results-list > li",
      ).length;
      return newCount > prevCount;
    }

    return false;
  }

  async function startCrawling() {
    if (isCrawling) return;

    const mode = detectPageMode();
    if (mode === "single_job_view") {
      updateStatus(
        "Bạn đang ở trang chi tiết 1 job (/jobs/view/). Hãy quay lại trang danh sách tìm kiếm (/jobs/search-results/ hoặc /jobs/jobs-in-...) rồi bấm Bắt đầu!",
      );
      return;
    }
    if (mode === "unknown") {
      updateStatus(
        "Không tìm thấy danh sách việc làm. Hãy mở trang tìm kiếm LinkedIn Jobs.",
      );
      return;
    }

    isCrawling = true;
    currentPage = 1;
    maxPages = Math.max(
      1,
      parseInt(document.getElementById("maxPageInput").value, 10) || 5,
    );

    updateStatus(`Đang chạy (${mode})...`);

    while (isCrawling && currentPage <= maxPages) {
      if (mode === "logged_in_new") {
        await crawlNewUiPage();
      } else if (mode === "logged_in_classic") {
        await crawlClassicLoggedInPage();
      } else {
        await crawlGuestPage();
      }

      if (!isCrawling || currentPage >= maxPages) break;

      updateStatus(`Đang chuyển sang trang/đợt ${currentPage + 1}...`);
      const hasNext = await goToNextPage(mode);
      if (!hasNext) {
        updateStatus(`Đã hết trang kết quả. Tổng cộng: ${jobs.length} jobs.`);
        break;
      }
      currentPage++;
    }

    const stoppedManually = !isCrawling;
    isCrawling = false;
    updateStatus(
      stoppedManually
        ? `Đã dừng. Tổng số job hiện có: ${jobs.length}.`
        : `Hoàn tất! Đã thu thập ${jobs.length} jobs.`,
    );

    if (jobs.length > 0 && !stoppedManually) {
      exportCSV();
    }
  }

  function exportCSV() {
    if (jobs.length === 0) {
      updateStatus("Chưa có dữ liệu để xuất CSV.");
      return;
    }

    const header =
      "Company Name,Title Job,Link Job,Salary,Location,Type,Date,Easy Apply\n";
    const rows = jobs.map((j) =>
      [
        j.company,
        j.title,
        j.link,
        j.salary,
        j.location,
        j.type,
        j.date,
        j.easyApply,
      ]
        .map((field) => `"${String(field || "").replace(/"/g, '""')}"`)
        .join(","),
    );

    const csvContent = "\uFEFF" + header + rows.join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const pageSlug = document.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .substring(0, 50);
    a.download = `${jobs.length}_jobs_${pageSlug || "linkedin"}.csv`;
    a.href = url;
    a.click();
    URL.revokeObjectURL(url);
  }

  function resetData() {
    isCrawling = false;
    jobs = [];
    jobSet.clear();
    localStorage.removeItem(STORAGE_KEY);
    renderJobTable();
    updateStatus("Đã xóa toàn bộ dữ liệu.");
  }

  function renderJobTable() {
    const tbody = document.getElementById("jobCrawlerTableBody");
    const countEl = document.getElementById("jobCrawlerCount");
    if (countEl) countEl.textContent = String(jobs.length);
    if (!tbody) return;

    tbody.innerHTML = jobs
      .map(
        (j) => `
      <tr>
        <td>${escapeHtml(j.title)}</td>
        <td>${escapeHtml(j.company)}</td>
        <td>${escapeHtml(j.location)}</td>
        <td>${escapeHtml(j.type)}</td>
        <td>${escapeHtml(j.salary)}</td>
        <td>${escapeHtml(j.date)}</td>
        <td>${
          j.link
            ? `<a href="${escapeHtml(j.link)}" target="_blank" rel="noopener noreferrer">Link</a>`
            : ""
        }</td>
        <td>${escapeHtml(j.easyApply)}</td>
      </tr>
    `,
      )
      .join("");
  }

  function initUI() {
    const toggleBtn = document.createElement("button");
    toggleBtn.id = "jobCrawlerToggleBtn";
    toggleBtn.textContent = "🧰 Mở Tool Crawl";
    document.body.appendChild(toggleBtn);

    const container = document.createElement("div");
    container.id = "jobCrawlerContainer";
    container.innerHTML = `
      <div class="crawler-header">
        <h4 class="crawler-title">LinkedIn Job Crawler (<span id="jobCrawlerCount">0</span> jobs)</h4>
      </div>
      <div id="jobCrawlerStatus" class="crawler-status">Sẵn sàng thu thập dữ liệu.</div>
      <div class="crawler-controls">
        <label for="maxPageInput">Số trang / đợt tối đa:</label>
        <input id="maxPageInput" type="number" value="5" min="1" />
        <button id="startBtn" class="crawler-btn btn-start">Bắt đầu</button>
        <button id="stopBtn" class="crawler-btn btn-stop">Dừng</button>
        <button id="exportBtn" class="crawler-btn btn-export">Xuất CSV</button>
        <button id="resetBtn" class="crawler-btn btn-reset">Xóa</button>
        <button id="debugBtn" class="crawler-btn" style="background:#8250df;">🔍 Copy Debug</button>
      </div>
      <div class="crawler-table-wrap">
        <table>
          <thead>
            <tr>
              <th>Title</th>
              <th>Company</th>
              <th>Location</th>
              <th>Type</th>
              <th>Salary</th>
              <th>Date</th>
              <th>Link</th>
              <th>Easy Apply</th>
            </tr>
          </thead>
          <tbody id="jobCrawlerTableBody"></tbody>
        </table>
      </div>
    `;
    document.body.appendChild(container);

    toggleBtn.onclick = () => {
      const isHidden =
        container.style.display === "none" || container.style.display === "";
      container.style.display = isHidden ? "flex" : "none";
      toggleBtn.textContent = isHidden
        ? "❌ Đóng Tool Crawl"
        : "🧰 Mở Tool Crawl";
    };

    document.getElementById("startBtn").onclick = startCrawling;
    document.getElementById("stopBtn").onclick = () => {
      isCrawling = false;
      updateStatus("Đang dừng...");
    };
    document.getElementById("exportBtn").onclick = exportCSV;
    document.getElementById("resetBtn").onclick = resetData;
    document.getElementById("debugBtn").onclick = copyDebugInfo;

    restoreFromStorage();
  }

  initUI();
})();
