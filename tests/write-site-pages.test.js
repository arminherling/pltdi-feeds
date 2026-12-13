import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { DomUtils, parseDocument } from "htmlparser2";
import { copyWebFiles, writeSiteIcons, writeSitePages } from "../build/write-site-pages.js";
import { moreAction } from "../web/js/more.js";

const builtAtText = "2026-12-09T14:01:12Z";
const builtAt = new Date(builtAtText);
const oneEntry = [{ title: "Devlog #5 Three-ish years of Caracal", link: "https://caracal-lang.org/blog/devlog-5/", published: "2026-08-02T00:00:00Z", preview: "", icon: "" }];

function numberedEntries(count) {
    const entries = [];
    for (let number = 1; number <= count; number += 1) {
        entries.push({
            key: `example.com/entry-${number}`,
            title: `entry ${number}`,
            link: `https://example.com/entry-${number}`,
            source: "Example",
            published: "2026-12-01T00:00:00Z",
            preview: `the preview of entry ${number}`,
            icon: "",
        });
    }
    return entries;
}

function numberedRanksAndTitles(first, last) {
    const ranksAndTitles = [];
    for (let number = first; number <= last; number += 1) {
        ranksAndTitles.push(`${number} entry ${number}`);
    }
    return ranksAndTitles;
}

async function writeAndReadSitePages({ entries = [], feedCount = 1, failures = [], sources = [] } = {}) {
    const outputDirectory = await mkdtemp(join(tmpdir(), "pltdi-feeds-"));
    try {
        await writeSitePages({ entries, builtAt, feedCount, failures, sources, outputDirectory });
        const pages = {};
        for (const fileName of await readdir(outputDirectory)) {
            pages[fileName] = await readFile(join(outputDirectory, fileName), "utf8");
        }
        return pages;
    } finally {
        await rm(outputDirectory, { recursive: true, force: true });
    }
}

async function writeAndReadIndexPage(entries) {
    const pages = await writeAndReadSitePages({ entries });
    return pages["index.html"];
}

function findElements(page, tagName) {
    return DomUtils.getElementsByTagName(tagName, parseDocument(page));
}

function plainText(element) {
    return DomUtils.textContent(element).replace(/\s+/g, " ").trim();
}

function linkTargets(page) {
    const elements = DomUtils.findAll(
        (element) => element.attribs.href !== undefined || element.attribs.src !== undefined,
        parseDocument(page).children,
    );
    const targets = [];
    for (const element of elements) {
        for (const name of ["href", "src"]) {
            if (element.attribs[name] !== undefined) {
                targets.push(element.attribs[name]);
            }
        }
    }
    return targets;
}

function listedRanksAndTitles(page) {
    return findElements(page, "li").map((item) => `${item.attribs.value} ${plainText(DomUtils.getElementsByTagName("a", item)[0])}`);
}

function moreAreaOf(page) {
    const [moreArea] = DomUtils.getElements({ class: "more-area" }, parseDocument(page), true);
    assert.ok(moreArea !== undefined, "the page has no More area");
    const [moreLink] = DomUtils.getElementsByTagName("a", moreArea);
    let href = undefined;
    if (moreLink !== undefined) {
        href = moreLink.attribs.href;
    }
    return { text: plainText(moreArea), href };
}

test("the front page without entries says no entries yet", async () => {
    const page = await writeAndReadIndexPage([]);

    assert.match(page, /<title>PLTDI Feeds<\/title>/);
    assert.match(page, /No entries yet\./);
});

test("angle brackets in a title are HTML encoded", async () => {
    const page = await writeAndReadIndexPage([
        { title: "Generic <T> & Box<U>", link: "https://example.com/generics", published: "2026-12-01T00:00:00Z", preview: "", icon: "" },
    ]);

    assert.match(page, />Generic &lt;T&gt; &amp; Box&lt;U&gt;</);
    assert.doesNotMatch(page, /<T>/);
});

test("a quote in a link is HTML encoded", async () => {
    const page = await writeAndReadIndexPage([
        { title: "A quote in the link", link: "https://example.com/\"onmouseover=\"alert(1)", published: "2026-12-01T00:00:00Z", preview: "", icon: "" },
    ]);

    assert.match(page, /href="https:\/\/example\.com\/&quot;onmouseover=&quot;alert\(1\)"/);
    assert.doesNotMatch(page, /"onmouseover="/);
});

test("the footer shows the feed count and the build time in UTC", async () => {
    for (const [feedCount, feedText] of [[18, "18 feeds"], [1, "1 feed"]]) {
        const pages = await writeAndReadSitePages({ feedCount });
        const [footer] = findElements(pages["index.html"], "footer");
        assert.ok(footer !== undefined, "the index page has no footer");

        assert.match(plainText(footer), new RegExp(`Built 2026-12-09 14:01 UTC from ${feedText}\\.`));

        const [buildTime] = DomUtils.getElementsByTagName("time", footer);
        assert.ok(buildTime !== undefined, "the footer has no time element");
        assert.equal(buildTime.attribs.datetime, builtAtText);
        assert.equal(plainText(buildTime), "2026-12-09 14:01 UTC");
    }
});

test("the header says updated just now at the build time", async () => {
    const pages = await writeAndReadSitePages({ entries: oneEntry });
    const [header] = findElements(pages["index.html"], "header");

    assert.match(plainText(header), /updated just now$/);
    const [buildAge] = DomUtils.getElementsByTagName("time", header);
    assert.ok(buildAge !== undefined, "the header has no time element");
    assert.equal(buildAge.attribs.datetime, builtAtText);
    assert.equal(buildAge.attribs.title, "2026-12-09 14:01 UTC");
});

test("every link on the 404 page starts with the site path", async () => {
    const pages = await writeAndReadSitePages();
    const notFoundPage = pages["404.html"];
    assert.ok(notFoundPage !== undefined, "the build wrote no 404.html");

    assert.match(plainText(findElements(notFoundPage, "h1")[0]), /Page not found/);
    const [main] = findElements(notFoundPage, "main");
    const mainLinks = DomUtils.getElementsByTagName("a", main).map((link) => link.attribs.href);
    assert.ok(mainLinks.includes("/pltdi-feeds/"), `the main links are ${mainLinks.join(", ")}`);
    for (const target of linkTargets(notFoundPage)) {
        const isAbsolute = target.startsWith("/pltdi-feeds/") || target.startsWith("https://") || target.startsWith("#");
        assert.ok(isAbsolute, `the 404 page has the relative link ${target}`);
    }
});

test("no link outside the 404 page starts with a slash", async () => {
    const pages = await writeAndReadSitePages({ entries: oneEntry });
    const pageNames = Object.keys(pages).filter((fileName) => fileName.endsWith(".html") && fileName !== "404.html");
    assert.ok(pageNames.length > 0, "the build wrote no page");

    for (const pageName of pageNames) {
        const targets = linkTargets(pages[pageName]);
        assert.ok(targets.length > 0, `${pageName} has no link`);
        for (const target of targets) {
            assert.ok(!target.startsWith("/"), `${pageName} has the link ${target}`);
        }
    }
});

test("each site icon is written to the icons folder with the host as its name", async () => {
    const outputDirectory = await mkdtemp(join(tmpdir(), "pltdi-feeds-"));
    try {
        const svgBytes = Buffer.from("<svg/>");
        const iconPathByHomeUrl = await writeSiteIcons({
            icons: [
                { homeUrl: "https://www.swift.org/", status: "ok", bytes: svgBytes, extension: "svg" },
                { homeUrl: "http://127.0.0.1:8123/", status: "ok", bytes: svgBytes, extension: "svg" },
                { homeUrl: "https://blog.llvm.org/", status: "none" },
            ],
            outputDirectory,
        });

        assert.deepEqual([...iconPathByHomeUrl], [
            ["https://www.swift.org/", "icons/www.swift.org.svg"],
            ["http://127.0.0.1:8123/", "icons/127.0.0.1-8123.svg"],
        ]);
        assert.deepEqual((await readdir(join(outputDirectory, "icons"))).sort(), ["127.0.0.1-8123.svg", "www.swift.org.svg"]);
        assert.deepEqual(await readFile(join(outputDirectory, "icons", "www.swift.org.svg")), svgBytes);
    } finally {
        await rm(outputDirectory, { recursive: true, force: true });
    }
});

test("the web files are copied into the site without the test files", async () => {
    const workDirectory = await mkdtemp(join(tmpdir(), "pltdi-feeds-"));
    try {
        const webDirectory = join(workDirectory, "web");
        const outputDirectory = join(workDirectory, "site");
        await mkdir(join(webDirectory, "css"), { recursive: true });
        await mkdir(join(webDirectory, "js"), { recursive: true });
        await writeFile(join(webDirectory, "css", "style.css"), "body {}", "utf8");
        await writeFile(join(webDirectory, "favicon.svg"), "<svg/>", "utf8");
        await writeFile(join(webDirectory, "js", "entry-markup.js"), "export {};", "utf8");
        await writeFile(join(webDirectory, "js", "entry-markup.test.js"), "export {};", "utf8");

        await copyWebFiles({ webDirectory, outputDirectory });

        const copiedFiles = (await readdir(outputDirectory, { recursive: true, withFileTypes: true }))
            .filter((entry) => entry.isFile())
            .map((entry) => relative(outputDirectory, join(entry.parentPath, entry.name)).split(sep).join("/"))
            .sort();
        assert.deepEqual(copiedFiles, ["css/style.css", "favicon.svg", "js/entry-markup.js"]);
    } finally {
        await rm(workDirectory, { recursive: true, force: true });
    }
});

test("entries json has the build time, the feed count and every entry", async () => {
    const entries = numberedEntries(85);
    const pages = await writeAndReadSitePages({ entries, feedCount: 17 });
    assert.ok(pages["entries.json"] !== undefined, "the build wrote no entries.json");

    assert.deepEqual(JSON.parse(pages["entries.json"]), { builtAt: builtAtText, feedCount: 17, failures: [], entries });
});

test("the index page has the first 30 entries and a More link to page 2", async () => {
    const pages = await writeAndReadSitePages({ entries: numberedEntries(85) });

    assert.deepEqual(listedRanksAndTitles(pages["index.html"]), numberedRanksAndTitles(1, 30));
    assert.deepEqual(moreAreaOf(pages["index.html"]), { text: "More 30 of 85 entries", href: "page2.html" });
});

test("page 2 has entries 31 to 60 and its More link goes to page 3", async () => {
    const pages = await writeAndReadSitePages({ entries: numberedEntries(85) });
    assert.ok(pages["page2.html"] !== undefined, "the build wrote no page2.html");

    assert.deepEqual(listedRanksAndTitles(pages["page2.html"]), numberedRanksAndTitles(31, 60));
    assert.deepEqual(moreAreaOf(pages["page2.html"]), { text: "More 60 of 85 entries", href: "page3.html" });
});

test("the last page has the end text and no More link", async () => {
    const pages = await writeAndReadSitePages({ entries: numberedEntries(85) });

    const pageNames = Object.keys(pages).filter((fileName) => fileName.endsWith(".html")).sort();
    assert.deepEqual(pageNames, ["404.html", "index.html", "page2.html", "page3.html", "sources.html"]);
    assert.deepEqual(listedRanksAndTitles(pages["page3.html"]), numberedRanksAndTitles(61, 85));
    assert.deepEqual(moreAreaOf(pages["page3.html"]), { text: "End of the list. All 85 entries are shown.", href: undefined });
});

test("entries added by More have the same markup as page 2", async () => {
    const pages = await writeAndReadSitePages({ entries: numberedEntries(85) });
    const page2 = pages["page2.html"];
    assert.ok(page2 !== undefined, "the build wrote no page2.html");

    const action = moreAction({
        loadResult: { ok: true, site: JSON.parse(pages["entries.json"]) },
        shownCount: 30,
        pageBuiltAt: builtAtText,
    });

    assert.equal(action.kind, "addEntries");
    assert.equal(action.entryMarkup, page2.match(/<ol class="entry-list">\n([\s\S]*?)\n<\/ol>/)[1]);
    assert.equal(action.moreAreaMarkup, page2.match(/<p class="more-area">[\s\S]*?<\/p>/)[0]);
});

test("the footer shows each failed feed with its reason", async () => {
    const llvmFailure = { name: "LLVM blog", url: "https://blog.llvm.org/index.xml", reason: "HTTP 503" };
    const odinFailure = { name: "Odin newsletter", url: "https://odin-lang.org/news/index.xml", reason: "timeout after 10 s" };

    const pagesWithoutFailure = await writeAndReadSitePages({ entries: oneEntry });
    const pagesWithOneFailure = await writeAndReadSitePages({ entries: oneEntry, failures: [llvmFailure] });
    const pagesWithTwoFailures = await writeAndReadSitePages({ entries: oneEntry, failures: [llvmFailure, odinFailure] });

    assert.doesNotMatch(plainText(findElements(pagesWithoutFailure["index.html"], "footer")[0]), /failed/);
    assert.match(
        plainText(findElements(pagesWithOneFailure["index.html"], "footer")[0]),
        /1 feed failed in this build: blog\.llvm\.org\/index\.xml \(HTTP 503\)\. Its entries are from the build before\.$/,
    );
    assert.match(
        plainText(findElements(pagesWithTwoFailures["404.html"], "footer")[0]),
        /2 feeds failed in this build: blog\.llvm\.org\/index\.xml \(HTTP 503\) odin-lang\.org\/news\/index\.xml \(timeout after 10 s\) Their entries are from the build before\.$/,
    );
    assert.deepEqual(JSON.parse(pagesWithTwoFailures["entries.json"]).failures, [llvmFailure, odinFailure]);
});

const caracalSource = {
    name: "Caracal Blog",
    url: "https://caracal-lang.org/blog/feed.xml",
    siteUrl: "https://caracal-lang.org/blog/",
    entryCount: 5,
    failingSince: null,
    reason: null,
};
const llvmSource = {
    name: "LLVM blog",
    url: "https://blog.llvm.org/index.xml",
    siteUrl: null,
    entryCount: 1,
    failingSince: "2026-12-09T13:31:12Z",
    reason: "HTTP 503",
};

function sourceItems(page) {
    const [main] = findElements(page, "main");
    return DomUtils.getElementsByTagName("li", main);
}

function sourceItemText(item) {
    const lines = DomUtils.getElementsByTagName("div", item);
    return lines.flatMap((line) => line.children.filter((node) => node.type === "tag").map(plainText)).join(" ");
}

test("the sources page lists every feed in its order with its entry count and status", async () => {
    const pages = await writeAndReadSitePages({ feedCount: 2, sources: [caracalSource, llvmSource] });
    const sourcesPage = pages["sources.html"];
    assert.ok(sourcesPage !== undefined, "the build wrote no sources.html");

    assert.equal(plainText(findElements(sourcesPage, "h1")[0]), "Sources");
    const intro = findElements(sourcesPage, "main")[0].children.find((node) => node.name === "p");
    assert.equal(plainText(intro), "2 feeds. To suggest a feed, open an issue or pull request on GitHub.");
    assert.deepEqual(DomUtils.getElementsByTagName("a", intro).map((link) => link.attribs.href), [
        "https://github.com/arminherling/pltdi-feeds/issues/new",
        "https://github.com/arminherling/pltdi-feeds/edit/main/feeds.json",
    ]);
    assert.deepEqual(sourceItems(sourcesPage).map(sourceItemText), [
        "Caracal Blog 5 entries caracal-lang.org/blog/feed.xml OK",
        "LLVM blog 1 entry blog.llvm.org/index.xml failing since 2026-12-09 13:31 UTC: HTTP 503",
    ]);
});

test("the name of a feed links to its site and falls back to the feed url", async () => {
    const pages = await writeAndReadSitePages({ feedCount: 2, sources: [caracalSource, llvmSource] });

    const nameTargets = sourceItems(pages["sources.html"]).map((item) => DomUtils.getElementsByTagName("a", item)[0].attribs.href);
    assert.deepEqual(nameTargets, ["https://caracal-lang.org/blog/", "https://blog.llvm.org/index.xml"]);
});

test("the sources page marks sources as the current page", async () => {
    const pages = await writeAndReadSitePages({ sources: [caracalSource] });

    const currentLinks = findElements(pages["sources.html"], "a").filter((link) => link.attribs["aria-current"] === "page");
    assert.deepEqual(currentLinks.map(plainText), ["sources"]);
});
