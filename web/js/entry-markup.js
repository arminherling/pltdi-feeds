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

export function renderEntry(entry, rank) {
    return `<li value="${rank}"><a href="${escapeHtml(entry.link)}">${escapeHtml(entry.title)}</a></li>`;
}
