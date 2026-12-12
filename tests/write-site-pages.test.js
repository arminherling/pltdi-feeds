import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { DomUtils, parseDocument } from "htmlparser2";
import { copyWebFiles, writeSiteIcons, writeSitePages } from "../build/write-site-pages.js";

const builtAtText = "2026-12-09T14:01:12Z";
const builtAt = new Date(builtAtText);
const oneEntry = [{ title: "Devlog #5 Three-ish years of Caracal", link: "https://caracal-lang.org/blog/devlog-5/", published: "2026-08-02T00:00:00Z", preview: "", icon: "" }];

async function writeAndReadSitePages({ entries = [], feedCount = 1 } = {}) {
    const outputDirectory = await mkdtemp(join(tmpdir(), "pltdi-feeds-"));
    try {
        await writeSitePages({ entries, builtAt, feedCount, outputDirectory });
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
