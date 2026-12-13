import { cp, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { entriesPerPage, escapeHtml, pageFileName, renderEntry, renderMoreArea } from "../web/js/entry-markup.js";
import { relativeTime, utcDatetimeText, utcMinuteText } from "../web/js/format.js";

const siteName = "PLTDI Feeds";
const sitePath = "/pltdi-feeds/";
const repositoryUrl = "https://github.com/arminherling/pltdi-feeds";
const feedListUrl = `${repositoryUrl}/blob/main/feeds.json`;

function countText(count, singular, plural) {
    if (count === 1) {
        return `1 ${singular}`;
    }
    return `${count} ${plural}`;
}

function renderNavigationLink(label, href, isCurrentPage) {
    let currentPageAttribute = "";
    if (isCurrentPage) {
        currentPageAttribute = ` aria-current="page"`;
    }
    return `<a href="${href}"${currentPageAttribute}>${label}</a>`;
}

// currentPage is "latest", "sources" or undefined
function renderHeader({ linkPrefix, currentPage, builtAt }) {
    return `<header class="site-header">
<div class="site-header-inner">
<a class="site-name" href="${linkPrefix}index.html"><img src="${linkPrefix}favicon.svg" alt="" width="18" height="18">${siteName}</a>
<nav class="site-navigation" aria-label="Main">
${renderNavigationLink("latest", `${linkPrefix}index.html`, currentPage === "latest")}
${renderNavigationLink("sources", `${linkPrefix}sources.html`, currentPage === "sources")}
${renderNavigationLink("feeds.json", feedListUrl, false)}
</nav>
<p class="site-updated">updated <time class="site-age" datetime="${utcDatetimeText(builtAt)}" title="${utcMinuteText(builtAt)}">${relativeTime(builtAt, builtAt)}</time></p>
</div>
</header>`;
}

function urlWithoutScheme(url) {
    return url.replace(/^https?:\/\//, "");
}

function failureText(failure) {
    return `${escapeHtml(urlWithoutScheme(failure.url))} (${escapeHtml(failure.reason)})`;
}

function renderFailureBox(failures) {
    if (failures.length === 0) {
        return "";
    }
    if (failures.length === 1) {
        return `\n<div class="failure-box"><p>1 feed failed in this build: ${failureText(failures[0])}. Its entries are from the build before.</p></div>`;
    }
    const failureItems = failures.map((failure) => `<li>${failureText(failure)}</li>`);
    return `\n<div class="failure-box"><p>${failures.length} feeds failed in this build:</p>
<ul>
${failureItems.join("\n")}
</ul>
<p>Their entries are from the build before.</p></div>`;
}

function renderFooter({ builtAt, feedCount, failures }) {
    return `<footer class="site-footer">
<div class="site-footer-inner">
<p>Built <time datetime="${utcDatetimeText(builtAt)}">${utcMinuteText(builtAt)}</time> from ${countText(feedCount, "feed", "feeds")}.</p>${renderFailureBox(failures)}
</div>
</footer>`;
}

function renderPage({ title, linkPrefix, currentPage, mainMarkup, builtAt, feedCount, failures, scriptMarkup = "" }) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="${linkPrefix}css/style.css">
<link rel="icon" href="${linkPrefix}favicon.svg" type="image/svg+xml">
<script type="module" src="${linkPrefix}js/ages.js"></script>${scriptMarkup}
</head>
<body>
<a class="skip-link" href="#content">Skip to the content</a>
${renderHeader({ linkPrefix, currentPage, builtAt })}
<main id="content" class="site-main">
${mainMarkup}
</main>
${renderFooter({ builtAt, feedCount, failures })}
</body>
</html>
`;
}

function listPageTitle(pageNumber) {
    if (pageNumber === 1) {
        return siteName;
    }
    return `${siteName} - page ${pageNumber}`;
}

function renderListPage({ pageNumber, pageEntries, firstRank, totalCount, builtAt, feedCount, failures }) {
    let mainMarkup = `<p class="empty-list">No entries yet.</p>`;
    if (pageEntries.length > 0) {
        const entryMarkup = pageEntries.map((entry, index) => renderEntry(entry, firstRank + index, builtAt));
        const shownCount = firstRank + pageEntries.length - 1;
        mainMarkup = `<ol class="entry-list">\n${entryMarkup.join("\n")}\n</ol>\n${renderMoreArea({ shownCount, totalCount, builtAt })}`;
    }
    const scriptMarkup = `\n<script type="module" src="js/more.js"></script>`;
    return renderPage({ title: listPageTitle(pageNumber), linkPrefix: "", currentPage: "latest", mainMarkup, builtAt, feedCount, failures, scriptMarkup });
}

async function writeListPages({ entries, builtAt, feedCount, failures, outputDirectory }) {
    const pageCount = Math.max(1, Math.ceil(entries.length / entriesPerPage));
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        const firstIndex = (pageNumber - 1) * entriesPerPage;
        const pageEntries = entries.slice(firstIndex, firstIndex + entriesPerPage);
        const page = renderListPage({ pageNumber, pageEntries, firstRank: firstIndex + 1, totalCount: entries.length, builtAt, feedCount, failures });
        await writeFile(join(outputDirectory, pageFileName(pageNumber)), page, "utf8");
    }
}

async function writeEntriesFile({ entries, builtAt, feedCount, failures, outputDirectory }) {
    const site = { builtAt: utcDatetimeText(builtAt), feedCount, failures, entries };
    await writeFile(join(outputDirectory, "entries.json"), `${JSON.stringify(site)}\n`, "utf8");
}

function renderNotFoundPage({ builtAt, feedCount, failures }) {
    const mainMarkup = `<h1 class="page-title">Page not found</h1>
<p>This address has no page. <a href="${sitePath}">Go to the newest entries</a></p>`;
    return renderPage({ title: `Page not found - ${siteName}`, linkPrefix: sitePath, currentPage: undefined, mainMarkup, builtAt, feedCount, failures });
}

function renderSourceStatus(source) {
    if (source.failingSince === null) {
        return `<span class="source-status">OK</span>`;
    }
    const failingSince = new Date(source.failingSince);
    return `<span class="source-status source-failed">failing since <time datetime="${source.failingSince}">${utcMinuteText(failingSince)}</time>: ${escapeHtml(source.reason)}</span>`;
}

function renderSource(source) {
    let nameTarget = source.url;
    if (source.siteUrl !== null) {
        nameTarget = source.siteUrl;
    }
    return `<li class="source">
<div class="source-line"><a class="source-name" href="${escapeHtml(nameTarget)}">${escapeHtml(source.name)}</a><span class="source-count">${countText(source.entryCount, "entry", "entries")}</span></div>
<div class="source-line"><span class="source-url">${escapeHtml(urlWithoutScheme(source.url))}</span>${renderSourceStatus(source)}</div>
</li>`;
}

function renderSourcesPage({ sources, builtAt, feedCount, failures }) {
    const mainMarkup = `<h1 class="page-title">Sources</h1>
<p class="sources-intro">${countText(sources.length, "feed", "feeds")}. To suggest a feed, <a href="${repositoryUrl}/issues/new">open an issue</a> or <a href="${repositoryUrl}/edit/main/feeds.json">pull request</a> on GitHub.</p>
<ul class="source-list">
${sources.map(renderSource).join("\n")}
</ul>`;
    return renderPage({ title: `Sources - ${siteName}`, linkPrefix: "", currentPage: "sources", mainMarkup, builtAt, feedCount, failures });
}

export async function writeSitePages({ entries, builtAt, feedCount, failures = [], sources = [], outputDirectory }) {
    await mkdir(outputDirectory, { recursive: true });
    await writeListPages({ entries, builtAt, feedCount, failures, outputDirectory });
    await writeFile(join(outputDirectory, "sources.html"), renderSourcesPage({ sources, builtAt, feedCount, failures }), "utf8");
    await writeEntriesFile({ entries, builtAt, feedCount, failures, outputDirectory });
    await writeFile(join(outputDirectory, "404.html"), renderNotFoundPage({ builtAt, feedCount, failures }), "utf8");
}

function isNotTestFile(sourcePath) {
    return !sourcePath.endsWith(".test.js");
}

export async function copyWebFiles({ webDirectory, outputDirectory }) {
    await cp(webDirectory, outputDirectory, { recursive: true, filter: isNotTestFile });
}

function hostAsFileName(homeUrl) {
    return new URL(homeUrl).host.replace(/[^a-z0-9.-]/gi, "-");
}

// writes icons/<host>.<extension> for each icon
export async function writeSiteIcons({ icons, outputDirectory }) {
    const iconDirectory = join(outputDirectory, "icons");
    await mkdir(iconDirectory, { recursive: true });
    const iconPathByHomeUrl = new Map();
    for (const icon of icons) {
        if (icon.status !== "ok") {
            continue;
        }
        const fileName = `${hostAsFileName(icon.homeUrl)}.${icon.extension}`;
        await writeFile(join(iconDirectory, fileName), icon.bytes);
        iconPathByHomeUrl.set(icon.homeUrl, `icons/${fileName}`);
    }
    return iconPathByHomeUrl;
}
