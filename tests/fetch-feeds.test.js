import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchFeed, fetchSiteIcon } from "../build/fetch-feeds.js";
import { startLocalHttpServer } from "./support/local-http-server.js";

const svgIcon = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="8"/></svg>`);
const icoIcon = Buffer.from([0, 0, 1, 0, 1, 0, 16, 16]);

async function fetchIconFromSite(answers) {
    const server = await startLocalHttpServer((request, response) => {
        const answer = answers[request.url];
        if (answer === undefined) {
            response.writeHead(404, { "Content-Type": "text/html" });
            response.end("<p>not found</p>");
            return;
        }
        response.writeHead(200, { "Content-Type": answer[0] });
        response.end(answer[1]);
    });

    try {
        return await fetchSiteIcon(`${server.url}/`);
    } finally {
        await server.close();
    }
}

test("the first icon link on a home page gives the site icon", async () => {
    const icon = await fetchIconFromSite({
        "/": ["text/html", `<html><head>
<link rel="apple-touch-icon" href="/touch.png">
<link rel="icon" href="/images/icon.svg" type="image/svg+xml">
<link rel="shortcut icon" href="/second.png">
</head><body></body></html>`],
        "/images/icon.svg": ["image/svg+xml", svgIcon],
        "/second.png": ["image/png", Buffer.from("not used")],
    });

    assert.equal(icon.status, "ok");
    assert.equal(icon.extension, "svg");
    assert.deepEqual(icon.bytes, svgIcon);
});

test("a home page without an icon link gives the favicon ico of the site", async () => {
    const icon = await fetchIconFromSite({
        "/": ["text/html", "<html><head><title>No icon link</title></head></html>"],
        "/favicon.ico": ["image/x-icon", icoIcon],
    });

    assert.equal(icon.status, "ok");
    assert.equal(icon.extension, "ico");
    assert.deepEqual(icon.bytes, icoIcon);
});

test("a site without an icon gives no icon", async () => {
    const icon = await fetchIconFromSite({});

    assert.equal(icon.status, "none");
});

test("an icon answer that is not an image gives no icon", async () => {
    const icon = await fetchIconFromSite({
        "/favicon.ico": ["text/html", "<p>a page, not an icon</p>"],
    });

    assert.equal(icon.status, "none");
});

test("an SVG icon with a script or an event attribute gives no icon", async () => {
    for (const svgText of [
        `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`,
        `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><circle r="8"/></svg>`,
    ]) {
        const icon = await fetchIconFromSite({
            "/favicon.ico": ["image/svg+xml", svgText],
        });

        assert.equal(icon.status, "none", svgText);
    }
});

test("an icon larger than 64 KB gives no icon", async () => {
    const icon = await fetchIconFromSite({
        "/favicon.ico": ["image/x-icon", Buffer.alloc(64 * 1024 + 1)],
    });

    assert.equal(icon.status, "none");
});

test("the feed request and the icon requests send the user agent with the repo url", async () => {
    const userAgentByPath = {};
    const server = await startLocalHttpServer((request, response) => {
        userAgentByPath[request.url] = request.headers["user-agent"];
        response.writeHead(404, { "Content-Type": "text/html" });
        response.end("<p>not found</p>");
    });

    try {
        await fetchFeed({ name: "Local", url: `${server.url}/feed.xml` });
        await fetchSiteIcon(`${server.url}/`);
    } finally {
        await server.close();
    }

    const userAgent = "pltdi-feeds (+https://github.com/arminherling/pltdi-feeds)";
    assert.deepEqual(userAgentByPath, { "/feed.xml": userAgent, "/": userAgent, "/favicon.ico": userAgent });
});

test("a body larger than 8 MB is a failure for that feed", async () => {
    const server = await startLocalHttpServer((request, response) => {
        response.writeHead(200, { "Content-Type": "application/xml" });
        response.end(Buffer.alloc(8 * 1024 * 1024 + 1, " "));
    });

    try {
        const result = await fetchFeed({ name: "Large", url: `${server.url}/large.xml` });

        assert.deepEqual([result.status, result.reason], ["failed", "larger than 8 MB"]);
    } finally {
        await server.close();
    }
});
