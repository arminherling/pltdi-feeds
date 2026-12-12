import { hostname, relativeTime, utcDatetimeText, utcMinuteText } from "./format.js";

export const entriesPerPage = 30;

const htmlEscapes = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
};

export function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (character) => htmlEscapes[character]);
}

export function renderEntry(entry, rank, now) {
    const titleMarkup = `<a href="${escapeHtml(entry.link)}">${escapeHtml(entry.title)}</a>`;
    const domainMarkup = `<span class="entry-domain">(${escapeHtml(hostname(entry.link))})</span>`;
    const ageMarkup = `<time class="entry-age" datetime="${escapeHtml(entry.published)}" title="${utcMinuteText(new Date(entry.published))}">${relativeTime(entry.published, now)}</time>`;
    
    // entries without icons have leading space before the title
    let iconMarkup = `<span class="entry-icon"></span>`;
    if (entry.icon !== "") {
        iconMarkup = `<img class="entry-icon" src="${escapeHtml(entry.icon)}" width="16" height="16" alt="" loading="lazy">`;
    }

    let previewMarkup = "";
    if (entry.preview !== "") {
        previewMarkup = `<p class="entry-preview">${escapeHtml(entry.preview)}</p>`;
    }
    return `<li value="${rank}"><div class="entry-line"><span class="entry-heading">${iconMarkup}${titleMarkup} ${domainMarkup}</span> ${ageMarkup}</div>${previewMarkup}</li>`;
}

export function pageFileName(pageNumber) {
    if (pageNumber === 1) {
        return "index.html";
    }
    return `page${pageNumber}.html`;
}

export function renderMoreArea({ shownCount, totalCount, builtAt }) {
    if (shownCount >= totalCount) {
        return `<p class="more-area">End of the list. All ${totalCount} entries are shown.</p>`;
    }
    const nextPage = pageFileName(Math.floor(shownCount / entriesPerPage) + 1);
    return `<p class="more-area"><a class="more-link" href="${nextPage}" data-built-at="${utcDatetimeText(builtAt)}">More</a> ${shownCount} of ${totalCount} entries</p>`;
}
