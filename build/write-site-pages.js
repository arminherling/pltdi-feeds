import { cp, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { escapeHtml, renderEntry } from "../web/js/entry-markup.js";

const siteName = "PLTDI Feeds";
const sitePath = "/pltdi-feeds/";
const feedListUrl = "https://github.com/arminherling/pltdi-feeds/blob/main/feeds.json";

// 2026-12-09T14:01:12Z, without milliseconds
function datetimeAttributeText(date) {
    return date.toISOString().slice(0, 19) + "Z";
}

// 2026-12-09 14:01 UTC
function formatBuildTime(date) {
    const isoText = date.toISOString();
    return `${isoText.slice(0, 10)} ${isoText.slice(11, 16)} UTC`;
}

function feedCountText(feedCount) {
    if (feedCount === 1) {
        return "1 feed";
    }
    return `${feedCount} feeds`;
}

function renderNavigationLink(label, href, isCurrentPage) {
    let currentPageAttribute = "";
    if (isCurrentPage) {
        currentPageAttribute = ` aria-current="page"`;
    }
    return `<a href="${href}"${currentPageAttribute}>${label}</a>`;
}

// currentPage is "latest", "sources" or undefined
function renderHeader({ linkPrefix, currentPage }) {
    return `<header class="site-header">
<div class="site-header-inner">
<a class="site-name" href="${linkPrefix}index.html"><img src="${linkPrefix}favicon.svg" alt="" width="18" height="18">${siteName}</a>
<nav class="site-navigation" aria-label="Main">
${renderNavigationLink("latest", `${linkPrefix}index.html`, currentPage === "latest")}
${renderNavigationLink("by source", `${linkPrefix}sources.html`, currentPage === "sources")}
${renderNavigationLink("feeds.json", feedListUrl, false)}
</nav>
</div>
</header>`;
}

function renderFooter({ builtAt, feedCount }) {
    return `<footer class="site-footer">
<div class="site-footer-inner">
<p>Built <time datetime="${datetimeAttributeText(builtAt)}">${formatBuildTime(builtAt)}</time> from ${feedCountText(feedCount)}.</p>
</div>
</footer>`;
}

function renderPage({ title, linkPrefix, currentPage, mainMarkup, builtAt, feedCount }) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="${linkPrefix}css/style.css">
<link rel="icon" href="${linkPrefix}favicon.svg" type="image/svg+xml">
</head>
<body>
<a class="skip-link" href="#content">Skip to the content</a>
${renderHeader({ linkPrefix, currentPage })}
<main id="content" class="site-main">
${mainMarkup}
</main>
${renderFooter({ builtAt, feedCount })}
</body>
</html>
`;
}

function renderIndexPage({ entries, builtAt, feedCount }) {
    let mainMarkup = `<p class="empty-list">No entries yet.</p>`;
    if (entries.length > 0) {
        const entryMarkup = entries.map((entry, index) => renderEntry(entry, index + 1));
        mainMarkup = `<ol class="entry-list">\n${entryMarkup.join("\n")}\n</ol>`;
    }
    return renderPage({ title: siteName, linkPrefix: "", currentPage: "latest", mainMarkup, builtAt, feedCount });
}

function renderNotFoundPage({ builtAt, feedCount }) {
    const mainMarkup = `<h1 class="page-title">Page not found</h1>
<p>This address has no page. <a href="${sitePath}">Go to the newest entries</a></p>`;
    return renderPage({ title: `Page not found - ${siteName}`, linkPrefix: sitePath, currentPage: undefined, mainMarkup, builtAt, feedCount });
}

export async function writeSitePages({ entries, builtAt, feedCount, outputDirectory }) {
    await mkdir(outputDirectory, { recursive: true });
    await writeFile(join(outputDirectory, "index.html"), renderIndexPage({ entries, builtAt, feedCount }), "utf8");
    await writeFile(join(outputDirectory, "404.html"), renderNotFoundPage({ builtAt, feedCount }), "utf8");
}

function isNotTestFile(sourcePath) {
    return !sourcePath.endsWith(".test.js");
}

export async function copyWebFiles({ webDirectory, outputDirectory }) {
    await cp(webDirectory, outputDirectory, { recursive: true, filter: isNotTestFile });
}
