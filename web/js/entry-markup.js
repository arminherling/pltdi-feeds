import { hostname, relativeTime } from "./format.js";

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
    const ageMarkup = `<time class="entry-age" datetime="${escapeHtml(entry.published)}">${relativeTime(entry.published, now)}</time>`;
    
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
