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
    return `<li value="${rank}"><div class="entry-line"><span class="entry-heading">${titleMarkup} ${domainMarkup}</span> ${ageMarkup}</div></li>`;
}
